/**
 * The clip view: tracks as rows, the 32 pattern slots as columns, every cell a
 * clip to launch on that track alone (clips.js). A row of scene buttons along
 * the top launches a whole column, which is the pattern bar's switch under
 * another name; a stop square per row stops that track's clip, and one at the
 * head stops them all. The `rec` button arms the arrangement recorder, so
 * launching clips here writes the arrangement (arrangeView.js plays it back).
 *
 * It is a PICTURE of state the engine already holds — `trackSlot(t)`,
 * `t._queuedSlot`, `t._clipOff`, `patternLocked`, `isPatternNonEmpty` — so it
 * is rebuilt whole whenever any of that moves (a few hundred buttons, cheap),
 * coalesced onto one frame and only while it is the open view. It hears about
 * launches from `seqbaby:clips` (clips.js, and state.js's pattern repaint),
 * and about the song from the three session events history.js and the code
 * drawer already listen to.
 *
 * Dragging a cell onto another copies the pattern there, through the same
 * routine as the track head's paste (`writePatternOnto`), so across tracks
 * the lanes the target engine cannot play are dropped the same way.
 *
 * **The detail under the grid is the selected track's own card**
 * (trackDetail.js): its instrument row, inline fx / mod / filter panels and
 * the step grid of the pattern it is on. So the selected CLIP is the one its
 * track is on: clicking a cell launches it and selects the track; clicking a
 * track's name selects without launching; double-clicking a cell mutes the
 * clip (the track stops, as its ■ does).
 *
 * Every DISTINCT clip on a track gets its own shade of the track's colour
 * (`clipShades`: a signature of the pattern's per-step arrays, numbered in
 * order of first appearance across the 32 slots, so two copies of one pattern
 * look the same and a pattern that differs by one note does not). The shade
 * is a hue nudge plus a lightness step off `--track-hue` (`SHADES`), written
 * on the cell as `--clip-c`; the first distinct clip is the track's own colour.
 *
 * A clip's length in bars is written on its cell, and the cell's right edge
 * is a FILL handle: drag it across the cells beside it and the clip is copied
 * into each of those scenes on release (a spreadsheet's fill handle), through
 * `writePatternOnto` again, so a p-lock a target already holds stays its own.
 * Either direction; the cells it will fill are marked while the drag lasts.
 * SHIFT-drag the same handle to change the clip's LENGTH instead, a bar at a
 * time (grown by duplicating what is there, as the track head's x2 does;
 * shrunk by truncating): the cell previews its width over its neighbours.
 * Both are relative to the grab, as a knob's drag is.
 *
 * **Zoom** (the toolbar's − / +, or ctrl/⌘-wheel and a trackpad pinch over
 * the grid): the first level fits all 32 columns to the width, as the view
 * always did; the others are fixed column widths with taller rows, the grid
 * scrolling sideways under a sticky strip. A zoom keeps the column under the
 * pointer (or the middle of the view, for the buttons) where it was, and the
 * scroll survives the whole-grid rebuild. Remembered per browser.
 */

import { PATTERN_COUNT } from "./constants.js";
import { setStatus } from "./dom.js";
import { announceClips, requestClipLaunch, setArrangeRecord, stopClip } from "./clips.js";
import { MODE_UI, SWITCH_UI, insertEmptyPattern, meterOptions, openPatternContextMenu, setPatternMeter, setPatternMode } from "./patternBar.js";
import { clipDecks, ejectClipSong, deckBTracks, deckLabel, deckXfadeGain, ejectDeckB, mixDecks, requestDeckScene, setDeckPlaying, setDeckXfade, wakeDeck } from "./mix.js";
import { openDeckPicker } from "./mixView.js";
import { patternSvg, svgUrl } from "./patternPicture.js";
import { upgradeKnobs } from "./knob.js";
import { trackControl } from "./paramTargets.js";
import { patternLocked } from "./patternSound.js";
import { inLoop, isPatternNonEmpty, requestPatternSwitch, state, switchPattern, trackSlot } from "./state.js";
import { extendPatternByDuplicate, truncatePattern, writePatternOnto } from "./track.js";
import { patternMeter, stepsPerBarForMeter } from "./meter.js";
import { makeTrackDetail } from "./trackDetail.js";
import { makeViewSplit } from "./viewSplit.js";
import { onViewChange } from "./views.js";

let root = null;
let grid = null;      // the rebuilt half: scenes and cells
let detail = null;    // the persistent half: the selected track's card (trackDetail.js)
let raf = 0;

// zoom levels: [column width px (0 fits the width), row height px, note thickness]
const ZOOMS = [[0, 34, 2.4], [64, 46, 2], [96, 60, 1.7], [144, 78, 1.5]];
const ZOOM_KEY = "seqbaby.clipZoom.v1";
let zoom = readZoom();
let wheelAcc = 0;

