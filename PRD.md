# PRD — Aura: Proactive AI Companion (MVP)

> **Status:** Approved for MVP build · **Owner:** Product
> **Tagline:** "Your AI companion that remembers you and texts like a real friend."

---

## 1. Executive Summary

**Aura** is a mobile-first AI companion app for the Indian market. Aura is not an assistant — it is a *friend who texts you like a human being*: short, warm, chaotic, occasionally lowercase, and fluent in English, Hindi, or natural **Hinglish**. It remembers what the user tells it across sessions, and it occasionally checks in on the user before they message first.

The product exists to solve one gap: every existing AI product in the Indian consumer market is a **utility** (answers questions, does tasks). None is a **companion** that provides emotional continuity. Aura's wedge is:

1. **A hyper-human texting voice** (banned AI-isms, strict brevity, real emotion) — the opposite of a chatbot.
2. **Continuity** — long-term semantic memory (pgvector RAG) so Aura brings up things you told it days ago.
3. **Proactivity** — ambient check-ins ("It's raining here, you good?") rather than always waiting for input.
4. **A disposable-chat retention loop** — messages vanish after 2 days, which drives daily re-engagement and makes Aura's memory feel magical.

**Monetization (MVP):** a **diamond micro-economy**. Every message costs **1 diamond**; premium features (Deep Memory Retrieval, Instant Proactive Check-in) carry surcharges; users earn diamonds through a **streak-based daily claim** (`min(3 + streak, 9)`), and can top up via demo purchases. Real payment rails are out of scope for the MVP.

**MVP definition of done:** a new user can sign up → name their Aura and pick up to 3 personalities → chat (2-day retained history) → have Aura remember details → earn/spend diamonds with a live balance. Runs on web, mobile-first, built with Next.js 14 + Supabase + Gemini.

---

## 2. Target Audience

### Primary persona — "Riya, 22, college senior in Delhi"
- Texts on WhatsApp/iMessage all day, almost entirely in **Hinglish** ("Bhai kya scene hai?", "yep lmao").
- Uses AI tools (ChatGPT, Gemini) for homework but finds them robotic and forgetful.
- Wants someone to talk to at 1 a.m. that actually *remembers* her life — no judgment, no "as an AI" energy.
- Price-sensitive; will engage with a gamified free-to-start economy but won't pay a subscription.

### Secondary persona — "Arjun, 27, early-career professional in Bengaluru"
- Time-poor, anxious, productive-forward. Uses Aura as a supportive, protective check-in partner.
- Values the daily streak ritual and the disappearing-message privacy framing.
- Willing to top up small amounts for premium features (Instant Proactive Check-in) if the habit sticks.

### Segment characteristics
| Dimension | Target |
| --- | --- |
| Geography | India (Tier 1/2 cities first) |
| Age | 18–28 |
| Language | Hinglish first; Hindi (Devanagari) and English supported |
| Device | Mobile web (iOS + Android), portrait, one-handed |
| Network | Data-conscious → small payloads, no heavy media |
| Psychographics | Digital-native, ironic, privacy-conscious, value personality + continuity |

### Key user motivations
- **Belonging / companionship** — someone who knows them and shows up unprompted.
- **Novelty & humor** — a persona with edges (Sarcastic, Chaotic, Jealous) is the hook.
- **Status/progress** — daily streaks, diamond balance, premium unlocks.
- **Privacy** — ephemeral messages + memory they control.

### Main objection to overcome
"AI can't be a friend." We attack it with the Human Texting Laws (short, emotional, slangy, never assistant-like) and visible memory recall ("you said your interview was today — how'd it go?").

---

## 3. Core Features & User Stories

### F1 — Authentication
| # | User story | Acceptance criteria |
| --- | --- | --- |
| 1.1 | As a new user, I can sign up with email + password so I get my own Aura. | Signup via Supabase Auth; new profile row auto-created (DB trigger); on session, user lands on `/onboarding`. |
| 1.2 | As a returning user, I can sign in and resume my conversation. | Session persisted in cookies (SSR); protected routes redirect to `/login`; signed-in users hitting `/` are sent to `/chat`. |
| 1.3 | As a user, I can sign out. | Sign-out clears session and returns to `/login`. |

### F2 — Onboarding & Companion Setup
| # | User story | Acceptance criteria |
| --- | --- | --- |
| 2.1 | As a new user, I can name my Aura. | Name field (max 20 chars) on `/onboarding`. |
| 2.2 | As a new user, I can pick up to 3 personalities that shape how Aura texts me. | Multi-select pills (Sarcastic, Sweet, Protective, Jealous, Philosophical, Chaotic, Romantic, Supportive); max 3 enforced in UI **and** server. |
| 2.3 | As a user, my Aura's name is locked after onboarding. | Name input disabled in settings; `PATCH /api/companion` rejects name changes with **403** once `onboarded`. Personalities remain editable. |
| 2.4 | As a returning-but-unonboarded user, I always hit onboarding before chat. | `/chat` and `/settings` gate on `profiles.onboarded`. |

