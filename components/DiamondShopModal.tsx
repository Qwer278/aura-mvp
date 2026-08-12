"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { X, Gem, Gift, Sparkles, Loader2 } from "lucide-react";
import { PREMIUM_COSTS, DAILY_REWARD_BASE, DAILY_REWARD_MAX } from "@/lib/diamonds";
import { diamondStore, useDiamonds } from "@/lib/diamondStore";

/**
 * EPIC 3 / 5 — Diamond Shop modal.
 * Reads/writes the shared diamond store so the balance + streak update live.
 */
export default function DiamondShopModal({
  onClose,
  onTopUp,
}: {
  onClose: () => void;
  onTopUp?: () => void;
}) {
  const { balance, streak } = useDiamonds();
  const [claiming, setClaiming] = useState(false);
  const [claimedMsg, setClaimedMsg] = useState<string | null>(null);

  const nextReward = Math.min(DAILY_REWARD_BASE + (streak ?? 0), DAILY_REWARD_MAX);

  async function claim() {
    if (claiming) return;
    setClaiming(true);
    setClaimedMsg(null);
    try {
      const res = await fetch("/api/diamonds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "claim" }),
      });
      const d = await res.json();
      if (typeof d.balance === "number") {
        diamondStore.set({ balance: d.balance, streak: d.streak ?? streak });
      }
      setClaimedMsg(
        d.ok
          ? `+${d.reward} diamonds claimed! Streak day ${d.streak}.`
          : d.alreadyClaimed
            ? "Already claimed today — come back in 24h."
            : "Couldn't claim right now."
      );
    } catch {
      setClaimedMsg("Couldn't claim right now.");
    } finally {
      setClaiming(false);
    }
  }

  const unlocks = Object.entries(PREMIUM_COSTS);

  // Render through a portal to <body> so the fixed backdrop escapes every CSS
  // stacking context (the header's `backdrop-blur`, sticky banner `z-10`, etc.)
  // and always paints full-screen above everything else.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Gem size={18} className="text-cyan-500" />
            <h2 className="text-[16px] font-semibold text-gray-900">Diamond Shop</h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-full text-gray-400 hover:bg-black/5"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mb-4 flex items-center justify-between rounded-xl bg-gradient-to-br from-cyan-500 to-blue-500 px-4 py-3 text-white">
          <span className="text-[13px] font-medium">Your balance</span>
          <span className="flex items-center gap-1.5 text-[17px] font-bold">
            <Gem size={16} /> {balance ?? 0}
          </span>
        </div>

        <div className="mb-4 rounded-xl border border-black/5 bg-[#f7f8fa] p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-2">
              <Gift size={16} className="text-amber-500" />
              <span className="text-[14px] font-semibold text-gray-800">
                Daily streak reward
              </span>
            </span>
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-700">
              day {streak ?? 0} 🔥
            </span>
          </div>
          <p className="mb-3 text-[12px] leading-relaxed text-gray-500">
            Claim once every 24h. Reward grows with your streak — up to{" "}
            {DAILY_REWARD_MAX} diamonds. Miss a day and the streak resets.
          </p>
          <button
            onClick={claim}
            disabled={claiming}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-2.5 text-[14px] font-semibold text-white transition enabled:active:scale-[0.99] disabled:opacity-60"
          >
            {claiming ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Sparkles size={15} />
            )}
            Claim {nextReward} diamonds
          </button>
          {claimedMsg && (
            <p className="mt-2 text-center text-[12px] font-medium text-gray-600">
              {claimedMsg}
            </p>
          )}
        </div>

        <div>
          <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-gray-400">
            Premium unlocks
          </p>
          {unlocks.map(([key, cost]) => (
            <div key={key} className="flex items-center justify-between border-b border-black/5 py-2.5">
              <span className="text-[13px] text-gray-700">{labelFor(key)}</span>
              <span className="flex items-center gap-1 text-[13px] font-semibold text-gray-900">
                <Gem size={13} className="text-cyan-500" /> {cost}
              </span>
            </div>
          ))}
        </div>

        {onTopUp && (
          <button
            onClick={() => {
              onClose();
              onTopUp();
            }}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-500 py-3 text-[14px] font-semibold text-white transition enabled:active:scale-[0.99]"
          >
            <Gem size={15} /> Get more diamonds
          </button>
        )}
      </div>
    </div>,
    document.body
  );
}

function labelFor(key: string): string {
  switch (key) {
    case "deep_memory":
      return "Deep Memory Retrieval";
    case "proactive_checkin":
      return "Instant Proactive Check-in";
    default:
      return key.replace(/_/g, " ");
  }
}