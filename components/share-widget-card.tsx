"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { LINK_SHARED_EVENT, linkSharedKey } from "@/components/copy-link-button";

// "Share your AI" card: the public link, a copy button, and a QR code for print / signage.
// The QR is generated right here in the browser (no library, no network request); the encoder
// lives at the top of this file because this card is the only place that needs it.

// --- QR encoder start ---------------------------------------------------------------------
// Minimal QR Code (model 2) encoder: byte mode, error correction level M, versions 1-40.
// Structure follows the ISO/IEC 18004 algorithm: pick the smallest version that fits, add
// Reed-Solomon error correction per block, interleave, place modules, choose the mask with the
// lowest penalty score.

// Index = version (index 0 is unused padding).
const EC_CODEWORDS_PER_BLOCK_M = [
  -1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28,
  28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28,
];
const NUM_EC_BLOCKS_M = [
  -1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31,
  33, 35, 37, 38, 40, 43, 45, 47, 49,
];
const MAX_VERSION = 40;
const MASK_COUNT = 8;

function getBit(x: number, i: number): boolean {
  return ((x >>> i) & 1) !== 0;
}

// Number of modules that carry data or error correction (everything except function patterns).
function rawDataModules(ver: number): number {
  let result = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const numAlign = Math.floor(ver / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
    if (ver >= 7) result -= 36;
  }
  return result;
}

function dataCodewords(ver: number): number {
  return Math.floor(rawDataModules(ver) / 8) - EC_CODEWORDS_PER_BLOCK_M[ver] * NUM_EC_BLOCKS_M[ver];
}

// Multiplication in GF(2^8) with the QR polynomial x^8 + x^4 + x^3 + x^2 + 1.
function gfMultiply(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}

function rsDivisor(degree: number): number[] {
  const result: number[] = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < result.length; j++) {
      result[j] = gfMultiply(result[j], root);
      if (j + 1 < result.length) result[j] ^= result[j + 1];
    }
    root = gfMultiply(root, 0x02);
  }
  return result;
}

function rsRemainder(data: number[], divisor: number[]): number[] {
  const result: number[] = divisor.map(() => 0);
  for (const b of data) {
    const factor = b ^ (result.shift() as number);
    result.push(0);
    divisor.forEach((coef, i) => {
      result[i] ^= gfMultiply(coef, factor);
    });
  }
  return result;
}

function addEccAndInterleave(data: number[], ver: number): number[] {
  const numBlocks = NUM_EC_BLOCKS_M[ver];
  const blockEccLen = EC_CODEWORDS_PER_BLOCK_M[ver];
  const rawCodewords = Math.floor(rawDataModules(ver) / 8);
  const numShortBlocks = numBlocks - (rawCodewords % numBlocks);
  const shortBlockLen = Math.floor(rawCodewords / numBlocks);

  const blocks: number[][] = [];
  const divisor = rsDivisor(blockEccLen);
  for (let i = 0, k = 0; i < numBlocks; i++) {
    const dat = data.slice(k, k + shortBlockLen - blockEccLen + (i < numShortBlocks ? 0 : 1));
    k += dat.length;
    const ecc = rsRemainder(dat, divisor);
    if (i < numShortBlocks) dat.push(0); // padding byte so all blocks line up; skipped below
    blocks.push(dat.concat(ecc));
  }

  const result: number[] = [];
  for (let i = 0; i < blocks[0].length; i++) {
    blocks.forEach((block, j) => {
      if (i !== shortBlockLen - blockEccLen || j >= numShortBlocks) result.push(block[i]);
    });
  }
  return result;
}

const FINDER_LIKE_A = [true, false, true, true, true, false, true, false, false, false, false];
const FINDER_LIKE_B = [false, false, false, false, true, false, true, true, true, false, true];

function matchesAt(line: boolean[], start: number, pattern: boolean[]): boolean {
  for (let i = 0; i < pattern.length; i++) if (line[start + i] !== pattern[i]) return false;
  return true;
}

