import { createClient } from "@supabase/supabase-js";

/**
 * Aura — Supabase clients.
 *
 * We expose TWO clients:
 *   1. `supabase`  — anon key, respects RLS. Use in the browser / client components.
 *   2. `serverSupabase` — service role key, BYPASSES RLS. Use ONLY in API routes,
 *      server actions, and the proactive worker. Never import it into client code.
 */

// Built lazily so `next build` succeeds even before env vars are set.
// Supabase's client constructor does not throw or hit the network on
// construction; real errors surface when a query is actually run.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

// Browser-safe client (RLS enforced).
export const supabase = createClient(
  url || "https://placeholder.supabase.co",
  anonKey || "placeholder"
);

// Server-only client (RLS bypassed via service role).
export const serverSupabase = serviceRoleKey
  ? createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  : null;

// The MVP runs as a single demo user until real auth is wired up.
export const DEMO_USER_ID =
  process.env.NEXT_PUBLIC_DEMO_USER_ID ?? "00000000-0000-0000-0000-000000000001";

/**
 * Demo mode enables the unauthenticated `DEMO_USER_ID` fallback so the MVP is
 * usable before real auth exists. It must be explicitly enabled (DEMO_MODE=true
 * in `.env.local`) and stays OFF in production — where every API route then
 * REQUIRES an authenticated session (fail-closed).
 */
export const DEMO_MODE = process.env.DEMO_MODE === "true";
