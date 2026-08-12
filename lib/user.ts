import type { SupabaseClient } from "@supabase/supabase-js";
import { serverSupabase, supabase, DEMO_USER_ID, DEMO_MODE } from "./supabase";
import { createClient as createSupabaseClient } from "./supabase/server";

export interface ResolvedUser {
  userId: string;
  client: SupabaseClient;
}

/**
 * Resolve the authenticated user + their RLS-enforced session client.
 *
 * - With a session (both modes): returns that user and client.
 * - Without a session in DEMO_MODE (local dev): falls back to the demo user
 *   via the service-role client — the original MVP behavior.
 * - Without a session in production (DEMO_MODE off): returns `null` so API
 *   routes can respond 401. This closes the "unauthenticated caller acts as
 *   the demo user with RLS-bypassed access" hole.
 */
export async function resolveUser(): Promise<ResolvedUser | null> {
  try {
    const supabase = await createSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user?.id) {
      return { userId: user.id, client: supabase };
    }
  } catch {
    // No session/cookie store available — fall through to the demo path.
  }

  if (DEMO_MODE) {
    return { userId: DEMO_USER_ID, client: serverSupabase ?? supabase };
  }

  return null;
}
