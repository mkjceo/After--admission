# Slice report — lib/*, middleware.ts, package.json, next.config.mjs, .env.example, README.md, auth pages, supabase/*

Only changed/new files are included in this zip. `middleware.ts` is **unchanged** (no task
required a change there) and is not included.

## CHANGELOG

- **T1** — `lib/types.ts`: added the full shared type set (`Business` gains `avatar_url`,
  `widget_wallpaper_url`, `widget_theme_color`, `location`, `first_order_celebrated_at`; new
  `KnowledgeGap`, `Order`/`OrderStatus`, `PaymentMethod`/`PaymentMethodType`, `BusinessLink`,
  `BusinessMember`/`MemberRole`/`MemberStatus`; `KnowledgeItem` gains `image_url`; `CustomerMessage`
  gains `image_url`; added `ActionResult`). `lib/plans.ts`: added `getPlan()`.
- **T2** — `lib/get-user-business.ts`: wrapped in React `cache()`; replaced `.maybeSingle()` with
  `.order("created_at").limit(1)` so multiple active memberships no longer error the page; return
  shape unchanged.
- **S3** — `lib/actions.ts`: `signUp`/`signIn` trim + lowercase email. `claimPendingInvites` (now in
  `lib/invites.ts`) claims *all* pending rows for the email via `.in("id", …)` instead of
  `.maybeSingle()`, and only runs when `email_confirmed_at` is set. `signUp` redirects to new
  `app/signup/check-email` when Supabase returns no session. New `app/auth/callback/route.ts`
  exchanges the code, claims invites, and redirects to a same-site-validated `next` (defaulting to
  `/dashboard`).
- **S3+** — New `/forgot-password` (`requestPasswordReset` — always the same confirmation message)
  and `/reset-password` (`updatePassword`) pages/actions; "Forgot password?" link added to `/login`.
- **S4** — New `lib/authz.ts` with `requireMember(businessId, { ownerOnly })`, used in every
  mutation in `lib/actions.ts`. Every id-based update/delete now looks up the row's `business_id`
  first, then chains `.eq("business_id", …)`. Owner-only enforced for payment methods,
  `updateBusinessCustomization`, links, `inviteTeamMember`, `removeTeamMember`. Staff allowed for
  knowledge, gaps, `sendOwnerReply`, `updateOrderStatus`. `sendOwnerReply` now verifies the
  conversation belongs to the business and enforces trim/1–2000 chars. `removeTeamMember` loads the
  row first, refuses owner rows and self-removal, and deletes the member's `push_subscriptions` by
  `user_id` after removal. `inviteTeamMember` validates/normalizes the email, rejects duplicate
  invites and self-invites, uses `getPlan()`.
- **S5** — New `lib/validation.ts` (`normalizeUrl`, `safeHref`, `isHexColor`, `parsePrice`). Applied
  throughout `lib/actions.ts`: `addBusinessLink` (URL + length limits), `addPaymentMethod` (URL for
  links; trimmed/length-capped bank fields; digits/spaces-only account number),
  `updateBusinessCustomization` (hex color with `#14213D` fallback; length-capped
  location/working hours; wallpaper wipe bug fixed — `widget_wallpaper_url` is never touched in the
  update payload when the plan lacks `wallpaperEnabled`; avatar/wallpaper URLs restricted to the
  Supabase Storage public prefix), `addKnowledgeItem` (type enum, `parsePrice`, length limits,
  restricted `image_url`).
- **S6** — `package.json`: bumped `next` and `eslint-config-next` to `14.2.30` (latest 14.2.x patch
  I could confirm — please run `npm outdated` before committing in case a newer patch shipped
  since); added `eslint` + `eslint-config-next` devDependencies; new `.eslintrc.json`
  (`next/core-web-vitals`).
- **S10** — `/login` and `/signup` now render fixed messages from a `Record<code, message>` keyed
  by a short `?error=` code (`invalid_credentials`, `email_taken`, `weak_password`,
  `email_not_confirmed`, `rate_limited`, `auth_error`); the raw query string is never rendered.
- **next.config.mjs** — added `headers()`: `X-Content-Type-Options: nosniff` and
  `Referrer-Policy: strict-origin-when-cross-origin` on all routes; `X-Frame-Options: DENY` on
  `/dashboard/:path*`, `/login`, `/signup`, `/onboarding/:path*`. `/widget/*` deliberately excluded.
- **T5** — `README.md` corrected: team accounts are live, plan billing via Paystack vs. informational
  customer payments clarified, weekly recap documented, schema/edge functions clarified as
  Supabase-side; added "Security notes / Auth settings" section.
- **Migration** — `supabase/migrations/001_push_subscriptions_user_id.sql`: adds nullable
  `push_subscriptions.user_id` (FK to `auth.users`, cascade delete) + index.
- Adjacent fixes: `updateOrderStatus` now validates `status` against the known enum before writing;
  `addKnowledgeItem`/`inviteTeamMember` reject malformed input that the original code passed
  straight to Supabase.

## Couldn't verify

- **No `npm install` / `tsc` / `npm run build`** — this container has no network access
  (`npm install` fails with `403 Forbidden` reaching `registry.npmjs.org`), so I could not install
  dependencies or run `npx tsc --noEmit` / `npm run build` against the real `next`, `react`, and
  `@supabase/*` type definitions.
- As a partial substitute, I ran each new/changed `.ts`/`.tsx` file through the TypeScript compiler
  in isolation (`tsc --noResolve --strict`, ignoring only "cannot find module" / "implicitly any"
  noise from unresolved imports and missing `JSX.IntrinsicElements`) to catch syntax errors and
  local type mistakes. All files passed with no other diagnostics, but this **cannot catch**:
  cross-file type mismatches against the real Supabase/Next types, incorrect Supabase client method
  signatures (e.g. `exchangeCodeForSession`, `resetPasswordForEmail`, `updateUser` argument shapes
  for your installed `@supabase/ssr`/`@supabase/supabase-js` versions), or Next 14.2.30-specific
  type changes.
