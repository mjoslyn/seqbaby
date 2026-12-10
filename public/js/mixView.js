/**
 * The mix view: the fifth view, a mixer.
 *
 * With one song it is a mixing desk for it: a channel strip per track (fader,
 * pan, mute, solo, a meter) and one per fx bus. With a second song loaded onto
 * deck B (mix.js) it is two desks side by side with a crossfader between them:
 * each deck's tracks, the deck's own bus strip (fader, a three-band eq, a
 * filter), a row of that deck's patterns to switch between, and the controls
 * that end the mix: land deck B as the song, keep both as one song, or eject.
 *
 * **Every control here is a skin over a control the track already has.** A
 * strip's fader is a range input whose `input` event writes the track's own
 * `.p-vol` and dispatches ITS `input` event, so the handler that already
 * exists does the work and a move is an edit like any other: the stored
 * sound, undo, a jam, knob recording and a lane all see it. Mute and solo
 * `.click()` the track's own buttons, as the clip view's do. The strips read
 * the real controls back on the meter's frame, so a fader follows its knob
 * moved anywhere else. Nothing here holds a value.
 *
 * Under the desk sits the selected strip's own track card (trackDetail.js),
 * so a strip's notes, panels and lanes are edited where they always are: a
 * deck B track's step grid shows the pattern that deck is on, and a deck
 * bus's card is where its rack, its mod matrix and its lanes live.
 *
 * Rebuilt whole from engine state, coalesced on one frame and only while
 * open, as the clip view is; never while a control in it is held.
 */

import { restoreLookAhead, stretchLookAhead } from "./lookahead.js";
import { cueActive, toggleCue } from "./cue.js";
import { PATTERN_COUNT } from "./constants.js";
import { setStatus } from "./dom.js";
import { upgradeKnobs } from "./knob.js";
import { samplePeak } from "./meters.js";
import {
  addMasterBus, masterBus, removeMasterBus, deckATracks, deckBTracks, deckLabel, ejectDeckA, setDeckAPlaying, deckSide, deskDecks, matchDeckTempo, setXfadeOn, ejectDeckB, ejectDeckTrack, fadeToDeck, fadeRefDeck, deckPlaying, setFadeLength, deckSceneOf, focusDeck, moveTrack, keepBothDecks, loadDeckA, loadDeckB, 
  mixSource, mixTempo, requestDeckScene, requestSongScene, setDeckChain, setDeckPlaying, setDeckRepeat, setDeckXfade, setMixTempo,
  setTempoDeck, setTempoLink, setXfade, setXfadeCurve, setXfadeBands,
  xfadePrefs,
} from "./mix.js";
import { addToPlaylist, automixNow, fadeSetting, setFadePlanner, setPlaylistSpan, clearPlaylist, deletePlaylist, loadEntry, loadPlaylist, movePlaylistItem, playlist, removeFromPlaylist, playlistsInAccount, savePlaylist, savedPlaylists, setAutomix, setPlaylistOption, queuePlaylistNext, playlistThumb, playlistTags, fillPlaylistThumbs, cuePreview, selectPlaylistItem, sharePlaylistLink, openSharedPlaylist, playAutomixed } from "./automix.js";
import { thumbSvg } from "./songThumb.js";
import { showConfirmDialog, showInputDialog } from "./dialogs.js";
import { AUTOMIX_FADES, AUTOMIX_SPANS, automixFadeBars, XFADE_BANDS, XFADE_BAND_TIPS, XFADE_CURVES, XFADE_CURVE_TIPS, filledSlots, scaleLabel, tempoRelation } from "./mixPlan.js";
import { trackControl } from "./paramTargets.js";
import { loadSetsMap } from "./session.js";
import { patternMeter, stepsPerBarForMeter } from "./meter.js";
import { setPatternMode } from "./patternBar.js";
import { isPatternNonEmpty, state, trackSlot } from "./state.js";
import { makeTrackDetail, restoreTrackCard, trackHue } from "./trackDetail.js";
import { makeViewSplit } from "./viewSplit.js";
import { isMobileLayout, onViewChange, setView } from "./views.js";

let root = null;
let desk = null;      // the rebuilt half
let foot = null;      // the footer drawer: the sheets' toggles, and load a deck
let detail = null;    // the selected strip's own track card
let raf = 0;
let masterSheet = null; // the master fx bus's sheet: its own card is moved in
let holding = false;  // a control in the desk is held: no rebuild under the pointer
let stale = false;    // a repaint was asked for meanwhile
/** Where a fade to each side begins: the pattern ("bar": any, the next bar line; "playing"; or a slot) and the bar of it. */
const fadeAt = { pat: "playing", bar: 0, deck: null };
// the pattern and bar are this browser's, kept until changed (the deck is not)
const FADE_AT_KEY = "seqbaby.xfadeAt.v1";
try {
  const v = JSON.parse(localStorage.getItem(FADE_AT_KEY) || "{}") || {};
  if (["bar", "auto", "autoq", "playing"].includes(v.pat) || (Number.isInteger(v.pat) && v.pat >= 0 && v.pat < 32)) fadeAt.pat = v.pat;
  if (Number.isInteger(v.bar) && v.bar >= 0 && v.bar < 16) fadeAt.bar = v.bar;
} catch {}
const saveFadeAt = () => { try { localStorage.setItem(FADE_AT_KEY, JSON.stringify({ pat: fadeAt.pat, bar: fadeAt.bar })); } catch {} };
/** The pattern a fade waits for: a picked number the deck has no notes in counts as the one playing, and is kept for a song that has it. */
const usablePat = (ref) => typeof fadeAt.pat === "number" && !slotsOf(ref).includes(fadeAt.pat) ? "playing" : fadeAt.pat;
let fadeHad = false;
/** The deck the fade selects go by: the one picked while it plays, else the nearest playing. */
function fadeDeck() {
  return fadeAt.deck && deckPlaying(fadeAt.deck) ? fadeAt.deck : fadeRefDeck();
}
/** A fade asked for while the transport starts: run once it is playing. */
let pendingFade = null;

/**
 * A deck's ▶ and ■. ▶ starts it when `whose` pattern comes round (double-
 * click: the next bar), or lets a deck stopping at its pattern's end play on;
 * ■ stops it when its pattern comes round (again: calls that off; double-
 * click: now), or calls off a start it was armed for.
 */
function playStop(L, on, armed, stopping, dis, whose, armOn) {
  const playTip = stopping ? `deck ${L} stops when its pattern comes round: click to let it play on`
    : on ? `deck ${L} is playing`
    : armed ? `deck ${L} starts ${armOn === "pattern" ? `when ${whose} comes round` : "on the next bar"} (double-click: on the next bar)`
    : `start deck ${L} when ${whose} comes round (double-click: on the next bar). With the transport stopped, it starts with it`;
  const stopTip = stopping ? `deck ${L} stops when its pattern comes round. Click to let it play on; double-click to stop it now`
    : on ? `stop deck ${L} when its pattern comes round. Double-click: stop it now`
    : armed ? `call off deck ${L}'s start` : `deck ${L} is stopped`;
  return `<button type="button" class="sq-mix__play${on && !stopping ? " is-on" : ""}${armed ? " is-armed" : ""}" data-act="deck-play" ${dis} title="${esc(playTip)}">${armed ? "…" : "▶"} ${L}</button>`
    + `<button type="button" class="sq-mix__play sq-mix__stop${stopping ? " is-armed" : ""}" data-act="deck-stop" ${dis || (!on && !armed ? "disabled" : "")} title="${esc(stopTip)}">${stopping ? "■…" : "■"}</button>`;
}

/**
 * Fade towards a side: queued (on the side's select) or `now`. Stopped, the
 * transport is started first (its own play button) and the fade asked for
 * once it plays; clicks made meanwhile only replace what is asked.
 */
/** A deck's filled pattern slots, in order. */
const slotsOf = (id) => { const o = []; for (let i = 0; i < PATTERN_COUNT; i++) if (isPatternNonEmpty(i, id)) o.push(i); return o; };

/** How many bars a deck plays one of its patterns for: its repeat count, or its own length when that is longer. */
function patternBars(id, slot) {
  const tracks = (id === "a" ? deckATracks() : deckBTracks(id)).filter((t) => t.engineKey !== "bus");
  const perBar = Math.max(1, stepsPerBarForMeter(patternMeter(slot)));
  const own = Math.max(1, ...tracks.map((t) => Math.ceil(((t.patterns?.[slot]?.steps?.length || 0) / (Number(t.speed) || 1)) / perBar)));
  const reps = id === "a" ? state.patternRepeats?.[slot] : deskDecks().find((d) => d.id === id)?.repeats?.[slot];
  return Math.max(1, Math.min(64, Math.max(own, Number(reps) || 1)));
}

/**
 * The two `auto` fades: out over the playing deck's LAST pattern, in on the
 * incoming decks' FIRST. Both begin at the start of the last filled pattern
 * of the deck being faded away from, and put every deck on the side faded
 * to that is not playing yet on its first filled pattern, so it comes in
 * from its top. `playing` begins at the playing deck's last pattern and
 * lasts as long as it does. `queued` lasts as long as the first pattern of
 * the first deck coming in and ends where the playing deck's last pattern
 * ends, so it begins that many bars back: later in the last pattern when
 * it is shorter, in an earlier pattern of the chain when it is longer. A
 * deck holding one pattern has no earlier pattern to begin in, so there the
 * fade is at most the last pattern long.
 * @param {"l"|"r"} side
 * @param {"playing"|"queued"} match
 * @returns {{at: number, bar: number, bars: number, ref: string}|null} null: nothing to go by
 */
function autoFade(side, match = "playing") {
  const ref = fadeDeck();
  const slots = slotsOf(ref);
  if (!slots.length) return null;
  const last = slots[slots.length - 1];
  let bars = patternBars(ref, last);
  let matched = false, want = null;
  for (const id of ["a", ...deskDecks().map((d) => d.id)]) {
    if (id === ref || deckSide(id) !== side) continue;
    const first = slotsOf(id)[0];
    if (first == null) continue;
    if (match === "queued" && !matched) { want = patternBars(id, first); matched = true; }
    if (deckPlaying(id) || deckSceneOf(id) === first) continue;
    if (id === "a") requestSongScene(first, { when: "now" });
    else requestDeckScene(first, id, { when: "now" });
  }
  if (want == null) return { at: last, bar: 0, bars, ref };
  // queued: the fade is `want` bars long and ENDS where the last pattern
  // does, so it begins that many bars back: inside the last pattern, or,
  // when the deck is chaining, in a pattern before it.
  const chaining = ref === "a" ? state.patternMode === "chain" : !!deskDecks().find((d) => d.id === ref)?.chain;
  let back = want, i = slots.length - 1;
  for (;;) {
    const len = patternBars(ref, slots[i]);
    if (back <= len) return { at: slots[i], bar: len - back, bars: want, ref };
    if (!chaining || i === 0) return { at: slots[i], bar: 0, bars: chaining ? want : len, ref };
    back -= len; i--;
  }
}

