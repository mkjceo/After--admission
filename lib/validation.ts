// Pure validation/normalization helpers - no "use server", no I/O, safe to
// import from both server actions and client components.

// Shared field limits. The database enforces most of these; the server actions AND the forms
// must use the same numbers. Too-long values are rejected, never silently cut.
export const LIMITS = {
  knowledgeTitle: 120,
  knowledgeDetails: 2000, // the database allows 4000; we use 2000
  priceMax: 100_000_000_000,
  workingHours: 200,
  location: 200,
  industry: 100,
  businessDescription: 600,
  businessName: 80,
  paymentLabel: 80,
  bankName: 100,
  accountName: 120,
  linkLabel: 60,
  linkDescription: 200,
  linkUrl: 500,
  fullName: 80,
  email: 254,
  passwordMin: 8,
  teamMax: 10, // members + pending invites
} as const;

export function isValidEmail(input: string): boolean {
  const value = input.trim();
  return value.length > 0 && value.length <= LIMITS.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

const SCHEME_RE = /^([a-zA-Z][a-zA-Z\d+.-]*):/;
// "example.com:8080/page" looks like it has a scheme ("example.com:") but is really host:port.
const HOST_PORT_RE = /^\d{1,5}(?:[/?#]|$)/;
const PHONE_RE = /^\+?\d{5,15}$/;

// A usable web address: http(s), a real-looking host name (has a dot), and no user:password@ part.
function isUsableWebUrl(url: URL): boolean {
  return (
    (url.protocol === "http:" || url.protocol === "https:") &&
    url.hostname.includes(".") &&
    !url.username &&
    !url.password
  );
}

function parseWebUrl(candidate: string): string | null {
  if (/\s/.test(candidate)) return null;
  try {
    const url = new URL(candidate);
    return isUsableWebUrl(url) ? url.toString() : null;
  } catch {
    return null;
  }
}

function normalizeMailto(rest: string): string | null {
  if (/\s/.test(rest)) return null;
  try {
    const url = new URL(`mailto:${rest}`);
    return isValidEmail(url.pathname) ? url.toString() : null;
  } catch {
    return null;
  }
}

function normalizeTel(rest: string): string | null {
  const number = rest.replace(/[\s().-]/g, "");
  return PHONE_RE.test(number) ? `tel:${number}` : null;
}

// Trims the input and returns a clean link, or null if it isn't acceptable. Accepts:
//  - http:// and https:// addresses,
//  - addresses with no scheme, like "instagram.com/myshop" (https:// is added),
//  - mailto:name@example.com and tel:+2348012345678 (spaces/dashes in a phone number are removed).
// Everything else (javascript:, data:, ftp:, ...) gives null.
export function normalizeUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const schemeMatch = SCHEME_RE.exec(trimmed);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    const rest = trimmed.slice(schemeMatch[0].length);
    if (scheme === "mailto") return normalizeMailto(rest);
    if (scheme === "tel") return normalizeTel(rest);
    if (scheme === "http" || scheme === "https") {
      return rest.startsWith("//") ? parseWebUrl(trimmed) : null;
    }
    // Any other scheme is refused - unless it is really "host:port".
    if (!HOST_PORT_RE.test(rest)) return null;
  }

  if (trimmed.startsWith("/")) return null; // "//example.com" and plain paths
  return parseWebUrl(`https://${trimmed}`);
}

// Like normalizeUrl, but never adds a scheme - the input must already be a
// complete, valid http(s)/mailto/tel URL, or this returns null. Meant for
// rendering an href we already normalized and stored, not for parsing raw
// user input. Accepts the same kinds of link as normalizeUrl.
export function safeHref(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  try {
    const url = new URL(trimmed);
    if (url.protocol === "http:" || url.protocol === "https:") {
      return !url.username && !url.password && url.hostname ? url.toString() : null;
    }
    if (url.protocol === "mailto:") {
      return isValidEmail(url.pathname) ? url.toString() : null;
    }
    if (url.protocol === "tel:") {
      return PHONE_RE.test(url.pathname) ? url.toString() : null;
    }
    return null;
  } catch {
    return null;
  }
}

// Widget colours are stored as #RRGGBB (the widget appends alpha digits to it, so a 3-digit
// shorthand would break).
export function isHexColor(input: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(input.trim());
}

export type PriceCheck =
  | { ok: true; value: number | null } // value is null when the input is blank
  | { ok: false; reason: "invalid" | "decimals" | "too_high" };

// Checks a price typed into a form. Blank (or only spaces) is fine and gives value null.
// Plain digits with an optional decimal part only: no signs, no commas, no 1e3 or 0x10 forms.
export function checkPrice(input: string): PriceCheck {
  const trimmed = input.trim();
  if (trimmed === "") return { ok: true, value: null };
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return { ok: false, reason: "invalid" };

  const decimals = trimmed.split(".")[1] ?? "";
  if (decimals.length > 2) return { ok: false, reason: "decimals" };

  const value = Number(trimmed);
  if (!Number.isFinite(value) || value > LIMITS.priceMax) return { ok: false, reason: "too_high" };
  return { ok: true, value };
}

// Parses a price string into a number from 0 to 100,000,000,000 (max 2 decimals), or null if the
// input is blank or not a valid price. Use checkPrice when you need to tell those apart.
export function parsePrice(input: string): number | null {
  const result = checkPrice(input);
  return result.ok ? result.value : null;
}

// Nigerian bank account numbers (NUBAN) are exactly 10 digits. Spaces and dashes are ignored.
// Returns the digits only, or null.
export function normalizeAccountNumber(input: string): string | null {
  const digits = input.replace(/[\s-]/g, "");
  return /^\d{10}$/.test(digits) ? digits : null;
}

export type PaymentLinkKind = "paystack_link" | "flutterwave_link";

const PAYMENT_LINK_DOMAINS: Record<PaymentLinkKind, string[]> = {
  paystack_link: ["paystack.com", "paystack.shop"],
  flutterwave_link: ["flutterwave.com", "flutw.co"],
};

export type PaymentLinkCheck =
  | { ok: true; url: string }
  | { ok: false; reason: "invalid" | "not_https" | "wrong_host" | "too_long" };

// A payment link must be https and on the provider's own domain (the domain itself or a
// sub-domain of it - "evilpaystack.com" does not count).
export function checkPaymentLink(kind: PaymentLinkKind, input: string): PaymentLinkCheck {
  const normalized = normalizeUrl(input);
  if (!normalized) return { ok: false, reason: "invalid" };

  let url: URL;
  try {
    url = new URL(normalized);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (url.protocol === "http:") return { ok: false, reason: "not_https" };
  if (url.protocol !== "https:") return { ok: false, reason: "invalid" };

  const host = url.hostname.toLowerCase();
  const allowed = PAYMENT_LINK_DOMAINS[kind].some((domain) => host === domain || host.endsWith(`.${domain}`));
  if (!allowed) return { ok: false, reason: "wrong_host" };

  if (normalized.length > LIMITS.linkUrl) return { ok: false, reason: "too_long" };
  return { ok: true, url: normalized };
}
