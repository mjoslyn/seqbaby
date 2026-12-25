"use client";

import { useEffect, useState } from "react";
import { unstable_isUnrecognizedActionError } from "next/navigation";

// A page that outlived a deploy. Every build names its server actions
// afresh (unless NEXT_SERVER_ACTIONS_ENCRYPTION_KEY is set at build), so a
// studio left open across one, which an installed app is for days, calls
// actions the server no longer has: a 409, thrown in the caller, and
// wherever the caller awaited it bare the tap did nothing at all. This says
// so, once, wherever the call came from. It does not reload by itself: the
// song in the studio may not be saved.
export default function StaleDeploy() {
  const [stale, setStale] = useState(false);
  useEffect(() => {
    const on = (e: PromiseRejectionEvent) => {
      if (unstable_isUnrecognizedActionError(e.reason)) setStale(true);
    };
    window.addEventListener("unhandledrejection", on);
    return () => window.removeEventListener("unhandledrejection", on);
  }, []);
  if (!stale) return null;
  return (
    <div
      role="alert"
      style={{
        position: "fixed", left: 12, right: 12, bottom: 12, zIndex: 500,
        display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between",
        padding: "10px 12px", borderRadius: 8, font: "13px/1.4 ui-monospace, monospace",
        background: "#1b1d26", color: "#e8e8ee", border: "1px solid #c4f04a",
      }}
    >
      <span>seqbaby was updated. Reload to use the menus (export or share first if this song is not saved).</span>
      <span style={{ display: "flex", gap: 8, flex: "none" }}>
        <button type="button" onClick={() => location.reload()}>reload</button>
        <button type="button" onClick={() => setStale(false)}>later</button>
      </span>
    </div>
  );
}
