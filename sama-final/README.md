# SAMA

A multi-business AI assistant platform: each business adds its products, prices and FAQs and gets
its own customer-facing AI chat (Pidgin or English), an owner inbox, orders, team accounts and billing.

- **App:** Next.js 14 (App Router) + TypeScript + Tailwind, deployed on Vercel.
- **Backend:** Supabase (Postgres + Auth + Storage + Realtime + Edge Functions).
  The whole database is defined in `supabase/migrations/`. Edge functions live in `supabase/functions/`.
- **AI:** Groq, called only from the `chat` edge function.
- **Billing:** Paystack (subscription plans in `lib/plans.ts`).

## Setup
1. `cp .env.example .env.local` and fill the two public Supabase values. `NEXT_PUBLIC_SITE_URL` is optional
   (see the comments in `.env.example`); leave it empty and the site uses the address it is opened on.
2. `npm install` then `npm run dev`.
3. Secrets (Groq, Paystack, VAPID) are set on Supabase only - see the bottom of `.env.example`.

## Rules for contributors (humans and AI assistants)
- Never put a secret in the repo, in `.env.example`, or in Vercel's `NEXT_PUBLIC_*` variables.
- Every database change is a new numbered file in `supabase/migrations/`.
- Messages after a form submit travel as short codes only (`?error=price_invalid`, `?success=saved`).
  Add the text to `lib/messages.ts` and show it with `flashMessage()`; never print `searchParams` text,
  and never put a database error message in a URL (log it on the server instead).
- A person can belong to several businesses. Use `getUserBusiness()` (the business they are working in,
  remembered in the `sama_active_business` cookie), `getUserBusinesses()` (all of them) and
  `requireMember(businessId)` in server actions.
- Field length limits live in `LIMITS` in `lib/validation.ts` and must match the forms and the database.
  Too-long text is rejected with an error, never cut.
- Old review notes from the previous codebase are archived in `docs/history/`.
