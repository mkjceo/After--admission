# SAMA

A multi-business AI assistant platform: each business adds its products, prices and FAQs and gets
its own customer-facing AI chat (Pidgin or English), an owner inbox, orders, team accounts and billing.

- **App:** Next.js 14 (App Router) + TypeScript + Tailwind, deployed on Vercel.
- **Backend:** Supabase (Postgres + Auth + Storage + Realtime + Edge Functions).
  The whole database is defined in `supabase/migrations/`. Edge functions live in `supabase/functions/`.
- **AI:** Groq, called only from the `chat` edge function.
- **Billing:** Paystack (subscription plans in `lib/plans.ts`).

## Setup
1. `cp .env.example .env.local` and fill the two public Supabase values.
2. `npm install` then `npm run dev`.
3. Secrets (Groq, Paystack, VAPID) are set on Supabase only - see the bottom of `.env.example`.

## Rules for contributors (humans and AI assistants)
- Never put a secret in the repo, in `.env.example`, or in Vercel's `NEXT_PUBLIC_*` variables.
- Every database change is a new numbered file in `supabase/migrations/`.
- Old review notes from the previous codebase are archived in `docs/history/`.
