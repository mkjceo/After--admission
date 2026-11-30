// Pure validation/normalization helpers - no "use server", no I/O, safe to
// import from both server actions and client components.

// Trims the input, adds an https:// scheme if none is present, and only
// accepts the result if it parses as a valid http/https URL. Returns the
// normalized (fully-qualified) URL string, or null if invalid.
export function normalizeUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const hasScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;

  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

// Like normalizeUrl, but never adds a scheme - the input must already be a
// complete, valid http(s)/mailto/tel URL, or this returns null. Meant for
// rendering an href we already normalized and stored, not for parsing raw
// user input.
export function safeHref(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  try {
    const url = new URL(trimmed);
    if (
      url.protocol === "http:" ||
      url.protocol === "https:" ||
      url.protocol === "mailto:" ||
      url.protocol === "tel:"
    ) {
      return url.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function isHexColor(input: string): boolean {
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(input.trim());
}

// Parses a price string into a finite, non-negative number, or null if the
// input is empty or not a valid price (used for the "leave blank if not
// applicable" price field, where blank is a legitimate, distinct value).
export function parsePrice(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0) return null;
  return value;
}
