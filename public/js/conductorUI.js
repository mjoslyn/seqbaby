/**
 * The conductor in the studio: the song's chord progression (`state.conductor`,
 * conductor.js's shape, null for none), what each track does with it
 * (`t.follow`), the chord held from a controller, and the panel behind the
 * scale row's `chords` button.
 *
 * The notes are written against the home chord and only what is PLAYED moves:
 * the transport hands each step's notes to `conductNotes` last, after the
 * scale, the chord and the extras, so the grid and the roll go on showing what
 * is written. Notes played by hand are left alone, or a recording of them
 * would be moved twice.
 */

import { CONDUCTOR_BEATS, CONDUCTOR_MAX, CONDUCTOR_TYPES, FOLLOWS, FOLLOW_LABELS,
  chordIndexAt, chordName, degreeChord, followNotes, harmonicScale, normalizeConductor, startingChords } from "./conductor.js";
import { NOTE_NAMES } from "./constants.js";
import { deckOf, state } from "./state.js";

/** @typedef {import("./types.js").Track} Track */

// ---- what plays ---------------------------------------------------------------

/** Whether a track has pitches a chord could move: not a bus, a kit or a chopped sample. */
export function canFollow(t) { return !!t && t.engineKey !== "bus" && !t.isDrumKit && !t.sliceOn; }

/** What a track does with the chord: its own choice, else moving with it (a recording of sound stays put). */
export function trackFollow(t) {
  if (!canFollow(t)) return "off";
  return t.follow || (t.engineKey === "sampler" || t.engineKey === "dm:granular" ? "off" : "move");
}

/** Which chord a tick is in, for the song or a mix's deck: the one held, else the progression's. */
export function chordAtTick(tick, deck = null) {
  const cfg = deck ? deck.globals?.conductor : state.conductor;
  if (!deck && state._conductHeld) return state._conductHeld;
  if (!cfg?.on) return null;
  return cfg.chords[chordIndexAt(cfg.chords, Math.floor((tick - (deck?.countOrigin || 0)) / 4))] || null;
}

/** A step's notes as the conductor has them played. Called by the transport for every step with a note. */
export function conductNotes(t, notes) {
  const deck = t._deck ? deckOf(t) : null;
  const chord = chordAtTick(state.tick, deck);
  return chord ? followNotes(notes, chord, trackFollow(t), deck ? deck.scale : state.scale) : notes;
}

/** The chord being heard, and which of the progression it is (-1: a held one, or none). */
export function conductorNow() {
  if (state._conductHeld) return { chord: state._conductHeld, index: -1, held: true };
  const cfg = state.conductor;
  if (!cfg?.on || !state.playing) return { chord: null, index: -1, held: false };
  const index = chordIndexAt(cfg.chords, Math.floor((state._nowTick ?? 0) / 4));
  return { chord: cfg.chords[index] || null, index, held: false };
}

/** Hold a chord over the progression (the FM-1's keys), or null to let it go. Not the song's: a stop lets it go too. */
export function holdChord(chord) {
  state._conductHeld = chord || null;
  refreshConductorUI();
}

// ---- setting it -----------------------------------------------------------------

/** Replace the whole thing (a load, an undo). */
export function setConductor(cfg) {
  state.conductor = normalizeConductor(cfg);
  refreshConductorUI();
}

/** The song's conductor, made with a progression in the key on first use. */
export function ensureConductor() {
  if (!state.conductor) state.conductor = { on: false, chords: startingChords(state.scale.mode) };
  return state.conductor;
}

export function setConductorOn(on) {
  ensureConductor().on = !!on;
  refreshConductorUI();
}

/** Change a chord. A new root with no type said takes the chord the key has there. */
export function editChord(i, patch) {
  const c = ensureConductor().chords[i];
  if (!c) return;
  if (patch.root != null && patch.type == null) {
    const d = harmonicScale(state.scale.mode).indexOf(patch.root);
    if (d >= 0) patch = { ...patch, type: degreeChord(state.scale.mode, d).type };
  }
  Object.assign(c, patch);
  refreshConductorUI();
}

/** Make the progression `n` chords long: new ones repeat it from the start. */
export function resizeConductor(n) {
  const chords = ensureConductor().chords, to = Math.max(1, Math.min(CONDUCTOR_MAX, n)), was = chords.length;
  while (chords.length < to) chords.push({ ...chords[chords.length % was] });
  chords.length = to;
  refreshConductorUI();
}

export function removeChord(i) {
  const chords = ensureConductor().chords;
  if (chords.length > 1) chords.splice(i, 1);
  refreshConductorUI();
}

export function setFollow(t, follow) {
  t.follow = FOLLOWS.includes(follow) ? follow : null;
  refreshConductorUI();
}

// ---- the button and the panel -------------------------------------------------------

let open = null;      // {overlay, body, timer}

const label = (c) => chordName(c, state.scale.root | 0);

/** The button says what is on, and the panel, when it is open, what is there. */
export function refreshConductorUI() {
  const btn = typeof document === "undefined" ? null : document.getElementById("conductor-btn");
  if (btn) {
    const cfg = state.conductor, held = state._conductHeld;
    btn.setAttribute("aria-pressed", String(!!(held || cfg?.on)));
    btn.textContent = held ? `chords: ${label(held)} held` : cfg?.on ? `chords: ${cfg.chords.slice(0, 4).map(label).join(" ")}${cfg.chords.length > 4 ? " ..." : ""}` : "chords";
  }
  if (open) paintPanel();
}

