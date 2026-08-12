"use client";

import Link from "next/link";
import { ArrowLeft, Bot, MessageCircle, Wand2 } from "lucide-react";

/**
 * Settings hub. Persona configuration lives in the dedicated companion screen;
 * raw prompt instructions are intentionally never displayed to the user.
 */
export default function Settings() {
  return (
    <div className="min-h-[100dvh] bg-[#f2f2f7] font-sans">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-black/5 bg-white/80 px-4 py-3 backdrop-blur">
        <Link
          href="/chat"
          aria-label="Back to chat"
          className="flex h-9 w-9 items-center justify-center rounded-full text-gray-600 transition hover:bg-black/5"
        >
          <ArrowLeft size={20} />
        </Link>
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white">
            <Bot size={18} />
          </div>
          <h1 className="text-[17px] font-semibold text-gray-900">Aura settings</h1>
        </div>
      </header>

      <main className="mx-auto max-w-md space-y-3 px-5 py-6">
        <Link
          href="/settings/companion"
          className="flex items-center justify-between rounded-2xl border border-violet-200 bg-violet-50 p-4 transition active:scale-[0.99]"
        >
          <div>
            <p className="text-[15px] font-semibold text-violet-800">Your companion</p>
            <p className="mt-0.5 text-[12px] text-violet-600">
              View their locked name and choose up to three personalities.
            </p>
          </div>
          <Wand2 size={20} className="text-violet-500" />
        </Link>

        <Link
          href="/chat"
          className="flex items-center justify-between rounded-2xl border border-black/5 bg-white p-4 shadow-sm transition active:scale-[0.99]"
        >
          <div>
            <p className="text-[15px] font-semibold text-gray-900">Return to chat</p>
            <p className="mt-0.5 text-[12px] text-gray-500">
              Messages automatically disappear after two days.
            </p>
          </div>
          <MessageCircle size={20} className="text-gray-400" />
        </Link>
      </main>
    </div>
  );
}
