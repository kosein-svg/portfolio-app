"use client";

import { useSyncExternalStore } from "react";
import { openingKey, type OpeningPosition } from "@/lib/portfolio/openings";
import { overrideKey, type HoldingOverride } from "@/lib/portfolio/overrides";

/** ローカルモード用: データベースの代わりに、このブラウザの localStorage に一覧を置く */
function localList<T>(storageKey: string, keyOf: (x: T) => string) {
  const EMPTY: T[] = [];
  const listeners = new Set<() => void>();
  let cache: T[] | null = null;

  const read = (): T[] => {
    if (cache) return cache;
    try {
      cache = JSON.parse(localStorage.getItem(storageKey) ?? "[]") as T[];
    } catch {
      cache = [];
    }
    return cache;
  };
  const write = (next: T[]) => {
    cache = next;
    localStorage.setItem(storageKey, JSON.stringify(next));
    listeners.forEach((l) => l());
  };
  const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  };

  return function useList() {
    const items = useSyncExternalStore(subscribe, read, () => EMPTY);
    return {
      items,
      save(x: T) {
        write([...read().filter((y) => keyOf(y) !== keyOf(x)), x]);
      },
      remove(x: T) {
        write(read().filter((y) => keyOf(y) !== keyOf(x)));
      },
    };
  };
}

export const useLocalOverrides = localList<HoldingOverride>("portfolio.overrides.v1", overrideKey);
export const useLocalOpenings = localList<OpeningPosition>("portfolio.openings.v1", openingKey);