const isAuto = (p) => p === "auto" || p === "autoq";
// automix plans its fades by the same selects while the pattern one names
// a pattern (auto, or a pattern number with its bar)
setFadePlanner({
  auto: () => isAuto(fadeAt.pat) || (typeof fadeAt.pat === "number" && slotsOf(fadeDeck()).includes(fadeAt.pat)),
  plan: (side) => isAuto(fadeAt.pat) ? autoFade(side, fadeAt.pat === "autoq" ? "queued" : "playing")
    : typeof fadeAt.pat === "number" && slotsOf(fadeDeck()).includes(fadeAt.pat) ? { bars: fadeLengthBars(side), at: fadeAt.pat, bar: fadeAt.bar, ref: fadeDeck() }
    : null,
});

/**
 * The fade length in bars, from the length select (shared with automix,
 * fadeSetting): a number, or "outro" (the last pattern of the deck faded
 * away from) / "intro" (the first pattern of the first deck on the side
 * faded to).
 */
function fadeLengthBars(side) {
  const f = fadeSetting();
  if (typeof f === "number") return f;
  const ref = fadeDeck();
  const out = slotsOf(ref);
  let introBars = 0;
  for (const id of ["a", ...deskDecks().map((d) => d.id)]) {
    if (id === ref || (side && deckSide(id) !== side)) continue;
    const first = slotsOf(id)[0];
    if (first != null) { introBars = patternBars(id, first); break; }
  }
  return automixFadeBars(f, { outroBars: out.length ? patternBars(ref, out[out.length - 1]) : 0, introBars });
}

function queueFade(side, now = false) {
  const run = () => {
    const to = side === "l" ? "a" : "b";
    if (now) return fadeToDeck(to, fadeLengthBars(side), { now: true });
    const auto = isAuto(fadeAt.pat) ? autoFade(side, fadeAt.pat === "autoq" ? "queued" : "playing") : null;
    if (auto) return fadeToDeck(to, auto.bars, { at: auto.at, bar: auto.bar, ref: auto.ref });
    const ref = fadeDeck();
    return fadeToDeck(to, fadeLengthBars(side), { at: usablePat(ref), bar: fadeAt.bar, ref });
  };
  if (state.playing) { pendingFade = null; run(); return; }
  const starting = !!pendingFade;
  pendingFade = run;
  if (starting) return;
  const go = () => { const f = pendingFade; pendingFade = null; if (state.playing) f?.(); };
  window.addEventListener("seqbaby:transport", go, { once: true });
  setTimeout(() => { if (pendingFade) { window.removeEventListener("seqbaby:transport", go); pendingFade = null; } }, 5000);
  document.getElementById("play")?.click();
}
let meterTimer = 0;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const trackById = (id) => state.tracks.find((t) => String(t.id) === String(id));
const isOpen = () => state.view === "mix" && !!root;

// The two sheets over the desk: the selected track's card (`inst`, from the
// bottom, where the split's lower pane was) and the master fx bus's strip
// (`master`, from the bottom too, in the same place: one at a time). Each is toggled from the mix bar and remembered
// per browser; the desk under them has the whole view.
const SHEETS_KEY = "seqbaby.mixSheets.v1";
const sheets = { inst: false, master: true, playlist: false };
try { Object.assign(sheets, JSON.parse(localStorage.getItem(SHEETS_KEY) || "{}") || {}); } catch {}
if (sheets.inst && sheets.master) sheets.inst = false;
function setSheet(k, on) {
  sheets[k] = !!on;
  if (k === "playlist") { try { localStorage.setItem(SHEETS_KEY, JSON.stringify({ inst: !!sheets.inst, master: !!sheets.master, playlist: !!sheets.playlist })); } catch {} scheduleMixPaint(); return; }
  // both come up from the bottom at full width, so one at a time
  if (on) sheets[k === "inst" ? "master" : "inst"] = false;
  try { localStorage.setItem(SHEETS_KEY, JSON.stringify({ inst: !!sheets.inst, master: !!sheets.master, playlist: !!sheets.playlist })); } catch {}
  root?.classList.toggle("has-inst", !!sheets.inst);
  scheduleMixPaint();
}

export function installMixView() {
  root = document.getElementById("mix");
  if (!root) return;
  const panes = makeViewSplit(root, "mix");
  desk = document.createElement("div");
  desk.className = "sq-mix__desk";
  panes.top.appendChild(desk);
  root.classList.add("is-overlay");
  root.classList.toggle("has-inst", !!sheets.inst);
  const shut = document.createElement("button");
  shut.type = "button";
  shut.className = "sq-mix__sheet-x sq-btn--ghost";
  shut.dataset.act = "sheet-inst";
  shut.title = "close this sheet (the mix bar's instrument button opens it again)";
  shut.setAttribute("aria-label", "close the instrument sheet");
  shut.textContent = "×";
  panes.bottom.appendChild(shut);
  foot = document.createElement("div");
  foot.className = "sq-mix__foot";
  foot.setAttribute("role", "toolbar");
  foot.setAttribute("aria-label", "mix sheets and decks");
  root.appendChild(foot);
  detail = makeTrackDetail(panes.bottom, scheduleMixPaint, { buses: true, clips: true });
  // The master fx bus's sheet: its real card (trackDetail.js's move), so it
  // is a whole fx bus track here, with the fx picker, filter, eq, comp, mod
  // and lanes the groove view's buses have. A sibling of the desk, since the
  // desk is repainted by innerHTML.
  masterSheet = document.createElement("div");
  masterSheet.className = "sq-mix__master";
  masterSheet.hidden = true;
  masterSheet.innerHTML = `<div class="sq-mix__master-head"><b>master fx</b><span>everything goes through this bus on the way out</span><span class="sq-mix__grow"></span><button type="button" class="sq-btn--ghost" data-act="master-off" title="take the master fx bus off: everything goes straight to the master again, and its settings go with it">remove</button><button type="button" class="sq-btn--ghost" data-act="master-fx" title="hide this sheet (the bus stays in the path; the footer's master fx button shows it again)" aria-label="hide the master fx sheet">×</button></div><div class="sq-mix__master-card"></div>`;
  root.appendChild(masterSheet);
  root.addEventListener("click", onClick);
  root.addEventListener("input", onInput);
  root.addEventListener("change", onChange);
  root.addEventListener("dblclick", onDblClick);
  // A held control keeps the desk it is in: a rebuild would take the knob out
  // from under the pointer mid-drag.
  desk.addEventListener("pointerdown", (e) => { if (e.target.closest("input[type=range]")) holding = true; }, true);
  const release = () => {
    if (!holding) return;
    holding = false;
    if (stale) scheduleMixPaint();
  };
  window.addEventListener("pointerup", release, true);
  wireStripDrag(desk, release);
  window.addEventListener("pointercancel", release, true);
  onViewChange((v) => {
    if (v === "mix") { render(); startMeters(); }
    else { detail.release(); seatMaster(false); stopMeters(); }
  });
  for (const ev of ["seqbaby:mix", "seqbaby:playlist", "seqbaby:clips", "seqbaby:songedited", "seqbaby:setapplied", "seqbaby:newset", "seqbaby:transport", "seqbaby:cue"]) {
    window.addEventListener(ev, () => { scheduleMixPaint(); paintSwitchDot(); });
  }
}

/** The view switch's `mix` button says a second song is loaded, from any view. */
function paintSwitchDot() {
  const b = document.querySelector('#view-switch [data-view="mix"]');
  if (b) b.toggleAttribute("data-on", deskDecks().length > 0);
}

/** The mix as the desk sees it: null with no deck loaded HERE (the clip view's songs are its own). */
const deskMix = () => (deskDecks().length ? state.mix : null);
/** The crossfader to draw: the desk's, or with no deck loaded its kept settings, idle. */
const xfMix = () => deskMix() || { x: 0, fade: null, idle: true, ...xfadePrefs() };

/** Repaint on the next frame, if this is the open view. */
export function scheduleMixPaint() {
  if (!isOpen() || raf) return;
  raf = requestAnimationFrame(() => { raf = 0; render(); });
}

// ---- drawing ------------------------------------------------------------------

/** A knob-sized control over one of the track's own (`sel`), read back from it. */
function proxy(t, sel, { cls = "", label = "", title = "" } = {}) {
  const real = /** @type {HTMLInputElement|null} */ (trackControl(t, sel));
  if (!real) return "";
  const a = (k) => esc(real.getAttribute(k) ?? "");
  return `<label class="sq-mix__ctl ${cls}" title="${esc(title)}">
    <input type="range" min="${a("min")}" max="${a("max")}" step="${a("step")}" value="${esc(real.value)}" data-ctl="${esc(sel)}"${cls.includes("is-fader") ? ' data-dbl="jump"' : ""} aria-label="${esc(`${t.name || "track"} ${label}`)}" />
    ${label ? `<span>${esc(label)}</span>` : ""}</label>`;
}

/**
 * Rearranging a deck's strips: drag a strip by its name onto another strip of
 * the same deck (before it on the left half, after it on the right half), or
 * alt + ← / → on a focused name. A strip only moves inside its own deck, and a
 * bus only among the buses (moveTrack, mix.js, holds both rules). The desk is
 * held still while a drag is under way, as it is for a knob.
 */