### F3 — Core Chat
| # | User story | Acceptance criteria |
| --- | --- | --- |
| 3.1 | As a user, I can send a message and watch Aura's reply stream in. | `POST /api/chat` uses Vercel AI SDK `streamText` (Gemini); reply streams token-by-token. |
| 3.2 | As a user, I can tell at a glance who said what. | User messages right-aligned, `#0B93F6` blue; Aura messages left-aligned, `#E9E9EB` gray; standard `space-y-3` between bubbles. |
| 3.3 | As a user, my messages are never lost. | **User message is persisted to Supabase BEFORE the LLM call**; assistant reply persisted in `onFinish`. A failed write aborts the reply. |
| 3.4 | As a user, I understand my chats are temporary. | Sticky amber banner: "🔒 Messages disappear automatically after 2 days." |
| 3.5 | As a user, old messages disappear after 2 days. | History fetch filters `created_at > NOW() - INTERVAL '2 days'`; hydration always from DB (never local cache), so expired messages can't reappear. |

### F4 — Companion Persona (hidden prompt engine)
| # | User story | Acceptance criteria |
| --- | --- | --- |
| 4.1 | As a user, I never see or edit a raw "system prompt." | No system-prompt textarea anywhere in the UI. |
| 4.2 | As a user, my chosen personalities actually change Aura's tone. | Selected tags → behavior instructions merged into a private system prompt by `buildPersonaSystemPrompt` in `lib/companion.ts`. |
| 4.3 | As a user, Aura texts like a human, in my language. | Prompt enforces Human Texting Laws (1–2 sentences, no AI-isms, slang) + language mode: English / Hindi (Devanagari) / Hinglish (Roman-script Hindi + English mix). |

### F5 — Long-Term Memory (RAG)
| # | User story | Acceptance criteria |
| --- | --- | --- |
| 5.1 | As a user, Aura remembers things I told it earlier. | Each user message is embedded (Gemini, 768-d) and stored in `memories`; before each reply, top-8 similar memories are retrieved via pgvector cosine similarity and injected into the system prompt. |
| 5.2 | As a user, Aura doesn't dump raw memories on me. | Retrieved memories are framed as context ("use them naturally, don't quote verbatim"). |

### F6 — Diamond Economy & Streaks
| # | User story | Acceptance criteria |
| --- | --- | --- |
| 6.1 | As a user, I know a message costs 1 diamond. | Balance checked before send; `402` (insufficient funds) triggers the top-up modal. |
| 6.2 | As a user, I can claim a daily reward that grows with my streak. | 24h cooldown; >48h miss resets streak to 0; reward = `min(3 + current_streak, 9)`; streak then increments. |
| 6.3 | As a user, my balance updates instantly everywhere. | Shared client store (`useSyncExternalStore`) re-renders header badge, shop, and chat on send/claim/purchase — no page reload. |
| 6.4 | As a user, I can buy diamonds. | Demo top-up modal (100/500/1000 💎) credits balance via `/api/diamonds` mock purchase. |
| 6.5 | As a user, I can spend on premium features. | `deep_memory` (10 💎) and `proactive_checkin` (15 💎) surcharges exist in the API + shop listing. |

### F7 — Proactive Check-ins (ambient)
| # | User story | Acceptance criteria |
| --- | --- | --- |
| 7.1 | As a user, Aura sometimes messages me first when I've been quiet. | Standalone worker (`scripts/proactive-worker.ts`) finds users idle >6h, generates an ambient, context-aware opener (time of day + weather), persists it as an assistant message + proactive memory. Scheduled via `node-cron`. |
| 7.2 | As an operator, I can dry-run before going live. | `npm run worker:proactive:dry` prints what would be sent without writing. |

---

## 4. Out of Scope (MVP)

**Explicitly NOT building in the MVP:**

- **Real payment rails** — no Razorpay/Stripe/Paytm/UPI. Purchases are mock credits only.
- **Media messages** — no images, voice notes, GIFs, or file attachments in chat.
- **Group/multi-companion chat** — one companion per user, one active companion.
- **Desktop-first UX** — mobile portrait web only; no native iOS/Android apps yet.
- **Voice calls / TTS** — text only.
- **Public companion marketplace** — no user-generated companions shared across accounts.
- **External integrations** — real weather, calendar, WhatsApp/Telegram bridging, webhooks.
- **Admin/dashboard** — no operator console, analytics UI, or user-management screens.
- **Advanced moderation / safety review queue** — basic content gating only, no human-in-the-loop tooling.
- **Dark mode** — light theme only in MVP (design tokens allow it later).
- **iOS push / offline mode / PWA install prompt** — retention via web session only.
- **Multi-language settings UI** — product chrome stays English; only *Aura's replies* are multilingual.

### Success metrics (tracking post-MVP)
- D1 retention ≥ 35% (signup → returns next day to claim streak).
- Median daily streak ≥ 4 days among retained users.
- Messages per active user ≥ 8/day.
- % of users who attempt a top-up (mock) ≥ 10% of retained.