// Penalty rules 1 and 3 for one row or column.
function scoreLine(line: boolean[]): number {
  let score = 0;
  let run = 1;
  for (let i = 1; i < line.length; i++) {
    if (line[i] === line[i - 1]) {
      run++;
      if (run === 5) score += 3;
      else if (run > 5) score += 1;
    } else {
      run = 1;
    }
  }
  for (let i = 0; i + FINDER_LIKE_A.length <= line.length; i++) {
    if (matchesAt(line, i, FINDER_LIKE_A)) score += 40;
    if (matchesAt(line, i, FINDER_LIKE_B)) score += 40;
  }
  return score;
}

function penaltyScore(m: boolean[][]): number {
  const size = m.length;
  let score = 0;
  for (let a = 0; a < size; a++) {
    score += scoreLine(m[a]);
    score += scoreLine(m.map((row) => row[a]));
  }
  let dark = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (m[y][x]) dark++;
      if (y < size - 1 && x < size - 1) {
        const c = m[y][x];
        if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) score += 3;
      }
    }
  }
  const total = size * size;
  const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
  return score + Math.max(0, k) * 10;
}

function maskApplies(mask: number, x: number, y: number): boolean {
  switch (mask) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
    case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6: return ((((x * y) % 2) + ((x * y) % 3)) % 2) === 0;
    default: return ((((x + y) % 2) + ((x * y) % 3)) % 2) === 0;
  }
}

// Returns the QR matrix (true = dark module) for `text`, without the quiet zone.
// Throws RangeError if the text does not fit in a version-40 code.
function encodeQr(text: string): boolean[][] {
  const bytes = Array.from(new TextEncoder().encode(text));

  let version = 1;
  for (;; version++) {
    if (version > MAX_VERSION) throw new RangeError("Text too long for a QR code");
    const countBits = version <= 9 ? 8 : 16;
    if (4 + countBits + bytes.length * 8 <= dataCodewords(version) * 8) break;
  }
  const countBits = version <= 9 ? 8 : 16;
  const capacityBits = dataCodewords(version) * 8;

  const bits: number[] = [];
  const push = (value: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(0b0100, 4); // byte mode
  push(bytes.length, countBits);
  bytes.forEach((b) => push(b, 8));
  push(0, Math.min(4, capacityBits - bits.length)); // terminator
  push(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < capacityBits; pad ^= 0xec ^ 0x11) push(pad, 8);

  const data: number[] = new Array(bits.length / 8).fill(0);
  bits.forEach((b, i) => {
    data[i >>> 3] |= b << (7 - (i & 7));
  });
  const codewords = addEccAndInterleave(data, version);

  const size = version * 4 + 17;
  const modules: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const isFunction: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const setFunction = (x: number, y: number, dark: boolean) => {
    modules[y][x] = dark;
    isFunction[y][x] = true;
  };

  // Timing patterns.
  for (let i = 0; i < size; i++) {
    setFunction(6, i, i % 2 === 0);
    setFunction(i, 6, i % 2 === 0);
  }
  // Finder patterns (with their separators).
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        const xx = cx + dx;
        const yy = cy + dy;
        if (xx >= 0 && xx < size && yy >= 0 && yy < size) setFunction(xx, yy, dist !== 2 && dist !== 4);
      }
    }
  }
  // Alignment patterns.
  if (version > 1) {
    const numAlign = Math.floor(version / 7) + 2;
    const step = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (numAlign * 2 - 2)) * 2;
    const positions = [6];
    for (let i = 0, pos = size - 7; i < numAlign - 1; i++, pos -= step) positions.splice(1, 0, pos);
    for (let i = 0; i < positions.length; i++) {
      for (let j = 0; j < positions.length; j++) {
        const last = positions.length - 1;
        if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) continue;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            setFunction(positions[i] + dx, positions[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
          }
        }
      }
    }
  }

  // Format bits: level M is 0b00. Also (re)called once the mask is known.
  const drawFormatBits = (mask: number) => {
    const formatData = (0 << 3) | mask;
    let rem = formatData;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const fmt = ((formatData << 10) | rem) ^ 0x5412;
    for (let i = 0; i <= 5; i++) setFunction(8, i, getBit(fmt, i));
    setFunction(8, 7, getBit(fmt, 6));
    setFunction(8, 8, getBit(fmt, 7));
    setFunction(7, 8, getBit(fmt, 8));
    for (let i = 9; i < 15; i++) setFunction(14 - i, 8, getBit(fmt, i));
    for (let i = 0; i < 8; i++) setFunction(size - 1 - i, 8, getBit(fmt, i));
    for (let i = 8; i < 15; i++) setFunction(8, size - 15 + i, getBit(fmt, i));
    setFunction(8, size - 8, true); // always-dark module
  };
  drawFormatBits(0); // reserve the area so data is not placed there

  // Version information (versions 7+).
  if (version >= 7) {
    let rem = version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bitsV = (version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = getBit(bitsV, i);
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunction(a, b, dark);
      setFunction(b, a, dark);
    }
  }

  // Place the data and error-correction bits in the zigzag order.
  let bitIndex = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFunction[y][x] && bitIndex < codewords.length * 8) {
          modules[y][x] = getBit(codewords[bitIndex >>> 3], 7 - (bitIndex & 7));
          bitIndex++;
        }
      }
    }
  }

  const applyMask = (mask: number) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (!isFunction[y][x] && maskApplies(mask, x, y)) modules[y][x] = !modules[y][x];
      }
    }
  };

  let bestMask = 0;
  let bestPenalty = Infinity;
  for (let mask = 0; mask < MASK_COUNT; mask++) {
    applyMask(mask);
    drawFormatBits(mask);
    const penalty = penaltyScore(modules);
    if (penalty < bestPenalty) {
      bestMask = mask;
      bestPenalty = penalty;
    }
    applyMask(mask); // XOR again = undo
  }
  applyMask(bestMask);
  drawFormatBits(bestMask);
  return modules;
}
// --- QR encoder end -----------------------------------------------------------------------