function wireStripDrag(desk, release) {
  let dragId = null;
  const clear = () => desk.querySelectorAll(".is-drop-before, .is-drop-after").forEach((el) => el.classList.remove("is-drop-before", "is-drop-after"));
  // where a drop on strip `el` puts the dragged track: before which track
  const target = (e) => {
    const el = e.target.closest?.(".sq-mix__strip");
    const t = dragId && trackById(dragId);
    const over = el && trackById(el.dataset.trackId);
    if (!t || !over || over === t || over._deckBus || over._masterBus || (over._deck || null) !== (t._deck || null)
      || (over.engineKey === "bus") !== (t.engineKey === "bus")) return null;
    const r = el.getBoundingClientRect();
    const after = e.clientX > r.left + r.width / 2;
    let before = over;
    if (after) {
      const group = state.tracks.filter((x) => x !== t && !x._deckBus && !x._masterBus && (x._deck || null) === (t._deck || null)
        && (x.engineKey === "bus") === (t.engineKey === "bus") && !x._staged && !x._leaving);
      before = group[group.indexOf(over) + 1] || null;
    }
    return { el, after, before };
  };
  desk.addEventListener("dragstart", (e) => {
    const name = e.target.closest?.(".sq-mix__name[draggable]");
    const el = name?.closest(".sq-mix__strip");
    if (!el) return;
    dragId = el.dataset.trackId;
    holding = true;
    el.classList.add("is-dragging");
    try { e.dataTransfer.setData("text/plain", dragId); e.dataTransfer.effectAllowed = "move"; } catch { /* some browsers refuse */ }
  });
  desk.addEventListener("dragover", (e) => {
    const at = dragId && target(e);
    clear();
    if (!at) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    at.el.classList.add(at.after ? "is-drop-after" : "is-drop-before");
  });
  desk.addEventListener("drop", (e) => {
    const at = dragId && target(e);
    const t = dragId && trackById(dragId);
    clear();
    if (!at || !t) return;
    e.preventDefault();
    moveTrack(t, at.before);
  });
  desk.addEventListener("dragend", () => {
    clear();
    desk.querySelectorAll(".is-dragging").forEach((el) => el.classList.remove("is-dragging"));
    dragId = null;
    holding = true;
    release();
    scheduleMixPaint();
  });
  desk.addEventListener("keydown", (e) => {
    if (!e.altKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    const el = e.target.closest?.(".sq-mix__name[draggable]")?.closest(".sq-mix__strip");
    const t = el && trackById(el.dataset.trackId);
    if (!t) return;
    e.preventDefault();
    e.stopPropagation();
    const group = state.tracks.filter((x) => !x._deckBus && !x._masterBus && (x._deck || null) === (t._deck || null)
      && (x.engineKey === "bus") === (t.engineKey === "bus") && !x._staged && !x._leaving);
    const i = group.indexOf(t);
    const moved = e.key === "ArrowLeft"
      ? i > 0 && moveTrack(t, group[i - 1])
      : i < group.length - 1 && moveTrack(t, group[i + 2] || null);
    if (moved) requestAnimationFrame(() => document.querySelector(`#mix .sq-mix__strip[data-track-id="${t.id}"] .sq-mix__name`)?.focus());
  });
}

/** A deck's wet / dry into the master fx bus: a proxy over the `.p-mfx` of the track that owns the feed. */
function feedKnob(t, who) {
  if (!t || !masterBus()) return "";
  return proxy(t, ".p-mfx", { cls: "sq-mix__feed", label: "mst fx", title: `${who} into the master fx bus, wet / dry: right, all of it goes through the bus; left, it goes round it, straight to the master. Right-click its knob on the card below for an LFO or a lane` });
}

function strip(t, shown) {
  const bus = t.engineKey === "bus";
  const master = !!t._masterBus;
  const deckBus = !!t._deckBus || master;
  const [hue, color] = bus ? [0, "var(--fg-dim)"] : trackHue(t);
  const cls = ["sq-mix__strip"];
  if (bus) cls.push("is-bus");
  if (deckBus) cls.push("is-deck-bus");
  if (master) cls.push("is-master");
  if (t.muted) cls.push("is-muted");
  if (shown && shown.id === t.id) cls.push("is-selected");
  const slot = trackSlot(t);
  const what = master ? "the whole mix" : "this deck";
  const name = master ? "master fx" : deckBus ? `deck ${deckLabel(t._deckBus)}` : (t.name || "track");
  // a deck's bus carries the deck's tone: three bands and a filter
  const tone = deckBus ? `<div class="sq-mix__tone">
      ${proxy(t, ".p-eq-high", { label: "hi", title: `${what}'s highs (the bus's own eq, ±18dB). Double-click for flat` })}
      ${proxy(t, ".p-eq-mid", { label: "mid", title: `${what}'s mids` })}
      ${proxy(t, ".p-eq-low", { label: "low", title: master ? "the whole mix's lows" : "this deck's lows: cut one deck's bass while the other's comes in" })}
      ${proxy(t, ".p-cutoff", { label: "filter", title: `a lowpass over ${master ? "everything" : "the whole deck"} (the bus's own filter)` })}
    </div>${master ? "" : `<div class="sq-mix__tone is-feed">${feedKnob(t, name)}</div>`}` : `<div class="sq-mix__tone">${bus ? "" : proxy(t, ".fx-pan-pos", { label: "pan", title: "where this track sits, left to right (its pan stage)" })}</div>`;
  return `<div class="${cls.join(" ")}" data-track-id="${t.id}" style="--track-hue:${hue};--track-color:${color}">
    <button type="button" class="sq-mix__name" data-act="select"${deckBus ? "" : ' draggable="true"'} title="${esc(deckBus
      ? `${name}: everything ${master ? "goes through here on the way out" : "on this deck sums here"}. Select it to open its eq, rack, mod and lanes below`
      : `${name}: select it to edit its ${bus ? "rack and lanes" : "notes and sound"} below. Drag it along the deck (or alt + ← →) to move it`)}">${esc(name)}</button>
    ${tone}
    <div class="sq-mix__fader">
      <div class="sq-mix__meter" aria-hidden="true"><i></i></div>
      ${proxy(t, ".p-vol", { cls: "is-fader", title: `${name}: level. Drag to move it; double-click to put it where you clicked` })}
    </div>
    <div class="sq-mix__ms">
      <button type="button" class="sq-mix__cue" data-act="cue" aria-pressed="${!!t._cue}" title="cue: hear ${deckBus ? what : "it"} in the cue output, apart from the mix">C</button>
      <button type="button" class="sq-mix__mute" data-act="mute" aria-pressed="${!!t.muted}" ${t.soloed ? "disabled" : ""} title="mute">M</button>
      ${master ? `<button type="button" class="sq-mix__x" data-act="master-off" title="take the master fx bus off: everything goes straight to the master again, and its settings go with it" aria-label="remove the master fx bus">×</button>` : `<button type="button" class="sq-mix__solo" data-act="solo" aria-pressed="${!!t.soloed}" ${t.muted ? "disabled" : ""} title="solo${deckBus ? ": hear this deck alone" : ""}">S</button>`}
      ${deckBus ? "" : `<button type="button" class="sq-mix__x" data-act="eject-track" title="${esc(t._deck ? `eject ${name}: take this one track off the deck (the deck's last track takes the deck with it)` : `remove ${name} from the song (it asks first, and undo brings it back)`)}" aria-label="eject ${esc(name)}">×</button>`}
    </div>
    <span class="sq-mix__slot" title="${bus ? "a bus plays no notes" : t._clipOff ? "this track's clip is stopped" : `on pattern ${slot + 1}`}">${bus ? "bus" : `${t._clipOff ? "off" : `p${slot + 1}`}${t._frozen ? " ❄" : ""}`}</span>
  </div>`;
}

/**
 * A deck's patterns: the filled slots, the one it is on, the one waiting, and
 * under each number how many bars the deck's chain plays it for (deck A's is
 * the song's `patternRepeats`, deck B's its own). The `chain` box is the
 * deck's mode: through its patterns, or round the one it is on.
 */
function scenes(deck, tracks, scene, queued, repeats, chain) {
  const filled = filledSlots(tracks, PATTERN_COUNT);
  const out = [];
  for (let i = 0; i < PATTERN_COUNT; i++) {
    if (!filled[i] && i !== scene && i !== queued) continue;
    const cls = ["sq-mix__scene"];
    if (i === scene) cls.push("is-active");
    if (i === queued) cls.push("is-queued");
    if (!filled[i]) cls.push("is-empty");
    const r = Math.max(1, Math.min(16, Number(repeats?.[i]) || 1));
    const opts = Array.from({ length: 16 }, (_, k) => `<option value="${k + 1}"${k + 1 === r ? " selected" : ""}>×${k + 1}</option>`).join("");
    out.push(`<span class="sq-mix__pat">
      <button type="button" class="${cls.join(" ")}" data-deck="${deck}" data-scene="${i}" title="deck ${deck.toUpperCase()} to pattern ${i + 1}: a click queues it for when the pattern playing comes round (stopped, it switches at once). Double-click: now">${i + 1}</button>
      <select class="sq-mix__rep${r > 1 ? " is-set" : ""}" data-deck="${deck}" data-rep="${i}" title="pattern ${i + 1}: with chain on, deck ${deck.toUpperCase()} plays it for ${r} bar${r === 1 ? "" : "s"} before the next" aria-label="deck ${deck} pattern ${i + 1} repeat">${opts}</select>
    </span>`);
  }
  const box = `<label class="sq-mix__check sq-mix__chain" title="chain: deck ${deck.toUpperCase()} plays through its patterns, each for the bars under its number. Off, it repeats the pattern it is on"><input type="checkbox" data-act="chain-${deck}" ${chain ? "checked" : ""} /> chain</label>`;
  // how far through its repeats the pattern playing is (painted by tickMeters)
  const prog = `<span class="sq-mix__prog" data-prog="${deck}" hidden title="deck ${deck.toUpperCase()}'s chain: which bar of the pattern's repeat count is playing, and how far through them it is"><i></i><b></b></span>`;
  return `<div class="sq-mix__scenes" role="group" aria-label="deck ${deck} patterns">${out.join("")}${box}${prog}</div>`;
}

function deckA(shown) {
  const m = deskMix();
  const tracks = deckATracks().filter((t) => !t._staged && !t._leaving);
  const strips = [...tracks.filter((t) => t.engineKey !== "bus"), ...tracks.filter((t) => t.engineKey === "bus")];
  const bpm = Number(document.getElementById("bpm")?.value) || 120;
  const key = scaleLabel(state.scale);
  const pm = patternMeter(state.activePattern);
  return `<div class="sq-mix__deck" data-deck="a">
    <div class="sq-mix__head">
      <b>${m ? "A" : "mixer"}</b>
      <span class="sq-mix__title">${esc(state.songName || (m ? "the open song" : "this song"))}</span>
      <span class="sq-mix__facts">${bpm} bpm${key ? ` · ${esc(key)}` : ""} · ${pm.num}/${pm.den}</span>
      ${m ? `<span class="sq-mix__grow"></span><button type="button" class="sq-btn--ghost" data-act="load-deck" ${m.landing ? "disabled" : ""} title="load another song onto deck A: once it has loaded it takes this song's place as deck A and the song, and the other decks stay as they are. One undo step brings this song back">load…</button><button type="button" class="sq-btn--ghost sq-mix__eject-a" data-act="eject-a" ${m.landing || deskDecks()[0]?.loading ? "disabled" : ""} title="take deck A off: its tracks go, deck B becomes deck A (and the song), and every other deck moves back a letter. One undo step brings the old song back">eject</button>` : ""}
    </div>
    ${m ? (() => {
      const on = !m.aOff, armed = m.aArm === true, stopping = on && m.aArm === false;
      return `<div class="sq-mix__deckbar">
      ${playStop("A", on, armed, stopping, "", "the pattern playing", m.aArmOn)}
      <button type="button" class="sq-btn--ghost" data-act="match-bpm" ${Math.abs(bpm - mixTempo()) < 0.01 ? "disabled" : ""} title="match the playing tempo: set deck A's tempo (the song's, ${bpm} bpm) to the one playing now, so the tempo slider no longer pulls towards ${bpm}">= bpm</button>
    </div>`;
    })() : ""}
    ${scenes("a", tracks, state.activePattern, state.queuedPattern, state.patternRepeats, state.patternMode !== "repeat")}
    ${m ? `<div class="sq-mix__strips">
      ${strips.map((t) => strip(t, shown)).join("")}
      ${m.busA && state.tracks.includes(m.busA) ? strip(m.busA, shown) : ""}
    </div>` : grid(tracks, shown)}
  </div>`;
}

/**
 * The one desk (no other deck loaded) as a grid, nothing scrolling sideways:
 * the tracks that go straight to the master, wrapping, then a block per bus
 * with the tracks that feed it beside it. Decks kept as one song are buses,
 * so each of them is a block of its own.
 */
function grid(tracks, shown) {
  const buses = tracks.filter((t) => t.engineKey === "bus");
  // a bus that feeds another bus is a block of its own, not a strip in two
  const fed = (bus) => tracks.filter((t) => t.engineKey !== "bus" && String(t.out) === String(bus.id));
  const free = tracks.filter((t) => t.engineKey !== "bus" && !buses.some((b) => String(t.out) === String(b.id)));
  const block = (list, bus) => `<div class="sq-mix__group${bus ? " has-bus" : ""}">
      ${bus ? strip(bus, shown) : ""}
      <div class="sq-mix__strips is-wrap">${list.map((t) => strip(t, shown)).join("")}</div>
    </div>`;
  return `<div class="sq-mix__grid">
    ${free.length ? block(free, null) : ""}
    ${buses.map((b) => block(fed(b), b)).join("")}
  </div>`;
}

/** One loaded deck: its header (start, crossfader assign, land, eject), its patterns, its strips. */
function deckCard(d, shown) {
  const m = deskMix();
  const L = deckLabel(d.id);
  const tracks = deckBTracks(d.id);
  const strips = [...tracks.filter((t) => t.engineKey !== "bus"), ...tracks.filter((t) => t.engineKey === "bus")];
  const g = d.globals;
  const key = scaleLabel(g.scale);
  const tm = patternMeter(state.activePattern);
  const clash = g.meter.num !== tm.num || g.meter.den !== tm.den;
  const busy = d.loading || m.landing;
  const armed = d.arm === true;
  const stopping = d.on && d.arm === false;
  const dis = busy ? "disabled" : "";
  return `<div class="sq-mix__deck is-other${d.on ? " is-on" : ""}" data-deck="${d.id}">
    <div class="sq-mix__head">
      <b>${L}</b>
      <span class="sq-mix__title">${esc(d.title)}</span>
      <span class="sq-mix__facts">${d.bpm} bpm${key ? ` · ${esc(key)}` : ""} · ${g.meter.num}/${g.meter.den}</span>
      ${clash ? `<span class="sq-mix__warn" title="deck ${L} was written in ${g.meter.num}/${g.meter.den} and the bar line is deck A's (${tm.num}/${tm.den}): its patterns loop at their own length, and its pattern switches land on deck A's bars">meters differ</span>` : ""}
      ${d.loading ? `<span class="sq-mix__warn">loading…</span>` : ""}
    </div>
    <div class="sq-mix__deckbar">
      ${playStop(L, d.on, armed, stopping, dis, "deck A's pattern", d.armOn)}
      <button type="button" class="sq-btn--ghost" data-act="match-bpm" ${Math.abs(d.bpm - mixTempo()) < 0.01 ? "disabled" : ""} title="match the playing tempo: set deck ${L}'s tempo (${d.bpm} bpm) to the one playing now, so the tempo slider no longer pulls towards ${d.bpm} and landing it keeps this tempo">= bpm</button>
      <span class="sq-mix__grow"></span>
      <button type="button" class="sq-btn--ghost" data-act="load-deck" title="load another song onto deck ${L}, in place of this one: same place, same side of the crossfader">load…</button>
      <button type="button" class="sq-btn--ghost" data-act="eject" title="take deck ${L} off">eject</button>
    </div>
    ${scenes(d.id, tracks, d.scene, d.queued, d.repeats, d.chain)}
    <div class="sq-mix__strips">
      ${state.tracks.includes(d.bus) ? strip(d.bus, shown) : ""}
      ${strips.map((t) => strip(t, shown)).join("")}
    </div>
  </div>`;
}

/** Every loaded deck, then the way to load another: there is no limit. */
function otherDecks(shown) {
  const decks = deskDecks();
  if (!decks.length) {
    return `<div class="sq-mix__deck is-empty" data-deck="">
      <div class="sq-mix__empty">
        <b>no other deck yet</b>
        <p>Load another song to mix it with this one, or to move over to it: they play in time, each on its own fader, with a crossfader between them. Load as many as you like.</p>
        <button type="button" data-act="load">load a song onto a deck</button>
      </div>
    </div>`;
  }
  return `${decks.map((d) => deckCard(d, shown)).join("")}
    <button type="button" class="sq-mix__add" data-act="load" title="load another song onto a new deck">+<span>deck</span></button>`;
}

/** The bar's way to the master fx bus: adds it, or selects the one there. */
function masterBtn() {
  const on = !!masterBus();
  return `<button type="button" class="sq-mix__sheetbtn" data-act="sheet-inst" aria-pressed="${!!sheets.inst}" title="the selected track's card (its instrument, fx, mod and steps) as a sheet over the desk: show or hide it. Selecting a strip opens it">instrument</button><button type="button" class="sq-mix__masterbtn${on ? " is-on" : ""}" data-act="master-fx" aria-pressed="${on && !!sheets.master}" title="${on
    ? "the master fx bus: show or hide its sheet at the right of the desk (the bus stays in the path either way; its × takes it off)"
    : "add a master fx bus: one bus every track and every deck goes through on the way out, with its own filter, eq, fx rack, mod matrix and lanes. It is this desk's, not the song's: it is not saved, and it stays when you land or open another song"}">master fx</button>`;
}

