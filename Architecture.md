# Architecture — Aura MVP

> Principal Software Architect · Companion doc to [PRD.md](./PRD.md).
> Every path below is real and load-bearing in the current codebase.

---

## 1. Tech Stack

| Layer | Technology | Version | Role |
| --- | --- | --- | --- |
| Framework | Next.js (App Router) | 14.2.35 | Routing, Server Components, Route Handlers, SSR |
| UI | React | 18 | Client components, streaming UI |
| Styling | Tailwind CSS | 3.4.1 | Utility-first styling, all component styles |
| Language | TypeScript | 5.x (`strict: true`) | Type safety across the stack |
| Backend / Auth / DB | Supabase | @supabase/supabase-js 2.x, @supabase/ssr 0.12 | Postgres, Auth (email+password), RLS, pgvector |
| Vector search | pgvector + Postgres function `search_memories` | — | Cosine-similarity long-term memory retrieval (HNSW index) |
| LLM | Google Gemini via Vercel AI SDK | `@ai-sdk/google` 4.x, `ai` 7.x | Chat generation (`streamText`) + embeddings (`textEmbeddingModel` → `gemini-embedding-001`, 768-d) |
| Streaming client | `@ai-sdk/react` `useChat` | 4.x | Client-side streaming message state |
| Icons | lucide-react | 1.30.0 | All icons |
| Scheduling | node-cron + tsx | 4.6.0 / 4.23 | Runs the proactive worker off the request path |
| Fonts | `next/font/local` | — | Geist Sans + Geist Mono (bundled woff) |

**Client model tiers (critical):**
- `lib/supabase.ts` — `supabase` (anon key, **RLS enforced**, browser-safe) and `serverSupabase` (service-role key, **bypasses RLS**, server-only, lazily built).
- `lib/supabase/browser.ts` — SSR browser client (Client Components).
- `lib/supabase/server.ts` — SSR server client reading auth cookies (Server Components + route handlers).

---

## 2. App Flow

### 2.1 Request lifecycle — chat message

```
User types → components/Chat.tsx (useChat)
   │  sendMessage({ text }) → POST /api/chat (app/api/chat/route.ts)
   │
   ▼
Route Handler resolves identity:
   createClient() (SSR, cookies) → auth.getUser()
   authenticated ? userId = user.id, client = SSR client (RLS)
                : userId = DEMO_USER_ID, client = serverSupabase (service role)
   │
   ├─ (1) Validate: userText required (400)
   ├─ (2) Diamond gate: required = 1 + PREMIUM_COSTS[premium]
   │         getDiamonds() < required → 402 { error, required, balance, topUp: true }
   ├─ (3) deductDiamonds(userId, required, reason)   → profiles.diamonds − n, ledger row
   ├─ (4) getOrCreateCompanion(userId)               → active companion row
   ├─ (5) INSERT messages { role: "user", content }   ← BEFORE LLM (failure → 500, no reply)
   ├─ (6) retrieveMemories(userText, top 8)          → embed query → RPC search_memories (pgvector cosine)
   ├─ (7) buildSystemPrompt = buildPersonaSystemPrompt(tags, language) + memory block
   ├─ (8) streamText({ model: gemini, system, messages })  → SSE back to client
   └─ onFinish: storeMemory(userText) + INSERT messages { role: "assistant" }

Client: useChat renders streamed tokens into right/left bubbles;
on terminal status → GET /api/diamonds → diamondStore.set() (live balance)
```

### 2.2 Daily claim lifecycle

```
components/DiamondShopModal.tsx "Claim N diamonds"
   → POST /api/diamonds { action: "claim" }   (app/api/diamonds/route.ts)
   → claimDailyReward(userId, client)          (lib/diamonds.ts)
        • last claim < 24h ago        → alreadyClaimed (no credit)
        • last claim > 48h ago        → streak reset to 0
        • reward = min(3 + streak, 9) → diamonds += reward, streak+1, last_daily_claim = now
        • ledger row: amount +reward, reason "daily_reward", balance_after
   → JSON { balance, reward, streak } → diamondStore.set() → all subscribers re-render
```

### 2.3 Onboarding / name-lock lifecycle

