"use client";

import {
  PERSONALITY_SLIDERS,
  type SliderValues,
} from "@/lib/companion";

/**
 * EPIC 1 — 0-100 personality intensity sliders.
 * Controlled component: `values` + `onChange` come from the parent form
 * (onboarding or settings). Unknown/unset keys render at 50.
 */
export default function PersonalitySliders({
  values,
  onChange,
}: {
  values: SliderValues;
  onChange: (next: SliderValues) => void;
}) {
  return (
    <div className="space-y-4">
      {PERSONALITY_SLIDERS.map(({ key, label }) => {
        const value = values[key] ?? 50;
        return (
          <div key={key}>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor={`slider-${key}`}
                className="text-[13px] font-medium text-gray-600"
              >
                {label}
              </label>
              <span className="rounded-full bg-violet-500/10 px-2 py-0.5 text-[12px] font-bold text-violet-700">
                {value}%
              </span>
            </div>
            <input
              id={`slider-${key}`}
              type="range"
              min={0}
              max={100}
              step={1}
              value={value}
              onChange={(e) =>
                onChange({ ...values, [key]: Number(e.target.value) })
              }
              className="h-1.5 w-full cursor-pointer accent-violet-500"
            />
          </div>
        );
      })}
    </div>
  );
}
