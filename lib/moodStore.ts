"use client";

import { useSyncExternalStore } from "react";

/**
 * EPIC 3 — shared client-side mood store.
 *
 * Holds Aura's current mood (display string, e.g. "Happy 😊") in module scope so
 * the chat header badge updates instantly when a new reply arrives — no page
 * reload needed. Mirrors the diamondStore pattern.
 */
export interface MoodSnapshot {
  mood: string | null;
}

const defaults: MoodSnapshot = { mood: null };
let snapshot: MoodSnapshot = defaults;
const listeners = new Set<() => void>();

export const moodStore = {
  get: () => snapshot,
  getSnapshot: () => snapshot,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  set(patch: Partial<MoodSnapshot>) {
    snapshot = { ...snapshot, ...patch };
    listeners.forEach((l) => l());
  },
};

/** React hook that re-renders on every mood change. */
export function useMood(): MoodSnapshot {
  return useSyncExternalStore(
    moodStore.subscribe,
    moodStore.getSnapshot,
    moodStore.getSnapshot
  );
}
