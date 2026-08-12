"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { X, Gem, Check, Loader2 } from "lucide-react";
import { diamondStore, useDiamonds } from "@/lib/diamondStore";

/**
 * EPIC 3 / 5 — Diamond Top-Up modal (mock payments).
 * Fixed, centered overlay with a dark blurred backdrop (EPIC 1).
 * Credits diamonds via /api/diamonds and updates the shared store live.
 */
const TIERS = [
  { diamonds: 100, price: "₹99", badge: null },
  { diamonds: 500, price: "₹399", badge: "Popular" },
  { diamonds: 1000, price: "₹699", badge: "Best value" },
] as const;

export default function DiamondTopUpModal({ onClose }: { onClose: () => void }) {
  const { balance } = useDiamonds();
  const [selected, setSelected] = useState(0);
  const [buying, setBuying] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function purchase() {
    if (buying) return;
    setBuying(true);
    setMessage(null);
    try {
      const tier = TIERS[selected];
      const res = await fetch("/api/diamonds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "purchase", amount: tier.diamonds }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        // 403 = payments not enabled on this deployment. Nothing to fix here;
        // show the server's reason (or a fallback) and leave the balance alone.
        setMessage(d.error || "This build doesn't have payments connected yet.");
        return;
      }
      if (typeof d.balance === "number") {
        diamondStore.set({ balance: d.balance });
      }
      setMessage(
        d.ok
          ? `Added ${tier.diamonds} diamonds (demo purchase). Thanks!`
          : d.error || "Purchase failed."
      );
    } catch {
      setMessage("Purchase failed.");
    } finally {
      setBuying(false);
    }
  }

  // Portaled to <body> so the fixed backdrop escapes the header's `backdrop-blur`
  // stacking context and always covers the full viewport.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Gem size={18} className="text-cyan-500" />
            <h2 className="text-[16px] font-semibold text-gray-900">
              Get more diamonds
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-full text-gray-400 hover:bg-black/5"
          >
            <X size={18} />
          </button>
        </div>

        <p className="mb-4 text-[13px] leading-relaxed text-gray-500">
          Balance:{" "}
          <span className="font-bold text-gray-800">{balance ?? 0} 💎</span>. Each
          message costs{" "}
          <span className="font-semibold text-gray-700">1 diamond</span>. Top up
          to keep talking.
        </p>

        <div className="space-y-2">
          {TIERS.map((t, i) => (
            <button
              key={t.diamonds}
              onClick={() => {
                setSelected(i);
                setMessage(null);
              }}
              className={`flex w-full items-center justify-between rounded-xl border-2 px-4 py-3 text-left transition ${
                selected === i
                  ? "border-cyan-500 bg-cyan-50"
                  : "border-black/5 bg-[#f7f8fa]"
              }`}
            >
              <div className="flex items-center gap-2">
                {selected === i ? (
                  <Check size={16} className="text-cyan-600" />
                ) : (
                  <Gem size={16} className="text-cyan-500" />
                )}
                <span className="text-[15px] font-semibold text-gray-900">
                  {t.diamonds} diamonds
                </span>
                {t.badge && (
                  <span className="rounded-full bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold text-cyan-700">
                    {t.badge}
                  </span>
                )}
              </div>
              <span className="text-[15px] font-bold text-gray-900">{t.price}</span>
            </button>
          ))}
        </div>

        {message && (
          <p className="mt-3 text-center text-[12px] font-medium text-gray-600">
            {message}
          </p>
        )}

        <button
          onClick={purchase}
          disabled={buying}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-500 py-3 text-[15px] font-semibold text-white transition enabled:active:scale-[0.99] disabled:opacity-60"
        >
          {buying ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <Gem size={16} />
          )}
          Buy {TIERS[selected].diamonds} diamonds · {TIERS[selected].price}
        </button>

        <p className="mt-3 text-center text-[10px] text-gray-400">
          Demo build — payments not yet connected.
        </p>
      </div>
    </div>,
    document.body
  );
}