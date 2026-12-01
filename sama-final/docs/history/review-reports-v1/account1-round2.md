# Round 2 — changes from coordinator review

Only the files touched this round are included. Everything else from the previous delivery is
unchanged.

## Changed / new files

- `lib/invites.ts` (changed)
- `lib/actions.ts` (changed)
- `lib/types.ts` (changed)
- `lib/get-user-business.ts` (changed)
- `package.json` (changed)
- `app/login/page.tsx` (changed)
- `app/reset-password/page.tsx` (changed)
- `app/auth/callback/route.ts` (changed)
- `app/auth/confirm/route.ts` (**new**)

## Changelog

1. **`lib/invites.ts`** — `claimPendingInvites` now calls `supabase.rpc("claim_pending_invites")`
   instead of doing the client-side `SELECT` + `UPDATE`. Kept the export name and the
   `(supabase, email, userId)` signature so `signIn`, `signUp`, and both auth routes don't need to
   change — the RPC ignores those two args and checks the caller's own confirmed email itself.
   Returns the claimed count (as a number, defaulting to 0 on error) in case it's useful later;
   current callers still just `await` it. Logs (doesn't throw) on RPC error.
2. **`lib/actions.ts` — `removeTeamMember`** — the `push_subscriptions` delete now also chains
   `.eq("business_id", auth.business.id)` alongside `.eq("user_id", member.user_id)`.
3. **`lib/actions.ts`** — URL-encoded the four `?success=` redirects that weren't:
   `addKnowledgeItem` ("Added to your AI's knowledge"), `addPaymentMethod` ("Payment method
   added"), `updateBusinessCustomization` ("Saved"), `inviteTeamMember` ("Invited. They'll get
   access as soon as they sign up.").
4. **`lib/actions.ts` `updatePassword`** + **`app/reset-password/page.tsx`** — `updatePassword` now
   redirects with short codes (`weak_password`, `mismatch`, `update_failed`) instead of raw
   messages; the reset-password page maps `weak_password` / `mismatch` / `update_failed` /
   `link_expired` to fixed copy via a `Record<string, string>`, the same pattern as login/signup.
   `link_expired` is included in the page's map for completeness (see auth/callback and
   auth/confirm below) even though `updatePassword` itself never produces it.
5. **`lib/actions.ts` `requestPasswordReset`** — `redirectTo` is now built from
   `process.env.NEXT_PUBLIC_SITE_URL`, falling back to `getSiteUrl()` only if that env var is unset.
6. **Auth link handling**:
   - **`app/auth/callback/route.ts`** — if `exchangeCodeForSession` returns an error, redirects to
     `/login?error=link_expired` instead of continuing on to `next`. `app/login/page.tsx` gained
     the matching `link_expired` message.
   - **`app/auth/confirm/route.ts`** (new) — `GET` handler for Supabase's `token_hash`-based email
     links: reads `token_hash`, `type`, `next`; calls
     `supabase.auth.verifyOtp({ token_hash, type })`; on success, claims invites via
     `claimPendingInvites` (through the new RPC) when the resulting user's email is confirmed, then
     redirects to the same-site-validated `next` (default `/dashboard`); on any failure (missing/
     invalid `token_hash`, unrecognized `type`, or a `verifyOtp` error) redirects to
     `/login?error=link_expired`. `type` is validated against a local literal union
     (`"signup" | "recovery" | "invite" | "email_change" | "email"`) rather than an imported
     Supabase type — see "Couldn't verify" below for why.
   - **Supabase email template links to paste** (Authentication → Email Templates):
     - **Confirm signup**: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=signup`
     - **Reset password**: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password`
7. **`lib/types.ts`** — added `Order.conversation_id: string | null`; added `updated_at: string` to
   `Order`, `PaymentMethod`, and `KnowledgeGap`; added `Business.payment_failed_at: string | null`.
8. **`lib/get-user-business.ts`** — replaced `businesses(*)` with a new exported
   `BUSINESS_COLUMNS` string constant listing exactly the 20 allowed columns (the full `Business`
   type minus the Paystack token columns), and selects `role, businesses(${BUSINESS_COLUMNS})`.
9. **`package.json`** — bumped `next` and `eslint-config-next` to `14.2.35` (see "Couldn't verify").

## Couldn't verify

- **Still no network access** in this environment (`npm install` returns `403 Forbidden` against
  `registry.npmjs.org`), so I still can't run `npm install`, `npx tsc --noEmit`, or `npm run build`
  against your real dependency versions. As before, I ran every changed/new `.ts`/`.tsx` file
  through `tsc --noResolve --strict` in isolation (ignoring only unresolved-import/JSX-intrinsic
  noise) — all pass with no other diagnostics, but this can't catch cross-file or third-party type
  mismatches.
- **`next`/`eslint-config-next` version `14.2.35`** — I found multiple independent web references
  (dependency-bump PRs, and OSV/Chainguard advisory records dated within the last few weeks) all
  pointing at `14.2.35` as the current version in active use, with no newer `14.2.x` patch turning
  up in search. I could not confirm this directly against the npm registry (no network) — please
  run `npm view next versions --json | tail` (or check npmjs.com) before merging in case something
  newer has shipped since.
- **`supabase.auth.verifyOtp` type shape** — I couldn't confirm against your installed
  `@supabase/supabase-js` version whether it exports a type named `EmailOtpType` (or something
  else), so `app/auth/confirm/route.ts` defines its own local `EmailOtpType` union instead of
  importing one, to avoid a build break on an unconfirmed export name. Functionally this should be
  fine (`verifyOtp({ token_hash, type })` is the documented token_hash-based call shape as of my
  training data), but worth a quick look once you can install and type-check for real.
- **`public.claim_pending_invites()` return value** — I'm assuming it returns a plain integer (per
  your description: "returns the number of invites claimed"), so `claimPendingInvites()` treats
  `data` as `number | other` and defaults to `0` if it isn't. If your RPC actually returns something
  wrapped (e.g. a single-row/single-column result set), this cast will just produce `0` rather than
  the real count — harmless today since no caller uses the count yet, but flagging it in case that
  changes.
- Did not verify the `/auth/confirm` flow or the `link_expired` redirects end-to-end — needs your
  live Supabase project (with `claim_pending_invites()` and the updated email templates in place)
  to test for real.
- Have not seen the `push_subscriptions` table's RLS since the last report's flagged review item
  (DELETE by the business owner targeting another user's row) — the `.eq("business_id", …)` filter
  added this round doesn't change that concern, it's still worth confirming the DELETE policy
  permits an owner to remove a staff member's subscription rows.
