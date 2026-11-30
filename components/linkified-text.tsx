import type { ReactNode } from "react";
import { safeHref } from "@/lib/validation";

// http(s) URLs only. Stops at whitespace and at characters that can't sit inside a bare URL.
const URL_SOURCE = "https?:\\/\\/[^\\s<>\"']+";

// Punctuation that usually belongs to the sentence around a link, not to the link itself.
const SENTENCE_PUNCTUATION = ".,;:!?*";
const CLOSERS: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

function count(haystack: string, needle: string) {
  return haystack.split(needle).length - 1;
}

// "(see https://x.com/a)." -> link is "https://x.com/a", trailing ")." stays plain text.
// A closing bracket is kept when the URL itself contains the matching opener,
// e.g. https://en.wikipedia.org/wiki/Lagos_(disambiguation).
function trimTrailing(raw: string) {
  let end = raw.length;
  while (end > 0) {
    const ch = raw[end - 1];
    if (SENTENCE_PUNCTUATION.includes(ch)) {
      end--;
      continue;
    }
    const opener = CLOSERS[ch];
    if (opener) {
      const body = raw.slice(0, end);
      if (count(body, ch) > count(body, opener)) {
        end--;
        continue;
      }
    }
    break;
  }
  return raw.slice(0, end);
}

export default function LinkifiedText({ text, className }: { text: string; className?: string }) {
  const source = typeof text === "string" ? text : "";
  const parts: ReactNode[] = [];
  let last = 0;

  // exec loop with a fresh RegExp (no shared lastIndex, no String.matchAll on old phones)
  const pattern = new RegExp(URL_SOURCE, "gi");
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source)) !== null) {
    const url = trimTrailing(match[0]);
    const href = safeHref(url);
    if (!href) continue; // not a usable link: leave it as plain text

    if (match.index > last) parts.push(source.slice(last, match.index));
    parts.push(
      <a
        key={parts.length}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-2 [overflow-wrap:anywhere]"
      >
        {url}
      </a>
    );
    last = match.index + url.length;
  }
  if (last < source.length) parts.push(source.slice(last));

  return <span className={`whitespace-pre-wrap break-words${className ? ` ${className}` : ""}`}>{parts}</span>;
}
