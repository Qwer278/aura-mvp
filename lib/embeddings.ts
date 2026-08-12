import { embed } from "ai";
import { google } from "@ai-sdk/google";

/**
 * Aura — embedding helpers.
 *
 * Uses Google Gemini `gemini-embedding-001` pinned to 768 dims via
 * `outputDimensionality`, matching the `vector(768)` column in schema.sql.
 * If you change the model/dimensions, update BOTH this file and the schema
 * (plus the `search_memories` function signature).
 */

const EMBEDDING_MODEL = "gemini-embedding-001";

export const EMBEDDING_DIMENSIONS = 768;

/**
 * Produce a single embedding vector for `value`.
 * Returns a plain number[] ready to store in the `memories.embedding` column.
 */
export async function getEmbedding(value: string): Promise<number[]> {
  const { embedding } = await embed({
    model: google.textEmbeddingModel(EMBEDDING_MODEL),
    value,
    providerOptions: {
      google: { outputDimensionality: EMBEDDING_DIMENSIONS },
    },
  });
  return embedding;
}

/**
 * Embed many strings in one call. Used when ingesting a conversation into
 * long-term memory in bulk.
 */
export async function getEmbeddings(values: string[]): Promise<number[][]> {
  return Promise.all(values.map((v) => getEmbedding(v)));
}
