"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { computeDHash } from "@/lib/perceptual-hash";

type AssetKind = "avatar" | "wallpaper" | "product";

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_INPUT_BYTES = 8 * 1024 * 1024; // checked on the original file, before compressing
const QUALITY = 0.82;

// Longest edge after resizing. Images are never scaled up.
const MAX_DIMENSION: Record<AssetKind, number> = {
  avatar: 512,
  wallpaper: 1600,
  product: 1200,
};

const EXTENSION: Record<string, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
};

function formatSize(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

// createImageBitmap applies the photo's EXIF rotation when asked, so phone photos taken in
// portrait don't come out sideways. The <img> fallback covers older browsers, which apply
// EXIF orientation to decoded images by default.
async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; release: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
    } catch {
      // fall through to the <img> path
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, QUALITY));
}

// Resize to the kind's max edge and re-encode as WebP (or JPEG where the browser can't
// encode WebP). Re-encoding also drops EXIF metadata such as GPS location. Takes an already
// decoded source (rather than a File) so the caller can also hash it from the same decode.
async function compressFromSource(source: CanvasImageSource, width: number, height: number, kind: AssetKind): Promise<Blob> {
  if (!width || !height) throw new Error("empty image");
  const scale = Math.min(1, MAX_DIMENSION[kind] / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.drawImage(source, 0, 0, w, h);

  let blob = await toBlob(canvas, "image/webp");
  // Browsers that can't encode WebP silently hand back a PNG instead.
  if (!blob || blob.type !== "image/webp") {
    // JPEG has no transparency: paint white *behind* the image so transparent PNGs don't turn black.
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    blob = await toBlob(canvas, "image/jpeg");
  }
  if (!blob || !EXTENSION[blob.type]) throw new Error("encode failed");
  return blob;
}

export default function ImageUploadField({
  name,
  label,
  helpText,
  defaultValue,
  userId,
  assetKind,
  onUploadingChange,
  hashName,
}: {
  name: string;
  label: string;
  helpText?: string;
  defaultValue?: string | null;
  userId: string;
  assetKind: AssetKind;
  // Lets the parent form disable Save while an image is still being prepared/uploaded.
  onUploadingChange?: (uploading: boolean) => void;
  // When set, a second hidden field with this name carries a perceptual hash of the photo, so
  // the server can recognize a customer sending back this exact picture later. Product photos
  // only - there's nothing to match an avatar or a wallpaper against.
  hashName?: string;
}) {
  const [value, setValue] = useState(defaultValue || "");
  const [hash, setHash] = useState("");
  const [progress, setProgress] = useState<string | null>(null); // non-null while busy
  const [error, setError] = useState<string | null>(null);
  const isUploading = progress !== null;

  const labelId = useId();
  const actionId = useId();

  const onUploadingChangeRef = useRef(onUploadingChange);
  useEffect(() => {
    onUploadingChangeRef.current = onUploadingChange;
  }, [onUploadingChange]);

  useEffect(() => {
    onUploadingChangeRef.current?.(isUploading);
  }, [isUploading]);

  // If this field disappears mid-upload (e.g. the Knowledge type switches away from Product),
  // never leave the parent thinking an upload is still running.
  useEffect(() => {
    return () => onUploadingChangeRef.current?.(false);
  }, []);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.target;
    const file = input.files?.[0];
    input.value = ""; // lets the same file be picked again after an error
    if (!file) return;

    setError(null);

    if (!ALLOWED_TYPES.includes(file.type)) {
      setError("Use a JPEG, PNG, or WebP image.");
      return;
    }
    if (file.size > MAX_INPUT_BYTES) {
      setError(`That image is ${formatSize(file.size)}. Choose one under 8 MB.`);
      return;
    }

    setProgress("Preparing image...");
    try {
      let decoded: Awaited<ReturnType<typeof decode>>;
      try {
        decoded = await decode(file);
      } catch {
        setError("Couldn't read that image. Try a different one.");
        return;
      }

      let blob: Blob;
      let computedHash: string | null = null;
      try {
        if (hashName) computedHash = computeDHash(decoded.source);
        blob = await compressFromSource(decoded.source, decoded.width, decoded.height, assetKind);
      } catch {
        setError("Couldn't read that image. Try a different one.");
        return;
      } finally {
        decoded.release();
      }

      setProgress(`Uploading ${formatSize(blob.size)}...`);
      const supabase = createClient();
      const ext = EXTENSION[blob.type]; // from what we actually produced, not the file name
      const path = `${userId}/${assetKind}-${Date.now()}.${ext}`;

      const { error: uploadError } = await supabase.storage.from("business-assets").upload(path, blob, {
        upsert: true,
        contentType: blob.type,
        cacheControl: "31536000", // the path is unique per upload, so it can be cached hard
      });
      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from("business-assets").getPublicUrl(path);
      setValue(data.publicUrl);
      if (hashName) setHash(computedHash || "");
    } catch (err) {
      console.error("Image upload failed:", err);
      // Storage errors carry a readable message; a dropped connection surfaces as the browser's
      // cryptic "Failed to fetch", which is not worth showing to an owner.
      const raw =
        err instanceof Error
          ? err.message
          : typeof (err as { message?: unknown } | null)?.message === "string"
            ? (err as { message: string }).message
            : "";
      setError(
        raw && !/failed to fetch|networkerror|load failed/i.test(raw)
          ? raw
          : "Upload failed. Check your connection and try again."
      );
    } finally {
      setProgress(null);
    }
  }

  const previewShape =
    assetKind === "avatar"
      ? "h-14 w-14 rounded-full object-cover"
      : assetKind === "wallpaper"
        ? "h-14 w-24 rounded-sm object-cover"
        : "h-14 w-14 rounded-sm object-cover";

  return (
    <div>
      <span id={labelId} className="field-label">
        {label}
      </span>
      <input type="hidden" name={name} value={value} />
      {hashName && <input type="hidden" name={hashName} value={hash} />}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt={`${label} preview`} className={previewShape} />
        ) : (
          <div className="flex h-14 w-14 items-center justify-center rounded-sm border border-dashed border-line text-xs text-ink-muted">
            None
          </div>
        )}
        {/* The file input stays in the tab order (visually hidden, not display:none); the
            label shows the focus ring for it. */}
        <label className="btn-secondary relative min-h-[44px] cursor-pointer px-3.5 py-2 text-xs focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-gold">
          <span id={actionId}>{isUploading ? "Working..." : value ? "Replace" : "Choose from gallery"}</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={handleFile}
            disabled={isUploading}
            aria-labelledby={`${labelId} ${actionId}`}
          />
        </label>
        {value && !isUploading && (
          <button
            type="button"
            onClick={() => {
              setValue("");
              setHash("");
            }}
            className="min-h-[44px] px-2 text-xs text-ink-muted underline underline-offset-2"
          >
            Remove
          </button>
        )}
      </div>
      {helpText && <p className="mt-1.5 text-xs text-ink-muted">{helpText}</p>}
      <p role="status" aria-live="polite" className={progress ? "mt-1.5 text-xs text-ink-muted" : "sr-only"}>
        {progress ?? ""}
      </p>
      {error && (
        <p role="alert" className="mt-1.5 text-xs text-gold">
          {error}
        </p>
      )}
    </div>
  );
}
