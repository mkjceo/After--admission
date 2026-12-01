// Builds the row for the error_logs table, which only accepts: source (text), message (max 2000),
// stack (max 8000) and path (max 300). Everything is cut to size BEFORE it is sent, because a
// row that is too long is rejected as a whole and the error would never be recorded.
// Pure and dependency-free so app/error.tsx and app/global-error.tsx can both use it.

const MAX_MESSAGE = 2000;
const MAX_STACK = 8000;
const MAX_PATH = 300;

// Cuts to `max` UTF-16 units (never more characters than the database counts) and drops a
// dangling half of an emoji, which would make the JSON body invalid.
function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  let cut = value.slice(0, max);
  const last = cut.charCodeAt(cut.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1);
  return cut;
}

function text(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === null || value === undefined) return "";
  try {
    return String(value);
  } catch {
    return "";
  }
}

export type ErrorLogRow = {
  source: string;
  message: string;
  stack: string | null;
  path: string | null;
};

export function buildErrorLog(error: unknown, source = "client"): ErrorLogRow {
  const err = (error ?? {}) as { message?: unknown; stack?: unknown; digest?: unknown };

  const digest = text(err.digest);
  const suffix = digest ? truncate(` [digest:${digest}]`, 100) : "";
  // Keep the digest (it links to the server log) even when the message itself is huge.
  const message = truncate(text(err.message) || "Unknown error", MAX_MESSAGE - suffix.length) + suffix;

  const stackText = text(err.stack);
  const stack = stackText ? truncate(stackText, MAX_STACK) : null;

  let path: string | null = null;
  try {
    // pathname only: no query string, which can carry tokens.
    if (typeof window !== "undefined") path = truncate(window.location.pathname, MAX_PATH);
  } catch {
    path = null;
  }

  return { source, message, stack, path };
}
