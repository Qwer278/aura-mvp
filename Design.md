# Design — Aura UI System

> UI/UX Designer · Light, mobile-first, "iMessage + soft glass" aesthetic. Every token below is in active use; new UI must draw from this palette and these rules.

---

## 1. Color Palette

### Brand (primary)
| Role | Hex | Tailwind class |
| --- | --- | --- |
| Brand gradient start | `#8B5CF6` | `from-violet-500` |
| Brand gradient end | `#D946EF` | `to-fuchsia-500` |
| Brand tint / soft icon bg | violet-500 @ 10% | `bg-violet-500/10 text-violet-600` |

Primary CTAs and brand glyphs use the `bg-gradient-to-br from-violet-500 to-fuchsia-500` gradient. **Do not** use violet/fuchsia for interactive chat elements — that is reserved for branding and navigation.

### Accents
| Role | Hex | Tailwind class |
| --- | --- | --- |
| Diamond / money (positive, product) | `#06B6D4` | `text-cyan-500`, `bg-cyan-500/10` |
| Diamond text on tint | `#0E7490` | `text-cyan-700` |
| Streak / reward (amber) | `#F59E0B` | `text-amber-500` |
| Streak chip | amber-500 @ 15% | `bg-amber-500/15 text-amber-700` |
| Retention banner bg | `#FEF3C7` @ 90% | `bg-amber-100/90` |
| Retention banner text | `#92400E` | `text-amber-800` |

### Chat bubbles (the product's core visual)
| Role | Hex | Tailwind class |
| --- | --- | --- |
| **User message** (right) | `#0B93F6` | `bg-[#0b93f6] text-white` (iMessage blue) |
| **Aura message** (left) | `#E9E9EB` | `bg-[#e9e9eb] text-gray-900` |

### Neutrals / surfaces
| Role | Hex | Tailwind class |
| --- | --- | --- |
| App background | `#F2F2F7` | `bg-[#f2f2f7]` (iOS system grouped) |
| Landing bg gradient | `#FAF5FF` → `#F2F2F7` | `bg-gradient-to-b from-[#faf5ff] to-[#f2f2f7]` |
| Surface (cards, modals, header) | `#FFFFFF` | `bg-white` |
| Glass surface | white @ 70–80% | `bg-white/80`, `bg-white/70` |
| Primary text | `#111827` | `text-gray-900` |
| Secondary text | `#6B7280` | `text-gray-500` |
| Muted / placeholder | `#9CA3AF` | `text-gray-400` |
| Hairline borders | black @ 5–10% | `border-black/5`, `border-black/10` |

### Feedback
| Role | Hex | Tailwind class |
| --- | --- | --- |
| Error text | `#EF4444` | `text-red-500` |
| Error (destructive, rare) | `#DC2626` | `text-red-600` |
| Success / info | `#059669` | `text-emerald-600` |
| Overlay backdrop | black @ 50% + blur | `bg-black/50 backdrop-blur-sm` |

---

## 2. Typography

- **Primary:** Geist Sans (variable, bundled `GeistVF.woff` via `next/font/local`, CSS var `--font-geist-sans`). Loaded once in `app/layout.tsx`.
- **Secondary/mono:** Geist Mono (`--font-geist-mono`) — reserved for any code-like/numeric emphasis; not used in product UI today.
- **Fallback stack:** `Arial, Helvetica, sans-serif` (set in `app/globals.css`).
- **Type scale (mobile-first):**
  | Token | Class | Used for |
  | --- | --- | --- |
  | Display | `text-3xl font-bold` | Landing headline |
  | Heading | `text-2xl font-bold` | Onboarding title |
  | Screen title | `text-[17px] font-semibold` | Header titles |
  | Body | `text-[15px]` | Chat bubbles, inputs, buttons |
  | Sub-body | `text-[13px]` / `text-[14px]` | Labels, secondary rows |
  | Caption | `text-[12px]` / `text-[11px]` | Hints, timestamps, footnotes |
- Line-heights: `leading-tight` (titles), `leading-relaxed` (paragraphs), `leading-snug` (bubbles).
- **No `font-bold` above 800 weight; no uppercase tracking except tiny section labels** (`text-[12px] font-semibold uppercase tracking-wide`).