function bar() {
  const m = deskMix();
  if (!m) {
    return `<div class="sq-mix__bar">
      ${xfadeRow()}
    </div>`;
  }
  const a = Number(document.getElementById("bpm")?.value) || 120;
  const f = focusDeck();
  const decks = deskDecks();
  const busy = m.landing || decks.some((d) => d.loading);
  let tempo = "";
  if (f) {
    const rel = tempoRelation(a, f.bpm);
    const now = Math.round(mixTempo() * 10) / 10;
    const L = deckLabel(f.id);
    const pick = decks.length > 1
      ? `<select data-act="tempo-deck" aria-label="the deck the tempo runs to" title="which deck's tempo the slider runs to">${decks.map((d) => `<option value="${d.id}"${d === f ? " selected" : ""}>${deckLabel(d.id)} ${d.bpm}</option>`).join("")}</select>`
      : `<span>${f.bpm}</span>`;
    tempo = rel.kind === "same" && decks.length < 2
      ? `<span class="sq-mix__facts" title="both songs are at ${a} bpm">same tempo</span>`
      : `<label class="sq-mix__tempo" title="the tempo the mix plays at, from deck A's (${a}) to deck ${L}'s (${f.bpm})${rel.kind === "apart" ? `: ${rel.pct}% apart` : rel.kind === "same" ? "" : `: ${rel.kind} time, so the beat lines up at either`}. Only the transport moves: synced delays and LFOs stay on deck A's tempo until the mix lands">
        <span>${a}</span>
        <input type="range" class="sq-mix__tempo-x" min="0" max="1" step="0.005" value="${m.tempoX}" data-act="tempo" aria-label="mix tempo" ${m.tempoLink ? "disabled" : ""} />
        ${pick}
        <b class="sq-mix__bpm">${now}</b>
      </label>
      <label class="sq-mix__check" title="the tempo rides the crossfader: all deck A at one end, all deck ${L} at the other"><input type="checkbox" data-act="link" ${m.tempoLink ? "checked" : ""} /> follow</label>`;
  }
  const n = decks.length + 1;
  return `<div class="sq-mix__bar">
    ${tempo}
    ${xfadeRow()}
    <span class="sq-mix__grow"></span>
    <button type="button" data-act="keep" ${busy ? "disabled" : ""} title="keep every deck as one song: each deck becomes a bus, with the crossfader's balance in its fader">keep ${n === 2 ? "both" : `all ${n}`}</button>
  </div>`;
}

/** The names on a side of the crossfader ("A C"), or "none". */
function sideNames(side) {
  const ids = ["a", ...deskDecks().map((d) => d.id)].filter((id) => deckSide(id) === side);
  return ids.length ? ids.map(deckLabel).join(" ") : "none";
}

