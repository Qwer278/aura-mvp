import type { SupabaseClient } from "@supabase/supabase-js";
import {
  streamText,
  createUIMessageStream,
  createUIMessageStreamResponse,
  parsePartialJson,
} from "ai";
import { google } from "@ai-sdk/google";
import { resolveUser } from "@/lib/user";
import {
  getOrCreateCompanion,
  buildPersonaSystemPrompt,
  normalizeMood,
  DEFAULT_MOOD,
  MOOD_DISPLAY,
  type Companion,
} from "@/lib/companion";
import {
  getDiamonds,
  deductDiamonds,
  PREMIUM_COSTS,
} from "@/lib/diamonds";
import {
  retrieveMemories,
  storeMemory,
  formatMemoriesForPrompt,
  type Memory,
} from "@/lib/memory";

export const runtime = "nodejs";

/** EPIC 3 — the exact mood set the model chooses from, shown to the LLM. */
const JSON_OUTPUT_RULE = `OUTPUT FORMAT (STRICT) — respond ONLY with a single JSON object, no markdown, no code fences, no extra text:
{"reply": "...", "mood": "Happy 😊"}
- "reply": your actual reply to the user, following every rule above (brevity, simple words, their language).
- "mood": exactly one of these: ${MOOD_DISPLAY.join(", ")}. Choose based on how the user treated you this message AND make it match the emotional tone of the "reply" you just wrote. If your reply comforts or cares for them, pick "Caring 🥺"; if it teases playfully, "Teasing 😜"; if it's warm and positive, "Happy 😊". Never report a neutral/happy mood when the reply you wrote is clearly caring, annoyed, flirty, or sleepy.`;

/**
 * POST /api/chat
 *
 * Streams a chat response from Aura. Before generating, it:
 *   1. Loads the user's companion (system prompt).
 *   2. Retrieves relevant long-term memories via pgvector cosine similarity.
 *   3. Builds a system prompt that injects that memory context.
 *   4. Persists the exchange (messages) and writes the user's words into memory
 *      for future retrieval.
 *
 * EPIC 3 — the model returns ONE structured JSON `{"reply", "mood"}`. We stream
 * only the `reply` to the client (progressive JSON parsing keeps the typing
 * effect) and persist `mood` to `companions.current_mood` when the reply ends.
 */
export async function POST(req: Request) {
  // Require an authenticated user. When a session exists we use the RLS-enforced
  // SSR client for ALL reads/writes so a user can only touch their own rows.
  // In DEMO_MODE (local dev) an unauthenticated caller falls back to the demo
  // user; in production there is no fallback, so unknown callers get a 401.
  const user = await resolveUser();
  if (!user) {
    return new Response(JSON.stringify({ error: "Authentication required" }), {
      status: 401,
    });
  }
  const userId = user.userId;
  const client = user.client;

  const body = await req.json().catch(() => ({}));
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const premium = body.premium;
  const coreMessages = toCoreMessages(messages).slice(-20);
  const userText =
    [...coreMessages].reverse().find((message) => message.role === "user")
      ?.content.trim() ?? "";

  if (!userText) {
    return new Response(JSON.stringify({ error: "A user message is required" }), {
      status: 400,
    });
  }

  // --- EPIC 3: pay-per-message diamond gate ----------------------------------
  // Every message costs 1 diamond; premium features add a surcharge on top.
  const MESSAGE_COST = 1;
  const premiumCost =
    premium && typeof premium === "string" ? PREMIUM_COSTS[premium] : 0;

  if (premium && typeof premium === "string" && !premiumCost) {
    return new Response(
      JSON.stringify({ error: "Unknown premium feature" }),
      { status: 400 }
    );
  }

  const balance = await getDiamonds(userId, client);
  const required = MESSAGE_COST + premiumCost;
  if (balance < required) {
    return new Response(
      JSON.stringify({
        error: "Not enough diamonds",
        required,
        balance,
        topUp: true,
      }),
      { status: 402 }
    );
  }
  try {
    await deductDiamonds(
      userId,
      required,
      premium ? `message+${premium}` : "message",
      client
    );
  } catch (error) {
    console.error("[chat] diamond deduct failed:", (error as Error).message);
    return new Response(
      JSON.stringify({ error: "Could not charge diamonds. Please try again." }),
      { status: 500 }
    );
  }

  // --- 1. Companion / persona ------------------------------------------------
  const companion = await getOrCreateCompanion(userId, client);
  if (!companion) {
    return new Response(JSON.stringify({ error: "No companion available" }), {
      status: 500,
    });
  }

  // Persist the user's turn before any Gemini request. A failed write must not
  // result in a reply the user cannot see in their retained conversation.
  const { error: userMessageError } = await client.from("messages").insert({
    companion_id: companion.id,
    user_id: userId,
    role: "user",
    content: userText,
  });
  if (userMessageError) {
    console.error("[chat] user message insert failed:", userMessageError.message);
    return new Response(JSON.stringify({ error: "Could not save your message" }), {
      status: 500,
    });
  }

  // --- 2. RAG: pull relevant long-term memory for the latest user message -----
  const memories = await retrieveMemories(userText, {
    userId,
    matchCount: 8,
    client,
  });

  // --- 3. Assemble system prompt with injected memory -------------------------
  const system = buildSystemPrompt(companion, userId, memories, userText);

  // --- 4. Stream the reply ----------------------------------------------------
  // Single Gemini call returns `{"reply": "...", "mood": "..."}`. We stream the
  // `reply` substring to the client as the JSON is parsed incrementally, so the
  // typewriter effect is preserved and the mood arrives in the same response.
  const result = streamText({
    model: google(process.env.AI_MODEL ?? "gemini-3.5-flash-lite"),
    system,
    temperature: companion.temperature ?? 0.7,
    messages: coreMessages,
  });

  const uiStream = createUIMessageStream({
    onError: () => "Aura couldn't finish that reply. Try again?",
    execute: async ({ writer }) => {
      const id = crypto.randomUUID();
      let buffer = "";
      let lastLen = 0;
      let reply = "";
      let mood = DEFAULT_MOOD;

      writer.write({ type: "text-start", id });
      try {
        for await (const delta of result.textStream) {
          buffer += delta;
          const { value } = await parsePartialJson(buffer);
          const candidate = readReply(value);
          if (typeof candidate === "string") {
            const next = candidate.slice(lastLen);
            if (next) writer.write({ type: "text-delta", id, delta: next });
            lastLen = candidate.length;
          }
        }

        // Final parse: capture the complete reply + mood, flush any tail.
        const { value } = await parsePartialJson(buffer);
        const parsed =
          value && typeof value === "object" && !Array.isArray(value)
            ? (value as { reply?: unknown; mood?: unknown })
            : {};
        reply =
          typeof parsed.reply === "string" && parsed.reply.trim()
            ? parsed.reply.trim()
            : stripFences(buffer);
        mood = normalizeMood(parsed.mood);

        const tail = reply.slice(lastLen);
        if (tail) writer.write({ type: "text-delta", id, delta: tail });

        // Persist the reply + mood BEFORE signaling the end of the message. The
        // client treats the terminal state as "done" and then re-reads the mood
        // from the DB — so the write must land first or it can read stale data.
        await persistExchange(userId, companion.id, reply, mood, userText, client);

        // Also push the chosen mood to the client inside the same stream, so the
        // header badge updates instantly and stays correct even if the DB write
        // is slow or the `current_mood` column is missing. The client listens
        // for the `data-mood` part via useChat's `onData`.
        writer.write({ type: "data-mood", id, data: mood });

        writer.write({ type: "text-end", id });
      } catch (error) {
        console.error("[chat] stream failed:", (error as Error).message);
        writer.write({ type: "text-end", id });
      }
    },
  });

  return createUIMessageStreamResponse({ stream: uiStream });
}

