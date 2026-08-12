# Aura — proactive, context-aware AI companion (MVP)

Aura is a mobile-first AI companion built with **Next.js 14 App Router**,
**Tailwind CSS**, **Supabase (pgvector)** for long-term memory, and the
**Vercel AI SDK v7**.

## What’s included

| Piece | Path | Purpose |
| --- | --- | --- |
| Database schema | `schema.sql` | RLS-protected profiles, companions, messages, memories, and the diamond ledger |
| Supabase clients | `lib/supabase/`, `lib/supabase.ts` | Browser, SSR, and service-role clients |
| Authentication | `app/login/`, `app/auth/callback/`, `middleware.ts` | Password sign-in/sign-up and session protection |
| Landing page | `app/page.tsx` | Public entry point with a **Start Your Journey** CTA |
| Onboarding | `app/onboarding/`, `components/Onboarding.tsx` | One-time companion naming and tag selection |
| Chat | `app/chat/`, `components/Chat.tsx`, `app/api/chat/route.ts` | Two-day retained chat history and streamed Gemini replies |
| Persona engine | `lib/companion.ts` | Generates private runtime instructions from up to three personality tags |
| Companion settings | `app/settings/companion/` | Locked companion name and editable personality tags |
| Memory/RAG | `lib/memory.ts`, `lib/embeddings.ts` | Semantic retrieval from `memories.embedding` |
| Diamond economy | `lib/diamonds.ts`, `lib/diamondStore.ts`, `app/api/diamonds/` | Live balance, daily streak claims, purchases, and chat costs |
| Proactive engine | `scripts/proactive-worker.ts` | Generates ambient check-ins for inactive users |
| Scheduler | `scripts/scheduler.ts` | Runs the proactive worker on a cron interval |

## Setup

1. Create a Supabase project and run `schema.sql` in its SQL editor. The schema
   enables `vector` and provides the `search_memories` RPC.

2. Copy the environment template and fill in the values:

   ```bash
   cp .env.local.example .env.local
   # NEXT_PUBLIC_SUPABASE_URL
   # NEXT_PUBLIC_SUPABASE_ANON_KEY
   # SUPABASE_SERVICE_ROLE_KEY
   # GOOGLE_GENERATIVE_AI_API_KEY
   ```

3. Enable Email auth in Supabase: **Authentication → Providers → Email**. Make
   sure the Auth redirect URL for each deployment includes
   `/auth/callback`.

4. Install and run Aura:

   ```bash
   npm install
   npm run dev
   ```

5. Optionally run the proactive worker:

   ```bash
   npm run worker:proactive:dry
   npm run worker:proactive
   npm run worker:scheduler
   ```

## User journey

- `/` is a public landing page. Its CTA opens `/login`.
- A new signup goes to `/onboarding`, where the user names their companion and
  selects up to three personality tags.
- Once saved, the name is permanently locked; tags can still be changed at
  `/settings/companion`.
- `/chat` and `/settings` require a session. Chat history displays only
  messages created within the previous two days.

## Chat, memory, and retention

When a user sends a message, `POST /api/chat` validates and saves that user
turn before requesting Gemini. It uses the turn to retrieve relevant semantic
memories, generates a hidden persona prompt from the saved tags, and persists
the assistant reply when streaming finishes. The browser hydrates chat history
from Supabase with a strict two-day `created_at` filter, so expired messages are
not restored from a local cache.

## Diamonds and daily streaks

Every chat message costs one diamond. The header, shop, and top-up modal share a
live client-side diamond snapshot, so successful sends, daily claims, and demo
purchases update immediately without a page refresh.

Daily claims have a 24-hour cooldown. A claim after more than 48 hours resets
the streak, and each eligible reward is `Math.min(3 + currentStreak, 9)`.

## Notes

- New authenticated users receive a profile row through the
  `handle_new_user()` trigger in `schema.sql`.
- The chat API resolves the session from Supabase SSR cookies, with a demo-user
  fallback for local/demo operation and the standalone proactive worker.
- The legacy `companions.system_prompt` database column is retained only for
  compatibility with existing deployments. Product code does not expose it or
  use it to configure a companion; runtime behavior is generated from selected
  tags.
- If you change embedding models, update both the `vector(768)` schema and
  `lib/embeddings.ts`.
