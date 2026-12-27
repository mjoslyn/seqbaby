// ---- the track bar: mute and solo for every track, under the patterns ---------
//
// In the groove view a song is a long page of track cards, and a track's
// mute and solo are on its card, wherever that has scrolled to. This is a
// bar pinned under the pattern bar with a chip per track: its name (a click
// goes to the track, as the transport's `track` select does), `m` and `s`.
// Fill and the mute scenes (#perf, perform.js) sit at its left while it is
// showing, and go back to the transport's note row in the other views, which
// have no bar. On a phone the bar shows too (the way to another track, and its
// mute, without scrolling to its card), but #perf stays where the live menu
// finds it.
//
// Two more things live here because they are about the same strip of chrome.
// COMPACT (the bar's `compact` button, on by default, desktop and phone, kept
// per browser): every track but the open one is folded to its fold button,
// name, solo, mute, vol and step grid, so a whole song's grids are on screen
// at once. One row on desktop; on a phone the grid is under the controls.
// The open track is the one last gone to (a chip, the transport's track
// select, a row's own fold button); the fold button on the open card shuts it.
// The shape is all style.css's (`body.sq-compact`, `.sq-track.is-open`).
// And on a phone, `body.sq-scrolled` once the page has moved, which the
// stylesheet reads to draw the transport as one short row.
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
import { ICON_COMPACT } from "./icons.js";
import { inSong, state } from "./state.js";
import { focusTrack } from "./trackSwitch.js";

let bar = null, chips = null, perfHome = null, lastSig = "";
const FLASH_MS = 110;
const lit = new Map();   // track id -> the chip lit for it

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const tracks = () => state.tracks.filter((t) => inSong(t) && !t._leaving);
const showing = () => (state.view || "groove") === "groove";

// ---- compact tracks -------------------------------------------------------
const COMPACT_KEY = "seqbaby.compact.v1";
let compact = true, openId = null, shutAll = false, compactBtn = null;
try { const v = localStorage.getItem(COMPACT_KEY); if (v != null) compact = v === "1"; } catch {}

/** Make the cards agree: the body's class, a fold button a card, one card open. */
function paintCompact() {
  document.body.classList.toggle("sq-compact", compact);
  compactBtn?.setAttribute("aria-pressed", String(compact));
  const list = state.tracks.filter((t) => t.el);
  if (!shutAll && !list.some((t) => t.id === openId)) {
    openId = (list.find((t) => t.id === state.activeTrackId) || list[0])?.id ?? null;
  }
  for (const t of list) {
    const on = !shutAll && t.id === openId;
    t.el.classList.toggle("is-open", on);
    let fold = t.el.querySelector(":scope > .sq-track__fold");
    if (!fold) {
      fold = document.createElement("button");
      fold.type = "button";
      fold.className = "sq-track__fold sq-btn--ghost";
      t.el.prepend(fold);
    }
    fold.textContent = on ? "▾" : "▸";
    fold.setAttribute("aria-expanded", String(on));
    const name = (t.name || "").trim() || "track";
    fold.title = on ? `fold ${name} down to one row` : `open ${name}: its instrument, panels and full step grid`;
    fold.setAttribute("aria-label", fold.title);
  }
}

function openTrack(id) {
  if (id == null) shutAll = true;
  else { shutAll = false; openId = id; }
  paintCompact();
}

/** Run `change`, then scroll so `el` is where it was in the window: folding a
 *  card above it moves it up by most of a phone's screen. (Chrome anchors the
 *  scroll itself and Safari does not, so style.css turns that off on a phone.) */
function holdInPlace(el, change) {
  const was = el.getBoundingClientRect().top;
  change();
  if (isPhoneLayout()) window.scrollBy(0, el.getBoundingClientRect().top - was);
}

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
  const want = showing() && !isPhoneLayout() ? bar : perfHome?.parent;
  if (!want || perf.parentNode === want) return;
  if (want === bar) bar.insertBefore(perf, chips);
  else if (perfHome.next && perfHome.next.parentNode === want) want.insertBefore(perf, perfHome.next);
  else want.appendChild(perf);
}

function sync() {
  seatPerf();
  lastSig = "";
  paint();
  paintCompact();
}

/** A phone's transport folds to one row once the page has scrolled. The two
 *  thresholds are apart because folding it shortens the page under the finger. */
function watchScroll() {
  let on = false;
  const look = () => {
    const y = window.scrollY;
    const want = isPhoneLayout() && (on ? y > 24 : y > 140);
    if (want === on) return;
    on = want;
    document.body.classList.toggle("sq-scrolled", on);
  };
  window.addEventListener("scroll", look, { passive: true });
  PHONE_MQ?.addEventListener?.("change", look);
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

  compactBtn = document.createElement("button");
  compactBtn.type = "button";
  compactBtn.className = "sq-btn--ghost sq-track-bar__compact";
  // the word on desktop, the icon on a phone (style.css shows one of them)
  compactBtn.innerHTML = `${ICON_COMPACT}<span>compact</span>`;
  compactBtn.setAttribute("aria-label", "compact");
  compactBtn.title = "compact: every track but the open one is folded to its name, mute, solo, volume and steps. Open a track from its chip here or the arrow on its row";
  compactBtn.addEventListener("click", () => {
    compact = !compact;
    try { localStorage.setItem(COMPACT_KEY, compact ? "1" : "0"); } catch {}
    // the card on screen stays there, whatever the ones above it now measure
    const seen = state.tracks.find((t) => t.el && t.el.getBoundingClientRect().bottom > bar.getBoundingClientRect().bottom)?.el;
    if (seen) holdInPlace(seen, paintCompact); else paintCompact();
  });
  bar.appendChild(compactBtn);
  document.addEventListener("click", (e) => {
    const fold = e.target.closest?.(".sq-track__fold");
    if (!fold) return;
    const t = state.tracks.find((x) => x.el === fold.parentNode);
    if (t) holdInPlace(fold, () => openTrack(t.el.classList.contains("is-open") ? null : t.id));
  });
  window.addEventListener("seqbaby:focustrack", (e) => { if (e.detail?.id != null) openTrack(e.detail.id); });
  watchScroll();

  // The pattern bar's height is this bar's sticky offset.
  const pat = document.querySelector(".sq-pattern-bar");
  if (pat && typeof ResizeObserver !== "undefined") {
    new ResizeObserver(() => document.documentElement.style.setProperty("--sq-patbar-h", `${pat.offsetHeight}px`)).observe(pat);
  }

  for (const ev of ["seqbaby:view", "seqbaby:setapplied", "seqbaby:newset", "seqbaby:songedited", "seqbaby:ready", "seqbaby:activetrack"]) window.addEventListener(ev, sync);
  PHONE_MQ?.addEventListener?.("change", sync);
  // Mutes move from many places (a card, a scene, undo, a controller): a
  // cheap look a few times a second catches them all.
  // The same look gives a track made since (add, duplicate) its fold button.
  setInterval(() => { paint(); if (state.tracks.some((t) => t.el && !t.el.querySelector(":scope > .sq-track__fold"))) paintCompact(); }, 200);
  sync();
  requestAnimationFrame(flash);
}