/** Extract the `reply` field from a partially-parsed JSON value, if any. */
function readReply(value: unknown): unknown {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    if (typeof record.reply === "string") return record.reply;
  }
  return undefined;
}

/** If the model ignored JSON, strip any code fences around the raw text. */
function stripFences(text: string): string {
  return text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/g, "");
}

/** Persist the exchange after the stream completes (best-effort). */
async function persistExchange(
  userId: string,
  companionId: string,
  reply: string,
  mood: string,
  userText: string,
  client: SupabaseClient
): Promise<void> {
  try {
    if (reply) {
      await client.from("messages").insert({
        companion_id: companionId,
        user_id: userId,
        role: "assistant",
        content: reply,
      });

      // Persist the user's words into long-term memory for future retrieval.
      if (
        userText &&
        (process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY)
      ) {
        await storeMemory(userText, {
          userId,
          companionId,
          source: "chat",
          metadata: { topic: "conversation" },
          importance: 1,
          client,
        });
      }
    }

    // EPIC 3 — update Aura's current mood in Supabase.
    await client
      .from("companions")
      .update({ current_mood: mood })
      .eq("id", companionId)
      .eq("user_id", userId);
  } catch (error) {
    console.error("[chat] persist failed:", (error as Error).message);
  }
}

/**
 * Compose the final system prompt:
 * hyper-human persona (tags + sliders + language mirroring) + current mood +
 * retrieved long-term memory + strict JSON output rule.
 */
function buildSystemPrompt(
  companion: Companion,
  userId: string,
  memories: Memory[],
  userText: string
): string {
  const persona = buildPersonaSystemPrompt(companion, { userText });
  const memoryBlock = formatMemoriesForPrompt(memories);
  const moodLine = `Aura's mood right now: ${companion.current_mood ?? DEFAULT_MOOD}. After seeing how the user treated her this message, pick Aura's NEXT mood.`;

  return [
    persona,
    `(You are texting the user with id ${userId}.)`,
    moodLine,
    memoryBlock,
    JSON_OUTPUT_RULE,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Normalize the messages the client sends (UIMessage parts) into core
 * `{ role, content }` messages that the AI SDK understands.
 */
type CoreRole = "system" | "user" | "assistant";

function toCoreMessages(
  messages: Array<{ role: string; content?: string; parts?: Array<{ type: string; text?: string }> }>
): Array<{ role: CoreRole; content: string }> {
  return messages.map((m) => {
    const text =
      m.content ??
      (Array.isArray(m.parts)
        ? m.parts
            .map((p) => (p.type === "text" ? p.text : ""))
            .join("")
        : "");
    const role = (["system", "user", "assistant"].includes(m.role)
      ? m.role
      : "user") as CoreRole;
    return { role, content: text };
  });
}
