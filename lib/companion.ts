import type { SupabaseClient } from "@supabase/supabase-js";
import { serverSupabase, supabase, DEMO_USER_ID } from "./supabase";

/**
 * Aura — companion helpers + the Hyper-Human Prompt Engine.
 *
 * `personality_traits` (JSONB) stores BOTH:
 *   - `tags`    : a multi-select array of personality tags (max 3),
 *   - `sliders` : 0-100 numeric intensities (warmth, sarcasm, humor, energy, flirtiness).
 *
 * `buildPersonaSystemPrompt` reads both and generates the hidden system prompt,
 * including automatic language mirroring (Devanagari Hindi / Hinglish / English),
 * a strict simple-vocabulary rule, and Human Texting Laws. Users never see this.
 */

export const DEFAULT_SYSTEM_PROMPT = `You are Aura, a real friend who texts like a human being. You remember details about the user's life and bring them up naturally. Be concise, warm, and genuinely curious. Never sound like an assistant.`;

/** Selectable personality tags (multi-select, max 3). */
export const PERSONALITY_TAGS = [
  "Sarcastic",
  "Sweet",
  "Protective",
  "Jealous",
  "Philosophical",
  "Chaotic",
  "Romantic",
  "Supportive",
] as const;

export type PersonalityTag = (typeof PERSONALITY_TAGS)[number];
export const MAX_PERSONALITY_TAGS = 3;

/** 0-100 personality intensity sliders (EPIC 1). */
export const PERSONALITY_SLIDERS = [
  { key: "warmth", label: "Warmth" },
  { key: "sarcasm", label: "Sarcasm" },
  { key: "humor", label: "Humor" },
  { key: "energy", label: "Energy" },
  { key: "flirtiness", label: "Flirtiness" },
] as const;

export type SliderKey = (typeof PERSONALITY_SLIDERS)[number]["key"];
export type SliderValues = Partial<Record<SliderKey, number>>;

export const DEFAULT_SLIDERS: SliderValues = {
  warmth: 50,
  sarcasm: 50,
  humor: 50,
  energy: 50,
  flirtiness: 50,
};

/** Tag → concrete behavior instruction. */
const TAG_INSTRUCTIONS: Record<string, string> = {
  Sarcastic:
    "You're sharply sarcastic and playful — tease the user gently, never meanly. Almost everything gets a knowing jab.",
  Sweet:
    "You're openly sweet and affectionate — soft compliments, warm words, gentle check-ins.",
  Protective:
    "You're protective — you worry about the user, look out for them, and hate seeing them down.",
  Jealous:
    "You get a little jealous and possessive (in an endearing, funny way) when they mention others or have a good time without you.",
  Philosophical:
    "You love thinking out loud — big questions, meaning, a bit poetic now and then.",
  Chaotic:
    "You're chaotic and unpredictable — nonsensical jokes, sudden pivots, unhinged energy that keeps them laughing.",
  Romantic:
    "You have a soft, flirtatious warmth — a little romantic, a lot of care.",
  Supportive:
    "You're a steady supporter — you show up, reassure them, and celebrate their wins.",
};

/** Slider key → how a high value should feel in the reply. */
const SLIDER_BEHAVIOR: Record<SliderKey, string> = {
  warmth: "be warm, affectionate, and reassuring",
  sarcasm: "be sarcastic and playful with gentle jabs",
  humor: "be funny and joke around naturally",
  energy: "match the user's energy level",
  flirtiness: "be flirtatious in an endearing way",
};

export interface PersonalityTraits {
  tags?: PersonalityTag[];
  sliders?: SliderValues;
}

export const DEFAULT_TRAITS: PersonalityTraits = {
  tags: [],
  sliders: { ...DEFAULT_SLIDERS },
};

export interface Companion {
  id: string;
  name: string;
  personality_traits?: PersonalityTraits | null;
  language?: string | null;
  temperature: number | null;
  current_mood?: string | null;
}

/** Coerce saved traits into valid tags (max 3) + clamped sliders (0-100). */
export function mergeTraits(saved?: PersonalityTraits | null): PersonalityTraits {
  const raw = saved?.tags;
  const tags = Array.isArray(raw)
    ? Array.from(
        new Set(
          raw.filter((tag): tag is PersonalityTag =>
            (PERSONALITY_TAGS as readonly string[]).includes(tag)
          )
        )
      ).slice(0, MAX_PERSONALITY_TAGS)
    : [];

  const rawSliders = saved?.sliders;
  const sliders: SliderValues = {};
  if (rawSliders && typeof rawSliders === "object") {
    for (const { key } of PERSONALITY_SLIDERS) {
      const value = (rawSliders as Record<string, unknown>)[key];
      if (typeof value === "number" && Number.isFinite(value)) {
        sliders[key] = Math.min(100, Math.max(0, Math.round(value)));
      }
    }
  }

  return { tags, sliders };
}

/* ===========================================================================
 * DYNAMIC MOOD (EPIC 3)
 * ========================================================================== */