function readZoom() {
  try { const z = Number(localStorage.getItem(ZOOM_KEY)); return Number.isInteger(z) && z >= 0 && z < ZOOMS.length ? z : 0; } catch { return 0; }
}
const scroller = () => grid?.querySelector(".sq-clips__scroll");
const firstCells = () => grid?.querySelector(".sq-clips__scenes");

/**
 * Change the zoom level, keeping the column under `clientX` (the middle of the
 * view when absent) where it is on screen.
 */
function setZoom(z, clientX) {
  z = Math.max(0, Math.min(ZOOMS.length - 1, z));
  if (z === zoom) return;
  const sc = scroller(), cells = firstCells();
  let x = clientX, f = null;
  if (sc && cells) {
    const sr = sc.getBoundingClientRect();
    if (x == null) x = sr.left + sr.width / 2;
    const cr = cells.getBoundingClientRect();
    if (cr.width > 0) f = (x - cr.left) / cr.width;
  }
  zoom = z;
  try { localStorage.setItem(ZOOM_KEY, String(zoom)); } catch {}
  render();
  const sc2 = scroller(), cells2 = firstCells();
  if (f != null && sc2 && cells2) {
    const cr = cells2.getBoundingClientRect();
    sc2.scrollLeft += cr.left + Math.max(0, Math.min(1, f)) * cr.width - x;
  }
  setStatus(zoom ? `clip zoom ${zoom + 1} of ${ZOOMS.length}` : "clip zoom: fit to width");
}

/** ctrl/⌘-wheel (a trackpad pinch arrives as one) over the grid zooms it. */
function onWheel(e) {
  if (!(e.ctrlKey || e.metaKey) || !e.target.closest?.(".sq-clips__scroll")) return;
  e.preventDefault();          // not the page's own zoom
  wheelAcc += e.deltaY;
  if (Math.abs(wheelAcc) < 40) return;
  const dir = wheelAcc < 0 ? 1 : -1;
  wheelAcc = 0;
  setZoom(zoom + dir, e.clientX);
}

/** A column's repeat count changed: the song's, so undo, save and a jam see it. */
function onRepChange(e) {
  const met = e.target.closest?.("[data-meter]");
  if (met) { setPatternMeter(Number(met.dataset.meter), met.value); scheduleClipPaint(); return; }
  const sel = e.target.closest?.("[data-rep]");
  if (!sel) return;
  const i = Number(sel.dataset.rep);
  const v = Math.max(1, Math.min(16, Number(sel.value) || 1));
  state.patternRepeats[i] = v;
  if (i === state.activePattern) {
    const input = document.getElementById("pattern-repeats");
    if (input) input.value = String(v);
  }
  setStatus(`column ${i + 1} repeats ${v} bar${v === 1 ? "" : "s"}${state.patternMode === "chain" ? "" : " (in chain mode)"}`);
  scheduleClipPaint();
}

export function installClipView() {
  root = document.getElementById("clips");
  if (!root) return;
  const panes = makeViewSplit(root, "clips");
  grid = document.createElement("div");
  grid.className = "sq-clips__grid";
  panes.top.appendChild(grid);
  detail = makeTrackDetail(panes.bottom, scheduleClipPaint);
  root.addEventListener("click", onClick);
  root.addEventListener("dblclick", onDblClick);
  // A scene number's right-click is the pattern bar's slot menu: insert a
  // blank or a duplicate before / after. The song's scene row only: a clip
  // song's numbers (data-dscene) are another bank.
  root.addEventListener("contextmenu", (e) => {
    const scene = e.target.closest("[data-scene]");
    if (!scene) return;
    e.preventDefault();
    openPatternContextMenu(Number(scene.dataset.scene), e.clientX, e.clientY);
  });
  root.addEventListener("pointerdown", onFillStart);
  root.addEventListener("input", onVolInput);
  // A held knob keeps the grid it is in: a rebuild (every bar line while
  // playing) would take it out from under the pointer mid-drag.
  grid.addEventListener("pointerdown", (e) => { if (e.target.closest("input[type=range]")) holding = true; }, true);
  const release = () => { if (!holding) return; holding = false; if (stale) scheduleClipPaint(); };
  window.addEventListener("pointerup", release, true);
  window.addEventListener("pointercancel", release, true);
  // the knobs follow the track's own (its fader moved in another view, an undo)
  setInterval(() => {
    if (state.view !== "clips" || holding || !grid) return;
    for (const el of grid.querySelectorAll(".sq-clips__vol input")) {
      const t = trackById(el.closest(".sq-clips__row")?.dataset.trackId);
      const real = t && trackControl(t, ".p-vol");
      if (real && el.value !== real.value) el.value = real.value;
    }
  }, 250);
  root.addEventListener("dragstart", onDragStart);
  root.addEventListener("dragover", onDragOver);
  root.addEventListener("dragleave", onDragLeave);
  root.addEventListener("drop", onDrop);
  root.addEventListener("change", onRepChange);
  root.addEventListener("wheel", onWheel, { passive: false });
  onViewChange((v) => { if (v === "clips") render(); else detail.release(); });
  for (const ev of ["seqbaby:clips", "seqbaby:songedited", "seqbaby:setapplied", "seqbaby:newset", "seqbaby:transport", "seqbaby:mix"]) {
    window.addEventListener(ev, scheduleClipPaint);
  }
}

