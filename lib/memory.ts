import type { SupabaseClient } from "@supabase/supabase-js";
import { serverSupabase, supabase, DEMO_USER_ID } from "./supabase";
import { getEmbedding } from "./embeddings";

/** Pick a client: prefer an explicitly-provided (authenticated) one. */
function pickClient(client?: SupabaseClient): SupabaseClient {
  return client ?? serverSupabase ?? supabase;
}

/** Google key may be set under either name. */
function hasGoogleKey(): boolean {
  return Boolean(
    process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY
  );
}

/**
 * Aura — long-term memory (RAG).
 *
 * Every user message flows through here:
 *   1. The user's message is embedded (vector).
 *   2. `search_memories` (a Postgres function in schema.sql) finds the most
 *      similar past memories via cosine similarity on the pgvector column.
 *   3. Matches are formatted into a block that gets appended to the system
 *      prompt, so the model "remembers" the user across sessions.
 *   4. Important new facts can be written back as new memories.
 */

export interface Memory {
  id: string;
  content: string;
  source: string | null;
  metadata: Record<string, unknown> | null;
  importance: number;
  similarity: number | null;
}

/**
 * Retrieve the top-K most relevant memories for a user given a query string.
 * Uses the Postgres `search_memories` function (cosine similarity, pgvector).
 */
export async function retrieveMemories(
  query: string,
  options: {
    userId?: string;
    matchCount?: number;
    minImportance?: number;
    client?: SupabaseClient;
  } = {}
): Promise<Memory[]> {
  const userId = options.userId ?? DEMO_USER_ID;
  const matchCount = options.matchCount ?? 8;
  const minImportance = options.minImportance ?? 1;

  // No embedding model configured yet -> no memories retrievable. Fail soft.
  if (!hasGoogleKey()) return [];

  const embedding = await getEmbedding(query);
  const client = pickClient(options.client);

  const { data, error } = await client.rpc("search_memories", {
    p_user_id: userId,
    p_query_embedding: embedding,
    p_match_count: matchCount,
    p_importance: minImportance,
  });

  if (error) {
    console.error("[memory] retrieval failed:", error.message);
    return [];
  }

  return (data ?? []) as Memory[];
}

/**
 * Persist a fact as a new long-term memory (embeds + inserts).
 */
export async function storeMemory(
  content: string,
  options: {
    userId?: string;
    companionId?: string;
    source?: "chat" | "proactive" | "profile" | "manual";
    metadata?: Record<string, unknown>;
    importance?: number;
    client?: SupabaseClient;
  } = {}
): Promise<boolean> {
  if (!hasGoogleKey()) return false;

  const userId = options.userId ?? DEMO_USER_ID;
  const embedding = await getEmbedding(content);
  const client = pickClient(options.client);

  const { error } = await client.from("memories").insert({
    user_id: userId,
    companion_id: options.companionId ?? null,
    content,
    source: options.source ?? "chat",
    metadata: options.metadata ?? {},
    embedding,
    importance: options.importance ?? 1,
  });

  if (error) {
    console.error("[memory] store failed:", error.message);
    return false;
  }
  return true;
}

/**
 * Render retrieved memories into the block appended to the system prompt.
 * Kept small so a strong system prompt still dominates the conversation.
 */
export function formatMemoriesForPrompt(memories: Memory[]): string {
  if (memories.length === 0) return "";

  const lines = memories.map((m, i) => {
    const imp = m.importance > 1 ? ` [importance ${m.importance}]` : "";
    const src = m.source && m.source !== "chat" ? ` (from ${m.source})` : "";
    return `${i + 1}. ${m.content.trim()}${imp}${src}`;
  });

  return (
    "\n\n[Long-term memory — things the user has told you before. Use them naturally, don't quote verbatim.]\n" +
    lines.join("\n")
  );
}