- **Confirmed `next@14.2.30`/`eslint-config-next@14.2.30` exist via web search** (a recent
  dependency-bump PR referencing them), but couldn't verify against the npm registry directly (no
  network) — please double check `npm view next versions` before merging.
- Did not verify Supabase Auth error message strings (`error.message`) against your actual
  project/GoTrue version for the `authErrorCode()` mapping in `lib/actions.ts` — the substring
  matches (`"invalid login credentials"`, `"already registered"`, etc.) are based on common
  Supabase Auth wording as of my training data; worth a quick manual test against your project once
  deployed.
- Could not run the app to confirm the email-confirmation and password-reset flows end-to-end
  (needs live Supabase project + email delivery).

## Requests to other accounts

1. **`app/dashboard/settings/notifications-toggle.tsx`** (push subscription upsert) — please add the
   current user's id to the insert payload, e.g.:
   ```ts
   const { data: { user } } = await supabase.auth.getUser();
   await supabase.from("push_subscriptions").upsert(
     { business_id: businessId, user_id: user?.id, endpoint: ..., p256dh: ..., auth: ... },
     { onConflict: "business_id,endpoint" }
   );
   ```
   Without this, `removeTeamMember`'s cleanup (`delete from push_subscriptions where user_id = …`)
   has nothing to match, and a removed staff member's device keeps getting that business's push
   notifications until they separately unsubscribe.
2. **Client components calling the newly-`ActionResult`-returning actions** —
   `toggleKnowledgeItem`, `deleteKnowledgeItem`, `resolveKnowledgeGap`, `sendOwnerReply`,
   `deletePaymentMethod`, `togglePaymentMethod`, `updateOrderStatus`, `addBusinessLink`,
   `deleteBusinessLink`, `removeTeamMember` now return `Promise<ActionResult>` instead of throwing.
   Current call sites (`knowledge-list.tsx`, `knowledge-gaps-list.tsx`, `payment-method-list.tsx`,
   `orders-list.tsx`, `links-manager.tsx`, `conversation-detail.tsx`, `team/page.tsx`) all ignore
   the return value inside `startTransition`, so nothing breaks — but failures (e.g. a stale/
   unauthorized id) now fail **silently** instead of throwing. Recommend checking `result.ok` and
   surfacing `result.error` (e.g. a toast or inline message) in those components.
3. **Type reuse** — `payment-method-list.tsx`, `orders-list.tsx`, and `links-manager.tsx` currently
   define their own local `PaymentMethod`/`Order`/`Link` types. These now exist in `lib/types.ts` as
   `PaymentMethod`, `Order`, `BusinessLink` — worth switching to the shared ones to avoid drift (not
   required, additive/compatible either way).
4. **`app/dashboard/team/page.tsx`** — now that `removeTeamMember` refuses to remove owner rows or
   the caller's own row (returning an error instead of throwing), you may want to hide the "Remove"
   button for those rows client-side too (it's already conditioned on `m.role !== "owner"`, but not
   on "is this me").
5. **Known, accepted gap** — with Supabase's "Confirm email" setting OFF, `signUp`/`signIn` claim
   pending team invites immediately, before anyone has proven ownership of that email address
   (since there's no confirmation step at all). This mirrors the original code's behavior and is
   called out in a code comment in `lib/actions.ts`; closing it fully would require either forcing
   "Confirm email" ON or a separate email-verification step for invited staff.

## RLS review needed (table / operation / why)

- **`push_subscriptions` — DELETE** — `removeTeamMember` now runs
  `delete from push_subscriptions where user_id = <removed member>` using the *owner's*
  authenticated client, not the removed member's. If existing RLS only allows a user to delete
  their own push_subscriptions rows (`auth.uid() = user_id`), this delete will silently affect 0
  rows under RLS. Needs a policy allowing DELETE when the caller is the **owner** of the business
  the target row's `business_id` belongs to (via a `business_members` join), in addition to any
  existing self-delete policy.
- **`business_members` — UPDATE** — `claimPendingInvites` now does
  `.update(...).in("id", [...])` over potentially multiple pending rows for one email, whereas the
  original always touched at most one (`.maybeSingle()`). If the existing RLS policy for this
  update was written/tested assuming a single-row match, please confirm it's a genuinely per-row
  predicate (e.g. `invited_email = auth.email()` evaluated per row) rather than something that
  assumes cardinality of 1.
- **`business_members` — SELECT (join through `businesses(*)`)** — `getUserBusiness()`'s query
  (`select("role, businesses(*)")`) is unchanged in shape but now runs inside `cache()`; no RLS
  change should be needed, but worth confirming staff members' SELECT policy on `businesses` still
  returns the full row (avatar/wallpaper/theme/location fields are now relied on by `Business`
  type consumers like `/widget/[slug]` and the settings page).
- **`knowledge_gaps` — UPDATE** — `resolveKnowledgeGap` is staff-allowed per the contract; please
  confirm the RLS UPDATE policy on `knowledge_gaps` permits staff (not just the owner) to set
  `resolved = true`, matching the in-app `requireMember(businessId)` check (no `ownerOnly`).
- **`orders` — UPDATE** — same as above for `updateOrderStatus` (staff-allowed in-app; confirm RLS
  matches).
- No new tables/columns are needed beyond the one migration delivered; all other mutations chain
  `.eq("business_id", …)` against the caller's own resolved business, which should already be
  within scope of the existing "every table scoped to its owning business" RLS per the README.
