import { NextResponse } from "next/server";
import { resolveUser } from "@/lib/user";
import {
  getOrCreateCompanion,
  mergeTraits,
  type PersonalityTraits,
} from "@/lib/companion";

export const runtime = "nodejs";

/**
 * GET /api/companion returns the active companion.
 * PATCH /api/companion updates only personality tags after onboarding. A name
 * can be set exactly once as part of the initial onboarding request.
 *
 * Authentication is required unless DEMO_MODE is enabled (local dev).
 */
export async function GET() {
  const user = await resolveUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  const { userId, client } = user;

  const companion = await getOrCreateCompanion(userId, client);
  if (!companion) {
    return NextResponse.json({ error: "No companion available" }, { status: 500 });
  }
  // Keep the generated system instructions server-only. The client only needs
  // the user-facing companion configuration.
  return NextResponse.json({
    id: companion.id,
    name: companion.name,
    personality_traits: companion.personality_traits,
    language: companion.language,
    current_mood: companion.current_mood,
  });
}

export async function PATCH(req: Request) {
  const user = await resolveUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  const { userId, client } = user;

  const body = await req.json().catch(() => ({}));
  const { name, personality_traits: personalityTraits, onboarded } = body as {
    name?: unknown;
    personality_traits?: PersonalityTraits;
    onboarded?: unknown;
  };

  const companion = await getOrCreateCompanion(userId, client);
  if (!companion) {
    return NextResponse.json({ error: "No companion available" }, { status: 500 });
  }

  const { data: profile, error: profileError } = await client
    .from("profiles")
    .select("onboarded")
    .eq("id", userId)
    .maybeSingle();
  if (profileError) {
    console.error("[companion] profile fetch failed:", profileError.message);
    return NextResponse.json({ error: "Could not load onboarding status" }, { status: 500 });
  }

  const isOnboarded = profile?.onboarded === true;
  const completingOnboarding = onboarded === true;
  const updates: Record<string, unknown> = {};

  if (name !== undefined) {
    if (isOnboarded || !completingOnboarding) {
      return NextResponse.json(
        { error: "Your companion's name is locked after onboarding" },
        { status: 403 }
      );
    }
    if (typeof name !== "string" || !name.trim()) {
      return NextResponse.json({ error: "A companion name is required" }, { status: 400 });
    }
    updates.name = name.trim().slice(0, 20);
  }

  if (personalityTraits !== undefined) {
    updates.personality_traits = mergeTraits(personalityTraits);
  }

  if (completingOnboarding && !isOnboarded && updates.name === undefined) {
    return NextResponse.json({ error: "A companion name is required" }, { status: 400 });
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  const { error } = await client
    .from("companions")
    .update(updates)
    .eq("id", companion.id)
    .eq("user_id", userId);
  if (error) {
    console.error("[companion] update failed:", error.message);
    return NextResponse.json({ error: "Update failed" }, { status: 500 });
  }

  if (completingOnboarding && !isOnboarded) {
    const { error: onboardingError } = await client
      .from("profiles")
      .update({ onboarded: true })
      .eq("id", userId);
    if (onboardingError) {
      console.error("[companion] onboarding update failed:", onboardingError.message);
      return NextResponse.json({ error: "Could not complete onboarding" }, { status: 500 });
    }
  }

  return NextResponse.json({ ok: true });
}
