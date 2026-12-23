// ---- the track bar: mute and solo for every track, under the patterns ---------
//
// In the groove view a song is a long page of track cards, and a track's
// mute and solo are on its card, wherever that has scrolled to. This is a
// bar pinned under the pattern bar with a chip per track: its name (a click
// goes to the track, as the transport's `track` select does), `m` and `s`.
// Fill and the mute scenes (#perf, perform.js) sit at its left while it is
// showing, and go back to the transport's note row in the other views, which
// have no bar. Desktop only: on a phone the bar is hidden and #perf stays
// where the live menu finds it.
//
// The buttons are skins: each `.click()`s the track's own, so one piece of
// code owns what mute and solo mean (bus mute, noise beds, a drone's latch),
// and undo, a jam and a recorded set see the click they always did. The bar
// is a picture of engine state, repainted when its signature moves.
//
// A chip flashes when its track plays a note: the transport stamps `t._hitAt`
// at the time the note is heard, and a frame loop here lights the chip for
// FLASH_MS after it, in the track's own colour.

import { PHONE_MQ, isPhoneLayout } from "./dom.js";
import { inSong, state } from "./state.js";
import { focusTrack } from "./trackSwitch.js";

let bar = null, chips = null, perfHome = null, lastSig = "";
const FLASH_MS = 110;
const lit = new Map();   // track id -> the chip lit for it

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const tracks = () => state.tracks.filter((t) => inSong(t) && !t._leaving);
const showing = () => !isPhoneLayout() && (state.view || "groove") === "groove";

function signature(list) {
  return list.map((t) => `${t.id}:${t.name}:${t.muted ? 1 : 0}${t.soloed ? 1 : 0}${t.engineKey === "bus" ? "b" : ""}${state.activeTrackId === t.id ? "a" : ""}`).join("|");
}

function paint() {
  if (!bar || !showing()) return;
  const list = tracks();
  const sig = signature(list);
  if (sig === lastSig) return;
  lastSig = sig;
  chips.innerHTML = list.map((t, i) => {
    const name = esc((t.name || "").trim() || `track ${i + 1}`);
    const cls = `sq-track-bar__chip${t.muted ? " is-muted" : ""}${t.soloed ? " is-soloed" : ""}${state.activeTrackId === t.id ? " is-active" : ""}${t.engineKey === "bus" ? " is-bus" : ""}`;
    const hue = t.el ? getComputedStyle(t.el).getPropertyValue("--track-hue").trim() : "";
    const color = hue ? `hsl(${hue} 65% 60%)` : "";
    return `<span class="${cls}" data-id="${esc(t.id)}"${color ? ` style="--chip-c:${esc(color)}"` : ""}>`
      + `<button type="button" class="sq-track-bar__name" data-act="go" title="go to ${name}">${name}</button>`
      + `<button type="button" data-act="mute" aria-pressed="${!!t.muted}" aria-label="mute ${name}" title="mute ${name}"${t.soloed ? " disabled" : ""}>m</button>`
      + `<button type="button" data-act="solo" aria-pressed="${!!t.soloed}" aria-label="solo ${name}" title="solo ${name}"${t.muted ? " disabled" : ""}>s</button>`
      + `</span>`;
  }).join("");
  lit.clear();
}

/** Light each chip whose track's last note is under FLASH_MS old. */
function flash() {
  requestAnimationFrame(flash);
  if (!bar || !showing() || (!state.playing && !lit.size)) return;
  const now = performance.now();
  for (const t of state.tracks) {
    const on = state.playing && t._hitAt != null && now - t._hitAt < FLASH_MS;
    if (on === lit.has(t.id)) continue;
    if (on) {
      const el = chips.querySelector(`[data-id="${CSS.escape(String(t.id))}"]`);
      if (!el) continue;
      el.classList.add("is-hit");
      lit.set(t.id, el);
    } else {
      lit.get(t.id)?.classList.remove("is-hit");
      lit.delete(t.id);
    }
  }
}

/** #perf lives in the bar while the bar shows, in the transport otherwise. */
function seatPerf() {
  const perf = document.getElementById("perf");
  if (!perf || !bar || perf.closest(".sq-modal")) return;   // the live menu has it
  const want = showing() ? bar : perfHome?.parent;
  if (!want || perf.parentNode === want) return;
  if (want === bar) bar.insertBefore(perf, chips);
  else if (perfHome.next && perfHome.next.parentNode === want) want.insertBefore(perf, perfHome.next);
  else want.appendChild(perf);
}

function sync() {
  seatPerf();
  lastSig = "";
  paint();
}

export function initTrackBar() {
  bar = document.getElementById("track-bar");
  const perf = document.getElementById("perf");
  if (!bar) return;
  chips = bar.querySelector(".sq-track-bar__tracks");
  if (perf) perfHome = { parent: perf.parentNode, next: perf.nextSibling };

  chips.addEventListener("click", (e) => {
    const btn = e.target.closest?.("button[data-act]");
    const id = btn?.closest("[data-id]")?.dataset.id;
    const t = id != null && state.tracks.find((x) => String(x.id) === id);
    if (!t) return;
    if (btn.dataset.act === "go") focusTrack(t);
    else t.el?.querySelector(btn.dataset.act === "mute" ? ".sq-track__mute" : ".sq-track__solo")?.click();
    lastSig = "";
    paint();
  });

  // The pattern bar's height is this bar's sticky offset.
  const pat = document.querySelector(".sq-pattern-bar");
  if (pat && typeof ResizeObserver !== "undefined") {
    new ResizeObserver(() => document.documentElement.style.setProperty("--sq-patbar-h", `${pat.offsetHeight}px`)).observe(pat);
  }

  for (const ev of ["seqbaby:view", "seqbaby:setapplied", "seqbaby:newset", "seqbaby:songedited", "seqbaby:ready", "seqbaby:activetrack"]) window.addEventListener(ev, sync);
  PHONE_MQ?.addEventListener?.("change", sync);
  // Mutes move from many places (a card, a scene, undo, a controller): a
  // cheap look a few times a second catches them all.
  setInterval(paint, 200);
  sync();
  requestAnimationFrame(flash);
}
