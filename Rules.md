# Rules — Engineering Standards for AI Coding Agents

> Strict Lead Engineer · These are **hard constraints**, not suggestions. A change that violates these rules is rejected regardless of whether it "works."

---

## 1. Tech Constraints

### Enforced — use these, and only these, for the job
- **Framework:** Next.js 14 App Router only. No `pages/` router, no custom server in MVP.
- **Styling:** Tailwind CSS utility classes inline in JSX. No `.css` files beyond `app/globals.css` and no CSS modules.
- **Icons:** `lucide-react` exclusively. No emoji-for-icons, no image icon packs, no inline SVGs unless a lucide icon genuinely cannot express it.
- **AI SDK:** `ai` + `@ai-sdk/google` for all LLM + embedding calls (`streamText`, `generateText`, `textEmbeddingModel`). Never call the Gemini HTTP API directly.
- **Streaming client:** `@ai-sdk/react` `useChat` for chat message state. Never hand-roll fetch-polling for chat.
- **Supabase:** `@supabase/supabase-js` + `@supabase/ssr`. Use the three client tiers exactly as `Architecture.md §1` defines. Never bypass RLS from client code.
- **Auth:** Supabase Auth (email + password). No third-party auth libraries.
- **Scheduling:** `node-cron` + `tsx` for the ambient worker. No external queue in MVP.
- **Fonts:** `next/font/local` (bundled Geist). Never `next/font/google` or a CDN `<link>` — the bundle must be offline-capable at build.
- **State:** React built-ins only — `useState`, `useReducer`, `useSyncExternalStore` (see `lib/diamondStore.ts`). For server→client live values, fetch + `diamondStore.set()`.

### Explicitly forbidden — do not add
- ❌ **Redux / Zustand / Jotai / MobX** — client state is React hooks + the existing module store.
- ❌ **`styled-components` / Emotion / any CSS-in-JS** — Tailwind is the only styling system.
- ❌ **shadcn/ui / Tailwind UI / Radix / Chakra / MUI / Antd** — this repo's convention is hand-rolled Tailwind primitives. Introducing one pulls in conflicting conventions, class naming, and a11y assumptions. A component library requires an approved plan decision first.
- ❌ **axios / SWR / react-query** — native `fetch` is sufficient; the codebase already centralizes data fetching in API routes + the diamond store.
- ❌ **moment / date-fns / dayjs** — retention windows are `Date.now()` arithmetic (`components/Chat.tsx`); keep it that way.
- ❌ **framer-motion / react-spring** — animations are CSS transitions / Tailwind `animate-*` only.
- ❌ **NextAuth** — Supabase Auth owns identity; do not fork auth.
- ❌ Any package pinned as `latest` with no version, and any dep added "just in case." **No new dependency without a written justification in the PR/commit.**

---

## 2. Coding Standards

### TypeScript
- `strict: true` is on (`tsconfig.json`). **Never** introduce `any` — use `unknown` + narrowing, generics, or a proper type. This is a merge blocker.
- **Never** use `@ts-ignore` / `@ts-expect-error` / `as unknown as T` escapes. If a type is hard, fix the type.
- Every function signature, props object, and API payload is explicitly typed. Prefer `type` over `interface` for unions/primitives; `interface` for object shapes is acceptable.
- Return types on exported functions are explicit. Document non-obvious params with JSDoc `/** */` (match the existing style in `lib/` and `app/api/`).
- Import paths use the `@/*` alias (`@/lib/...`, `@/components/...`). No relative `../../` imports.
- Verify with `npx tsc --noEmit --incremental false` — must exit `0`. The lint baseline is `.eslintrc.json` (`next/core-web-vitals` + `next/typescript`); `npm run lint` must be clean.

### React
- **Functional components only.** No class components, no `this`.
- Client components that use hooks/events/interactivity: add `"use client";` at the top. Server components stay default.
- Prefer **React hooks** and colocated state. Effects that fetch run inside `useEffect` with cancellation guards (`let cancelled = false` … `return () => { cancelled = true; }` — see `components/Chat.tsx`).
- Keys on lists must be stable unique ids (`m.id`), never index.
- No `dangerouslySetInnerHTML` unless explicitly reviewed.
- Keep components small and single-purpose; extract helpers to `lib/` when they do data work (e.g. `extractText`, `toCoreMessages` are local; anything reused → `lib/`).

### General hygiene
- No dead code, no commented-out blocks, no unused imports (ESLint will flag them).
- `console.log` is banned in app code. Errors are logged with `console.error("[module] context:", message)`. Debug-only output lives in `scripts/`.
- Naming: components `PascalCase.tsx`; hooks `useXxx`; helpers camelCase; API route files `route.ts`; tables/columns snake_case; TS types PascalCase.
- One responsibility per file; route handlers only orchestrate — business logic lives in `lib/` (`lib/diamonds.ts`, `lib/companion.ts`, `lib/memory.ts`).
- Commit discipline: small logical commits, imperative subject line, one concern each. Always run typecheck before committing.

---

## 3. Error Handling

### API routes (`app/api/**/route.ts`)
- **Every handler wraps work in `try/catch` and returns structured JSON, never a thrown exception.**
- Response contract: `NextResponse.json({ error: "human-readable message", ...context })` with a correct HTTP status:
  | Status | When |
  | --- | --- |
  | `400` | Bad/unknown input (`{ action: "nope" }`, missing name, `Unknown premium feature`) |
  | `401` / `403` | Auth / forbidden (e.g. name locked after onboarding) |
  | `402` | Insufficient diamonds — MUST include `{ required, balance, topUp: true }` so the UI opens the top-up modal |
  | `404` | Resource not found |
  | `500` | Unexpected failure — log `console.error("[route] …:", err.message)` and return a **generic** message; never leak stack traces or DB errors to the client |
- Validate input aggressively: `req.json().catch(() => ({}))`, type-narrow every field, clamp numbers (`Math.min(10000, Math.max(1, …))`), enforce max lengths (name ≤ 20).
- Persist-and-verify ordering matters: in `/api/chat`, the user message is inserted **before** the LLM call and a failed write returns `500` with no stream.

### Client components (`components/**`)
- Fetch pattern: `const res = await fetch(...)` → `const d = await res.json()` → `if (!res.ok) throw new Error(d.error || "fallback message")` → catch sets `error` state → render `<p className="… text-red-500">{error}</p>`. Match `components/Onboarding.tsx` / `components/Settings.tsx`.
- **`402` handling in chat:** in `useChat`'s `onError`, detect `status === 402` or `/diamond|balance|402|insufficient/i` and open the top-up modal (`components/Chat.tsx`).
- Non-critical housekeeping (e.g. balance refresh on mount) may fail silently with `.catch(() => {})`; user-initiated actions must always surface errors.
- Busy states: disable buttons while in flight (`disabled={loading}`), show `Loader2` spinner from `lucide-react`. Never let a user double-submit a claim or purchase.
- Modals: render via `createPortal(…, document.body)` with `fixed inset-0 z-50 bg-black/50 backdrop-blur-sm` so stacking contexts never clip the overlay.

### Data integrity rules
- Wallet mutations happen once, server-side, and are ledgered (`diamond_transactions`). Never compute a balance client-side as authoritative.
- A user message that was persisted must not be duplicated: hydrate history from Supabase only, never from a local cache.
