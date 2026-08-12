import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Handles redirects from Supabase Auth (email confirmation / OAuth).
 * Exchanges the auth code for a session, then sends new users to onboarding.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const requestedNext = searchParams.get("next");
  const next = requestedNext?.startsWith("/") && !requestedNext.startsWith("//")
    ? requestedNext
    : "/onboarding";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  // No/invalid code — send back to login with an error hint.
  return NextResponse.redirect(
    `${origin}/login?error=Could not authenticate. Please try again.`
  );
}
