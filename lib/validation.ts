import { z } from "zod";
import { PREMIUM_COSTS } from "./diamonds";

/**
 * STRICT INPUT VALIDATION (EPIC 2 — Zero Trust)
 *
 * Every incoming payload to an API route is validated against a schema before
 * any business logic runs. Unknown keys are rejected (`.strict()`), lengths are
 * capped, and types are exact. Anything that fails → the route returns 400 and
 * the request is never processed.
 */

const MAX_MESSAGE_LEN = 4000; // single chat message cap (chars)
const MAX_HISTORY = 50; // messages the client may send in one request
const MAX_TAGS = 3; // must match MAX_PERSONALITY_TAGS in lib/companion.ts

// Conservative RFC-ish email pattern (server-side gate; Supabase still does the
// authoritative check on signup).
export const emailSchema = z
  .string()
  .trim()
  .min(3)
  .max(320)
  .regex(
    /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/,
    "A valid email address is required"
  );

const passwordSchema = z
  .string()
  .min(6, "Password must be at least 6 characters")
  .max(128);

/* ---------------------------------------------------------------------------
 * /api/chat
 * ------------------------------------------------------------------------- */

export const chatMessagePartSchema = z.object({
  type: z.string().max(20).optional(),
  text: z.string().max(MAX_MESSAGE_LEN).optional(),
});

export const chatMessageSchema = z.object({
  role: z.enum(["system", "user", "assistant"]),
  content: z.string().max(MAX_MESSAGE_LEN).optional(),
  parts: z.array(chatMessagePartSchema).max(MAX_HISTORY).optional(),
});

export const chatRequestSchema = z
  .object({
    messages: z.array(chatMessageSchema).min(1).max(MAX_HISTORY),
    premium: z
      .enum(Object.keys(PREMIUM_COSTS) as [string, ...string[]])
      .optional(),
  })
  .strict();

export type ChatRequest = z.infer<typeof chatRequestSchema>;

/* ---------------------------------------------------------------------------
 * /api/companion  (PATCH)
 * ------------------------------------------------------------------------- */

export const personalityTraitsSchema = z
  .object({
    tags: z
      .array(z.string().min(1).max(30))
      .max(MAX_TAGS)
      .optional(),
    sliders: z
      .object({
        warmth: z.number().min(0).max(100).optional(),
        sarcasm: z.number().min(0).max(100).optional(),
        humor: z.number().min(0).max(100).optional(),
        energy: z.number().min(0).max(100).optional(),
        flirtiness: z.number().min(0).max(100).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export const companionPatchSchema = z
  .object({
    name: z.string().trim().min(1).max(20).optional(),
    personality_traits: personalityTraitsSchema.optional(),
    onboarded: z.boolean().optional(),
  })
  .strict();

export type CompanionPatch = z.infer<typeof companionPatchSchema>;

/* ---------------------------------------------------------------------------
 * /api/diamonds  (POST)
 * ------------------------------------------------------------------------- */

export const diamondsActionSchema = z
  .object({
    action: z.enum(["claim", "purchase"]),
    amount: z.number().int().min(1).max(10000).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.action === "purchase" && val.amount === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "amount is required for purchases",
        path: ["amount"],
      });
    }
  });

export type DiamondsAction = z.infer<typeof diamondsActionSchema>;

/* ---------------------------------------------------------------------------
 * Shared helpers
 * ------------------------------------------------------------------------- */

export { passwordSchema };
