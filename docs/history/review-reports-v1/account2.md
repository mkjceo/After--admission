# Widget slice report (Account 2)

Files are in this zip at their repo paths. Unzip over the repo root. Local stubs of Account 1's `lib/validation.ts` and `getPlan` were used for testing and are NOT included.

## CHANGELOG
- W1: `uid()` (randomUUID -> getRandomValues -> Math.random/Date.now, always UUID-v4-shaped) for tempId/customer_ref/local ids. localStorage get/set/remove wrapped in try/catch with in-memory mirror. Everything throwing in send() is inside try; isSendingRef resets in finally.
- W2: single `mergeMessages(prev, incoming)` used by history load, poll and send response: dedupes by id, swaps temp bubble for server id (by `replaces`, else same sender+text), inserts new messages before trailing pending bubbles. Poll skips while sending, pauses when hidden (immediate poll on visible), backs off 3s -> 4.5 -> 6.8 -> 10 -> 15s, resets to 3s on send or new message.
- W3: input never disabled (ref guard), refocus at send start and in finally, enterKeyHint="send", autoComplete="off", maxLength=1000, Send button mousedown preventDefault keeps keyboard.
- W4: all bubbles render through LinkifiedText.
- W5: full-bleed on phones (h-screen h-[100dvh]), card from sm: (h-[min(600px,calc(100dvh-4rem))]); .field-input text-base sm:text-sm; composer wrapper has pb-[env(safe-area-inset-bottom)]. Adjacent: viewportFit "cover" (needed for env() safe areas), body side safe-area padding, min-w-0 on input, overscroll-contain, scroll on image load.
- W6: `manifest` removed from root layout; icons (svg, 192 png, apple 180) added; generateMetadata (title = business name, robots noindex/nofollow, my choice); business query deduped with React cache(); uses getPlan(). PNGs generated from icon.svg with sharp; manifest.json updated.
- W7: on initial history load, non-ok / {error} / empty messages clears stored id + ref (only if a send hasn't moved to a newer id). customer_ref sent on every history request. Deviation: 408/425/429/502/503/504 and network errors are treated as transient, not "gone". The poll clears the id only on an explicit `conversation_not_found` (see Addendum).
- W8: error.tsx / global-error.tsx log once per error, `[digest:...]` appended, try/catch around logging, "Go home" link, no "dashboard" wording; global-error also logs path.
- S5: profile panel renders only safeHref-passing links using its value as href; no target=_blank for mailto:/tel:.
- T4: /privacy and /terms draft pages (banner "Draft template, have a lawyer review before relying on it"), widget AI/storage notice under greeting linking to /privacy (new tab), landing footer links.
- A11y: role="log" aria-live="polite", header button aria-label="View business profile", composer input aria-label.
- Adjacent: unique list keys always; missing conversation_id no longer stored as "undefined"; empty-content messages don't render a gap; landing hero buttons wrap.

## Poll/send race test
Real chat-widget.tsx bundled with esbuild (React 19, not 18.3), driven in headless Chromium via Playwright with a mocked chat endpoint. 34/34 checks passed, plus 13/13 for the addendum (below).
- Race: stored conversation, slow history (2.5s). Poll in flight when Enter is pressed (~3.2s). Mock server persists both messages on receipt but delays the send response 3s, so the poll response containing them lands first. Result: one bubble each, no duplicate-key warnings, no new poll started during the send, input enabled and focused.
- Variant: poll returns the customer message with different text before the send response; temp bubble removed via `replaces`, no duplicate.
- Also: backoff gaps 3/4.5/6.8/10.1/15s then reset to 3s; no polls while hidden, one within 700ms of visible; blocked localStorage + no randomUUID still works; gone conversation (404, {error}, empty) cleared and next send has conversation_id null; 503 does not clear; failed send shows notice and next send works; profile panel drops javascript: link.

## Assumptions about server responses
- History: `{ messages: [{ id, sender, content, image_url? }] }`, chronological, full history each call.
- Send: `{ conversation_id, customer_message_id, ai_message_id, reply, image_url? }`; empty reply with no image = AI stayed quiet (nothing shown, no error).
- Message ids may be string or number; customer_ref may be a uuid column.

## Couldn't verify
- npm install / tsc / next build not run (no registry access). tsc 6.0.3 with hand-written stubs for react/next/supabase types showed only stub artifacts. Unconfirmed against real Next 14.2.15 types: `viewportFit`, `cache` from react.
- Tailwind not compiled: mobile layout not visually checked; h-screen/h-[100dvh] ordering and min(600px,calc(100dvh-4rem)) assumed to compile.
- No real iOS/Android device check (keyboard persistence, safe-area). next lint not run.

## Requests to other accounts
- Backend: verify customer_ref against the conversation on history and send; return 404 for unknown conversations; consider `after`/`since` on history so polls return only new messages; return both message ids consistently.
- Account 3: add `manifest: "/manifest.json"` to dashboard layout metadata (removed from root). LinkifiedText is an inline span; pass className="block" if needed.
- public/sw.js (unowned): change icon/badge from /icon.svg to /icon-192.png (Android notifications don't render SVG).
- Global side effect: .field-input is now 16px on phones on every page including the dashboard.
- Nice to have: Open Graph tags on the widget page for WhatsApp previews.

## ADDENDUM (coordinator, live-backend changes) - all applied
1. `app/widget/[slug]/page.tsx` now reads `public_business_profiles` with exactly the listed columns (still cached once per request for metadata + page); links still come from `business_links`. The widget no longer touches `businesses`.
2. `chat-widget.tsx` error handling:
   - `customer_ref` is sent with every send and history request (all requests with a conversation_id carry it).
   - 404 `{error:"conversation_not_found"}`: on send, the stored id is cleared and the same message is silently re-sent once with `conversation_id: null` (so the customer's message isn't lost), no error shown. On history load and on poll, the id is cleared and polling stops until the next send starts a fresh conversation.
   - 429 `rate_limited`: shows "You're sending messages quickly. Please wait a few minutes and try again."; the unsent bubble is removed and the typed text is put back in the input (only if the input is still empty). Repeated 429s don't stack the notice.
   - 400 `message_too_long`: same handling with "That message is too long. Please shorten it and try again."
   - Any other non-OK response: generic "Sorry, something went wrong. Please try again." (the response body is never displayed).
   - Original W7 rules for the initial history load are unchanged (non-ok / {error} / empty = gone, minus transient statuses). A poll only clears on the explicit `conversation_not_found`; a poll 500 does not clear.
3. Image messages: no client change needed; `image_url` still renders as before.
Addendum tests (Playwright, mocked endpoint): send 404 retry with null id and no error shown; 429 line + text kept + no orphan bubble + no stacking; 400 line + text kept; 500 generic with no code leaked; poll 500 keeps id; poll 404 conversation_not_found clears the id and polling stops; every history request carries customer_ref + conversation_id. Full earlier regression (34 checks) re-run and still passing. Not verified against the real hardened function (only mocks), and the same build/typecheck caveats as above apply.
