/**
 * Weave on a track: its pattern crossed with another track's, or with another
 * slot of its own, live (weave.js is the crossing). It is a rhythm source like
 * the euclid ring and the chance generator, so stepSource.js keeps the three
 * exclusive and the grid draws what is playing.
 *
 * `t.weave` is `{on, rule, src, slot}`: `src` the other track's id, "" for this
 * track's own bank; `slot` a pattern, or -1 for whatever the other is playing.
 * A session holds the track as an index (`withIndex`, -1 its own), since ids
 * are handed out afresh on every load.
 *
 * What is read from the other track is its written pattern, or its generator
 * while one is live. If it is woven itself, its written pattern: two tracks may
 * weave with each other, and neither waits for the other's answer.
 */

import { chanceGateAt } from "./chance.js";
import { euclidGateAt } from "./euclid.js";
import { setStatus } from "./dom.js";
import { PATTERN_COUNT } from "./constants.js";
import { patternMeter, stepsPerBeatForMeter } from "./meter.js";
import { refreshPanelBadges } from "./paramTargets.js";
import { aliasPattern, state, trackSlot } from "./state.js";
import { renderStepGrid } from "./stepGrid.js";
import { setLiveGenerator } from "./stepSource.js";
import { NOTE_STEP_KEYS } from "./rollNotes.js";
import { WEAVE_LABELS, WEAVE_RULES, normalizeWeave, weavePattern } from "./weave.js";

/** @typedef {import("./types.js").Track} Track */

const hasSteps = (p) => !!p?.steps?.some(Boolean);
const playsNoPitch = (t) => !!t?.isDrumKit;

/** The tracks `t` can be crossed with: its own deck's, buses left out. */
export function weaveTracks(t) {
  return state.tracks.filter(x => x !== t && x.engineKey !== "bus" && (x._deck || null) === (t._deck || null));
}

const srcOf = (t) => (t.weave?.src ? weaveTracks(t).find(x => String(x.id) === String(t.weave.src)) || null : t);

/** What a live generator plays, as a pattern. */
function generated(src) {
  const gateAt = src.euclid?.on ? euclidGateAt : chanceGateAt, n = src.length;
  const p = { steps: new Array(n).fill(0) };
  for (const k of NOTE_STEP_KEYS) p[k] = (src[k] || []).slice(0, n);
  for (let i = 0; i < n; i++) {
    const g = gateAt(src, i);
    if (!g) continue;
    p.steps[i] = 1; p.lengths[i] = g.span; p.velocities[i] = g.vel;
    if (g.note != null) p.notes[i] = g.note;
    if (g.ratchet != null) p.ratchets[i] = g.ratchet;
  }
  return p;
}

/** The other side's pattern, or null when it names nothing. */
function theirPattern(t) {
  const src = srcOf(t), slot = t.weave?.slot ?? -1;
  if (!src) return null;
  if (slot >= 0) return src.patterns?.[slot] || null;
  if (src === t) return null;
  return src.euclid?.on || src.chance?.on ? generated(src) : src;
}

/** How many times round its pattern a track is. */
const passOf = (t) => Math.floor(Math.max(0, (t.trackTick ?? 0) - 1) / Math.max(1, t.length));

/** The crossed pattern (the track itself, its arrays being a pattern's, when there is nothing to cross with). */
export function wovenPattern(t, pass = passOf(t)) {
  const theirs = theirPattern(t);
  if (!theirs) return t;
  return weavePattern(t, theirs, t.weave.rule, {
    pass, beat: stepsPerBeatForMeter(patternMeter(trackSlot(t))), pitched: !playsNoPitch(t) && !playsNoPitch(srcOf(t)),
  });
}

/** A step of the crossed pattern, as stepSource.js's gates are; `from` is where the step's other fields are read. */
export function weaveGate(p, idx) {
  return p.steps[idx] ? { span: Math.max(1, p.lengths[idx] || 1), vel: p.velocities[idx] ?? 0.5, from: p } : null;
}

// ---- the session ------------------------------------------------------------

/** As the format holds it: nothing for a track never woven. */
export function serializeWeave(t) {
  const w = t.weave;
  if (!w) return undefined;
  return { on: !!w.on, rule: w.rule, withIndex: w.src ? state.tracks.findIndex(x => String(x.id) === String(w.src)) : -1, slot: w.slot };
}

/** Read back, against the tracks made from the session in its order. True when the track's weave changed. */
export function resolveWeave(t, td, made) {
  const w = normalizeWeave(td?.weave, PATTERN_COUNT), k = td?.weave?.withIndex;
  const src = Number.isInteger(k) && k >= 0 ? made[k] : null;
  const next = w && { ...w, src: src && src !== t ? String(src.id) : "" };
  // An index that names nothing is a weave with nobody, not one with itself.
  if (next && Number.isInteger(k) && k >= 0 && !next.src) next.on = false;
  const was = JSON.stringify(t.weave ?? null);
  t.weave = next || null;
  return was !== JSON.stringify(t.weave);
}

// ---- setting it ---------------------------------------------------------------

/** What a track is first crossed with: the drums' rhythm for a melodic part, else the first other track with notes. */
function firstWeave(t) {
  const others = weaveTracks(t), full = others.filter(x => hasSteps(x) || x.euclid?.on || x.chance?.on);
  const src = full.find(x => playsNoPitch(x) !== playsNoPitch(t)) || full[0] || others[0];
  if (src) return { on: false, rule: "rhythm", src: String(src.id), slot: -1 };
  return { on: false, rule: "rhythm", src: "", slot: otherSlot(t) };
}
function otherSlot(t) {
  const at = (t.patterns || []).findIndex((p, i) => i !== trackSlot(t) && hasSteps(p));
  return at >= 0 ? at : (trackSlot(t) + 1) % PATTERN_COUNT;
}