const QUIET_ZONE = 4; // modules of blank border the QR spec requires for reliable scanning
const QR_DARK = "#14213D"; // ink
const QR_LIGHT = "#FFFFFF";

// One SVG path for all dark modules; horizontal runs are merged so the markup stays small.
function modulesToPath(qr: boolean[][]): string {
  const parts: string[] = [];
  for (let y = 0; y < qr.length; y++) {
    let x = 0;
    while (x < qr.length) {
      if (!qr[y][x]) {
        x++;
        continue;
      }
      let end = x;
      while (end < qr.length && qr[y][end]) end++;
      parts.push(`M${x + QUIET_ZONE} ${y + QUIET_ZONE}h${end - x}v1h-${end - x}z`);
      x = end;
    }
  }
  return parts.join("");
}

type CopyState = "idle" | "copied" | "failed";
type SaveState = "idle" | "saved" | "failed";

export default function ShareWidgetCard({
  url,
  businessId,
  slug,
}: {
  url: string;
  businessId: string;
  slug: string;
}) {
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const inputRef = useRef<HTMLInputElement>(null);
  const copyTimer = useRef<number | undefined>(undefined);
  const saveTimer = useRef<number | undefined>(undefined);

  useEffect(
    () => () => {
      window.clearTimeout(copyTimer.current);
      window.clearTimeout(saveTimer.current);
    },
    [],
  );

  // Encoding is pure and deterministic, so server and client render the same SVG.
  const qr = useMemo(() => {
    try {
      return encodeQr(url);
    } catch {
      return null; // absurdly long URL: hide the QR, the link and Copy still work
    }
  }, [url]);
  const qrPath = useMemo(() => (qr ? modulesToPath(qr) : ""), [qr]);
  const qrSize = qr ? qr.length + QUIET_ZONE * 2 : 0;

  function flashCopy(next: CopyState, ms: number) {
    window.clearTimeout(copyTimer.current);
    setCopyState(next);
    copyTimer.current = window.setTimeout(() => setCopyState("idle"), ms);
  }

  function flashSave(next: SaveState, ms: number) {
    window.clearTimeout(saveTimer.current);
    setSaveState(next);
    saveTimer.current = window.setTimeout(() => setSaveState("idle"), ms);
  }

  // Same signal the "Share your link" setup step listens for.
  function markShared() {
    try {
      window.localStorage.setItem(linkSharedKey(businessId), "1");
    } catch {
      // Storage blocked: the step just stays unticked.
    }
    window.dispatchEvent(new Event(LINK_SHARED_EVENT));
  }

  async function handleCopy() {
    try {
      // Undefined outside a secure context; rejects without a user gesture or permission.
      await navigator.clipboard.writeText(url);
      flashCopy("copied", 2000);
      markShared();
    } catch {
      // Fail quietly: select the link so a long-press brings up the native Copy menu.
      const input = inputRef.current;
      if (input) {
        input.focus();
        input.select();
        input.setSelectionRange(0, url.length);
      }
      flashCopy("failed", 5000);
    }
  }

  // Paints the same matrix onto a canvas at a whole number of pixels per module (crisp edges),
  // then saves it as PNG. Nothing is fetched and the canvas is never tainted.
  function handleDownload() {
    if (!qr) return;
    try {
      const scale = Math.max(4, Math.floor(1024 / qrSize));
      const px = qrSize * scale;
      const canvas = document.createElement("canvas");
      canvas.width = px;
      canvas.height = px;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no canvas context");
      ctx.fillStyle = QR_LIGHT;
      ctx.fillRect(0, 0, px, px);
      ctx.fillStyle = QR_DARK;
      for (let y = 0; y < qr.length; y++) {
        for (let x = 0; x < qr.length; x++) {
          if (qr[y][x]) ctx.fillRect((x + QUIET_ZONE) * scale, (y + QUIET_ZONE) * scale, scale, scale);
        }
      }
      canvas.toBlob((blob) => {
        if (!blob) {
          flashSave("failed", 5000);
          return;
        }
        try {
          const objectUrl = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = objectUrl;
          a.download = `${slug.replace(/[^a-z0-9_-]/gi, "") || "assistant"}-qr.png`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
          flashSave("saved", 2000);
        } catch {
          flashSave("failed", 5000);
        }
      }, "image/png");
    } catch {
      flashSave("failed", 5000);
    }
  }

  return (
    <section id="share-your-ai" aria-labelledby="share-your-ai-title" className="card mb-6 scroll-mt-20 p-5 md:scroll-mt-8 md:p-6">
      <span id="share-your-ai-title" className="mb-2 block text-xs uppercase tracking-widest text-ink-muted">
        Share your AI
      </span>
      <p className="mb-4 text-sm text-ink-muted">
        Send customers the link, or print the QR code for your shop window, counter or receipts.
      </p>

      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:gap-6">
        <div className="min-w-0 sm:flex-1">
          <label htmlFor="share-your-ai-url" className="field-label">
            Public link
          </label>
          <input
            id="share-your-ai-url"
            ref={inputRef}
            type="text"
            readOnly
            value={url}
            onFocus={(e) => e.currentTarget.select()}
            className="field-input font-mono"
          />
          <button type="button" onClick={handleCopy} className="btn-secondary mt-3 min-h-[44px] w-full sm:w-auto">
            {copyState === "copied" ? "Copied!" : "Copy link"}
          </button>
          <p role="status" aria-live="polite" className="mt-2 text-xs text-ink-muted">
            {copyState === "failed" && "Press and hold to copy"}
            {copyState === "copied" && <span className="sr-only">Link copied to clipboard</span>}
          </p>
        </div>

        {qr && (
          <div className="flex flex-col items-center gap-3 sm:shrink-0">
            <div className="h-44 w-44 shrink-0 overflow-hidden rounded-md border border-line bg-white">
              <svg
                viewBox={`0 0 ${qrSize} ${qrSize}`}
                role="img"
                aria-label="QR code that opens your AI assistant"
                shapeRendering="crispEdges"
                className="block h-full w-full"
              >
                <rect width={qrSize} height={qrSize} fill={QR_LIGHT} />
                <path d={qrPath} fill={QR_DARK} />
              </svg>
            </div>
            <button type="button" onClick={handleDownload} className="btn-secondary min-h-[44px] w-full">
              {saveState === "saved" ? "Downloaded" : "Download QR"}
            </button>
            <p role="status" aria-live="polite" className="text-center text-xs text-ink-muted">
              {saveState === "failed" && "Couldn't save the image - take a screenshot of the QR code instead."}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