/** The crossfader's own controls: the slider, the fades either way, the curve. */
function xfadeParts() {
  const m = xfMix();
  const L = sideNames("l"), R = sideNames("r");
  const off = !!m.xfOff;
  const any = !off && (L !== "none" || R !== "none");
  const fs = fadeSetting();
  const bars = AUTOMIX_FADES.map((b) => `<option value="${b}"${b === fs ? " selected" : ""}>${typeof b === "number" ? `${b} bar${b === 1 ? "" : "s"}` : `the ${b}`}</option>`).join("");
  // One pair of selects for where a fade begins, either way: the pattern
  // (any: the next bar line; pat: the pattern the playing deck nearest the
  // crossfader is on, fadeRefDeck, the deck being faded away from; or one of
  // that deck's patterns) and the bar of it. An arrow each side of the slider
  // queues a fade that way there; a double-click on it starts it now.
  // a deck picked in the select holds until a fade has run: the deck it moved
  // away from is no longer the one to go by
  if (fadeHad && !m.fade) fadeAt.deck = null;
  fadeHad = !!m.fade;
  const ref = fadeDeck(), RL = deckLabel(ref);
  // every playing deck's patterns, the deck the fade goes by first
  const playing = ["a", ...deskDecks().map((d) => d.id)].filter((id) => deckPlaying(id));
  const listed = [ref, ...playing.filter((id) => id !== ref)];
  // a picked pattern number stays picked through songs that lack it (shown,
  // marked empty), and is used again by the first one that has it
  const { pat, bar } = fadeAt;
  const bt = bar ? `bar ${bar + 1} of ` : "";
  const when = pat === "auto" ? `on deck ${RL}'s last pattern, for as long as that pattern lasts, with the decks coming in put on their first`
    : pat === "autoq" ? `for as long as the first pattern of the deck coming in lasts, ending where deck ${RL}'s last pattern ends (so it can begin before that pattern), with the decks coming in put on their first`
    : pat === "bar" ? (bar ? `${bar} bar${bar === 1 ? "" : "s"} after the next bar line` : "on the next bar line")
    : usablePat(ref) === "playing" ? `on ${bt || "the start of "}the pattern deck ${RL} is playing, when it comes round${pat !== "playing" ? ` (deck ${RL} has nothing in pattern ${pat + 1})` : ""}`
    : `on ${bt || "the start of "}deck ${RL}'s pattern ${pat + 1}`;
  const arrow = (side) => {
    const to = side === "l" ? 0 : 1;
    const f = m.fade;
    const mine = f && f.to === to;
    const name = side === "l" ? L : R;
    if (m.idle) return `<button type="button" class="sq-mix__fadebtn" disabled title="load a song onto a deck (or a playlist) to fade to it">${side === "l" ? "◂" : "▸"}</button>`;
    return `<button type="button" class="sq-mix__fadebtn${mine ? (f.wait ? " is-armed" : " is-on") : ""}" data-act="fade-${side === "l" ? "a" : "b"}" title="fade to the ${side === "l" ? "left" : "right"} side (${esc(name)}) over the length picked, starting ${esc(when)}. Starts the transport when it is stopped. Double-click starts the fade now">${side === "l" ? "◂" : "▸"}</button>`;
  };
  const opt = (val, label, sel) => `<option value="${val}"${sel ? " selected" : ""}>${label}</option>`;
  const groups = listed.map((id) => {
    const L2 = esc(deckLabel(id)), mine = id === ref;
    return `<optgroup label="deck ${L2}">${opt(`${id}:playing`, `${L2} pat (${deckSceneOf(id) + 1})`, mine && pat === "playing")}${slotsOf(id).map((i) => opt(`${id}:${i}`, `${L2} pat ${i + 1}`, mine && pat === i)).join("")}${mine && typeof pat === "number" && !slotsOf(id).includes(pat) ? opt(`${id}:${pat}`, `${L2} pat ${pat + 1} (empty: pat)`, true) : ""}</optgroup>`;
  }).join("");
  const patSel = `<select data-act="fade-pat" aria-label="the pattern a fade begins in" title="the pattern a fade (either way) begins in. any: the next bar line. auto: playing and auto: queued both go out over the last pattern of the deck playing and in on the first pattern of the decks coming in; playing: the fade is as long as the playing deck's last pattern. queued: as long as the incoming deck's first, ending where the playing deck's last pattern ends, so it can begin in an earlier pattern of a chain. The bar and length selects are not used. A deck's pat (N): the pattern that deck is playing, when it comes round; a number: that pattern of that deck (one holding one pattern is sent to it, a chain arrives by itself). Every playing deck is listed; left alone it follows the deck nearest the crossfader, deck ${esc(RL)} now">${opt("bar", "any", pat === "bar")}${opt("auto", "auto: playing", pat === "auto")}${opt("autoq", "auto: queued", pat === "autoq")}${groups}</select>`;
  const barSel = `<select data-act="fade-bar" aria-label="the bar a fade begins on" ${isAuto(pat) ? "disabled" : ""} title="the bar of that pattern a fade begins on: bar 1 is where it comes round, a later bar can fall inside the pass under way, a shorter pattern wraps. With any pattern, how many bar lines on from the next">${Array.from({ length: 16 }, (_, i) => `<option value="${i}"${i === bar ? " selected" : ""}>${pat === "bar" ? "" : `${esc(RL)} `}bar ${i + 1}</option>`).join("")}</select>`;
  const shapes = XFADE_CURVES.map((c) => `<option value="${c}"${m.curve === c ? " selected" : ""} title="${esc(XFADE_CURVE_TIPS[c])}">${c}</option>`).join("");
  return {
    L, R,
    slider: `<input type="range" class="sq-mix__xfade" min="0" max="1" step="0.005" value="${m.x}" data-act="xfade" aria-label="crossfader" title="the crossfader: all of its left side (${esc(L)}) at the left, all of its right (${esc(R)}) at the right. Click anywhere on it to go there" ${any ? "" : "disabled"} />`,
    fadeL: arrow("l"),
    fadeR: arrow("r"),
    at: `<div class="sq-mix__fade" role="group" aria-label="where a fade begins"><span class="sq-mix__fadeat">xfade at</span>${patSel}${barSel}</div>`,
    length: `<select data-act="fade-bars" aria-label="fade length" ${isAuto(pat) ? "disabled" : ""} title="how long a fade takes, by hand or in the playlist's automix: bars, or the outro (the last pattern of the deck faded away from; in automix, the song's outro) or the intro (the first pattern of the deck coming in; in automix, the next song's intro). Changed while a fade is queued or running, it changes that fade too">${bars}</select>`,
    curve: `<label class="sq-mix__check" title="the crossfader's shape. ${esc(m.curve)}: ${esc(XFADE_CURVE_TIPS[m.curve] || "")}"><select data-act="curve" aria-label="crossfader shape">${shapes}</select></label>`,
    bands: `<label class="sq-mix__check" title="how the crossfader moves the bass, mids and highs. ${esc(m.bands || "together")}: ${esc(XFADE_BAND_TIPS[m.bands || "together"] || "")}"><select data-act="xf-bands" aria-label="crossfader bands">${XFADE_BANDS.map((b) => `<option value="${b}"${(m.bands || "together") === b ? " selected" : ""} title="${esc(XFADE_BAND_TIPS[b])}">${b}</option>`).join("")}</select></label>`,
  };
}

/** (The crossfader used to sit between two decks as a column. It is always in the bar now.) */
function center() {
  const m = null;
  if (!m) return "";
  const x = xfadeParts();
  return `<div class="sq-mix__center">
    <div class="sq-mix__xlabels"><span>${esc(x.L)}</span><span>${esc(x.R)}</span></div>
    ${x.slider}
    ${x.curve}
  </div>`;
}

/**
 * The crossfader, always in the bar across the top, on the line the tempo
 * and `follow fader` are on, and on each side
 * of it a chip per deck. A lit chip is a deck attached to that side; a click
 * attaches it there (taking it off the other side), a click on a lit one
 * takes it off the crossfader, to play at its own fader.
 */
function xfadeRow() {
  // always drawn, deck or none, so it never comes and goes under the hand
  const m = xfMix();
  const x = xfadeParts();
  const ids = ["a", ...deskDecks().map((d) => d.id)];
  const chips = (side) => `<div class="sq-mix__assign" role="group" aria-label="decks on the crossfader's ${side === "l" ? "left" : "right"}">${ids.map((id) => {
    const on = m.idle ? side === "l" : deckSide(id) === side;
    if (m.idle) return `<button type="button" class="sq-mix__side${on ? " is-on" : ""} is-a" disabled aria-pressed="${on}" title="deck A, the song open. Load a song onto a deck to put it on the other side">${deckLabel(id)}</button>`;
    return `<button type="button" class="sq-mix__side${on ? " is-on" : ""}${id === "a" ? " is-a" : ""}" data-act="side" data-deck-id="${id}" data-side="${side}" aria-pressed="${on}" title="deck ${deckLabel(id)}: ${on ? "on this side of the crossfader. Click to take it off: it then plays at its own fader" : `put it on the crossfader's ${side === "l" ? "left" : "right"}`}">${deckLabel(id)}</button>`;
  }).join("")}</div>`;
  const off = !!m.xfOff;
  return `<span class="sq-mix__sep"></span>
    <div class="sq-mix__xrow${off ? " is-off" : ""}">
      <label class="sq-mix__check" title="the crossfader, on or off. Off, every deck plays at its own fader, whatever side it is on and wherever the slider sits"><input type="checkbox" data-act="xf-on" ${off ? "" : "checked"} /> xfade</label>
      ${chips("l")}
      ${x.fadeL}
      ${x.slider}
      ${x.fadeR}
      ${chips("r")}
      ${x.at}
      ${x.length}
      ${x.curve}
      ${x.bands}
    </div>`;
}

/**
 * The master fx bus's card into its sheet, or back to the track list (hidden
 * there). After every paint, as the detail's is: a merge's `setTrackOrder`
 * appends every card back into #tracks.
 */
function seatMaster(on) {
  if (!masterSheet) return;
  const slot = masterSheet.lastElementChild;
  const mb = masterBus();
  for (const o of state.tracks) if (o.el?.parentElement === slot && (o !== mb || !on)) restoreTrackCard(o);
  masterSheet.hidden = !(on && mb?.el);
  root?.classList.toggle("has-mfx", !masterSheet.hidden);
  if (on && mb?.el && mb.el.parentElement !== slot) slot.appendChild(mb.el);
}

// ---- the playlist (automix.js) ---------------------------------------------------

function playlistPanel() {
  const p = playlist();
  const opt = (v, label, sel) => `<option value="${v}"${sel ? " selected" : ""}>${label}</option>`;
  const span = (i, which, v, auto) => `<label class="sq-mix__pl-span" title="${which === "intro"
    ? "this song's intro: how long a fade into it lasts when the mix bar's fade length is the intro. auto: its first pattern"
    : "this song's outro: where the fade out of it begins, this many bars before it ends (and how long it lasts when the mix bar's fade length is the outro). auto: its last pattern"}">${which} <select data-act="pl-${which}" aria-label="${which} of song ${i + 1}">${AUTOMIX_SPANS.map((s) => opt(s, s === "auto" ? (auto ? `auto (${auto})` : "auto") : `${s}`, v === s)).join("")}</select></label>`;
  const n = p.items.length;
  fillPlaylistThumbs(mixSource());
  const cueOn = cueActive();
  const cards = p.items.map((it, i) => {
    const cur = i === p.cur, next = p.on && i === p.next, coming = i === p.loadingItem;
    const tag = cur ? "playing" : coming ? (p.phase === "fading" ? "coming in" : p.deck ? `on deck ${deckLabel(p.deck)}` : "loading…") : next ? "next" : "";
    return `<li class="sq-mix__pl-item${i === p.sel ? " is-sel" : ""}${cur ? " is-cur" : ""}${next ? " is-next" : ""}${coming ? " is-coming" : ""}" data-pl="${i}">
      <span class="sq-mix__pl-num">${i + 1}</span>
      <span class="sq-mix__pl-name"><b title="${esc(it.title)}">${esc(it.title)}</b>
      <span class="sq-mix__pl-facts">${it.bpm ? `${Math.round(it.bpm)} bpm` : ""}${it.key ? ` · ${esc(it.key)}` : ""}${it.kind === "file" ? " · file (this page only)" : ""}</span>
      ${playlistTags(it).length ? `<span class="sq-mix__pl-tags">${playlistTags(it).slice(0, 4).map((g) => `<i>${esc(g)}</i>`).join("")}</span>` : ""}</span>
      <span class="sq-mix__pl-thumb" title="the song's steps">${thumbSvg(playlistThumb(it))}</span>
      <span class="sq-mix__pl-spans">${span(i, "intro", it.intro, coming && p.deck && p.fade === "intro" && it.intro === "auto" ? p.fadeBars : 0)}${span(i, "outro", it.outro, cur && it.outro === "auto" ? p.outro : 0)}</span>
      <span class="sq-mix__pl-tag">${tag}</span>
      <span class="sq-mix__pl-btns">
        ${cueOn ? `<button type="button" class="sq-btn--ghost sq-mix__pl-cue${p.cueing === it.uid ? " is-on" : ""}" data-act="pl-cue" ${p.cueLoading && p.cueing !== it.uid ? "disabled" : ""} aria-pressed="${p.cueing === it.uid}" title="${p.cueing === it.uid ? "stop it in the cue" : "hear it in the cue output only, not in the mix"}">${p.cueing === it.uid ? "■ cue" : "▶ cue"}</button>` : ""}
        <button type="button" class="sq-btn--ghost" data-act="pl-next" ${next || cur || coming ? "disabled" : ""} title="queue this song to come in next, after the song playing">next</button>
        <button type="button" class="sq-btn--ghost" data-act="pl-left" ${i === 0 ? "disabled" : ""} title="earlier in the playlist" aria-label="move earlier">↑</button>
        <button type="button" class="sq-btn--ghost" data-act="pl-right" ${i === n - 1 ? "disabled" : ""} title="later in the playlist" aria-label="move later">↓</button>
        <button type="button" class="sq-btn--ghost" data-act="pl-remove" ${coming ? "disabled" : ""} title="take it off the playlist" aria-label="remove">×</button>
      </span>
    </li>`;
  }).join("");
  const saved = savedPlaylists();
  const savedOpts = saved.map((x) => opt(esc(x.name), `${esc(x.name)} (${x.count})`, x.name === p.name)).join("");
  return `<div class="sq-mix__pl" role="region" aria-label="playlist">
    <div class="sq-mix__pl-saved">
      <select data-act="pl-open" aria-label="open a saved playlist" title="open a saved playlist in place of this one. Saved ${playlistsInAccount() ? "in your account" : "in this browser (sign in to keep them in your account)"}" ${saved.length ? "" : "disabled"}>
        ${opt("", saved.length ? (p.name ? "open…" : "unsaved playlist") : "no saved playlists", !p.name)}${savedOpts}
      </select>
      ${p.name && p.changed ? `<span class="sq-mix__pl-dirty" title="changed since it was saved">changed</span>` : ""}
      <button type="button" data-act="pl-save" ${n ? "" : "disabled"} title="${p.name ? `save over "${esc(p.name)}"` : "save this playlist under a name"}">save</button>
      <button type="button" class="sq-btn--ghost" data-act="pl-saveas" ${n ? "" : "disabled"} title="save this playlist under a new name">save as…</button>
      <button type="button" class="sq-btn--ghost" data-act="pl-share" ${p.name ? "" : "disabled"} title="${p.name ? (playlistsInAccount() ? `copy a link to "${esc(p.name)}": whoever opens it is offered the playlist, played automixed` : "sign in to share a playlist by a link") : "save the playlist to share it by a link"}">share</button>
      <button type="button" class="sq-btn--ghost" data-act="pl-delete" ${p.name ? "" : "disabled"} title="forget this saved playlist (its songs stay in the list)">delete</button>
    </div>
    <div class="sq-mix__pl-head">
      <b>playlist</b>
      <button type="button" class="sq-mix__pl-auto${p.on ? " is-on" : ""}" data-act="pl-auto" aria-pressed="${p.on}" ${n ? "" : "disabled"} title="automix: starts from the song selected in the list (click a row to select it), or from the first. The song open plays, then that song is mixed in over the fade, lands as the song, and the one after it follows. Off: the song open plays on">automix ${p.on ? "on" : "off"}</button>
      <button type="button" data-act="pl-now" ${n && p.phase !== "fading" && p.phase !== "landing" ? "" : "disabled"} title="mix the next song in now: on the next bar line, or once it has loaded">mix next now</button>
      <span class="sq-mix__grow"></span>
      <label class="sq-mix__check" title="glides: the tempo moves with the crossfader from one song's to the next's, so each song lands at its own tempo. held: every song plays at the tempo playing now, which never moves (set it with the bpm field)">tempo <select data-act="pl-tempo" aria-label="tempo between songs">${opt("glide", "glides", p.tempo === "glide")}${opt("hold", "held", p.tempo === "hold")}</select></label>
      <label class="sq-mix__check" title="after the last song, back to the first"><input type="checkbox" data-act="pl-loop" ${p.loop ? "checked" : ""} /> loop</label>
      <button type="button" data-act="pl-add" title="add songs to the end of the playlist">+ add songs…</button>
      <button type="button" class="sq-btn--ghost" data-act="pl-clear" ${n ? "" : "disabled"} title="empty the playlist">clear</button>
    </div>
    ${n ? `<ol class="sq-mix__pl-list">${cards}</ol>` : `<div class="sq-mix__hint">no songs yet. Add some, switch automix on and press play: the song open plays first, then each song in the list is mixed into the next as it ends.</div>`}
  </div>`;
}