function select(options, value, onPick, title) {
  const sel = document.createElement("select");
  sel.replaceChildren(...options.map(([v, text]) => new Option(text, String(v))));
  sel.value = String(value);
  sel.title = title;
  sel.setAttribute("aria-label", title);
  sel.addEventListener("change", () => onPick(sel.value));
  return sel;
}

function button(text, title, onClick, cls = "sq-btn--ghost") {
  const b = document.createElement("button");
  b.type = "button"; b.className = cls; b.textContent = text; b.title = title;
  b.addEventListener("click", onClick);
  return b;
}

const div = (cls, ...kids) => { const d = document.createElement("div"); d.className = cls; d.append(...kids); return d; };

/** The key's own pickers are the scale row's: writing them is changing the song's key there. */
function pickScale(id, value) {
  const el = document.getElementById(id);
  if (!el) return;
  el.value = value;
  el.dispatchEvent(new Event("change", { bubbles: true }));
  refreshConductorUI();
}

function paintPanel() {
  // Looking is not an edit: a song with none is shown the one it would start with.
  const cfg = state.conductor || { on: false, chords: startingChords(state.scale.mode) }, root = state.scale.root | 0, iv = harmonicScale(state.scale.mode);
  const on = document.createElement("input");
  on.type = "checkbox"; on.checked = cfg.on; on.className = "sq-conductor__on";
  on.addEventListener("change", () => setConductorOn(on.checked));
  const onLabel = document.createElement("label");
  onLabel.className = "sq-conductor__onlabel";
  onLabel.append(on, " tracks follow the chords");
  const copy = (id) => [...(document.getElementById(id)?.options || [])].map(o => [o.value, o.textContent]);
  const key = div("sq-conductor__key", "key",
    select(copy("scale-root"), root, v => pickScale("scale-root", v), "the song's key"),
    select(copy("scale-mode"), state.scale.mode, v => pickScale("scale-mode", v), "the song's scale"));

  // Roots the key has first, then the borrowed ones.
  const roots = [...iv, ...Array.from({ length: 12 }, (_, i) => i).filter(i => !iv.includes(i))]
    .map(r => [r, NOTE_NAMES[(r + root) % 12] + (iv.includes(r) ? "" : " (borrowed)")]);
  const chords = div("sq-conductor__chords", ...cfg.chords.map((c, i) => div("sq-conductor__chord",
    div("sq-conductor__name", label(c)),
    select(roots, c.root, v => editChord(i, { root: Number(v) }), `chord ${i + 1}: root`),
    select(CONDUCTOR_TYPES.map(t => [t, t]), c.type, v => editChord(i, { type: v }), `chord ${i + 1}: kind`),
    select([...new Set([...CONDUCTOR_BEATS, c.beats])].sort((a, b) => a - b).map(b => [b, b === 1 ? "1 beat" : `${b} beats`]), c.beats, v => editChord(i, { beats: Number(v) }), `chord ${i + 1}: how long`),
    button("×", `take chord ${i + 1} out`, () => removeChord(i)))));
  if (cfg.chords.length < CONDUCTOR_MAX) chords.append(button("+ chord", "add a chord at the end", () => resizeConductor(cfg.chords.length + 1)));

  const tracks = state.tracks.filter(t => !t._deck && canFollow(t));
  const follow = div("sq-conductor__follow", ...tracks.map(t => {
    const row = document.createElement("label");
    row.append(t.name || "track", select(FOLLOWS.map(f => [f, FOLLOW_LABELS[f]]), trackFollow(t), v => setFollow(t, v), `what ${t.name || "this track"} does with the chord`));
    return row;
  }));
  if (!tracks.length) follow.textContent = "no melodic tracks yet. Drums never follow";

  const at = document.activeElement?.getAttribute?.("aria-label");
  open.body.replaceChildren(onLabel, key, chords, div("sq-conductor__head", "what each track does"), follow);
  // Repainted under a select being used: the focus stays on it.
  if (at) [...open.body.querySelectorAll("select")].find(s => s.getAttribute("aria-label") === at)?.focus();
  paintNow();
}

/** Light the chord being heard. */
function paintNow() {
  const { index } = conductorNow();
  open?.body.querySelectorAll(".sq-conductor__chord").forEach((el, i) => el.classList.toggle("is-now", i === index));
}

export function openConductor() {
  if (open) return;
  const overlay = document.createElement("div");
  overlay.className = "sq-modal-overlay";
  const modal = div("sq-modal sq-conductor", div("sq-modal__title", "chords"),
    div("sq-modal__body", "a progression the melodic tracks follow. Write parts on the first chord of the key; they are moved as they play, and the steps stay as written."));
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", "chords");
  const body = div("sq-conductor__body");
  const close = () => {
    if (!open) return;
    clearInterval(open.timer);
    document.removeEventListener("keydown", esc);
    overlay.remove();
    open = null;
  };
  const esc = (e) => { if (e.key === "Escape") close(); };
  modal.append(body, div("sq-modal__actions", button("done", "close", close, "sq-modal__ok")));
  overlay.append(modal);
  overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
  document.addEventListener("keydown", esc);
  document.body.append(overlay);
  open = { overlay, body, timer: setInterval(paintNow, 100) };
  paintPanel();
}

export function initConductor() {
  document.getElementById("conductor-btn")?.addEventListener("click", openConductor);
  for (const id of ["scale-root", "scale-mode", "scale-on"]) document.getElementById(id)?.addEventListener("change", refreshConductorUI);
  refreshConductorUI();
}