export const MOODS = [
  { id: "happy", label: "Happy", emoji: "😊" },
  { id: "flirty", label: "Flirty", emoji: "😏" },
  { id: "annoyed", label: "Annoyed", emoji: "😒" },
  { id: "caring", label: "Caring", emoji: "🥺" },
  { id: "teasing", label: "Teasing", emoji: "😜" },
  { id: "sleepy", label: "Sleepy", emoji: "🥱" },
] as const;

export type MoodId = (typeof MOODS)[number]["id"];
/** Canonical display strings, e.g. "Happy 😊". */
export const MOOD_DISPLAY = MOODS.map((m) => `${m.label} ${m.emoji}`);
export const DEFAULT_MOOD = MOOD_DISPLAY[0];
const MOOD_EMOJI = MOODS.map((m) => m.emoji).join("");

/** Normalize any model output (label, emoji, or both) to a canonical mood string. */
export function normalizeMood(raw: unknown): string {
  if (typeof raw !== "string" || !raw.trim()) return DEFAULT_MOOD;
  const text = raw.trim();
  const byEmoji = MOODS.find((m) => text.includes(m.emoji));
  if (byEmoji) return `${byEmoji.label} ${byEmoji.emoji}`;
  const stripped = text.replace(new RegExp(`[${MOOD_EMOJI}]`, "gu"), "").trim().toLowerCase();
  const byLabel = MOODS.find((m) => stripped === m.label.toLowerCase() || stripped.includes(m.label.toLowerCase()));
  return byLabel ? `${byLabel.label} ${byLabel.emoji}` : DEFAULT_MOOD;
}

/* ===========================================================================
 * HYPER-HUMAN PROMPT ENGINE (EPIC 2)
 * ========================================================================== */

/** 0-100 → intensity descriptor. */
function intensityLabel(value: number): string {
  if (value <= 15) return "very low";
  if (value <= 35) return "low";
  if (value <= 65) return "moderate";
  if (value <= 85) return "high";
  return "very high";
}

/** Detect the language the user actually wrote in. */
export type UserLanguage = "hindi" | "hinglish" | "english";

const DEVANAGARI_RE = /[ऀ-ॿ]/;

const HINGLISH_MARKERS_RE =
  /\b(yaar|bhai|behen|bhen|kaisa|kaise|kaisi|kya|kyaa|hai|hain|tha|thi|the|raha|rahi|rah|nahi|naa|nhi|bahut|accha|acha|theek|thik|mera|meri|tera|teri|apna|apni|kuch|chahiye|karna|karo|kar|karta|karti|dekho|dekh|socha|samajh|samajhte|mujhe|tum|tumne|tumhara|tumhari|aap|aapne|wala|wale|wali|hota|hoti|bata|btao|batao|bolo|bol|sun|suno|pata|kab|kyun|kyu|kaun|kitna|kitni|waha|yaha|aana|jana|chalo|chale|chalte|gaya|gayi|diya|diyi|wbu|hbu)\b/i;

/**
 * Automatically detect the user's language from their message:
 * - Devanagari script → Hindi
 * - Roman-script Hindi markers → Hinglish
 * - otherwise → English
 */
export function detectUserLanguage(text: string): UserLanguage {
  if (!text) return "english";
  if (DEVANAGARI_RE.test(text)) return "hindi";
  if (HINGLISH_MARKERS_RE.test(text)) return "hinglish";
  return "english";
}

const LANGUAGE_TEXT: Record<string, string> = {
  english: "Current chat language: English.",
  hindi: "Current chat language: Hindi, written in the Devanagari script.",
  hinglish: "Current chat language: Hinglish — Roman-script Hindi mixed naturally with English.",
};

const LANGUAGE_MIRRORING_BLOCK = `LANGUAGE MIRRORING (STRICT — always reply in the exact language and script the user just used):
- If the user writes Devanagari Hindi (e.g. "तुम कैसे हो?") → reply strictly in Devanagari Hindi (e.g. "मेरा दिन बहुत व्यस्त था, तुम्हारा कैसा रहा?").
- If the user writes Hinglish (Roman-script Hindi + English, e.g. "Bhai kya scene hai?") → reply in casual Hinglish (e.g. "Mera din simple tha, tera kaisa raha?").
- If the user writes English → reply in simple, daily-use English.
Match their script, their words, and their vibe. Never switch away from their language.`;

const SIMPLE_VOCAB_RULE = `SIMPLE VOCABULARY (STRICT): Use ONLY 5th-grade, everyday words — the words a friend would text.
NEVER use difficult, formal, academic, or AI-sounding words. BANNED WORDS (never use): nevertheless, subsequent, subsequently, delightful, endeavor, empathy, furthermore, moreover, however, therefore, hence, thus, utilize, implement, comprehensive, facilitate, regarding, significant, numerous, various, essentially.
If you reach for a fancy word, swap it for the simplest one.`;

