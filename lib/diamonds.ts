import type { SupabaseClient } from "@supabase/supabase-js";
import { serverSupabase, supabase, DEMO_USER_ID } from "./supabase";

/**
 * Diamond Economy.
 *
 * Server-side ledger helpers. A user's balance lives on `profiles.diamonds`;
 * every change is recorded in `diamond_transactions`.
 *
 * Balance mutations are ATOMIC — they go through the Postgres functions
 * `mutate_diamonds` / `claim_daily_reward` (schema.sql) which use a
 * conditional `UPDATE` / row lock, so two concurrent requests cannot
 * double-spend or double-claim. If the functions aren't deployed yet, we fall
 * back to the old read-then-write path so older databases keep working.
 */

// Streak-scaled daily reward: day 1 = 3, +1 each day, max 9.
export const DAILY_REWARD_BASE = 3;
export const DAILY_REWARD_MAX = 9;
export const DAILY_REWARD_COOLDOWN_MS = 24 * 60 * 60 * 1000;

/** Premium feature → diamond cost. */
export const PREMIUM_COSTS: Record<string, number> = {
  deep_memory: 10, // Deep Memory Retrieval
  proactive_checkin: 15, // Instant Proactive Check-in
};

function resolveClient(client?: SupabaseClient): SupabaseClient {
  return client ?? serverSupabase ?? supabase;
}

export interface DiamondSnapshot {
  balance: number;
  streak: number;
}

export interface ClaimResult {
  ok: boolean;
  balance: number;
  reward: number;
  streak: number;
  alreadyClaimed: boolean;
}

/** Current diamond balance and daily streak (both default to 0). */
export async function getDiamondSnapshot(
  userId: string = DEMO_USER_ID,
  client?: SupabaseClient
): Promise<DiamondSnapshot> {
  const db = resolveClient(client);
  const { data } = await db
    .from("profiles")
    .select("diamonds, daily_streak")
    .eq("id", userId)
    .maybeSingle();

  return {
    balance: data?.diamonds ?? 0,
    streak: data?.daily_streak ?? 0,
  };
}

/** Current diamond balance (defaults to 0 if no profile row yet). */
export async function getDiamonds(
  userId: string = DEMO_USER_ID,
  client?: SupabaseClient
): Promise<number> {
  return (await getDiamondSnapshot(userId, client)).balance;
}

/** True if the user can afford `amount` diamonds. */
export async function canAfford(
  amount: number,
  userId: string = DEMO_USER_ID,
  client?: SupabaseClient
): Promise<boolean> {
  return (await getDiamonds(userId, client)) >= amount;
}

/**
 * Apply a delta (credit + / debit -) atomically via `mutate_diamonds`.
 * Throws "Insufficient diamonds" if the balance would go negative.
 */
async function mutate(
  userId: string,
  delta: number,
  reason: string,
  client?: SupabaseClient
): Promise<number> {
  const db = resolveClient(client);
  const { data, error } = await db.rpc("mutate_diamonds", {
    p_user_id: userId,
    p_delta: delta,
    p_reason: reason,
  });

  if (!error) return data as number;

  if (error.code === "P0001" || /insufficient/i.test(error.message)) {
    throw new Error("Insufficient diamonds");
  }
  // Function not deployed on this database → legacy read-then-write path.
  return mutateLegacy(userId, delta, reason, db);
}

/** Legacy non-atomic mutation (fallback only). */
async function mutateLegacy(
  userId: string,
  delta: number,
  reason: string,
  db: SupabaseClient
): Promise<number> {
  const { data } = await db
    .from("profiles")
    .select("diamonds")
    .eq("id", userId)
    .maybeSingle();
  const balance = (data?.diamonds ?? 0) + delta;
  if (balance < 0) throw new Error("Insufficient diamonds");

  const { error } = await db
    .from("profiles")
    .update({ diamonds: balance })
    .eq("id", userId);
  if (error) throw error;

  const { error: txnErr } = await db.from("diamond_transactions").insert({
    user_id: userId,
    amount: delta,
    reason,
    balance_after: balance,
  });
  if (txnErr) throw txnErr;

  return balance;
}

/** Credit diamonds. Returns the new balance. */
export function addDiamonds(
  userId: string,
  amount: number,
  reason: string,
  client?: SupabaseClient
): Promise<number> {
  return mutate(userId, Math.abs(amount), reason, client);
}

/** Deduct diamonds. Throws if the balance would go negative. */
export function deductDiamonds(
  userId: string,
  amount: number,
  reason: string,
  client?: SupabaseClient
): Promise<number> {
  return mutate(userId, -Math.abs(amount), reason, client);
}

/**
 * Claim the streak-based daily reward (once per 24h).
 * - If the last claim was > 48h ago, the streak resets to 0.
 * - Reward = min(3 + current_streak, 9); then the streak increments.
 *
 * Uses `claim_daily_reward` (row-locked, atomic) so two concurrent claims
 * can't both pass the cooldown check.
 */
export async function claimDailyReward(
  userId: string = DEMO_USER_ID,
  client?: SupabaseClient
): Promise<ClaimResult> {
  const db = resolveClient(client);
  const { data, error } = await db.rpc("claim_daily_reward", {
    p_user_id: userId,
  });

  if (!error && data && typeof data === "object") {
    const r = data as {
      ok?: boolean;
      already_claimed?: boolean;
      balance?: number;
      reward?: number;
      streak?: number;
    };
    return {
      ok: r.ok === true,
      alreadyClaimed: r.already_claimed === true,
      balance: r.balance ?? 0,
      reward: r.reward ?? 0,
      streak: r.streak ?? 0,
    };
  }

  // Function not deployed → legacy read-then-write claim.
  return claimDailyRewardLegacy(userId, db);
}

/** Legacy non-atomic daily claim (fallback only). */
async function claimDailyRewardLegacy(
  userId: string,
  db: SupabaseClient
): Promise<ClaimResult> {
  const { data: profile } = await db
    .from("profiles")
    .select("diamonds, daily_streak, last_daily_claim")
    .eq("id", userId)
    .maybeSingle();

  const now = Date.now();
  let streak = profile?.daily_streak ?? 0;
  const lastClaim = profile?.last_daily_claim
    ? new Date(profile.last_daily_claim).getTime()
    : null;

  // Already claimed within 24h.
  if (lastClaim && now - lastClaim < DAILY_REWARD_COOLDOWN_MS) {
    return {
      ok: false,
      alreadyClaimed: true,
      balance: profile?.diamonds ?? 0,
      reward: 0,
      streak,
    };
  }

  // Missed more than 48h → streak resets to 0.
  if (lastClaim && now - lastClaim > 48 * 60 * 60 * 1000) {
    streak = 0;
  }

  const reward = Math.min(DAILY_REWARD_BASE + streak, DAILY_REWARD_MAX);
  const newStreak = streak + 1;
  const balance = (profile?.diamonds ?? 0) + reward;

  const { error } = await db
    .from("profiles")
    .update({
      diamonds: balance,
      daily_streak: newStreak,
      last_daily_claim: new Date(now).toISOString(),
    })
    .eq("id", userId);
  if (error) throw error;

  await db.from("diamond_transactions").insert({
    user_id: userId,
    amount: reward,
    reason: "daily_reward",
    balance_after: balance,
  });

  return { ok: true, alreadyClaimed: false, balance, reward, streak: newStreak };
}
