"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bot, Check, Loader2, Save } from "lucide-react";
import {
  MAX_PERSONALITY_TAGS,
  PERSONALITY_TAGS,
  DEFAULT_SLIDERS,
  type PersonalityTag,
  type PersonalityTraits,
  type SliderValues,
} from "@/lib/companion";
import PersonalitySliders from "@/components/PersonalitySliders";

/**
 * Companion settings. A companion's name is chosen during onboarding and is
 * permanently read-only here; only the selected personality tags can change.
 */
export default function CompanionSettingsPage() {
  const [name, setName] = useState("Aura");
  const [tags, setTags] = useState<PersonalityTag[]>([]);
  const [sliders, setSliders] = useState<SliderValues>({ ...DEFAULT_SLIDERS });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/companion")
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load your companion");
        return data;
      })
      .then((data) => {
        setName(data.name ?? "Aura");
        const traits = (data.personality_traits ?? {}) as PersonalityTraits;
        setTags(
          Array.isArray(traits.tags)
            ? traits.tags.filter((tag): tag is PersonalityTag =>
                (PERSONALITY_TAGS as readonly string[]).includes(tag)
              ).slice(0, MAX_PERSONALITY_TAGS)
            : []
        );
        setSliders(
          traits.sliders && typeof traits.sliders === "object"
            ? { ...DEFAULT_SLIDERS, ...traits.sliders }
            : { ...DEFAULT_SLIDERS }
        );
      })
      .catch((loadError) => setError((loadError as Error).message))
      .finally(() => setLoading(false));
  }, []);

  function toggleTag(tag: PersonalityTag) {
    setSaved(false);
    setTags((current) =>
      current.includes(tag)
        ? current.filter((currentTag) => currentTag !== tag)
        : current.length < MAX_PERSONALITY_TAGS
          ? [...current, tag]
          : current
    );
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const response = await fetch("/api/companion", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personality_traits: { tags, sliders } }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save settings");
      setSaved(true);
    } catch (saveError) {
      setError((saveError as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-[100dvh] bg-[#f2f2f7] font-sans">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-black/5 bg-white/80 px-4 py-3 backdrop-blur">
        <Link
          href="/settings"
          aria-label="Back to settings"
          className="flex h-9 w-9 items-center justify-center rounded-full text-gray-600 transition hover:bg-black/5"
        >
          <ArrowLeft size={20} />
        </Link>
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white">
            <Bot size={18} />
          </div>
          <h1 className="text-[17px] font-semibold text-gray-900">Your companion</h1>
        </div>
      </header>

      <main className="mx-auto max-w-md px-5 py-6">
        {loading ? (
          <div className="flex items-center justify-center py-20 text-gray-400">
            <Loader2 size={22} className="animate-spin" />
          </div>
        ) : (
          <div className="space-y-6">
            <div>
              <label htmlFor="name" className={labelClass}>
                Aura&apos;s name
              </label>
              <input
                id="name"
                value={name}
                disabled
                className={`${fieldClass} cursor-not-allowed bg-black/5 text-gray-500`}
              />
              <p className="mt-1.5 text-[12px] text-gray-400">
                Chosen during onboarding and locked to keep your companion consistent.
              </p>
            </div>

            <div>
              <div className="mb-2 flex items-baseline justify-between gap-3">
                <label className={labelClass}>Personalities</label>
                <span className="text-[12px] text-gray-400">
                  {tags.length}/{MAX_PERSONALITY_TAGS} selected
                </span>
              </div>
              <p className="mb-3 text-[12px] leading-relaxed text-gray-500">
                Pick up to {MAX_PERSONALITY_TAGS} tags to shape how {name} texts you.
              </p>
              <div className="flex flex-wrap gap-2">
                {PERSONALITY_TAGS.map((tag) => {
                  const selected = tags.includes(tag);
                  const disabled = !selected && tags.length >= MAX_PERSONALITY_TAGS;
                  return (
                    <button
                      key={tag}
                      type="button"
                      aria-pressed={selected}
                      disabled={disabled}
                      onClick={() => toggleTag(tag)}
                      className={`flex items-center gap-1.5 rounded-full border-2 px-4 py-2 text-[13px] font-medium transition ${
                        selected
                          ? "border-violet-500 bg-violet-500/10 text-violet-700"
                          : disabled
                            ? "border-black/5 bg-white text-gray-300"
                            : "border-black/10 bg-white text-gray-600 hover:border-violet-300"
                      }`}
                    >
                      {selected && <Check size={14} />}
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className={labelClass}>Intensity sliders</label>
              <p className="mb-3 text-[12px] leading-relaxed text-gray-500">
                Fine-tune how strongly {name} shows each trait (0–100).
              </p>
              <div className="rounded-2xl border border-black/5 bg-white p-4">
                <PersonalitySliders values={sliders} onChange={setSliders} />
              </div>
            </div>

            {error && <p className="text-center text-[12px] text-red-500">{error}</p>}

            <button
              onClick={save}
              disabled={saving}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-500 py-3 text-[15px] font-semibold text-white transition enabled:active:scale-[0.99] disabled:opacity-60"
            >
              {saving ? (
                <Loader2 size={16} className="animate-spin" />
              ) : saved ? (
                <Check size={16} />
              ) : (
                <Save size={16} />
              )}
              {saving ? "Saving…" : saved ? "Saved!" : "Save personalities"}
            </button>
          </div>
        )}
      </main>
    </div>
  );
}

const labelClass = "block text-[13px] font-medium text-gray-600";
const fieldClass =
  "w-full rounded-xl border border-black/10 px-4 py-3 text-[15px] outline-none";
