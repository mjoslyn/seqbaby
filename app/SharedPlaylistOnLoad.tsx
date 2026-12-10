"use client";

import { useEffect } from "react";

// A playlist link: /studio?pl=<id> (the mix view's playlist panel, `share`).
// Once the engine has booted, the shared playlist is read (public by its id:
// app/api/playlists/share) and the engine shows its modal, which offers to
// play it automixed (mixView.js offerSharedPlaylist). Whatever is answered,
// the id leaves the address bar, so a reload does not ask again over a list
// that has been edited since. Draws nothing.
export default function SharedPlaylistOnLoad() {
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("pl");
    if (!id) return;
    let cancelled = false;

    const run = async () => {
      let shared: { name?: string; by?: string | null; data?: unknown; error?: string } | null = null;
      try {
        const res = await fetch(`/api/playlists/share?id=${encodeURIComponent(id)}`);
        shared = await res.json();
        if (!res.ok) shared = null;
      } catch {
        shared = null;
      }
      // the loading overlay clears a moment after the engine is ready
      for (let i = 0; i < 40 && document.documentElement.classList.contains("sq-preloading"); i++) {
        await new Promise((r) => setTimeout(r, 150));
      }
      if (cancelled) return;
      const offer = window.seqbaby?.playlist?.offerShared;
      if (shared?.data && offer) await offer({ name: shared.name, by: shared.by, data: shared.data });
      const url = new URL(location.href);
      url.searchParams.delete("pl");
      history.replaceState(history.state, "", url.pathname + url.search + url.hash);
    };

    if (window.seqbaby) void run();
    else window.addEventListener("seqbaby:ready", () => void run(), { once: true });
    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
