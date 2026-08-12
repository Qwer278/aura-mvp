/**
 * Aura — Proactive Engine (the ambient-context hook).
 *
 * A standalone worker that simulates Aura reaching out on her own:
 *   1. Loads ambient context (dummy weather + local time).
 *   2. Finds users who haven't messaged Aura in a while ("stale").
 *   3. Generates a contextual, natural opener from Aura using the LLM.
 *   4. Writes it into `messages` and records a proactive memory.
 *
 * Run it:
 *   npm run worker:proactive                 # live run
 *   npm run worker:proactive -- --dry-run    # show what WOULD be sent
 *   npm run worker:proactive -- --user <uuid># target a specific user
 *
 * This is a script (not an API route) so it can be invoked by cron / a queue.
 */

import "./_loadenv"; // must be first — loads .env.local before lib modules evaluate
import { createClient } from "@supabase/supabase-js";
import { generateText } from "ai";
import { google } from "@ai-sdk/google";
import { storeMemory } from "../lib/memory";
import { buildPersonaSystemPrompt, type Companion } from "../lib/companion";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
const STALE_HOURS = 6; // message a user if their last message is older than this
const MAX_PROACTIVE = 5; // safety cap per run
const DRY_RUN = process.argv.includes("--dry-run");
const targetUser = argValue("--user");

function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i !== -1 ? process.argv[i + 1] : undefined;
}

// ---------------------------------------------------------------------------
// Ambient context (dummy for the demo — swap for a real weather/calendar API)
// ---------------------------------------------------------------------------
const WEATHER_CONDITIONS = [
  "sunny and 74°F",
  "overcast and 61°F",
  "a light drizzle, 58°F",
  "clear and crisp, 48°F",
  "humid, 82°F",
] as const;

function timeOfDayGreeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "late night";
  if (h < 12) return "morning";
  if (h < 17) return "afternoon";
  if (h < 21) return "evening";
  return "night";
}

/** Deterministic pseudo-random weather for a user so it's stable across runs. */
function dummyWeather(userId: string): string {
  let seed = 0;
  for (const ch of userId) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  return WEATHER_CONDITIONS[seed % WEATHER_CONDITIONS.length];
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "Missing Supabase env vars. Copy .env.local.example to .env.local and set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY."
    );
  }
  if (!process.env.GOOGLE_API_KEY && !process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    throw new Error("Missing Google Gemini API key in .env.local");
  }

  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const now = new Date();
  const greeting = timeOfDayGreeting();
  console.log(`[proactive] ${now.toISOString()} (${greeting}) — ${
    DRY_RUN ? "DRY RUN" : "LIVE"
  }`);

  // --- 1. Find stale users ------------------------------------------------
  const { data: companions, error: cErr } = await db
    .from("companions")
    .select("id, name, user_id, personality_traits, language, temperature")
    .eq("is_active", true);

  if (cErr) throw new Error(`companions fetch failed: ${cErr.message}`);

  const userIds = Array.from(
    new Set(companions.map((c: { user_id: string }) => c.user_id))
  ).filter((uid) => !targetUser || uid === targetUser);

  const stale: Array<{ userId: string; hoursAgo: number }> = [];
  for (const uid of userIds) {
    const { data: last } = await db
      .from("messages")
      .select("created_at")
      .eq("user_id", uid)
      .eq("role", "user")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const hoursAgo = last
      ? (now.getTime() - new Date(last.created_at).getTime()) / 3_600_000
      : Number.POSITIVE_INFINITY; // brand-new user, never messaged

    if (hoursAgo >= STALE_HOURS) stale.push({ userId: uid, hoursAgo });
  }

  console.log(
    `[proactive] ${stale.length} stale user(s) found (threshold: ${STALE_HOURS}h).`
  );
  const targets = stale.slice(0, MAX_PROACTIVE);

  for (const { userId, hoursAgo } of targets) {
    const companion = companions.find(
      (c: { user_id: string }) => c.user_id === userId
    );
    if (!companion) continue;

    const weather = dummyWeather(userId);

    // --- 2. Build ambient context + generate the opener --------------------
    const context = `
Ambient context right now:
- Time of day: ${greeting}
- Local weather where the user is: ${weather}
- It has been ~${Math.round(hoursAgo)} hours since the user last wrote.
`;

    const { text } = await generateText({
      model: google(process.env.AI_MODEL ?? "gemini-3.5-flash-lite"),
      temperature: 0.8,
      messages: [
        {
          role: "system",
          content: buildPersonaSystemPrompt(
            companion as Pick<
              Companion,
              "name" | "personality_traits" | "language"
            >
          ),
        },
        {
          role: "user",
          content: [
            context,
            `Write a SHORT (1-3 sentences) proactive message to start a conversation.`,
            `Reference the current time/weather subtly to feel ambient and alive.`,
            `Do not greet with a generic "hey" — be specific and warm.`,
            `Output ONLY the message text, no quotes.`,
          ].join("\n"),
        },
      ],
    });

    const message = text.trim();
    console.log(`\n[proactive] -> user ${userId} (${companion.name}):\n  ${message}`);

    if (DRY_RUN) continue;

    // --- 3. Persist the message + memory -----------------------------------
    const { error: insErr } = await db.from("messages").insert({
      companion_id: companion.id,
      user_id: userId,
      role: "assistant",
      content: message,
    });
    if (insErr) {
      console.error(`[proactive] insert failed for ${userId}: ${insErr.message}`);
      continue;
    }

    await storeMemory(`Aura proactively messaged about the ${greeting} (${weather}).`, {
      userId,
      companionId: companion.id,
      source: "proactive",
      metadata: { weather, time_of_day: greeting },
      importance: 1,
    });
  }

  console.log(`\n[proactive] done.`);
}

// ---------------------------------------------------------------------------
// Bootstrap (env loaded by ./_loadenv import above)
// ---------------------------------------------------------------------------
main().catch((err) => {
  console.error("[proactive] fatal:", err.message);
  process.exit(1);
});
