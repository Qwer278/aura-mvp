"use client";

import { useEffect, useState } from "react";
import { Gem } from "lucide-react";
import { diamondStore, useDiamonds } from "@/lib/diamondStore";
import DiamondShopModal from "./DiamondShopModal";

/**
 * EPIC 3 / 5 — diamond badge in the app header.
 * Reads the live balance from the shared store (updates instantly when a
 * message sends or a claim/top-up happens). Opens the Diamond Shop on tap.
 */
export default function DiamondBadge({ onTopUp }: { onTopUp?: () => void }) {
  const { balance } = useDiamonds();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (balance == null) {
      fetch("/api/diamonds")
        .then((r) => r.json())
        .then((d) => {
          if (typeof d.balance === "number") {
            diamondStore.set({ balance: d.balance, streak: d.streak ?? null });
          }
        })
        .catch(() => {});
    }
  }, [balance]);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label="Open diamond shop"
        className="flex items-center gap-1 rounded-full bg-cyan-500/10 px-2.5 py-1 text-[13px] font-semibold text-cyan-700 transition active:scale-95"
      >
        <Gem size={14} className="text-cyan-500" />
        {balance ?? "…"}
      </button>
      {open && (
        <DiamondShopModal
          onClose={() => setOpen(false)}
          onTopUp={onTopUp}
        />
      )}
    </>
  );
}