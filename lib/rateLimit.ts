import type { SupabaseClient } from "@supabase/supabase-js";
import { serverSupabase, supabase } from "./supabase";

/**
 * CONFIGURABLE RATE LIMITING (EPIC 1)
 *
 * Fixed-window counter + EXPONENTIAL BACKOFF (no hard lockout):
 *   - While a key is in backoff, every request is rejected (429).
 *   - After `windowMs`, the window resets; a request that still exceeds the
 *     limit doubles the backoff (1m → 2m → 4m → … capped at backoffMaxMs).
 *   - Success within the window keeps failures as-is (consecutive violations
 *     reset to 0, so a recovered client gets the base backoff again).
 *
 * All thresholds come from environment variables, never hardcoded:
 *   RATE_LIMIT_AUTH            (10)   — strict, per-IP: auth pages (login/signup)
 *   RATE_LIMIT_AUTH_WINDOW_MS  (15m)
 *   RATE_LIMIT_PUBLIC          (120)  — moderate: normal pages
 *   RATE_LIMIT_PUBLIC_WINDOW_MS (60s)
 *   RATE_LIMIT_API             (60)   — moderate: any /api/* hit
 *   RATE_LIMIT_API_WINDOW_MS   (60s)
 *   RATE_LIMIT_USER            (120)  — loose: authenticated per-account actions
 *   RATE_LIMIT_USER_WINDOW_MS  (60s)
 *   RATE_LIMIT_BACKOFF_BASE_MS (60s)  — first backoff duration
 *   RATE_LIMIT_BACKOFF_MAX_MS  (1h)   — cap on the doubled backoff
 *   RATE_LIMIT_STORE           ("memory") — "memory" | "supabase"
 *
 * Stores:
 *   - "memory"  : in-process Map. Correct for local dev and single-instance
 *     deployments. On Vercel's distributed edge this is per-isolate (best
 *     effort) — fine for an MVP, switch to "supabase" when scaling.
 *   - "supabase": `rate_limits` table + `check_rate_limit` RPC (atomic, row
 *     locked) so limits are enforced across all serverless instances. The
 *     middleware stays on the memory store (edge-friendly); API-route per-IP
 *     and per-account limits use whichever store is configured.
 */

export type RateLimitTier = "auth" | "public" | "api" | "user";

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
  backoffBaseMs: number;
  backoffMaxMs: number;
}

export interface RateLimitDecision {
  ok: boolean;
  retryAfterMs: number;
  count: number;
  failures: number;
}

interface RateLimitState {
  count: number;
  windowStart: number;
  failures: number;
  backoffUntil: number;
}

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Resolve a tier's limits + backoff from env (all configurable, none hardcoded). */
export function tierOptions(tier: RateLimitTier): RateLimitOptions {
  const backoff = {
    backoffBaseMs: intEnv("RATE_LIMIT_BACKOFF_BASE_MS", 60_000),
    backoffMaxMs: intEnv("RATE_LIMIT_BACKOFF_MAX_MS", 3_600_000),
  };
  switch (tier) {
    case "auth":
      return {
        limit: intEnv("RATE_LIMIT_AUTH", 10),
        windowMs: intEnv("RATE_LIMIT_AUTH_WINDOW_MS", 15 * 60 * 1000),
        ...backoff,
      };
    case "api":
      return {
        limit: intEnv("RATE_LIMIT_API", 60),
        windowMs: intEnv("RATE_LIMIT_API_WINDOW_MS", 60_000),
        ...backoff,
      };
    case "user":
      return {
        limit: intEnv("RATE_LIMIT_USER", 120),
        windowMs: intEnv("RATE_LIMIT_USER_WINDOW_MS", 60_000),
        ...backoff,
      };
    case "public":
      return {
        limit: intEnv("RATE_LIMIT_PUBLIC", 120),
        windowMs: intEnv("RATE_LIMIT_PUBLIC_WINDOW_MS", 60_000),
        ...backoff,
      };
  }
}

/* ---------------------------------------------------------------------------
 * Memory store (default; middleware + single-instance deployments)
 * ------------------------------------------------------------------------- */

export class MemoryRateLimiter {
  private readonly map = new Map<string, RateLimitState>();
  // Sweep stale entries so a long-lived process never leaks memory.
  private lastSweep = 0;
  private readonly SWEEP_MS = 10 * 60 * 1000;