```
components/Onboarding.tsx → PATCH /api/companion
   body: { name, personality_traits: { tags }, onboarded: true }
   → getOrCreateCompanion
   → name allowed ONLY if !profile.onboarded && completingOnboarding (else 403)
   → mergeTraits() sanitizes/dedupes/limits tags to 3
   → UPDATE companions + UPDATE profiles.onboarded = true
   → router.push("/chat")

Later edits at /settings/companion → PATCH /api/companion { personality_traits }
   name field is disabled client-side AND rejected server-side (403).
```

### 2.4 Proactive worker (off the request path)

```
scripts/scheduler.ts (node-cron, default */15 * * * *)  →  spawn scripts/proactive-worker.ts
   → createClient(url, SERVICE_ROLE_KEY)         (bypasses RLS — server only)
   → select companions (is_active)
   → for each user, last user-message time; stale if ≥ 6h
   → generateText with persona prompt + ambient context (time-of-day + deterministic dummy weather)
   → INSERT messages { role: "assistant" } + storeMemory(source: "proactive")
   --dry-run flag prints without writing
```

### 2.5 Route protection

```
middleware.ts (createServerClient from @supabase/ssr)
   • refreshes session + syncs cookies on every request
   • public: /, /login, /onboarding?(gated server-side), static assets
   • protected: /chat/*, /settings/* → redirect to /login?next=<path> if unauthenticated
page.tsx guards are belt-and-suspenders: /chat + /settings check auth,
/chat additionally redirects un-onboarded users to /onboarding.
```

---

## 3. Folder Structure

```
aura-mvp/
├── app/                                  # Next.js App Router
│   ├── api/
│   │   ├── chat/
│   │   │   └── route.ts                  # POST /api/chat — streamed Gemini reply (diamond-gated)
│   │   ├── companion/
│   │   │   └── route.ts                  # GET/PATCH /api/companion — config + onboarding/name-lock
│   │   └── diamonds/
│   │       └── route.ts                  # GET balance · POST claim / purchase
│   ├── auth/
│   │   └── callback/
│   │       └── route.ts                  # Supabase auth code exchange → /onboarding
│   ├── chat/
│   │   └── page.tsx                      # protected chat page (onboarding gate) → <Chat/>
│   ├── fonts/
│   │   ├── GeistVF.woff                  # Geist Sans variable font
│   │   └── GeistMonoVF.woff              # Geist Mono variable font
│   ├── login/
│   │   └── page.tsx                      # sign in / sign up (Supabase email+password)
│   ├── onboarding/
│   │   └── page.tsx                      # first-run gate → <Onboarding/>
│   ├── settings/
│   │   ├── companion/
│   │   │   └── page.tsx                  # read-only name + editable personality tags
│   │   └── page.tsx                      # settings hub (protected)
│   ├── favicon.ico
│   ├── globals.css                       # Tailwind directives + CSS vars
│   ├── layout.tsx                        # root layout, fonts, metadata, viewport
│   └── page.tsx                          # landing (/); signed-in users → /chat
│
├── components/                           # client components
│   ├── Chat.tsx                          # chat shell: header, sticky banner, bubbles, composer
│   ├── DiamondBadge.tsx                  # header balance pill; opens DiamondShopModal
│   ├── DiamondShopModal.tsx              # streak claim + premium unlocks (portaled → body)
│   ├── DiamondTopUpModal.tsx             # mock purchase tiers (portaled → body)
│   ├── Onboarding.tsx                    # name + ≤3 personality tags
│   └── Settings.tsx                      # settings hub UI
│
├── lib/
│   ├── companion.ts                      # persona engine (tags → hidden system prompt) + CRUD
│   ├── diamonds.ts                       # economy: balance, deduct/credit, streak claim, premium costs
│   ├── diamondStore.ts                   # module-scope store + useSyncExternalStore hook (live UI)
│   ├── embeddings.ts                     # Gemini textEmbeddingModel → 768-d vector
│   ├── memory.ts                         # RAG: retrieveMemories / storeMemory / formatMemoriesForPrompt
│   ├── supabase.ts                       # anon + service-role client singletons, DEMO_USER_ID
│   └── supabase/
│       ├── browser.ts                    # SSR browser client (Client Components)
│       └── server.ts                     # SSR server client (cookies; Server Components/route handlers)
│
├── scripts/
│   ├── _loadenv.ts                       # loads .env.local before lib imports (must be first)
│   ├── proactive-worker.ts               # ambient proactive engine (stale users → opener)
│   └── scheduler.ts                      # node-cron wrapper spawning the worker
│
├── middleware.ts                         # session refresh + cookie sync + route protection
├── schema.sql                            # Postgres: tables, RLS, triggers, pgvector, search_memories
├── next.config.mjs
├── tailwind.config.ts
├── postcss.config.mjs
├── tsconfig.json                         # strict: true, @/* → ./*
├── .eslintrc.json                        # next/core-web-vitals + next/typescript
├── package.json
├── .env.local / .env.local.example
└── README.md
```

