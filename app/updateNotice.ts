import { engineAsset } from "@/app/engineAssets";

// A page left open keeps the version it loaded, and the mobile app and the
// installed one stay open for days with no reload button. So each time one
// comes back on screen it asks which version is live (engine-version.json,
// written by scripts/stamp-engine-assets.mjs) and offers a reload when that
// is not its own. It never reloads by itself: there may be a song in it.

const EVERY_MS = 60_000;
const mine = engineAsset("").slice("/e/".length);
let asked = 0;
let later = "";

const standalone = () =>
  /SeqbabyApp\//.test(navigator.userAgent) ||
  window.matchMedia("(display-mode: standalone), (display-mode: window-controls-overlay)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

async function check() {
  if (document.visibilityState !== "visible" || Date.now() - asked < EVERY_MS) return;
  asked = Date.now();
  try {
    const res = await fetch("/engine-version.json", { cache: "no-store" });
    if (!res.ok) return;
    const { version } = (await res.json()) as { version?: string };
    if (version && version !== mine && version !== later) show(version);
  } catch {
    /* offline: the next return asks again */
  }
}

function show(version: string) {
  document.querySelector(".sq-update")?.remove();
  const bar = document.createElement("div");
  bar.className = "sq-update";
  bar.setAttribute("role", "status");
  const text = document.createElement("span");
  text.textContent = "a new version of seqbaby is ready";
  const button = (label: string, run: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.addEventListener("click", run);
    return b;
  };
  bar.appendChild(text);
  bar.appendChild(button("reload", () => {
    // An open song is in the address (?open=), so it comes back. Unsaved
    // work is asked about first, by the studio.
    const href = location.pathname + location.search;
    if (window.seqbaby?.leaveStudio) window.seqbaby.leaveStudio(href);
    else location.reload();
  }));
  bar.appendChild(button("later", () => { later = version; bar.remove(); }));
  document.body.appendChild(bar);
}

/** Start watching. Does nothing in a browser tab, or in dev (no version). */
export function watchForUpdate(): () => void {
  if (!mine || !standalone()) return () => {};
  asked = Date.now();
  document.addEventListener("visibilitychange", check);
  return () => document.removeEventListener("visibilitychange", check);
}
