import { NextResponse } from "next/server";
import { resolveUser } from "@/lib/user";
import { DEMO_MODE } from "@/lib/supabase";
import {
  addDiamonds,
  claimDailyReward,
  getDiamondSnapshot,
} from "@/lib/diamonds";

export const runtime = "nodejs";

/** GET /api/diamonds → current live balance and daily streak. */
export async function GET() {
  const user = await resolveUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  return NextResponse.json(await getDiamondSnapshot(user.userId, user.client));
}

/** POST /api/diamonds { action: "claim" | "purchase" } */
export async function POST(req: Request) {
  const user = await resolveUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  const { userId, client } = user;
  const body = await req.json().catch(() => ({}));

  if (body.action === "claim") {
    const result = await claimDailyReward(userId, client);
    return NextResponse.json(result);
  }

  // Mock purchase — ONLY available while DEMO_MODE is enabled (local dev).
  // In production this path is dead: real purchases must arrive as a verified
  // webhook from a payment provider, never as a client-triggered credit.
  if (body.action === "purchase") {
    if (!DEMO_MODE) {
      return NextResponse.json(
        { error: "Payments are not enabled" },
        { status: 403 }
      );
    }
    const amount = Math.min(
      10000,
      Math.max(1, Math.floor(Number(body.amount) || 0))
    );
    const balance = await addDiamonds(userId, amount, "purchase", client);
    return NextResponse.json({ ok: true, balance });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