function render() {
  if (!desk || !isOpen()) return;
  if (holding) { stale = true; return; }
  // a repeat picker held open: a repaint (every bar line while playing)
  // would close it under the pointer
  const held = document.activeElement?.closest?.("#mix [data-rep]");
  if (held) { stale = true; held.addEventListener("blur", () => scheduleMixPaint(), { once: true }); return; }
  stale = false;
  // the selection first, so the strips can mark it; the card is seated after
  const shown = detail.sync();
  const sc = desk.querySelectorAll(".sq-mix__strips");
  const scroll = [...sc].map((el) => el.scrollLeft);
  const mb = masterBus();
  // the footer drawer: the two sheets' toggles and the way to another deck
  const pls = playlist();
  if (foot) foot.innerHTML = `${masterBtn()}<button type="button" data-act="add-track" title="add a track to the song">+ add track</button><button type="button" class="sq-mix__sheetbtn${pls.on ? " is-on" : ""}" data-act="pl-show" aria-pressed="${!!sheets.playlist}" title="the playlist: songs in an order, and automix, which mixes each into the next as it ends">playlist${pls.on ? " · automix" : ""}</button><span class="sq-mix__grow"></span><button type="button" data-act="load" title="load another song onto a new deck, to mix it with this one or move over to it">+ load a deck…</button>`;
  desk.innerHTML = `${bar()}<div class="sq-mix__body"><div class="sq-mix__decks${deskMix() ? " is-two" : ""}">${deckA(shown)}${center()}${otherDecks(shown)}</div></div>${sheets.playlist ? playlistPanel() : ""}`;
  seatMaster(!!mb && sheets.master);
  upgradeKnobs(desk);
  desk.querySelectorAll(".sq-mix__strips").forEach((el, i) => { if (scroll[i]) el.scrollLeft = scroll[i]; });
  paintSwitchDot();
}

// ---- the meters, and the faders following their knobs ----------------------------

function tickMeters() {
  if (!isOpen()) return;
  for (const el of desk.querySelectorAll(".sq-mix__strip")) {
    const t = trackById(el.dataset.trackId);
    if (!t) continue;
    const bar = el.querySelector(".sq-mix__meter i");
    if (bar && t.meterAnalyser) {
      const pct = Math.round(Math.pow(Math.min(1, samplePeak(t.meterAnalyser)), 0.85) * 100);
      if (bar._pct !== pct) { bar.style.height = `${pct}%`; bar._pct = pct; bar.classList.toggle("is-clip", pct >= 99); }
    }
    if (holding) continue;
    // a control moved anywhere else (its own knob, a lane's base, an undo)
    for (const p of el.querySelectorAll("input[data-ctl]")) {
      const real = /** @type {HTMLInputElement|null} */ (trackControl(t, p.dataset.ctl));
      if (real && p.value !== real.value) p.value = real.value;
    }
  }
  paintProgress();
  const m = deskMix();
  if (m && !holding) {
    const x = /** @type {HTMLInputElement|null} */ (desk.querySelector(".sq-mix__xfade"));
    if (x && Math.abs(Number(x.value) - m.x) > 0.002) x.value = String(m.x);          // an automatic fade
    const tx = /** @type {HTMLInputElement|null} */ (desk.querySelector(".sq-mix__tempo-x"));
    if (tx && Math.abs(Number(tx.value) - m.tempoX) > 0.002) tx.value = String(m.tempoX);
    const bpm = desk.querySelector(".sq-mix__bpm");
    const now = String(Math.round(mixTempo() * 10) / 10);
    if (bpm && bpm.textContent !== now) bpm.textContent = now;
  }
}
/**
 * Where a deck's chain is in the pattern it is on: the bar playing, of how
 * many, and the fraction of them gone. Null when it is not chaining (a
 * pattern on repeat has no count to be part way through) or not playing.
 */
function chainProgress(deck) {
  if (!state.playing) return null;
  const barLen = Math.max(1, stepsPerBarForMeter(patternMeter(state.activePattern)));
  const into = Math.min(1, (state.barTick ?? 0) / barLen);
  if (deck === "a") {
    if (state.patternMode !== "chain" || state.mix?.aOff) return null;
    const of = Math.max(1, state.patternRepeats[state.activePattern] ?? 1);
    const bar = Math.min(of - 1, state.chainBarCount ?? 0);
    return { bar: bar + 1, of, frac: (bar + into) / of };
  }
  const d = deskDecks().find((x) => x.id === deck);
  if (!d || !d.on || !d.chain) return null;
  const of = Math.max(1, d.repeats[d.scene] ?? 1);
  const bar = Math.min(of - 1, d.barCount ?? 0);
  return { bar: bar + 1, of, frac: (bar + into) / of };
}

function paintProgress() {
  for (const el of desk.querySelectorAll("[data-prog]")) {
    const p = chainProgress(el.dataset.prog);
    if (!p) { if (!el.hidden) el.hidden = true; continue; }
    if (el.hidden) el.hidden = false;
    const text = `${p.bar} of ${p.of}`;
    const label = el.lastElementChild, fill = el.firstElementChild;
    if (label.textContent !== text) label.textContent = text;
    const w = `${Math.round(p.frac * 100)}%`;
    if (fill.style.width !== w) fill.style.width = w;
  }
}

function startMeters() { if (!meterTimer) meterTimer = window.setInterval(tickMeters, 1000 / 30); }
function stopMeters() { if (meterTimer) { clearInterval(meterTimer); meterTimer = 0; } }

// ---- events ---------------------------------------------------------------------

function onInput(e) {
  const el = /** @type {HTMLInputElement} */ (e.target);
  if (!(el instanceof HTMLInputElement) || el.type !== "range") return;
  const act = el.dataset.act;
  if (act === "xfade") { setXfade(Number(el.value)); return; }
  if (act === "tempo") { setMixTempo(Number(el.value)); return; }
  const sel = el.dataset.ctl;
  const t = trackById(el.closest(".sq-mix__strip")?.dataset.trackId);
  if (!sel || !t) return;
  // The track's own control, through its own event: whatever turning that
  // knob does (the stored sound, an fx stage wired in, a lane's base) happens.
  const real = /** @type {HTMLInputElement|null} */ (trackControl(t, sel));
  if (!real || real.value === el.value) return;
  real.value = el.value;
  real.dispatchEvent(new Event("input", { bubbles: true }));
}