/** Repaint on the next frame, if this is the open view. */
export function scheduleClipPaint() {
  if (state.view !== "clips" || !root || raf) return;
  raf = requestAnimationFrame(() => { raf = 0; render(); });
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const trackById = (id) => state.tracks.find((t) => String(t.id) === String(id));
// the song's own tracks; the other songs loaded (mix.js's decks) follow, each
// under a header of its own (render)
const rows = () => state.tracks.filter((t) => t.engineKey !== "bus" && !t._staged && !t._leaving && !t._deck && !t._deckBus);

// The shades a track's distinct clips wear, as [hue nudge (deg), saturation
// %, lightness %] off the row's `--track-hue`. Shade 0 is the track's own
// colour (no override); the rest stay within a third of a turn of it, so a
// clip never reads as another track's.
const SHADES = [
  null, [22, 65, 55], [-22, 65, 66], [0, 40, 46], [12, 85, 72], [-12, 45, 58], [36, 70, 62], [-36, 55, 68],
  [8, 30, 40], [-8, 90, 76], [28, 50, 50], [-28, 80, 60],
];

/**
 * The colour a track's distinct clip wears, as a CSS value off `--track-hue`,
 * or "" for shade 0 (the track's own colour) and an empty slot. The
 * arrangement's blocks wear the same, so a pattern reads the same in both.
 * @param {number} n a clipShades entry
 */
export function clipShadeColor(n) {
  const shade = n > 0 ? SHADES[n % SHADES.length] : null;
  return shade ? `hsl(calc(var(--track-hue) + ${shade[0]}) ${shade[1]}% ${shade[2]}%)` : "";
}

const SIG_FIELDS = ["steps", "lengths", "notes", "velocities", "chords", "extraNotes", "extraLengths", "ratchets", "arps", "offsets", "strums", "probs", "conds", "words"];

/** A number per slot: which distinct clip it is on this track, in order of first appearance. Empty slots get -1. */
export function clipShades(t) {
  const seen = new Map();
  const out = [];
  for (let i = 0; i < PATTERN_COUNT; i++) {
    const p = t.patterns?.[i];
    if (!p?.steps?.some(Boolean)) { out.push(-1); continue; }
    let sig = "";
    for (const k of SIG_FIELDS) sig += JSON.stringify(p[k] ?? null) + "|";
    sig += JSON.stringify(p.automation ?? null);
    let n = seen.get(sig);
    if (n == null) { n = seen.size; seen.set(sig, n); }
    out.push(n);
  }
  return out;
}

let holding = false;   // a knob is held: no rebuild under it
let stale = false;

/** A row's volume knob: the track's own fader, through its own event. */
function onVolInput(e) {
  const el = e.target.closest?.(".sq-clips__vol input");
  const t = el && trackById(el.closest(".sq-clips__row")?.dataset.trackId);
  const real = t && trackControl(t, ".p-vol");
  if (!real || real.value === el.value) return;
  real.value = el.value;
  real.dispatchEvent(new Event("input", { bubbles: true }));
}

function render() {
  if (!root) return;
  if (holding) { stale = true; return; }
  stale = false;
  // a repeat picker held open: a repaint (every chain advance while playing)
  // would close it under the pointer, so wait until it lets go
  const held = document.activeElement?.closest?.("#clips [data-rep], #clips [data-meter]");
  if (held) { held.addEventListener("blur", () => scheduleClipPaint(), { once: true }); return; }
  const ap = state.activePattern;
  const scenes = [];
  for (let i = 0; i < PATTERN_COUNT; i++) {
    const cls = ["sq-clips__scene"];
    if (isPatternNonEmpty(i)) cls.push("is-filled");
    if (i === ap) cls.push("is-active");
    if (i === state.queuedPattern) cls.push("is-queued");
    if (inLoop(i)) cls.push("is-looped");
    scenes.push(`<button type="button" class="${cls.join(" ")}" data-scene="${i}" title="scene ${i + 1}: every track to pattern ${i + 1}, starting the transport if it is stopped (playing, it switches now or at the bar line by the switch setting). Double-click to play it now. The + at either edge opens an empty column there. Right-click to insert or duplicate">${i + 1}<span class="sq-clips__ins is-left" data-ins="${i}" title="new empty column left of ${i + 1}: the columns from here on move right">+</span><span class="sq-clips__ins is-right" data-ins="${i + 1}" title="new empty column right of ${i + 1}: the columns after it move right">+</span></button>`);
  }
  // each column's repeat count (state.patternRepeats, the pattern bar's `rep`):
  // the bars chain mode plays it for before moving on
  const repeats = [];
  for (let i = 0; i < PATTERN_COUNT; i++) {
    const r = Math.max(1, Math.min(16, state.patternRepeats[i] ?? 1));
    const opts = Array.from({ length: 16 }, (_, k) => `<option value="${k + 1}"${k + 1 === r ? " selected" : ""}>×${k + 1}</option>`).join("");
    repeats.push(`<select class="sq-clips__rep${r > 1 ? " is-set" : ""}" data-rep="${i}" title="column ${i + 1}: chain mode plays it for ${r} bar${r === 1 ? "" : "s"} before the next column" aria-label="column ${i + 1} repeat">${opts}</select>`);
  }
  // each column's time signature (state.patternMeters, the pattern bar's `sig`)
  const meters = [];
  for (let i = 0; i < PATTERN_COUNT; i++) {
    const m = patternMeter(i);
    const own = i === 0 || state.patternMeterCustomized[i];
    meters.push(`<select class="sq-clips__rep sq-clips__meter${own && (m.num !== 4 || m.den !== 4) ? " is-set" : ""}" data-meter="${i}" title="column ${i + 1}: ${m.num}/${m.den}${i === 0 ? ". Pattern 1's meter is the song's: every column not set on its own follows it" : own ? "" : " (follows pattern 1)"}. Every track's copy is resized to keep its bars" aria-label="column ${i + 1} time signature">${meterOptions(i)}</select>`);
  }
  // one track's row; `scene` is the pattern its deck is on (the song's, or a
  // loaded deck's own)
  const rowHtml = (t, scene) => {
    const slot = trackSlot(t);
    const cells = [];
    const shades = clipShades(t);
    for (let i = 0; i < PATTERN_COUNT; i++) {
      const p = t.patterns?.[i];
      const cls = ["sq-clip"];
      const shade = clipShadeColor(shades[i]);
      // the clip's notes, squeezed into the cell (patternPicture.js)
      const svg = shades[i] >= 0 ? patternSvg(p, t.isDrumKit ? 36 : 60, { fat: ZOOMS[zoom][2] }) : "";
      const vars = [shade && `--clip-c:${shade}`, svg && `--notes:${svgUrl(svg)}`].filter(Boolean);
      const style = vars.length ? ` style="${vars.join(";")}"` : "";
      const bars = p ? Math.max(1, Math.ceil(p.steps.length / stepsPerBarForMeter(patternMeter(i)))) : 1;
      if (bars > 1) cls.push("is-long");
      if (p?.steps?.some(Boolean)) cls.push("is-filled");
      if (svg) cls.push("has-notes");
      if (i === slot && !t._clipOff) cls.push("is-now");
      if (i === t._queuedSlot) cls.push("is-queued");
      if (patternLocked(t, i)) cls.push("is-locked");
      if (i === scene) cls.push("is-scene");
      cells.push(`<button type="button" class="${cls.join(" ")}" data-slot="${i}"${style} draggable="true" title="${esc(t.name)}: pattern ${i + 1}, ${bars} bar${bars === 1 ? "" : "s"}. Click to queue it on this track for when the pattern playing comes round, double-click to play it now; drag onto another cell to copy it there; drag its right edge across the cells beside it to copy it into those slots, or shift-drag it to make it longer or shorter">${svg ? '<i class="sq-clip__notes"></i>' : ""}<span class="sq-clip__n">${i + 1}</span>${bars > 1 ? `<i class="sq-clip__bars">${bars}</i>` : ""}<span class="sq-clip__fill"></span></button>`);
    }
    const vol = trackControl(t, ".p-vol");
    const volKnob = vol ? `<label class="sq-clips__vol" title="${esc(t.name)}: volume (the track's own fader)"><input type="range" min="${esc(vol.getAttribute("min") ?? "0")}" max="${esc(vol.getAttribute("max") ?? "1")}" step="${esc(vol.getAttribute("step") ?? "0.01")}" value="${esc(vol.value)}" aria-label="${esc(t.name)} volume" /></label>` : "";
    return `<div class="sq-clips__row${t.muted ? " is-muted" : ""}" data-track-id="${t.id}">
      <div class="sq-clips__strip">
        <button type="button" class="sq-clips__name" data-act="select" title="${esc(t.name)}: show this track's instrument, effects and pattern below">${esc(t.name)}</button>
        ${volKnob}
        <button type="button" class="sq-clips__mute" data-act="mute" aria-pressed="${!!t.muted}"${t.soloed ? ' disabled title="mute (unsolo it first)"' : ' title="mute"'}>m</button>
        <button type="button" class="sq-clips__solo" data-act="solo" aria-pressed="${!!t.soloed}"${t.muted ? ' disabled title="solo (unmute it first)"' : ' title="solo"'}>s</button>
        <button type="button" class="sq-clips__stop${t._clipOff ? " is-on" : ""}" data-act="stop" title="${t._clipOff ? `play this track's clip again (pattern ${slot + 1})` : "stop this track's clip"}">${t._clipOff ? "▶" : "■"}</button>
      </div>
      <div class="sq-clips__cells">${cells.join("")}</div>
    </div>`;
  };
  const trackRows = rows().map((t) => rowHtml(t, ap)).join("");
  // The other songs loaded in this view (mix.js's decks), each under a header of its own:
  // its letter and title, start and eject, and its own row of pattern numbers,
  // since a deck is on a pattern of its own. Their clips launch, copy and
  // edit like the song's.
  // (the songs loaded HERE: the mix view's decks are its own)
  const decks = clipDecks();
  const deckBlocks = decks.map((d) => {
    const tracks = deckBTracks(d.id).filter((t) => t.engineKey !== "bus" && !t._leaving);
    const L = deckLabel(d.id);
    const filled = (i) => tracks.some((t) => t.patterns?.[i]?.steps?.some(Boolean));
    const nums = [];
    for (let i = 0; i < PATTERN_COUNT; i++) {
      const cls = ["sq-clips__scene"];
      if (filled(i)) cls.push("is-filled");
      if (i === d.scene) cls.push("is-active");
      if (i === d.queued) cls.push("is-queued");
      nums.push(`<button type="button" class="${cls.join(" ")}" data-dscene="${i}" title="deck ${L}: every track of this deck to pattern ${i + 1} (now, or at the bar line, by the switch setting). Double-click: now">${i + 1}</button>`);
    }
    const armed = d.arm === true;
    // playing: the deck is on and at least one of its clips is
    const sounding = d.on && tracks.some((t) => !t._clipOff);
    // on the crossfader's quiet end: launched clips would be silent, and this
    // view has no crossfader to bring the deck in with
    const faded = deckXfadeGain(d.id) < 0.05;
    return `<div class="sq-clips__head sq-clips__deckhead${sounding ? " is-on" : ""}" data-deck="${d.id}">
      <div class="sq-clips__strip">
        <b class="sq-clips__deck">${L}</b>
        <span class="sq-clips__decktitle" title="${esc(d.title)}, ${d.bpm} bpm">${esc(d.title)}${d.loading ? " (loading…)" : ""}</span>
        ${faded ? `<button type="button" class="sq-clips__faded" data-act="deck-unfade" title="deck ${L} is on the crossfader's quiet end (the mix view), so its clips are silent. Click to take it off the crossfader: it then plays at its own fader">silent</button>` : ""}
        <button type="button" class="sq-clips__stop${sounding ? " is-on" : ""}" data-act="deck-play" ${d.loading ? "disabled" : ""} title="${sounding ? `stop every clip on deck ${L}` : armed ? `deck ${L} starts on the next bar or pattern` : `play deck ${L}: every track on the pattern the deck is on`}">${sounding ? "■" : armed ? "…" : "▶"}</button>
        <button type="button" class="sq-clips__stop" data-act="deck-eject" title="take deck ${L} off">×</button>
      </div>
      <div class="sq-clips__cells sq-clips__scenes">${nums.join("")}</div>
    </div>
    <div class="sq-clips__rows" data-deck="${d.id}">${tracks.map((t) => rowHtml(t, d.scene)).join("")}</div>`;
  }).join("");
  const mode = state.patternMode;
  // the grid is rebuilt whole, scroller included: carry its scroll across
  const scrollX = scroller()?.scrollLeft ?? 0;
  const [colW, rowH] = ZOOMS[zoom];
  grid.classList.toggle("is-zoomed", zoom > 0);
  grid.style.setProperty("--clip-w", colW ? `${colW}px` : "");
  grid.style.setProperty("--clip-h", `${rowH}px`);
  grid.innerHTML = `
    <div class="sq-clips__bar">
      <button type="button" class="sq-clips__mode sq-btn--ghost sq-icon-btn" data-act="mode" aria-pressed="${mode !== "repeat"}" title="${MODE_UI[mode].title}">${MODE_UI[mode].icon}</button>
      <button type="button" class="sq-clips__switch sq-btn--ghost sq-icon-btn" data-act="switch" aria-pressed="${state.patternSwitchMode === "finish"}" title="${SWITCH_UI[state.patternSwitchMode === "finish" ? "finish" : "immediate"].title}">${SWITCH_UI[state.patternSwitchMode === "finish" ? "finish" : "immediate"].icon}</button>
      <button type="button" class="sq-btn--ghost sq-clips__load" data-act="load-song" title="load another song beside this one: its tracks and clips come in under the song's, on a deck of their own (the mix view's decks). Load as many as you like">load a song…</button>
      <button type="button" class="sq-clips__rec" data-act="rec" aria-pressed="${!!state.arrRecord}" title="record: write the clips you launch into the arrangement, bar by bar; over an existing arrangement you are asked whether the recording replaces it or goes after it">● rec</button>
      <span class="sq-clips__zoom"><button type="button" class="sq-btn--ghost" data-act="zoom-" title="zoom out${zoom ? "" : " (all 32 columns already fit)"}"${zoom ? "" : " disabled"}>−</button><button type="button" class="sq-btn--ghost" data-act="zoom+" title="zoom in (or ctrl/⌘-scroll, or pinch, over the grid)"${zoom < ZOOMS.length - 1 ? "" : " disabled"}>+</button></span>
    </div>
    <div class="sq-clips__scroll"><div class="sq-clips__table">
    <div class="sq-clips__head">
      <div class="sq-clips__strip">${decks.length ? `<b class="sq-clips__deck is-a">A</b><span class="sq-clips__decktitle">${esc(state.songName || "this song")}</span><button type="button" class="sq-clips__stop" data-act="song-eject" ${decks[0].loading ? "disabled" : ""} title="remove this song: its tracks go, and ${esc(decks[0].title)} (${deckLabel(decks[0].id)}) becomes the song. One undo step brings it back">×</button>` : ""}</div>
      <div class="sq-clips__cells sq-clips__scenes">${scenes.join("")}</div>
    </div>
    <div class="sq-clips__head sq-clips__reps">
      <div class="sq-clips__strip" title="each column's time signature, for every track in it. A clip copied in from another meter is fitted to this one; a clip launched from a column in another meter takes every track with it">meter</div>
      <div class="sq-clips__cells">${meters.join("")}</div>
    </div>
    <div class="sq-clips__head sq-clips__reps">
      <div class="sq-clips__strip" title="how many bars chain mode plays each column for before moving on">repeat</div>
      <div class="sq-clips__cells">${repeats.join("")}</div>
    </div>
    <div class="sq-clips__rows">${trackRows}</div>
    ${deckBlocks}
    </div></div>`;
  upgradeKnobs(grid);
  const sc = scroller();
  if (sc && scrollX) sc.scrollLeft = scrollX;
  const shown = detail.sync();
  if (shown) grid.querySelector(`.sq-clips__row[data-track-id="${shown.id}"]`)?.classList.add("is-selected");
}

function onClick(e) {
  // the click that follows a handle drag (the pointer was captured, so it
  // lands on the source cell) is not a launch
  if (e.target.closest(".sq-clip__fill") || dragged) { dragged = false; return; }
  const ins = e.target.closest("[data-ins]");
  if (ins) { insertEmptyPattern(Number(ins.dataset.ins)); return; }
  // a loaded deck's pattern number: that deck to that pattern, by the switch setting
  const ds = e.target.closest("[data-dscene]");
  if (ds) { requestDeckScene(Number(ds.dataset.dscene), ds.closest("[data-deck]")?.dataset.deck); scheduleClipPaint(); return; }
  const scene = e.target.closest("[data-scene]");
  if (scene) {
    // stopped: start the transport on this scene (its own play button, as the
    // piano view's pattern ▶ does); playing: switch now or at the bar line
    const n = Number(scene.dataset.scene);
    if (state.playing) requestPatternSwitch(n);
    else { switchPattern(n); document.getElementById("play")?.click(); }
    return;
  }
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (act === "load-song") { openDeckPicker({ clips: true }); return; }
  if (act === "song-eject") { ejectClipSong(); return; }
  if (act === "deck-play" || act === "deck-eject") {
    const id = e.target.closest("[data-deck]")?.dataset.deck;
    const d = mixDecks().find((x) => x.id === id);
    if (!d) return;
    if (act === "deck-eject") ejectDeckB({ id });
    else {
      const sounding = d.on && deckBTracks(id).some((t) => t.engineKey !== "bus" && !t._clipOff);
      if (sounding || d.arm === true) setDeckPlaying(false, id);
      // awake with its clips stopped (loaded here): the whole deck, on its pattern
      else if (d.on) requestDeckScene(d.scene, id, { when: "now" });
      else setDeckPlaying(true, id);
    }
    scheduleClipPaint();
    return;
  }
  if (act === "deck-unfade") { setDeckXfade(null, e.target.closest("[data-deck]")?.dataset.deck); scheduleClipPaint(); return; }
  if (act === "zoom+" || act === "zoom-") { setZoom(zoom + (act === "zoom+" ? 1 : -1)); return; }
  if (act === "rec") { setArrangeRecord(!state.arrRecord); setStatus(state.arrRecord ? "recording the arrangement: launch clips, each bar is written as it plays" : "arrangement record off"); return; }
  // the transport's own button, so a jam's shared start goes the same way
  if (act === "mode") { setPatternMode(state.patternMode === "repeat" ? "chain" : "repeat"); announceClips(); return; }
  // the pattern bar's own switch button, so flipping to "now" commits a queued switch there too
  if (act === "switch") { document.getElementById("pattern-switch")?.click(); announceClips(); return; }
  const row = e.target.closest(".sq-clips__row");
  const t = row && trackById(row.dataset.trackId);
  if (!t) return;
  if (act === "mute" || act === "solo") {
    // the track's own button, so one piece of code owns what mute means
    t.el?.querySelector(act === "mute" ? ".sq-track__mute" : ".sq-track__solo")?.click();
    scheduleClipPaint();
    return;
  }
  // the row's square is a toggle: stopped, it plays the track's clip again,
  // the way a cell click would (so in finish mode it waits for the bar)
  // a clip on a deck that was never started: the deck wakes with its other
  // clips stopped, or the launch would be withheld with the rest of the deck
  if (t._deck && (act === "stop" || e.target.closest(".sq-clip"))) wakeDeck(t._deck);
  if (act === "stop") { if (t._clipOff) requestClipLaunch(t, trackSlot(t)); else stopClip(t); return; }
  if (act === "select") { detail.select(t); return; }
  // a click queues the clip for when the pattern the track is playing comes
  // round (stopped, it lands at once); the double-click plays it now
  const cell = e.target.closest(".sq-clip");
  if (cell) { requestClipLaunch(t, Number(cell.dataset.slot), { when: "pattern" }); detail.select(t); }
}

function onDblClick(e) {
  if (e.target.closest("[data-ins]")) return;     // two quick inserts are two columns, not a play
  // a scene number: play that scene now, whatever the switch setting, and
  // start the transport if it is stopped
  const ds = e.target.closest("[data-dscene]");
  if (ds) { requestDeckScene(Number(ds.dataset.dscene), ds.closest("[data-deck]")?.dataset.deck, { when: "now" }); scheduleClipPaint(); return; }
  const scene = e.target.closest("[data-scene]");
  if (scene) {
    switchPattern(Number(scene.dataset.scene));
    if (!state.playing) document.getElementById("play")?.click();
    return;
  }
  // a clip: play it now, without waiting for the pattern to come round
  const cell = e.target.closest(".sq-clip");
  const row = e.target.closest(".sq-clips__row");
  const t = row && trackById(row.dataset.trackId);
  if (!cell || !t) return;
  requestClipLaunch(t, Number(cell.dataset.slot), { when: "now" });
}

// ---- the length drag ---------------------------------------------------------

let dragged = false;   // a handle drag just ended: swallow the click it leaves behind
let fill = null;   // { mode: "fill" | "grow", t, slot, cell, row, x0, pitch, from, to, spb, bars0, bars, maxBars }

function onFillStart(e) {
  if (e.button !== 0 || !e.target.classList.contains("sq-clip__fill")) return;
  const cell = e.target.closest(".sq-clip");
  const row = e.target.closest(".sq-clips__row");
  const t = row && trackById(row.dataset.trackId);
  if (!cell || !t) return;
  const slot = Number(cell.dataset.slot);
  const p = t.patterns?.[slot];
  if (!p) return;
  const r = cell.getBoundingClientRect();
  const next = cell.nextElementSibling?.getBoundingClientRect() || cell.previousElementSibling?.getBoundingClientRect();
  const pitch = next ? Math.abs(next.left - r.left) : r.width;      // a cell plus its gap
  // relative to the grab, as a knob's drag is: nothing happens until the
  // pointer has crossed into the next cell (a cell is drawn one column wide
  // whatever its length, so an absolute read would snap a long clip to one
  // bar the moment the handle moved)
  const spb = stepsPerBarForMeter(patternMeter(slot));
  const bars0 = Math.max(1, Math.ceil(p.steps.length / spb));
  fill = { mode: e.shiftKey ? "grow" : "fill", t, slot, cell, row, x0: e.clientX, pitch, from: slot, to: slot,
           spb, bars0, bars: bars0, maxBars: Math.max(1, Math.floor(128 / spb)) };
  cell.draggable = false;                                   // not a copy drag
  cell.classList.add(fill.mode === "grow" ? "is-growing" : "is-filling");
  if (fill.mode === "grow") cell.style.width = `calc(${bars0 * pitch}px - var(--clip-gap, 3px))`;
  e.preventDefault();
  try { e.target.setPointerCapture(e.pointerId); } catch {}
  const move = (ev) => onFillMove(ev);
  const up = (ev) => { e.target.removeEventListener("pointermove", move); e.target.removeEventListener("pointerup", up); e.target.removeEventListener("pointercancel", up); onFillEnd(ev); };
  e.target.addEventListener("pointermove", move);
  e.target.addEventListener("pointerup", up);
  e.target.addEventListener("pointercancel", up);
}

function fillRange(f, clientX) {
  const n = Math.round((clientX - f.x0) / f.pitch);
  if (n > 0) return [f.slot + 1, Math.min(PATTERN_COUNT - 1, f.slot + n)];
  if (n < 0) return [Math.max(0, f.slot + n), f.slot - 1];
  return [f.slot, f.slot];
}

function onFillMove(e) {
  if (!fill) return;
  if (fill.mode === "grow") {
    const bars = Math.max(1, Math.min(fill.maxBars, fill.bars0 + Math.round((e.clientX - fill.x0) / fill.pitch)));
    if (bars === fill.bars) return;
    fill.bars = bars;
    fill.cell.style.width = `calc(${bars * fill.pitch}px - var(--clip-gap, 3px))`;
    fill.cell.querySelector(".sq-clip__bars")?.remove();
    if (bars > 1) fill.cell.insertAdjacentHTML("beforeend", `<i class="sq-clip__bars">${bars}</i>`);
    return;
  }
  const [from, to] = fillRange(fill, e.clientX);
  if (from === fill.from && to === fill.to) return;
  fill.from = from; fill.to = to;
  for (const c of fill.row.querySelectorAll(".sq-clip")) {
    const i = Number(c.dataset.slot);
    c.classList.toggle("is-fill-target", i !== fill.slot && i >= from && i <= to);
  }
}

function onFillEnd() {
  const f = fill;
  fill = null;
  if (!f) return;
  dragged = true;
  setTimeout(() => { dragged = false; }, 0);   // only the click of this gesture
  for (const c of f.row.querySelectorAll(".sq-clip")) { c.classList.remove("is-fill-target", "is-filling", "is-growing"); c.style.width = ""; c.draggable = true; }
  const { t, slot } = f;
  if (f.mode === "grow") {
    const { spb, bars, bars0 } = f;
    if (bars === bars0) { scheduleClipPaint(); return; }
    if (bars > bars0) extendPatternByDuplicate(t, slot, bars * spb);
    else truncatePattern(t, slot, bars * spb);
    announceClips();
    setStatus(`${t.name}: pattern ${slot + 1} is ${bars} bar${bars === 1 ? "" : "s"} long`);
    return;
  }
  const targets = [];
  for (let i = f.from; i <= f.to; i++) if (i !== slot) targets.push(i);
  if (!targets.length) { scheduleClipPaint(); return; }
  const pattern = t.patterns[slot];
  for (const i of targets) writePatternOnto(t, i, pattern, slot);
  announceClips();
  setStatus(`${t.name}: pattern ${slot + 1} copied to ${targets.length === 1 ? `pattern ${targets[0] + 1}` : `patterns ${targets[0] + 1} to ${targets[targets.length - 1] + 1}`}`);
}

function onDragStart(e) {
  if (fill) { e.preventDefault(); return; }
  const cell = e.target.closest(".sq-clip");
  const row = e.target.closest(".sq-clips__row");
  if (!cell || !row) return;
  e.dataTransfer.setData("text/clip", `${row.dataset.trackId}:${cell.dataset.slot}`);
  e.dataTransfer.effectAllowed = "copy";
}
function onDragOver(e) {
  const cell = e.target.closest(".sq-clip");
  if (!cell) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = "copy";
  cell.classList.add("is-drag-over");
}
function onDragLeave(e) {
  e.target.closest?.(".sq-clip")?.classList.remove("is-drag-over");
}
function onDrop(e) {
  const cell = e.target.closest(".sq-clip");
  const row = e.target.closest(".sq-clips__row");
  if (!cell || !row) return;
  e.preventDefault();
  cell.classList.remove("is-drag-over");
  const [fromId, fromSlot] = (e.dataTransfer.getData("text/clip") || "").split(":");
  const src = trackById(fromId), dst = trackById(row.dataset.trackId);
  const from = Number(fromSlot), to = Number(cell.dataset.slot);
  if (!src || !dst || !Number.isInteger(from) || (src === dst && from === to)) return;
  const pattern = src.patterns?.[from];
  if (!pattern) return;
  const len = pattern.steps.length;
  writePatternOnto(dst, to, pattern, from);
  scheduleClipPaint();
  const fitted = dst.patterns[to].steps.length !== len;
  const m = patternMeter(to);
  setStatus(`copied ${src.name} pattern ${from + 1} → ${dst.name} pattern ${to + 1}${fitted ? `, fitted to ${m.num}/${m.den}` : ""}`);
}
