"use client";

import { useEffect, useSyncExternalStore } from "react";
import { addPrompt, listPrompts, removePrompt } from "./actions";

// The account's saved prompts on this page: one list, which the compose
// panel's two tabs and the FM-1 all read. A change shows at once and is put
// back if the server refuses it.

const NONE: string[] = [];
let list: string[] = NONE;
let asked = false;
const subs = new Set<() => void>();
const set = (next: string[]) => {
  list = next;
  subs.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

/** The list, newest first; empty signed out. */
export function useSavedPrompts(signedIn: boolean): string[] {
  useEffect(() => {
    if (!signedIn || asked) return;
    asked = true;
    listPrompts().then(
      (got) => set([...list.filter((t) => !got.includes(t)), ...got]),
      () => { asked = false; },
    );
  }, [signedIn]);
  const all = useSyncExternalStore(subscribe, () => list, () => NONE);
  return signedIn ? all : NONE;
}

/** Save one, or forget it. Resolves to what went wrong, or "". */
export async function keepPrompt(text: string, keep: boolean): Promise<string> {
  const had = list.includes(text);
  const show = (on: boolean) => set(on ? [text, ...list.filter((t) => t !== text)] : list.filter((t) => t !== text));
  show(keep);
  try {
    const res = await (keep ? addPrompt(text) : removePrompt(text));
    if (!res.error) return "";
    show(had);
    return res.error;
  } catch {
    show(had);
    return "could not reach the server";
  }
}