---

## 4. Database Schema

![Schema overview — see table list below]

| Table | Key columns | Purpose |
| --- | --- | --- |
| `profiles` | `id` PK → `auth.users.id`, `username`, `display_name`, `timezone`, `bio`, **`diamonds`**, `onboarded`, `daily_streak`, `last_daily_claim`, timestamps | 1:1 user row; wallet + onboarding + streak state |
| `companions` | `id` PK, `user_id` FK → `profiles`, `name`, `system_prompt` (legacy), `personality_traits` (jsonb), `language`, `temperature`, `is_active` | The AI persona; runtime behavior derives from `personality_traits` + `language` |
| `messages` | `id` PK, `companion_id` FK, `user_id` FK, `role` (`system|user|assistant`), `content`, `created_at` | Full conversation; indexed `(companion_id, created_at)` for 2-day retention queries |
| `memories` | `id` PK, `user_id` FK, `companion_id` FK, `content`, `source`, `metadata` jsonb, **`embedding vector(768)`**, `importance` (1–5), `last_accessed_at` | Long-term RAG store; HNSW index (`vector_cosine_ops`) for fast approximate similarity |
| `diamond_transactions` | `id` PK, `user_id` FK, `amount` (±), `reason`, `balance_after`, `created_at` | Immutable ledger; every wallet mutation writes one row |

**Relationships**
- `profiles 1 ── * companions`, `companions 1 ── * messages`, `profiles 1 ── * messages`, `profiles 1 ── * memories`, `profiles 1 ── * diamond_transactions`.

**Security (RLS)** — all five tables enable RLS; policies scoped to `auth.uid() = user_id` (or `= id` for profiles), so a user can only read/write their own rows. `serverSupabase` (service role) bypasses RLS and is never imported into client code.

**Triggers**
- `handle_new_user()` → auto-creates a `profiles` row on `auth.users` insert (from email/full_name).
- `set_updated_at()` → bumps `updated_at` on `profiles` / `companions`.

**Vector retrieval** — `search_memories(p_user_id, p_query_embedding, p_match_count, p_importance)` returns top-K by `1 - (embedding <=> query)` (cosine similarity) filtered by `user_id` and `importance`, ordered ascending by distance.

**Retention** — there is no deletion cron for MVP. UI + API queries filter `created_at > NOW() - INTERVAL '2 days'`, which is what makes messages "disappear."

---

## 5. Cross-cutting decisions (do not regress)

- **User message persists before the LLM call** — never stream a reply the user can't see in their retained history.
- **Diamond debit is server-side and ledgered** — balance lives on `profiles.diamonds`; every change is a `diamond_transactions` row; deduction happens before generation so an LLM failure still costs a message.
- **RLS client everywhere a user is identified** — the SSR session client is passed explicitly into `lib/` helpers (`client` param) so reads/writes stay within RLS. The service-role client is only the fallback when no session exists (demo/local) and inside the standalone worker.
- **Modals render via `createPortal(…, document.body)`** — escapes the header's `backdrop-blur` stacking context so `fixed inset-0 z-50` overlays always cover the viewport.
- **Live balance via `useSyncExternalStore`** — `lib/diamondStore.ts` is the single client-side source of truth; `diamondStore.set()` after send/claim/purchase re-renders every subscriber.
- **Prompts are generated server-side and never shipped to the client** — `/api/companion` returns only config fields (`name`, `personality_traits`, `language`); the system prompt is built in `/api/chat` and the worker.
