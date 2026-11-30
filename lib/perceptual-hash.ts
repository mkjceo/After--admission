// A simple "difference hash" (dHash): shrink the image to 9x8 grayscale and record, for each
// row, whether each pixel is brighter than the one to its right. The result is a 64-bit
// fingerprint that survives re-compression, resizing, and minor cropping - so a customer who
// forwards or screenshots a product photo produces (almost) the same hash as the original,
// even though the file bytes are completely different.
//
// This is NOT meant to compare two different photos of a similar-looking item - only to
// recognize "this is the same picture as one we already have."
const HASH_WIDTH = 9;
const HASH_HEIGHT = 8;

// Out of 64 bits. Differences this small are consistent with recompression/resizing of the
// same photo; real photo-vs-photo comparisons of different items land far higher (usually 20+).
export const DHASH_MATCH_THRESHOLD = 8;

export function computeDHash(source: CanvasImageSource): string | null {
  const canvas = document.createElement("canvas");
  canvas.width = HASH_WIDTH;
  canvas.height = HASH_HEIGHT;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(source, 0, 0, HASH_WIDTH, HASH_HEIGHT);
  const { data } = ctx.getImageData(0, 0, HASH_WIDTH, HASH_HEIGHT);

  const gray: number[] = [];
  for (let i = 0; i < data.length; i += 4) {
    gray.push(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
  }

  let bits = "";
  for (let y = 0; y < HASH_HEIGHT; y++) {
    for (let x = 0; x < HASH_WIDTH - 1; x++) {
      bits += gray[y * HASH_WIDTH + x] > gray[y * HASH_WIDTH + x + 1] ? "1" : "0";
    }
  }

  let hex = "";
  for (let i = 0; i < bits.length; i += 4) {
    hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  }
  return hex; // 16 hex characters = 64 bits
}

export function hammingDistanceHex(a: string, b: string): number {
  if (a.length !== b.length) return Infinity;
  let dist = 0;
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) {
      dist += x & 1;
      x >>= 1;
    }
  }
  return dist;
}