/** The track's settings, made on first use. */
export function trackWeave(t) { return t.weave || firstWeave(t); }

/** Change some of them. `on` goes through the one-rhythm-source rule. */
export function setWeave(t, patch) {
  const next = { ...trackWeave(t), ...patch };
  if (!next.src && next.slot < 0) next.slot = otherSlot(t);   // its own playing pattern crossed with itself is itself
  const on = !!next.on, was = !!t.weave?.on;
  t.weave = { ...next, on: was };
  if (on !== was) setLiveGenerator(t, on ? "weave" : null);
  refreshWeaveUI(t);
}

/** The crossing printed into the pattern as ordinary steps, and weave switched off. */
export function writeWeave(t) {
  const w = trackWeave(t), pass = w.rule === "passes" ? 1 : 0;
  if (!t.weave) t.weave = w;
  const p = wovenPattern(t, pass), slot = trackSlot(t), own = t.patterns[slot];
  if (p === t) { setStatus("weave: nothing to cross with, the other pattern is empty", true); return false; }
  for (const k of ["steps", ...NOTE_STEP_KEYS]) own[k] = p[k].slice();
  aliasPattern(t, slot);
  setWeave(t, { on: false });
  setStatus(`"${t.name}": the weave is written to pattern ${slot + 1}`);
  return true;
}

// ---- the panel ------------------------------------------------------------------

const panelOf = (t) => t?._weavePanelEl || t?.el?.querySelector(".sq-track__weave-panel") || null;

/** The weave in a sentence: what the track plays. */
export function weaveSays(t) {
  const w = trackWeave(t), src = srcOf({ ...t, weave: w }) || t;
  const other = `${src === t ? "its own" : `${src.name || "track"}'s`}${w.slot >= 0 ? ` pattern ${w.slot + 1}` : " pattern"}`;
  const drums = playsNoPitch(t) || playsNoPitch(src);
  const theirs = theirPattern({ ...t, weave: w });
  if (!hasSteps(theirs)) return `${other} is empty, so this track plays what is written`;
  switch (w.rule) {
    case "rhythm": return `the rhythm of ${other}, with this track's notes`;
    case "notes": return drums ? "drums have no melody to lend: this track plays what is written" : `this track's rhythm, with the notes of ${other}`;
    case "beats": return `a beat of this track, then a beat of ${other}${drums ? " (its rhythm only)" : ""}`;
    default: return `once through this track, then once through ${other}${drums ? " (its rhythm only)" : ""}`;
  }
}

/** Fill the panel from the track. @param {Track} t */
export function renderWeavePanel(t) {
  const panel = panelOf(t);
  if (!panel) return;
  const w = trackWeave(t), q = (s) => panel.querySelector(s);
  const src = srcOf({ ...t, weave: w }) || t;
  q(".sq-weave__with").replaceChildren(...weaveTracks(t).map(x => new Option(x.name || "track", String(x.id))), new Option("this track", ""));
  q(".sq-weave__with").value = src === t ? "" : String(src.id);
  const slots = [];
  if (src !== t) slots.push(new Option("the one playing", "-1"));
  for (let i = 0; i < PATTERN_COUNT; i++) {
    if (hasSteps(src.patterns?.[i]) || i === w.slot) slots.push(new Option(`pattern ${i + 1}`, String(i)));
  }
  q(".sq-weave__slot").replaceChildren(...slots);
  q(".sq-weave__slot").value = String(w.slot);
  q(".sq-weave__rule").value = w.rule;
  q(".sq-weave__on").checked = !!w.on;
  q(".sq-weave__says").textContent = weaveSays(t);
}

export function wireWeavePanel(t) {
  const panel = panelOf(t);
  if (!panel) return;
  const q = (s) => panel.querySelector(s);
  q(".sq-weave__rule").replaceChildren(...WEAVE_RULES.map(r => new Option(WEAVE_LABELS[r], r)));
  q(".sq-weave__with").addEventListener("change", (e) => setWeave(t, { src: e.target.value, slot: -1 }));
  q(".sq-weave__slot").addEventListener("change", (e) => setWeave(t, { slot: Number(e.target.value) }));
  q(".sq-weave__rule").addEventListener("change", (e) => setWeave(t, { rule: e.target.value }));
  q(".sq-weave__on").addEventListener("change", (e) => setWeave(t, { on: e.target.checked }));
  q(".sq-weave__write").addEventListener("click", () => writeWeave(t));
  renderWeavePanel(t);
}

/** The track-level marks, the grid and the panel. */
export function refreshWeaveUI(t) {
  const on = !!t.weave?.on;
  t.el?.classList.toggle("is-weave", on);
  (t._panelBtns?.[".track-weave"] || t.el?.querySelector(".track-weave"))?.classList.toggle("is-live", on);
  if (t.el) renderStepGrid(t);
  renderWeavePanel(t);
  refreshPanelBadges(t);
}

/** The track list changed: a weave with a track that has gone is off, and the lists name who is here. */
export function refreshWeaveSources() {
  for (const t of state.tracks) {
    if (t.weave?.src && !state.tracks.some(x => String(x.id) === String(t.weave.src))) {
      t.weave = { ...t.weave, on: false, src: "", slot: otherSlot(t) };
      refreshWeaveUI(t);
    } else renderWeavePanel(t);
  }
}

/** A track's steps were redrawn: the ones crossed with it play something else now. */
export function repaintWoven(src) {
  for (const t of state.tracks) {
    if (t === src || !t.weave?.on || String(t.weave.src) !== String(src.id) || !t.el) continue;
    renderStepGrid(t, { woven: false });
    renderWeavePanel(t);
  }
}
