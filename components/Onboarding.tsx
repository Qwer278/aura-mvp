"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bot, Loader2, ArrowRight, Check } from "lucide-react";
import {
  PERSONALITY_TAGS,
  MAX_PERSONALITY_TAGS,
  DEFAULT_SLIDERS,
  type PersonalityTag,
  type SliderValues,
} from "@/lib/companion";
import PersonalitySliders from "./PersonalitySliders";

/**
 * EPIC 3/4 — Onboarding.
 * New users set their AI's Name and pick up to 3 personality tags here, then
 * get taken to /chat. The name is locked after this (see settings).
 */
export default function Onboarding() {
  const router = useRouter();
  const [name, setName] = useState("Aura");
  const [tags, setTags] = useState<PersonalityTag[]>([]);
  const [sliders, setSliders] = useState<SliderValues>({ ...DEFAULT_SLIDERS });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggle(tag: PersonalityTag) {
    setError(null);
    setTags((prev) =>
      prev.includes(tag)
        ? prev.filter((t) => t !== tag)
        : prev.length >= MAX_PERSONALITY_TAGS
          ? prev // already at max
          : [...prev, tag]
    );
  }

  async function finish() {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/companion", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || "Aura",
          personality_traits: { tags, sliders },
          onboarded: true,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Could not save");
      router.push("/chat");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#f2f2f7] px-6 py-10 font-sans">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-3xl bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white">
            <Bot size={26} />
          </div>
          <h1 className="mt-3 text-2xl font-bold text-gray-900">Create your Aura</h1>
          <p className="mt-1 text-[13px] text-gray-500">
            Two things, then you&apos;re in.
          </p>
        </div>

        <label className="mb-1 block text-[13px] font-medium text-gray-600">
          Your companion&apos;s name
        </label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={20}
          className="mb-6 rounded-xl border border-black/10 bg-white px-4 py-3 text-[15px] text-gray-900 outline-none focus:border-violet-500/60"
        />

        <p className="mb-1 block text-[13px] font-medium text-gray-600">
          Pick up to {MAX_PERSONALITY_TAGS} personalities
        </p>
        <div className="flex flex-wrap gap-2">
          {PERSONALITY_TAGS.map((tag) => {
            const active = tags.includes(tag);
            const atMax = !active && tags.length >= MAX_PERSONALITY_TAGS;
            return (
              <button
                key={tag}
                type="button"
                disabled={atMax}
                onClick={() => toggle(tag)}
                className={`flex items-center gap-1.5 rounded-full border-2 px-4 py-2 text-[13px] font-medium transition ${
                  active
                    ? "border-violet-500 bg-violet-500/10 text-violet-700"
                    : atMax
                      ? "border-black/5 bg-white text-gray-300"
                      : "border-black/10 bg-white text-gray-600"
                }`}
              >
                {active && <Check size={14} />}
                {tag}
              </button>
            );
          })}
        </div>

        <p className="mb-1 mt-6 block text-[13px] font-medium text-gray-600">
          Tune Aura&apos;s intensity
        </p>
        <div className="mt-3 rounded-2xl border border-black/5 bg-white p-4">
          <PersonalitySliders values={sliders} onChange={setSliders} />
        </div>

        {error && <p className="mt-3 text-center text-[12px] text-red-500">{error}</p>}

        <div className="mt-auto pt-8">
          <button
            onClick={finish}
            disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-500 py-3.5 text-[16px] font-semibold text-white shadow-lg shadow-fuchsia-200 transition enabled:active:scale-[0.99] disabled:opacity-60"
          >
            {saving ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <ArrowRight size={18} />
            )}
            {saving ? "Saving…" : "Start the conversation"}
          </button>
        </div>
      </div>
    </div>
  );
}