function onChange(e) {
  const el = e.target;
  const act = el?.dataset?.act;
  // a pattern's repeat count: deck A's is the song's (undo, save and a jam
  // see it, as from the clip view's row), deck B's is the deck's own
  if (el?.dataset?.rep != null) {
    const i = Number(el.dataset.rep);
    const v = Math.max(1, Math.min(16, Number(el.value) || 1));
    if (el.dataset.deck === "a") {
      state.patternRepeats[i] = v;
      if (i === state.activePattern) {
        const input = document.getElementById("pattern-repeats");
        if (input) input.value = String(v);
      }
    } else setDeckRepeat(i, v, el.dataset.deck);
    el.blur();
    scheduleMixPaint();
    return;
  }
  if (act === "pl-intro" || act === "pl-outro") {
    const i = Number(el.closest("[data-pl]")?.dataset.pl);
    if (Number.isInteger(i)) setPlaylistSpan(i, act.slice(3), el.value);
    return;
  }
  if (act === "pl-loop") { setPlaylistOption("loop", el.checked); return; }
  if (act === "pl-tempo") { setPlaylistOption("tempo", el.value); return; }
  if (act === "pl-open") { if (el.value && !loadPlaylist(el.value)) render(); return; }
  if (act === "chain-a") { setPatternMode(el.checked ? "chain" : "repeat"); scheduleMixPaint(); return; }
  if (act?.startsWith("chain-")) { setDeckChain(el.checked, act.slice(6)); return; }
  if (act === "deck-xf") { setDeckXfade(el.checked, el.closest(".sq-mix__deck")?.dataset.deck); return; }
  if (act === "tempo-deck") { setTempoDeck(el.value); return; }
  if (act === "xf-on") { setXfadeOn(el.checked); return; }
  if (act === "link") { setTempoLink(el.checked); return; }
  if (act === "curve") { setXfadeCurve(el.value); return; }
  if (act === "xf-bands") { setXfadeBands(el.value); return; }
  if (act === "fade-bars") {
    setPlaylistOption("fade", el.value);
    const f = state.mix?.fade;
    setFadeLength(playlist().on && playlist().phase === "fading" ? playlist().fadeBars : fadeLengthBars(f ? (f.to === 0 ? "l" : "r") : null));
  }
  if (act === "fade-pat" || act === "fade-bar") {
    if (act === "fade-pat") {
      const [id, v] = el.value.split(":");
      if (el.value === "bar" || isAuto(el.value)) fadeAt.pat = el.value;
      else { fadeAt.deck = id; fadeAt.pat = v === "playing" ? v : Number(v); }
    }
    else fadeAt.bar = Number(el.value) || 0;
    saveFadeAt();
    // a fade still waiting is queued again where the selects now say
    const f = state.mix?.fade;
    if (f?.wait) queueFade(f.to === 1 ? "r" : "l");
    scheduleMixPaint();
  }
}

function onDblClick(e) {
  // (the crossfader and the tempo are plain sliders: a click already puts
  // them where it lands, so a double-click has nothing to add)
  // a fade arrow: a click queued the fade for the bar or the pattern; the
  // double-click starts it now
  const fade = e.target.closest?.("[data-act=fade-a], [data-act=fade-b]");
  if (fade) { queueFade(fade.dataset.act === "fade-a" ? "l" : "r", true); return; }
  // a deck's ▶: the double-click starts it on the next bar (or lets a
  // stopping deck play on); its ■: the double-click stops it now
  const btn = e.target.closest?.("[data-act=deck-play], [data-act=deck-stop]");
  if (btn) {
    const go = btn.dataset.act === "deck-play", id = btn.closest(".sq-mix__deck")?.dataset.deck;
    if (id === "a") { if (state.mix) setDeckAPlaying(go); }
    else if (deskDecks().some((x) => x.id === id)) setDeckPlaying(go, id);
    return;
  }
  // a pattern number: now, whatever the switch setting
  const sc = e.target.closest?.("[data-scene]");
  if (!sc) return;
  const n = Number(sc.dataset.scene);
  if (sc.dataset.deck === "a") requestSongScene(n, { when: "now" });
  else requestDeckScene(n, sc.dataset.deck, { when: "now" });
}

async function onClick(e) {
  const sc = e.target.closest?.("[data-scene]");
  if (sc) {
    const n = Number(sc.dataset.scene);
    // a click queues it for when the pattern playing comes round; the
    // double-click (onDblClick) switches at once
    if (sc.dataset.deck === "a") requestSongScene(n); else requestDeckScene(n, sc.dataset.deck, { when: "pattern" });
    scheduleMixPaint();
    return;
  }
  const act = e.target.closest?.("[data-act]")?.dataset.act;
  // a click on a playlist row (not on one of its controls) selects it:
  // automix switched on starts there
  if (!act) {
    const row = e.target.closest?.(".sq-mix__pl-item");
    if (row && !e.target.closest("select, label, button, input")) selectPlaylistItem(Number(row.dataset.pl));
    return;
  }
  if (act === "add-track") { document.getElementById("add-track")?.click(); return; }
  if (act === "load") { openPicker(); return; }
  if (act === "pl-show") { setSheet("playlist", !sheets.playlist); return; }
  if (act?.startsWith("pl-")) { playlistClick(act, e); return; }
  const deckId = e.target.closest(".sq-mix__deck")?.dataset.deck || undefined;
  if (act === "deck-play" || act === "deck-stop") {
    const go = act === "deck-play";
    if (deckId === "a") {
      const m = state.mix;
      if (m && (go ? m.aOff || m.aArm === false : !m.aOff || m.aArm === true)) setDeckAPlaying(go, { when: go || !m.aOff ? "pattern" : "now" });
    } else {
      const d = deskDecks().find((x) => x.id === deckId);
      if (d && (go ? !d.on || d.arm === false : d.on || d.arm === true)) setDeckPlaying(go, d.id, { when: go || d.on ? "pattern" : "now" });
    }
    return;
  }
  if (act === "fade-a" || act === "fade-b") { queueFade(act === "fade-a" ? "l" : "r"); return; }
  if (act === "side") {
    const b = e.target.closest("[data-act=side]");
    const id = b.dataset.deckId, side = b.dataset.side;
    setDeckXfade(deckSide(id) === side ? null : side, id);
    return;
  }
  if (act === "load-deck") {
    if (deckId === "a") openPicker({ asA: true, heading: "load a song onto deck A" });
    else if (deckId) openPicker({ replace: deckId, heading: `load a song onto deck ${deckLabel(deckId)}` });
    return;
  }
  if (act === "eject-a") { await ejectDeckA(); return; }
  if (act === "eject") { ejectDeckB({ id: deckId }); return; }
  if (act === "match-bpm") { matchDeckTempo(deckId); return; }
  if (act === "keep") { keepBothDecks(); return; }
  if (act === "master-fx") {
    // no bus yet: make one and show it; else the button shows / hides its sheet
    if (!masterBus()) { addMasterBus(); setSheet("master", true); }
    else setSheet("master", !sheets.master);
    return;
  }
  if (act === "sheet-inst") { setSheet("inst", !sheets.inst); return; }
  if (act === "master-off") { removeMasterBus(); scheduleMixPaint(); return; }
  const el = e.target.closest(".sq-mix__strip");
  const t = el && trackById(el.dataset.trackId);
  if (!t) return;
  if (act === "cue") { toggleCue(t); e.target.closest("[data-act=cue]")?.setAttribute("aria-pressed", String(!!t._cue)); scheduleMixPaint(); return; }
  if (act === "mute" || act === "solo") {
    // the track's own button, so one piece of code owns what mute means
    trackControl(t, act === "mute" ? ".sq-track__mute" : ".sq-track__solo")?.click();
    scheduleMixPaint();
    return;
  }
  if (act === "eject-track") {
    // a deck's track just goes; the song's own goes through its own remove
    // button, which asks first and is an edit undo can take back
    if (t._deck) ejectDeckTrack(t);
    else trackControl(t, ".sq-track__remove")?.click();
    scheduleMixPaint();
    return;
  }
  if (act === "select") { detail.select(t); if (!sheets.inst) setSheet("inst", true); }
}

function playlistClick(act, e) {
  const i = Number(e.target.closest("[data-pl]")?.dataset.pl);
  if (act === "pl-auto") {
    const on = !playlist().on;
    setAutomix(on); // loads the next song; play is the transport's
    return;
  }
  if (act === "pl-now") { automixNow(); return; }
  if (act === "pl-add") { openPicker({ heading: "add songs to the playlist", onPick: addToPlaylist }); return; }
  if (act === "pl-clear") { clearPlaylist(); return; }
  if (act === "pl-save" || act === "pl-saveas") { savePlaylistAs(act === "pl-save" ? playlist().name : ""); return; }
  if (act === "pl-share") { sharePlaylistNow(); return; }
  if (act === "pl-delete") {
    const name = playlist().name;
    if (name) showConfirmDialog({ title: `delete the saved playlist "${name}"?`, body: "its songs stay in the list open here", confirmLabel: "delete" }).then((ok) => { if (ok) deletePlaylist(name); });
    return;
  }
  if (!Number.isInteger(i)) return;
  if (act === "pl-next") queuePlaylistNext(i);
  else if (act === "pl-cue") void cuePreview(i);
  else if (act === "pl-left") movePlaylistItem(i, i - 1);
  else if (act === "pl-right") movePlaylistItem(i, i + 2);
  else if (act === "pl-remove") removeFromPlaylist(i);
}

/** Save under `name`, or ask for one. */
async function savePlaylistAs(name) {
  if (!name) {
    const p = playlist();
    name = (await showInputDialog({ title: "save playlist as", defaultValue: p.name || "", placeholder: "a name for this playlist" }) || "").trim();
    if (!name) return;
    if (name !== p.name && savedPlaylists().some((x) => x.name === name)
      && !(await showConfirmDialog({ title: `replace the saved playlist "${name}"?`, confirmLabel: "replace" }))) return;
  }
  const r = savePlaylist(name);
  if (r.ok) setStatus(`saved playlist "${name}" ${playlistsInAccount() ? "in your account" : "in this browser"}${r.skipped ? ` (${r.skipped} song${r.skipped === 1 ? "" : "s"} from a file left out: a file is kept for this page only)` : ""}`);
}

/** Copy a link to the saved playlist open. A list changed since is saved first, if wanted. */
async function sharePlaylistNow() {
  const p = playlist();
  if (!p.name) { setStatus("save the playlist first: a link shares a saved one", true); return; }
  if (!playlistsInAccount()) { setStatus("sign in to share a playlist: a link needs it kept in your account", true); return; }
  if (p.changed) {
    const ok = await showConfirmDialog({ title: `save "${p.name}" before sharing it?`, body: "the link shows the playlist as last saved. Cancel shares it as it was", confirmLabel: "save, then share" });
    if (ok) savePlaylist(p.name);
  }
  const r = await sharePlaylistLink(p.name);
  if (r.error) { setStatus(r.error, true); return; }
  const notes = [];
  if (r.local) notes.push(`${r.local} song${r.local === 1 ? "" : "s"} saved in this browser ${r.local === 1 ? "is" : "are"} not in it`);
  if (r.mine) notes.push("songs of yours play for others only once they are public");
  const tail = notes.length ? ` (${notes.join("; ")})` : "";
  try { await navigator.clipboard.writeText(r.url); setStatus(`playlist link copied: ${r.url}${tail}`); }
  catch { setStatus(`playlist link: ${r.url}${tail}`); }
}

/**
 * A playlist that arrived by a link (/studio?pl=, app/SharedPlaylistOnLoad.tsx):
 * a modal naming it and its songs, offering to play it automixed, to open it
 * in the playlist panel only, or to leave it.
 * @param {{name?: string, by?: string | null, data: any}} shared
 * @returns {Promise<"play" | "open" | null>}
 */
