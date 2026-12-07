import { useSyncExternalStore } from "react";

const activeBatches = new Set<string>();
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((l) => l());
}

export function setBatchActive(toolId: string, isActive: boolean): void {
  const had = activeBatches.has(toolId);
  if (isActive && !had) {
    activeBatches.add(toolId);
    notify();
  } else if (!isActive && had) {
    activeBatches.delete(toolId);
    notify();
  }
}

export function hasActiveBatch(): boolean {
  return activeBatches.size > 0;
}

function subscribe(callback: () => void): () => void {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

export function useHasActiveBatch(): boolean {
  return useSyncExternalStore(subscribe, hasActiveBatch, () => false);
}
