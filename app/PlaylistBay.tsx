"use client";

import { useEffect } from "react";

// Hands the engine the account's saved playlists (lib/data/playlists.js,
// through /api/playlists) and the way to write them (automix.js's
// setPlaylistBackend), as PatchBay does for patches. Mounted by the account
// bar for a signed-in visitor only: signed out, saved playlists stay in the
// browser. Draws nothing.

type Saved = Record<string, unknown>;

async function call<T>(url: string, init?: RequestInit): Promise<T & { error?: string }> {
  const res = await fetch(url, {
    ...init,
    headers: init?.body ? { "content-type": "application/json" } : undefined,
    credentials: "same-origin",
  });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok && !body.error) body.error = `request failed (${res.status})`;
  return body;
}

const load = async (): Promise<Saved | null> => {
  const body = await call<{ playlists: Saved | null }>("/api/playlists");
  return body.error ? null : body.playlists ?? {};
};

const backend = {
  save: async (name: string, data: unknown) => {
    const body = await call<{ ok: boolean }>("/api/playlists", { method: "POST", body: JSON.stringify({ name, data }) });
    if (body.error) throw new Error(body.error);
  },
  // a link to a saved playlist: /studio?pl=<id> (app/api/playlists/share)
  share: async (name: string) => {
    const body = await call<{ id?: string }>("/api/playlists/share", { method: "POST", body: JSON.stringify({ name }) });
    if (body.error || !body.id) throw new Error(body.error || "the playlist could not be shared");
    return body.id;
  },
  remove: async (name: string) => {
    const body = await call<{ ok: boolean }>(`/api/playlists?name=${encodeURIComponent(name)}`, { method: "DELETE" });
    if (body.error) throw new Error(body.error);
  },
};

export default function PlaylistBay() {
  useEffect(() => {
    let cancelled = false;
    const hand = async () => {
      const saved = await load().catch(() => null);
      if (!cancelled && saved) window.seqbaby?.playlist?.setBackend?.(backend, saved);
    };
    // Back to this tab: a playlist may have been saved on another device.
    const onVisible = () => { if (document.visibilityState === "visible") void hand(); };
    const onReady = () => void hand();
    if (window.seqbaby) onReady();
    else window.addEventListener("seqbaby:ready", onReady, { once: true });
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.removeEventListener("seqbaby:ready", onReady);
      document.removeEventListener("visibilitychange", onVisible);
      window.seqbaby?.playlist?.setBackend?.(null);
    };
  }, []);
  return null;
}