---

## 3. Theme

- **Vibe:** *"your best friend's texting app."* Clean, soft, iOS-adjacent. Airy gray canvas, white cards, one warm gradient for brand moments. It should feel like an iMessage thread with a dreamy violet accent — not a SaaS dashboard.
- **Light theme only** in MVP. (Tokens use CSS vars in `globals.css` (`--background`, `--foreground`) so dark mode is a later, contained change — do not introduce hardcoded dark backgrounds now.)
- **Mobile-first:** portrait, one-handed. Max content width `max-w-sm` / `max-w-md`; full-bleed screens; `min-h-[100dvh]`.
- **Glassmorphism, used sparingly:** `backdrop-blur` on the sticky header (`bg-white/80`), the retention banner (`bg-amber-100/90`), and landing feature cards (`bg-white/70`). Glass on interactive surfaces that scroll **requires the portal rule below** — `backdrop-filter` creates a stacking context, so any `fixed` modal rendered *inside* a blurred ancestor gets clipped. **All modals must render via `createPortal(…, document.body)`.**
- **Motion:** micro only. Press feedback `active:scale-[0.99]` / `active:scale-95` on primary buttons; `animate-bounce` dots for the typing indicator; `animate-spin` `Loader2` for busy states. No page-level transitions.
- **Icons:** `lucide-react`, stroke width default, `size` prop (14–20 px in UI, 26–40 px for brand glyphs). Use `<Bot>` as the Aura identity mark.

---

## 4. Component Rules

### Corner radii
| Token | Class | Applied to |
| --- | --- | --- |
| `rounded-full` | Pills, tags, avatars, icon buttons, send button | |
| `rounded-xl` | Buttons, inputs, feature cards, tier cards | |
| `rounded-2xl` | Message bubbles, modal cards, top-level cards | |
| `rounded-3xl` | Brand icon blocks (landing/onboarding) | |
| Bubble cut corner | user `rounded-br-md` · Aura `rounded-bl-md` | (iMessage-style tail) |

### Spacing & sizing
- Screen padding: `px-6 py-10`; content max `w-full max-w-sm` centered.
- Header: `px-4 py-3`, `gap-3`, icon buttons `h-9 w-9 rounded-full`.
- Inputs: `rounded-xl border border-black/10 px-4 py-3 text-[15px]`, focused `border-violet-500/60` (chat composer focuses `border-[#0b93f6]/50`).
- Buttons — primary (gradient): `flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-500 py-3 text-[15px] font-semibold text-white transition enabled:active:scale-[0.99] disabled:opacity-60`.
- Pill tags (personality): `rounded-full border-2 px-4 py-2 text-[13px] font-medium` — selected: `border-violet-500 bg-violet-500/10 text-violet-700` + `<Check size={14}/>`; disabled at max: `border-black/5 bg-white text-gray-300`.
- Message bubbles: `max-w-[78%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-[15px] leading-snug shadow-sm`; stream uses `space-y-3`, aligned `justify-end` (user) / `justify-start` (Aura).
- Modals: `fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm` → inner `w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl`, header row with title + close icon (`h-8 w-8 rounded-full text-gray-400 hover:bg-black/5`). **Always portaled to `document.body`.**
- Empty/loading states: centered brand glyph + caption; `Loader2 animate-spin` centered (`py-20`).

### Shadows
| Token | Class | Used for |
| --- | --- | --- |
| `shadow-sm` | Bubbles | |
| `shadow-lg shadow-fuchsia-200` | Primary gradient CTAs (landing/onboarding) | |
| `shadow-xl` | Modal cards | |

### Accessibility & tone
- Text contrast: body ≥ gray-500 on white; captions ≥ gray-400 (decorative only).
- Focus states use border color, never outline removal alone.
- Aria labels on icon-only buttons (`aria-label="Close"`, `aria-label="Send"`, `aria-label="Sign out"`); `aria-pressed` on toggle pills.
- Error text is `text-[12px] text-center text-red-500` directly under the form/action.