  check(key: string, opts: RateLimitOptions, now = Date.now()): RateLimitDecision {
    this.sweep(now);
    const state = this.map.get(key);

    if (!state) {
      this.map.set(key, { count: 1, windowStart: now, failures: 0, backoffUntil: 0 });
      return { ok: true, retryAfterMs: 0, count: 1, failures: 0 };
    }

    // Active backoff → reject.
    if (state.backoffUntil > now) {
      return {
        ok: false,
        retryAfterMs: Math.max(1, state.backoffUntil - now),
        count: state.count,
        failures: state.failures,
      };
    }

    // Window elapsed → fresh window.
    if (now - state.windowStart >= opts.windowMs) {
      state.windowStart = now;
      state.count = 0;
      state.backoffUntil = 0;
    }

    // Under limit → allow.
    if (state.count < opts.limit) {
      state.count += 1;
      return { ok: true, retryAfterMs: 0, count: state.count, failures: state.failures };
    }

    // Violation → exponential backoff, then grant a fresh allowance.
    state.failures += 1;
    const backoff = Math.min(
      opts.backoffBaseMs * 2 ** (state.failures - 1),
      opts.backoffMaxMs
    );
    state.backoffUntil = now + backoff;
    state.windowStart = now;
    state.count = 1;
    return { ok: false, retryAfterMs: backoff, count: state.count, failures: state.failures };
  }

  private sweep(now: number) {
    if (now - this.lastSweep < this.SWEEP_MS) return;
    this.lastSweep = now;
    for (const [key, state] of this.map) {
      // Stale = window ended a while ago AND no active backoff.
      if (now - state.windowStart >= this.SWEEP_MS && state.backoffUntil <= now) {
        this.map.delete(key);
      }
    }
  }
}

/* ---------------------------------------------------------------------------
 * Supabase store (atomic, cross-instance)
 * ------------------------------------------------------------------------- */

class SupabaseStore {
  constructor(private readonly db: SupabaseClient) {}

  async check(key: string, opts: RateLimitOptions): Promise<RateLimitDecision> {
    const { data, error } = await this.db.rpc("check_rate_limit", {
      p_key: key,
      p_limit: opts.limit,
      p_window_ms: opts.windowMs,
      p_backoff_base_ms: opts.backoffBaseMs,
      p_max_backoff_ms: opts.backoffMaxMs,
    });

    if (error || !data) {
      // Fail-open but loud: rate limiting is defense-in-depth, not an
      // invariant, so a broken store must not take down the whole API.
      console.error("[rateLimit] store check failed:", error?.message ?? "empty data");
      return { ok: true, retryAfterMs: 0, count: 0, failures: 0 };
    }

    const r = data as { ok?: boolean; retry_after_ms?: number; count?: number; failures?: number };
    return {
      ok: r.ok === true,
      retryAfterMs: Number(r.retry_after_ms ?? 0),
      count: Number(r.count ?? 0),
      failures: Number(r.failures ?? 0),
    };
  }
}

let memoryLimiter: MemoryRateLimiter | null = null;
let supabaseLimiter: SupabaseStore | null = null;

/** The configured store (defaults to memory). */
export function getRateLimitStore(): RateLimitStore {
  if ((process.env.RATE_LIMIT_STORE ?? "memory") === "supabase") {
    const db = serverSupabase ?? supabase;
    supabaseLimiter ??= new SupabaseStore(db);
    return supabaseLimiter;
  }
  memoryLimiter ??= new MemoryRateLimiter();
  return memoryLimiter;
}

type RateLimitCheck = (key: string, opts: RateLimitOptions) => RateLimitDecision | Promise<RateLimitDecision>;

interface RateLimitStore {
  check: RateLimitCheck;
}

/** Best-effort client IP from the proxy headers (first XFF hop = real client). */
export function ipFromHeaders(headers: Headers): string {
  const fwd = headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim() || "unknown";
  return headers.get("x-real-ip") ?? "unknown";
}

/** Check one key against the configured store. Used by API routes. */
export function checkRateLimit(key: string, tier: RateLimitTier): Promise<RateLimitDecision> {
  const result = getRateLimitStore().check(key, tierOptions(tier));
  return Promise.resolve(result);
}
