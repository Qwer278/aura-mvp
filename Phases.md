# Phases — Sequential Build Plan

> Agile Project Manager · Strict ordering — **no phase may depend on a feature from a future phase.** Each phase is independently verifiable. Status reflects the current codebase (see [Memory.md](./Memory.md) for the handoff).
> ✅ = implemented & verified · ◻ = pending

---

## Phase 1 — Foundation & Data Layer

**Goal:** a compiling Next.js shell with the full data layer present so every later phase has somewhere to write.

- ✅ Scaffold Next.js 14 App Router + TypeScript (`strict: true`) + Tailwind 3.
- ✅ Add local fonts (`app/fonts/GeistVF.woff`, `GeistMonoVF.woff`) + `app/layout.tsx` metadata/viewport.
- ✅ Create folder skeleton: `app/`, `components/`, `lib/`, `lib/supabase/`, `scripts/`.
- ✅ Build Supabase clients: `lib/supabase.ts` (anon + service-role singletons, `DEMO_USER_ID`), `lib/supabase/browser.ts`, `lib/supabase/server.ts`.
- ✅ Write `schema.sql`: `profiles`, `companions`, `messages`, `memories`, `diamond_transactions`; RLS policies; `handle_new_user` + `set_updated_at` triggers; pgvector `memories.embedding vector(768)` + HNSW index; `search_memories` RPC.
- ✅ `.env.local.example` (Supabase URL/keys, Gemini keys, `AI_MODEL`, demo user id).

**Done when:** `npx tsc --noEmit` exits 0; schema applies cleanly in Supabase SQL editor.

---

## Phase 2 — Auth & App Shell

**Goal:** identity + routing so protected screens exist.

- ✅ `middleware.ts` — session refresh, cookie sync, redirect `/chat/*`+`/settings/*` → `/login?next=…`.
- ✅ `app/login/page.tsx` — sign in / sign up (Supabase email+password); new-session signup → `/onboarding`; email-confirm path → `/auth/callback`.
- ✅ `app/auth/callback/route.ts` — code exchange; default landing `/onboarding`.
- ✅ `app/page.tsx` — public landing "Start Your Journey" → `/login`; signed-in visitors → `/chat`.
- ✅ Protected gates in `app/chat/page.tsx`, `app/settings/page.tsx`, `app/settings/companion/page.tsx`.

**Done when:** unauth → `/login`; signup session → `/onboarding`; sign-in → chat; sign-out works.

---

## Phase 3 — Core Chat & Retention

**Goal:** the primary loop — send a message, get a streamed human-sounding reply, 2-day history.

- ✅ `app/api/chat/route.ts`:
  - resolve identity (session client w/ RLS, else demo fallback),
  - validate user text (`400`),
  - **persist user message BEFORE the LLM call** (`500` on write failure),
  - `streamText` (Gemini via `@ai-sdk/google`),
  - `onFinish` → persist assistant reply + `storeMemory` (guarded on API key presence).
- ✅ `components/Chat.tsx`:
  - `useChat` streaming, user→right `#0B93F6` / AI→left `#E9E9EB` bubbles, `space-y-3`,
  - history fetch filtered `created_at > NOW() - INTERVAL '2 days'` (hydration from Supabase only),
  - sticky amber retention banner "🔒 Messages disappear automatically after 2 days.",
  - typing indicator, error line, sign-out.

**Done when:** messages round-trip with correct alignment; reloading shows only ≤2-day history; user message survives an LLM failure.

---

## Phase 4 — Onboarding & Companion Configuration

**Goal:** users personalize Aura once; the name locks; the prompt engine stays hidden.

- ✅ `lib/companion.ts` — `PERSONALITY_TAGS` (8), `MAX_PERSONALITY_TAGS = 3`, `mergeTraits` sanitizer, `buildPersonaSystemPrompt` (tags + language + Human Texting Laws), `getOrCreateCompanion`.
- ✅ `app/onboarding/page.tsx` + `components/Onboarding.tsx` — name (≤20) + tag multi-select, POST via `PATCH /api/companion { onboarded: true }`, push `/chat`.
- ✅ `app/api/companion/route.ts` — GET config; PATCH enforces **name-lock (403 after onboarding)** and tag limits; sets `profiles.onboarded`.
- ✅ `app/settings/companion/page.tsx` — name input `disabled`; personalities still editable.
- ✅ `components/Settings.tsx` — settings hub.
- ✅ No system-prompt textarea anywhere (server-generated only).

**Done when:** new user completes onboarding exactly once; renamed attempt → `403`; tags change tone in chat.

---

## Phase 5 — Diamond Economy & Real-Time Balance

**Goal:** monetization loop with instant UI updates.

- ✅ `lib/diamonds.ts` — `getDiamondSnapshot`, `addDiamonds`, `deductDiamonds`, `claimDailyReward` (24h cooldown, 48h streak reset, `min(3+streak, 9)`), `PREMIUM_COSTS` (`deep_memory: 10`, `proactive_checkin: 15`).
- ✅ `lib/diamondStore.ts` — module store + `useSyncExternalStore` hook.
- ✅ `app/api/diamonds/route.ts` — GET snapshot; POST `claim` / mock `purchase`.
- ✅ `components/DiamondBadge.tsx` — live header pill.
- ✅ `components/DiamondShopModal.tsx` — daily claim UI + premium unlocks (portaled → `document.body`).
- ✅ `components/DiamondTopUpModal.tsx` — 100/500/1000 💎 mock tiers (portaled).
- ✅ `/api/chat` diamond gate — 1 💎/msg + premium surcharge; `402` with `topUp: true`; `useChat.onError` opens top-up.

**Done when:** send deducts live balance everywhere; claim updates balance+streak instantly; insufficient funds → top-up modal.

---

## Phase 6 — Memory (RAG), Proactive Engine & Release

**Goal:** continuity + ambient check-ins + production verification.

- ✅ `lib/embeddings.ts` — Gemini `gemini-embedding-001` @ 768-d.
- ✅ `lib/memory.ts` — `retrieveMemories` (RPC `search_memories`), `storeMemory`, `formatMemoriesForPrompt`.
- ✅ Chat RAG wiring — `/api/chat` retrieves top-8 memories per user message and injects them into the system prompt; stores user text as memory on finish.
- ✅ `scripts/proactive-worker.ts` — stale-user (≥6h) ambient openers (time-of-day + deterministic weather); `--dry-run`, `--user`.
- ✅ `scripts/scheduler.ts` — node-cron (default `*/15 * * * *`) spawning the worker.
- ◻ **Production verification:** `npm run build` (must exit 0) → `npm start` smoke test of `/`, `/login`, `/onboarding`, `/chat`.
- ◻ **Deploy prep:** Supabase email-provider + redirect URL `/auth/callback`; env vars in host; schedule the worker in prod (Vercel Cron or separate process).

**Done when:** build is clean; a deployed user gets a proactive message and remembers the app recalls earlier facts.
