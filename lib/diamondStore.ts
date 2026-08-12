"use client";

import { useSyncExternalStore } from "react";

/**
 * EPIC 5 — shared client-side diamond store.
 *
 * Holds the user's live balance (and streak) in module scope so every UI
 * surface (header badge, shop, top-up modal, chat) re-renders instantly when a
 * message is sent or a claim/top-up is made — no page reload needed.
 */
export interface DiamondSnapshot {
  balance: number | null;
  streak: number | null;
}

const defaults: DiamondSnapshot = { balance: null, streak: null };
let snapshot: DiamondSnapshot = defaults;
const listeners = new Set<() => void>();

export const diamondStore = {
  get: () => snapshot,
  getSnapshot: () => snapshot,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  set(patch: Partial<DiamondSnapshot>) {
    snapshot = { ...snapshot, ...patch };
    listeners.forEach((l) => l());
  },
};

/** React hook that re-renders on every balance change. */
export function useDiamonds(): DiamondSnapshot {
  return useSyncExternalStore(
    diamondStore.subscribe,
    diamondStore.getSnapshot,
    diamondStore.getSnapshot
  );
}