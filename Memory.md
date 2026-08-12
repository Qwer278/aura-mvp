# Memory — Session Handoff

> Developer Handoff Assistant · Updated 2026-08-12. New agent starting here should read `Phases.md`, `Architecture.md`, and `Rules.md` first, then pick up §4 below.

---

## 1. What was successfully built & tested

The full Aura MVP (all **6 epics**) is implemented and type-clean:

- **Chat UI** — user messages right-aligned `#0B93F6` blue, Aura left-aligned `#E9E9EB` gray, `space-y-3` spacing, sticky amber retention banner ("🔒 Messages disappear automatically after 2 days."), typing indicator, error line (`components/Chat.tsx`).
- **Message saving & 2-day retention** — user message INSERTed into Supabase **before** the Gemini call in `app/api/chat/route.ts:119-130`; assistant reply persisted in `onFinish` (`route.ts:162-169`); history hydrated from Supabase with `created_at > NOW() - INTERVAL '2 days'` filter (`components/Chat.tsx:84-90`).
- **Onboarding & name locking** — `/` landing, `/login`, `/onboarding` (name + ≤3 personality tags), name locked after onboarding (UI `disabled` at `components/Settings.tsx` and server-enforced `403` in `app/api/companion/route.ts:62-73`).
- **Multi-select personalities + hidden prompt** — no system-prompt UI anywhere; `lib/companion.ts:102-124` `buildPersonaSystemPrompt` generates the runtime prompt from tags + language + Human Texting Laws.
- **Streak diamond claims + real-time UI** — `lib/diamonds.ts:127-188` (24h cooldown, 48h reset, `min(3+streak, 9)`); `lib/diamondStore.ts` `useSyncExternalStore` drives live balance across header/shop/chat.
- **Souvenir Wall removed** — no routes/components/API left; `schema.sql:11-12` retains the idempotent `drop table if exists public.souvenirs cascade;`.
- **RAG + proactive engine** — `lib/embeddings.ts` (Gemini `gemini-embedding-001` @ 768-d), `lib/memory.ts` (`search_memories` RPC), `scripts/proactive-worker.ts` + `scripts/scheduler.ts` (node-cron).

**Verified:** `npx tsc --noEmit --incremental false` exits **0**. Dev server serves `/` (200) and `/chat` (307 → `/login` for unauth sessions, as designed).

## 2. Bugs fixed this session

| # | Symptom | Root cause | Fix |
| --- | --- | --- | --- |
| 1 | `Cannot find module './948.js'` in `.next/server/webpack-runtime.js` | Stale `.next` chunk cache after a prod build ran while dev server was up | `rm -rf .next` |
| 2 | `ChunkLoadError: Loading chunk app/chat/page failed` | Dev server (PID 1945, port 3000) held a stale module graph after `.next` was deleted | Killed process; relaunched clean `npm run dev` |
| 3 | Diamond Shop modal clipped/cut in half by the sticky retention banner (screenshot `[Image #5]`) | `DiamondShopModal` rendered inside `DiamondBadge` → `<header className="… backdrop-blur">`. `backdrop-filter` creates a stacking context that traps the modal's `fixed inset-0 z-50`; the sticky banner (`z-10`) paints over it | **Portaled both modals to `document.body`** via `createPortal` in `components/DiamondShopModal.tsx` and `components/DiamondTopUpModal.tsx`. Stacking contexts can no longer clip them |

## 3. Current codebase state

- **Phase status:** Phases 1–5 of `Phases.md` are **complete**. Phase 6 (Memory RAG + Proactive Engine) code is complete; its two release steps are **pending** (see §4).
- All 6 new docs created in repo root: `PRD.md`, `Architecture.md`, `Rules.md`, `Phases.md`, `Design.md`, and this file.
- `git status`: repo is clean of project changes but sits in a messy parent home directory (many unrelated untracked home files); nothing has been committed for this work.
- No feature work is mid-flight; the modal portal fix landed and typechecks.

## 4. Latest session (2026-08-12, second pass) — sliders, language engine, mood meter

Implemented + verified (`tsc --noEmit` exit 0; `/api/companion` returns `current_mood`; `/api/chat` compiles):

- **EPIC 1 — sliders:** `lib/companion.ts` now models `personality_traits` as `{ tags, sliders }` (`PERSONALITY_SLIDERS`: warmth/sarcasm/humor/energy/flirtiness; `mergeTraits` clamps 0-100). New `components/PersonalitySliders.tsx` used in `components/Onboarding.tsx` + `app/settings/companion/page.tsx`; both PATCH `{ tags, sliders }`. Name remains locked.
- **EPIC 2 — hyper-human engine:** `buildPersonaSystemPrompt` now takes optional `{ userText }`; `detectUserLanguage()` (Devanagari/Hinglish markers/English) drives language mirroring; `SIMPLE_VOCAB_RULE` bans formal/AI words; `HUMAN_TEXTING_LAWS` enforces 1-2 sentences, no formatting, casual WhatsApp style. Slider intensities injected as "Personality Levels (0-100)".
- **EPIC 3 — mood meter:** `companions.current_mood` added (schema.sql + `alter`). Chat route (`app/api/chat/route.ts`) now instructs Gemini to return `{"reply","mood"}`, streams ONLY the reply to the client via `createUIMessageStream` + `parsePartialJson` (preserves typewriter effect), and persists mood + reply via `persistExchange`. New `lib/moodStore.ts` (`useMood`); `components/Chat.tsx` header shows a live `Mood: Happy 😊` badge, refreshed on mount + after each terminal stream.

## 5. Immediate next steps / known issues

**Next (in order):**
1. **Production build verification** — `cd /Users/ayushjindal/test/aura-mvp && npm run build` (must exit 0; it was not runnable during plan mode). Fix anything it surfaces, then `npm start` and smoke-test `/`, `/login`, `/onboarding`, `/chat`.
2. **Deploy prep** — enable Supabase Email provider; set Auth redirect URL to include `/auth/callback`; fill real env vars in host (`NEXT_PUBLIC_SUPABASE_URL/ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`, `AI_MODEL`); schedule the proactive worker (Vercel Cron or a separate process) — `scripts/scheduler.ts` runs every 15 min by default.
3. **Commit** the project work (see §3).

**Known issues / gotchas to watch:**
- **Embedding model + dimension coupling:** `vector(768)` in `schema.sql` ↔ `lib/embeddings.ts`. If you change either, update both + the `search_memories` function signature.
- **`serverSupabase` is `null` when `SUPABASE_SERVICE_ROLE_KEY` is unset** — API routes fall back to the anon client + `DEMO_USER_ID`. Real auth users still work via the SSR session client.
- **Model string:** `AI_MODEL` defaults to `gemini-3.5-flash-lite` (`@ai-sdk/google` v4). Confirm availability/aliasing before prod.
- **`storeMemory` in `/api/chat` onFinish is guarded** on a Google API key being present — without a key, RAG is skipped silently (fail-soft by design).
- **Webpack warnings** at build: `Serializing big strings (…kiB) impacts deserialization performance` — benign, from `ai` SDK message payloads; not blocking.
- **Modal portals are client-only** — `createPortal` uses `document`; the modal components are all `"use client"` and render on the client, so this is SSR-safe as-is. Don't call them from Server Components.
- **`tsconfig.tsbuildinfo`** is tracked in the repo — consider adding to `.gitignore` to avoid churn.
