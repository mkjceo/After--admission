# Phase 0-2 change log (SAMA)

Database (see supabase/migrations 001-007): all tables, RLS, grants, storage, functions
(`decrement_stock`, `increment_usage`, `check_rate_limit`, `get_order_public`, `claim_pending_invites`),
team cap trigger, `ai_paused` flag, conversation `updated_at` trigger.

Chat engine (supabase/functions/chat): newest-20 history, owner takeover pause, stock awareness, clean tags,
failed-AI handling, order hardening, 80%/100% plan limits, rate limits, push notifications.

Server logic (lib/*): multi-business switcher, conversation control actions, flash-message codes,
validation rules, safe reset links, logout push cleanup.

Dashboard (app/dashboard, components): Hand back to AI / Mark resolved, flash messages, form limits,
pagination, delete confirmations, nav accessibility, usage banners, business switcher.

Still open: Paystack checkout + webhook (Phase 4), real Privacy/Terms text, package-lock.json,
first real build/lint on Vercel, deployment secrets (Phase 5).
