"use client";

import { useSyncExternalStore } from "react";
import { overrideKey, type HoldingOverride } from "@/lib/portfolio/overrides";

// データベースに保存するまでの間、補正はこのブラウザの localStorage に置く
const STORAGE_KEY = "portfolio.overrides.v1";
const EMPTY: HoldingOverride[] = [];
const listeners = new Set<() => void>();
let cache: HoldingOverride[] | null = null;

function read(): HoldingOverride[] {
  if (cache) return cache;
  try {
    cache = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as HoldingOverride[];
  } catch {
    cache = [];
  }
  return cache;
}

function write(next: HoldingOverride[]) {
  cache = next;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
}

export function useOverrides() {
  const overrides = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => EMPTY,
  );
  return {
    overrides,
    save(o: HoldingOverride) {
      const key = overrideKey(o);
      write([...read().filter((x) => overrideKey(x) !== key), o]);
    },
    remove(o: HoldingOverride) {
      const key = overrideKey(o);
      write(read().filter((x) => overrideKey(x) !== key));
    },
  };
}