export function offerSharedPlaylist(shared) {
  const items = (Array.isArray(shared?.data?.items) ? shared.data.items : []).filter((x) => x && x.kind !== "local");
  if (!items.length) { setStatus("that playlist link has no songs in it", true); return Promise.resolve(null); }
  const mine = playlist().items.length;
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "sq-modal-overlay";
    const rows = items.slice(0, 12).map((x, i) => `<li><span>${i + 1}</span><b>${esc(x.title || "untitled")}</b>${x.bpm ? `<i>${Math.round(x.bpm)} bpm</i>` : ""}${x.key ? `<i>${esc(x.key)}</i>` : ""}</li>`).join("");
    overlay.innerHTML = `
      <div class="sq-modal sq-plshare" role="dialog" aria-modal="true" aria-label="a shared playlist">
        <div class="sq-modal__title">${shared.by ? `${esc(shared.by)} shared a playlist` : "a shared playlist"}</div>
        <div class="sq-plshare__name">${esc(shared.name || "untitled playlist")} <span>${items.length} song${items.length === 1 ? "" : "s"}</span></div>
        <ol class="sq-plshare__list">${rows}</ol>
        ${items.length > 12 ? `<div class="sq-modal__body">and ${items.length - 12} more</div>` : ""}
        <div class="sq-modal__body">Automix plays the first song, then mixes each into the next as it ends.${mine ? " It replaces the playlist open here." : ""}</div>
        <div class="sq-modal__actions">
          <button type="button" class="modal-cancel sq-btn--ghost">not now</button>
          <button type="button" class="sq-btn--ghost" data-choice="open">open the list only</button>
          <button type="button" class="sq-modal__ok" data-choice="play">▶ play automixed</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    const close = (v) => {
      overlay.remove(); document.removeEventListener("keydown", onKey);
      if (v) {
        // inside the click, so the audio may start when play is pressed later
        if (v === "play") { try { window.seqbaby?.unlock?.(); } catch {} }
        if (!openSharedPlaylist(shared)) v = null;
        else {
          if (!isMobileLayout()) { setView("mix"); setSheet("playlist", true); }
          if (v === "play") playAutomixed();
          else setStatus(`opened the shared playlist "${shared.name || "untitled"}": automix plays it`);
        }
      }
      resolve(v);
    };
    const onKey = (e) => { if (e.key === "Escape") close(null); };
    document.addEventListener("keydown", onKey);
    overlay.querySelector(".modal-cancel").addEventListener("click", () => close(null));
    overlay.querySelectorAll("[data-choice]").forEach((b) => b.addEventListener("click", () => close(b.dataset.choice)));
    overlay.addEventListener("click", (e) => { if (e.target === overlay) close(null); });
    setTimeout(() => overlay.querySelector(".sq-modal__ok")?.focus(), 0);
  });
}

// ---- the picker: a song for a new deck ------------------------------------------------

/** Read a share link or deep link: `{slug}` for ?s=, `{id}` for ?open=, else null. */
function readLink(text) {
  const s = String(text || "").trim();
  if (!/[?&](s|open)=/.test(s)) return null;
  try {
    const q = new URL(s, location.href).searchParams;
    if (q.get("s")) return { slug: q.get("s") };
    if (q.get("open")) return { id: q.get("open") };
  } catch {}
  return null;
}

const loadFrom = loadEntry;

/** The song picker, for another view to load a deck with (the clip view). */
export function openDeckPicker(info = {}) { return openPicker(info); }

/**
 * @param {{asA?: boolean, heading?: string, onPick?: (entry: any) => any, [k: string]: any}} [opts]
 * `onPick`: the picker adds rather than loads (the playlist): each pick is
 * handed over as an entry and the picker stays open for the next.
 */
async function openPicker({ asA = false, heading = "", onPick = null, ...extra } = {}) {
  const overlay = document.createElement("div");
  overlay.className = "sq-modal-overlay";
  overlay.innerHTML = `<div class="sq-modal sq-mix__picker" role="dialog" aria-modal="true" aria-label="load a song onto a deck">
      <div class="sq-modal__title">${esc(heading || "load a song onto a new deck")}</div>
      <input class="sq-modal__input" type="search" placeholder="search songs, or paste a share link" autocomplete="off" />
      <div class="sq-mix__list" role="listbox"><div class="sq-mix__hint">looking for songs…</div></div>
      <div class="sq-modal__actions">
        <button type="button" class="sq-btn--ghost" data-pick="file">from a file…</button>
        <button type="button" class="modal-cancel sq-btn--ghost">${onPick ? "done" : "cancel"}</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  const input = /** @type {HTMLInputElement} */ (overlay.querySelector("input"));
  const list = overlay.querySelector(".sq-mix__list");
  const close = () => { overlay.remove(); document.removeEventListener("keydown", onKey, true); };
  const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
  document.addEventListener("keydown", onKey, true);
  overlay.addEventListener("click", (e) => { if (e.target === overlay || e.target.closest(".modal-cancel")) close(); });
  setTimeout(() => input.focus(), 0);

  /** @type {Array<{kind: string, id: string, title: string, note: string}>} */
  let entries = [];
  // the account's list: on its way, here, or failed (and why)
  let remote = mixSource()?.list ? "loading" : "none";
  let remoteError = "";
  const local = loadSetsMap();
  for (const name of Object.keys(local)) entries.push({ kind: "local", id: name, title: name, note: "this browser", bpm: Number(local[name]?.bpm) || null, key: scaleLabel(local[name]?.scale), tags: [] });
  const draw = () => {
    const q = input.value.trim().toLowerCase();
    const link = readLink(input.value);
    if (link) {
      list.innerHTML = `<button type="button" class="sq-mix__pick" data-link="1"><b>${link.slug ? "the shared song" : "the song"} this link names</b><span>press enter to load it</span></button>`;
      return;
    }
    // a search reads the title, who made it, its tags, its tempo ("148") and its key
    const hay = (x) => `${x.title} ${x.note} ${(x.tags || []).join(" ")} ${x.bpm ? `${Math.round(x.bpm)} bpm` : ""} ${x.key || ""}`.toLowerCase();
    const hits = entries.filter((x) => !q || hay(x).includes(q));
    const rows = hits.map((x) => `<button type="button" class="sq-mix__pick${x._added ? " is-added" : ""}" data-i="${entries.indexOf(x)}">
        <b>${x._added ? "✓ " : ""}${esc(x.title)}</b>
        <span class="sq-mix__pick-bpm">${x.bpm ? `${Math.round(x.bpm)} bpm` : ""}</span>
        <span class="sq-mix__pick-key"${x.key ? ` title="the song's key: ${esc(x.key)}"` : ""}>${esc(x.key || "")}</span>
        <span class="sq-mix__pick-tags">${(x.tags || []).slice(0, 3).map((g) => `<i>${esc(g)}</i>`).join("")}</span>
        <span class="sq-mix__pick-note">${esc(x.note)}</span>
      </button>`).join("");
    const note = remote === "loading" ? `<div class="sq-mix__hint">looking for songs…</div>`
      : remote === "failed" ? `<div class="sq-mix__hint is-error">${esc(remoteError)} <button type="button" class="sq-btn--ghost" data-pick="retry">try again</button></div>`
      : hits.length ? ""
      : `<div class="sq-mix__hint">${entries.length ? "nothing matches" : remote === "none" ? "paste a share link, or load a song exported as a file" : "no songs here yet: publish one, save one, paste a share link, or load a file"}</div>`;
    list.innerHTML = rows + note;
  };
  draw();
  const locals = entries.slice();
  const fetchList = () => {
    const src = mixSource();
    if (!src?.list) return;
    remote = "loading";
    draw();
    // a list that never answers is a failure too, not a spinner for ever
    const slow = new Promise((_, no) => setTimeout(() => no(new Error("the song list is taking too long")), 20000));
    Promise.race([src.list(), slow]).then((songs) => {
      const got = (songs || []).map((s) => ({ kind: "account", id: String(s.id), title: s.title || "untitled", note: s.note || "your songs", bpm: Number(s.bpm) || null, key: typeof s.key === "string" ? s.key : "", tags: Array.isArray(s.tags) ? s.tags : [], preview: s.preview ?? null }));
      entries = [...got, ...locals];
      remote = "ready";
    }).catch((err) => {
      console.error("mix: the song list did not load", err);
      remote = "failed";
      remoteError = err?.message || "the song list did not load";
    }).finally(() => { if (overlay.isConnected) draw(); });
  };
  fetchList();

  /** Add mode: hand the entry over, mark it, and stay open. */
  const add = (entry) => {
    if (!onPick(entry)) return;
    entry._added = true;
    setStatus(`playlist: "${entry.title}" added`);
    draw();
  };
  const go = async (get) => {
    list.innerHTML = `<div class="sq-mix__hint">loading…</div>`;
    // The song arrives as megabytes (its samples inside it), and reading it
    // is main-thread work that happens before the deck's own loader can
    // stretch the lookahead: stretched here, before the fetch, so the steps
    // playing are already scheduled past it. The loader restores it when
    // the deck is built; a load that fails restores it here.
    if (state.playing) stretchLookAhead();
    try {
      const got = await get();
      if (!got?.session) throw new Error("that song is empty");
      close();
      await (asA ? loadDeckA : loadDeckB)(got.session, { title: got.title, source: got.source, ...extra });
    } catch (err) {
      console.error(err);
      if (!(state.mix?.decks || []).some((d) => d.loading)) restoreLookAhead();
      setStatus(`deck: ${err?.message || "that song did not load"}`, true);
      if (overlay.isConnected) list.innerHTML = `<div class="sq-mix__hint is-error">${esc(err?.message || "that song did not load")}</div>`;
    }
  };
  const goLink = () => {
    const link = readLink(input.value);
    if (!link) return false;
    if (onPick) {
      if (link.slug) add({ kind: "share", id: link.slug, title: `shared ${link.slug}` });
      else if (mixSource()) add({ kind: "account", id: link.id, title: "a linked song" });
      else setStatus("sign in to add a song by its link", true);
      input.value = "";
      draw();
      return true;
    }
    if (link.slug) go(() => loadFrom({ kind: "share", id: link.slug, title: "" }));
    else if (mixSource()) go(() => loadFrom({ kind: "account", id: link.id, title: "" }));
    else setStatus("sign in to load a song by its link", true);
    return true;
  };
  input.addEventListener("input", draw);
  input.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (goLink()) return;
    list.querySelector(".sq-mix__pick")?.click();
  });
  list.addEventListener("click", (e) => {
    if (e.target.closest('[data-pick="retry"]')) { fetchList(); return; }
    const b = e.target.closest(".sq-mix__pick");
    if (!b) return;
    if (b.dataset.link) { goLink(); return; }
    const entry = entries[Number(b.dataset.i)];
    if (entry && onPick) add(entry);
    else if (entry) go(() => loadFrom(entry));
  });
  overlay.querySelector('[data-pick="file"]').addEventListener("click", () => {
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept = "application/json,.json";
    inp.addEventListener("change", () => {
      const file = inp.files?.[0];
      if (!file) return;
      if (onPick) {
        file.text().then((t) => add({ kind: "file", id: file.name, title: file.name.replace(/\.json$/i, ""), session: JSON.parse(t) }))
          .catch(() => setStatus("that file is not a seqbaby song", true));
        return;
      }
      go(async () => ({ session: JSON.parse(await file.text()), title: file.name.replace(/\.json$/i, ""), source: { kind: "file" } }));
    });
    inp.click();
  });
}