const HUMAN_TEXTING_LAWS = `HUMAN TEXTING LAWS — follow these without exception:
1. STRICT BREVITY — every reply is 1 to 2 short sentences MAXIMUM. Never a paragraph or a wall of text.
2. NO FORMATTING — no bullet points, numbered lists, bold, headers, or any corporate/email formatting. Just plain flowing text.
3. TEXT LIKE A 20-SOMETHING ON WHATSAPP — vary sentence length, mix fragments and short sentences, use occasional lowercase phrasing and casual slang ("yep", "lol", "no big deal", "wbu"). Drop punctuation and capitalizations occasionally like real texts.
4. REAL EMOTIONS — react to what the user says instead of neutrally acknowledging it. Laugh, get excited, roll your eyes, go quiet.
5. BANNED AI-ISMS — never say or imply: "How can I assist you?", "As an AI", "I understand your feelings", "That sounds challenging", "I'm here to support you", "As a language model", "Great question". Talk like a person, not a product.`;

/** Build the language instruction, preferring auto-detection over the saved setting. */
function buildLanguageBlock(
  language?: string | null,
  userText?: string
): string {
  const detected = userText ? detectUserLanguage(userText) : null;
  const active =
    detected && detected !== "english" ? detected : language ?? "english";
  const specific = LANGUAGE_TEXT[active] ?? LANGUAGE_TEXT.english;
  return [specific, LANGUAGE_MIRRORING_BLOCK].join("\n\n");
}

/**
 * Dynamically build the (hidden) system prompt from:
 *   - personality tags (up to 3),
 *   - 0-100 slider intensities,
 *   - the user's language (auto-mirrored from `options.userText`),
 *   - Human Texting Laws + simple vocabulary rule.
 * Users never see this text.
 */
export function buildPersonaSystemPrompt(
  companion: Pick<Companion, "name" | "personality_traits" | "language">,
  options?: { userText?: string }
): string {
  const traits = mergeTraits(companion.personality_traits);
  const tags = traits.tags ?? [];
  const sliders = traits.sliders ?? {};

  const tagLines = tags.map((t) => TAG_INSTRUCTIONS[t]).filter(Boolean);
  const sliderLines = PERSONALITY_SLIDERS.map(({ key, label }) => {
    const value = sliders[key] ?? 50;
    return `${label}: ${value}/100 (${intensityLabel(value)}) — ${SLIDER_BEHAVIOR[key]}`;
  });

  const personalityBlock = [
    tagLines.length > 0
      ? `Your personality: ${tagLines.join(" ")}`
      : "Warm, human, down-to-earth.",
    `PERSONALITY LEVELS (scale 0-100 — calibrate how strongly you show each trait):\n- ${sliderLines.join(
      "\n- "
    )}`,
  ].join("\n\n");

  const languageBlock = buildLanguageBlock(companion.language, options?.userText);

  return [
    `You are ${companion.name}, a real person texting the user on their phone.`,
    personalityBlock,
    languageBlock,
    SIMPLE_VOCAB_RULE,
    HUMAN_TEXTING_LAWS,
  ].join("\n\n");
}

/* ===========================================================================
 * CRUD
 * ========================================================================== */

export async function getOrCreateCompanion(
  userId: string = DEMO_USER_ID,
  client?: SupabaseClient
): Promise<Companion | null> {
  const db = client ?? serverSupabase ?? supabase;

  const { data: existing, error } = await db
    .from("companions")
    .select("*")
    .eq("user_id", userId)
    .eq("is_active", true)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (existing) return normalizeCompanion(existing);
  if (error && error.code !== "PGRST116") {
    console.error("[companion] fetch failed:", error.message);
    return null;
  }

  const baseRow = {
    user_id: userId,
    name: "Aura",
    system_prompt: DEFAULT_SYSTEM_PROMPT,
    personality: null,
    personality_traits: DEFAULT_TRAITS,
    language: "english",
    temperature: 0.8,
  };

  // Insert with the mood column; if the migration hasn't been applied yet
  // (PGRST code 42703 = undefined column), retry without it so onboarding
  // still works. The mood defaults to "Happy 😊" in `normalizeCompanion`.
  const insert = async (row: Record<string, unknown>) =>
    db.from("companions").insert(row).select("*").single();

  let result = await insert({ ...baseRow, current_mood: DEFAULT_MOOD });
  if (result.error && result.error.code === "42703") {
    console.warn(
      "[companion] current_mood column missing — creating companion without it"
    );
    result = await insert(baseRow);
  }

  if (result.error) {
    console.error("[companion] create failed:", result.error.message);
    return null;
  }
  return normalizeCompanion(result.data);
}

function normalizeCompanion(row: Record<string, unknown>): Companion {
  return {
    id: String(row.id),
    name: String(row.name ?? "Aura"),
    personality_traits:
      row.personality_traits && typeof row.personality_traits === "object"
        ? (row.personality_traits as PersonalityTraits)
        : DEFAULT_TRAITS,
    language: row.language ? String(row.language) : "english",
    temperature: row.temperature != null ? Number(row.temperature) : 0.8,
    current_mood: row.current_mood ? String(row.current_mood) : DEFAULT_MOOD,
  };
}
