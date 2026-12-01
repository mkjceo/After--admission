import { headers } from "next/headers";

// The env var is only trusted if it is a real address: https, or http://localhost for local
// work, and not the "your-domain" placeholder. Returns its origin (no path, no trailing slash).
function validEnvSiteUrl(): string | null {
  const raw = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim();
  if (!raw || raw.toLowerCase().includes("your-domain")) return null;
  try {
    const url = new URL(raw);
    const isHttps = url.protocol === "https:";
    const isLocalhost = url.protocol === "http:" && url.hostname === "localhost";
    return isHttps || isLocalhost ? url.origin : null;
  } catch {
    return null;
  }
}

// Only the first value of a forwarded header (proxies can append a list).
function firstValue(value: string | null): string | null {
  const first = value?.split(",")[0]?.trim();
  return first ? first : null;
}

// Works out this site's public address (used for password-reset links and the widget link):
//  1. NEXT_PUBLIC_SITE_URL, if it is a valid address (see validEnvSiteUrl) - so a canonical
//     domain can be forced; otherwise
//  2. the address of the incoming request (x-forwarded-host / x-forwarded-proto, else host), so a
//     missing or placeholder setting is never a stale address on localhost, a Vercel preview,
//     production or a future custom domain.
export function getSiteUrl() {
  const fromEnv = validEnvSiteUrl();
  if (fromEnv) return fromEnv;

  const headersList = headers();
  const host = firstValue(headersList.get("x-forwarded-host")) ?? firstValue(headersList.get("host"));
  // A host header is attacker-controllable: only accept something that looks like a host name.
  if (host && /^[a-z0-9.-]+(:\d{1,5})?$/i.test(host)) {
    const forwardedProto = firstValue(headersList.get("x-forwarded-proto"))?.toLowerCase();
    const protocol =
      forwardedProto === "http" || forwardedProto === "https"
        ? forwardedProto
        : host.startsWith("localhost")
          ? "http"
          : "https";
    return `${protocol}://${host}`;
  }
  return "http://localhost:3000";
}
