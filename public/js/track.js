import { PATTERN_COUNT } from "./constants.js";
import { setStatus } from "./dom.js";
import { defaultFxConfig } from "./fxRack.js";
import { chordSelectionFor } from "./keyboard.js";
import { applySampleSpeed, defaultLFOConfig, disposeLFOs } from "./lfo.js";
import { autoAccents, guessIsDrumKit, patternMeter, stepsPerBarForMeter, totalSteps } from "./meter.js";
import { renderPatternGrid } from "./patternBar.js";
import { refreshAutIfOpen, refreshRollIfOpen } from "./pianoRoll.js";
import { renderEuclidPanel } from "./euclid.js";
import { renderChancePanel } from "./chance.js";
import { refreshWeaveUI } from "./weaveUI.js";
import { applyBusMute, placeBusesLast, renderTrack } from "./render.js";
import { flushPatternSound, recallPatternSound, refreshPatternSoundUI } from "./patternSound.js";
import { applySet, loadTrackFromData, migrateTrackData, serializeTrack, trackShellFor } from "./session.js";
import { applyCompressorConfig, defaultCompConfig, ensureFxRack, refreshAllTrackOutputs, refreshCompSourceDropdowns, refreshNoiseBeds, refreshOutputSelects, routeVoiceToRack } from "./signal.js";
import { aliasPattern, clonePattern, emptyPattern, state, trackSlot } from "./state.js";
import { canAutomate } from "./automation.js";
import { flushHistory, markExternalEdit } from "./history.js";
import { refreshParamIndicators } from "./paramTargets.js";
import { renderStepGrid } from "./stepGrid.js";
import { SCALES, midiToScaleIndex, scaleIndexToMidi } from "./theory.js";
import { requestMidiIfNeeded } from "./transport.js";
import { defaultEq, defaultFilter, defaultTrackParams } from "./soundDefaults.js";
import { buildVoiceForEngine } from "./voices.js";


/** @typedef {import("./types.js").Track} Track */
/**
 * Create a track with a fresh 32-pattern bank and default params, or the
 * defaults with `params` over them (the starter hat's preset, session.js).
 * @param {{ name:string, engineKey:string, length?:number, params?:Record<string, number|string> }} opts
 * @returns {Track}
 */
export function createTrack({ name, engineKey, length = totalSteps(), params = null }) {
  const len = Math.max(1, length);
  const t = {
    id: state.nextId++,
    name,
    engineKey,
    length: len,
    accents: autoAccents(len, patternMeter(state.activePattern)),
    // steps/lengths/notes/velocities/chords are aliased to t.patterns[activePattern].*
    steps:      null,
    lengths:    null,
    notes:      null,
    velocities: null,
    chords:     null,
    muted: false,
    soloed: false,
    // Where this track's fx-rack output goes: "master", or the id of a track
    // running the `bus` engine (signal.js). Not part of the sound, so it is
    // deliberately outside the p-lock snapshot — a send that rewired itself at
    // every pattern switch would be a trap, not a feature.
    out: "master",
    sends: [],
    isDrumKit: guessIsDrumKit({ engineKey, name }),
    glide: 0,
    sampleSpeedMode: "native",
    // When on, sample voices ignore the step's note pitch and play at their
    // fit/natural rate — keeps bpm-fitted loops locked to the grid. Off lets
    // the note transpose the sample (classic melodic sampler behavior).
    pitchLock: true,
    density: 0.5,
    noteLength: 0.5,
    // The euclid generator's settings, live mode included (euclid.js). Null
    // until the panel is touched; trackEuclid() defaults and clamps it to the
    // track length, which the length buttons can shrink underneath it. The
    // modulated values live in t._euclidMod and are never stored.
    euclid: null,
    // The chance generator's settings, live mode included (chance.js). Null
    // until the panel is touched, and defaulted/clamped the same way; its
    // modulated values live in t._chanceMod and are never stored either. A
    // track's rhythm comes from one generator at a time — stepSource.js.
    chance: null,
    weave: null,                // crossed with another pattern (weaveUI.js)
    follow: null,               // what it does with the song's chords (conductorUI.js); null its default
    speed: 1,
    // A track added mid-play joins on the step everyone else is on, not at 0:
    // the ticks since every count last started (clips.js, seedFromTransport),
    // at 1x. A loader that sets another speed reseeds it.
    trackTick: state.playing ? state.tick - (state._countOrigin ?? 0) : 0,
    repeatId: null,
    soundPromptText: "",
    promptText: "",
    // Track-level sample settings (the sampler's region / fades / loop). Edited
    // in the "sample" modal; the transport reads these for every hit. (Formerly
    // per-step; now one setting for the whole track.)
    sampleDefaults: { start: 0, end: 1, fadeIn: 0, fadeOut: 0, loopMode: "off" },
    // Note-triggered slicer. slices = 0..1 slice START positions (sorted).
    // sliceOn routes notes to slices; sliceBase = MIDI note of slice 0;
    // slicePlayMode "region" (to next marker) | "toend" (marker → sample end).
    slices: [],
    sliceOn: false,
    sliceBase: 60,
    slicePlayMode: "region",
    sliceSensitivity: 0.5,
    params: { ...defaultTrackParams(), ...(params || {}) },
    // The sound every unlocked pattern shares; a p-locked pattern keeps its
    // own on the pattern instead (patternSound.js). Filled on the first flush.
    baseSound: null,
    filter: defaultFilter(),
    filterNode: null,
    eq: defaultEq(),
    eqNode: null,
    comp: defaultCompConfig(),
    compNode: null,
    patterns: null,   // set below
    _patternIdx: 0,   // the slot this track is on: trackSlot(t), state.js
    _queuedSlot: null, // a clip waiting for the bar line (clips.js)
    _clipOff: false,  // no clip playing: stopped, or an arrangement gap
    arrangement: [],  // the track's timeline of pattern blocks (arrangement.js)
    lfoConfig: defaultLFOConfig(),
    lfos: { vol: null, harm: null, timb: null, morph: null, decay: null },
    voice: null,
    midi: { outputId: "", channel: 1 },
    customConfig: null,
    fxConfig: defaultFxConfig(),
    fxRack: null,
    el: null,
  };
  // A slot in another meter than the scene's gets a bar of ITS meter: a meter
  // belongs to the pattern number, so a new track in a 7/4 pattern is 28
  // steps like the rest there. Slots in the scene's meter take `len`.
  const sceneSpb = stepsPerBarForMeter(patternMeter(state.activePattern));
  t.patterns = Array(PATTERN_COUNT).fill(null).map((_, i) => {
    const spb = stepsPerBarForMeter(patternMeter(i));
    return emptyPattern(spb === sceneSpb ? len : spb);
  });
  aliasPattern(t, state.activePattern);
  state.tracks.push(t);
  renderTrack(t);
  // Buses live at the bottom, so a new instrument track lands above them
  // rather than after the sends it feeds (render.js).
  placeBusesLast();
  refreshCompSourceDropdowns();
  refreshOutputSelects();
  if (state.ready) {
    ensureFxRack(t);
    t.voice = buildVoiceForEngine(state.audioCtx, engineKey, t.params, t);
    if (t.voice.type === "midi") {
      t.voice.setChannel(t.midi.channel);
      const out = state.midi?.outputs.get(t.midi.outputId);
      if (out) t.voice.setOutput(out);
      requestMidiIfNeeded(); // MIDI access is lazy; this may be the first MIDI track
    }
    routeVoiceToRack(t);
    // A new bus has a fresh summing gain; anything already pointed at one has
    // to be re-connected to it (and this track needs its own send wired).
    refreshAllTrackOutputs();
  }
  return t;
}

/**
 * Copy a track (patterns, sound, fx chain and copies, generators, sample) onto
 * a new one placed after it. The copy goes through the session format and the
 * loader a song's track does (serializeTrack, loadTrackFromData), rather than a
 * field list of its own: that list is how a copy came to hold an fx config the
 * rack was not built on (edits to it never reached a save), and to miss the
 * wavetable, the granular texture, the eq, the compressor and the fx copies.
 * @param {Track} src @returns {Track}
 */
export function duplicateTrack(src) {
  const baseName = (src.name || "track").replace(/\s+copy(\s+\d+)?$/i, "").trim() || "track";
  const existing = new Set(state.tracks.map(x => x.name));
  let name = `${baseName} copy`;
  for (let i = 2; existing.has(name); i++) name = `${baseName} copy ${i}`;

  // The live sound is only written back to its store (baseSound, or a locked
  // pattern's own) on the way out of a pattern; flush so the copy has it.
  const slot = trackSlot(src);
  flushPatternSound(src, slot);
  const td = migrateTrackData({ ...serializeTrack(src), name });
  const dup = createTrack(trackShellFor(td));
  // A decoded sample is an immutable AudioBuffer: share it, so the copy plays
  // at once rather than after its own decode of the same payload.
  dup.uploadBuffer = src.uploadBuffer || null;
  loadTrackFromData(dup, td);
  // The copy sends where the original does (duplicating a track that feeds a
  // reverb bus and having it land dry on the master would be a surprise), and
  // keeps its sidechain: both are ids into this same session.
  dup.out = src.out || "master";
  dup.sends = (src.sends || []).map(s => ({ ...s }));
  dup.comp.source = src.comp?.source ?? "self";
  dup.vocSrc = src.vocSrc || "";
  dup.vocHide = !!src.vocHide;
  dup.weave = src.weave ? { ...src.weave } : null;
  if (dup.weave) refreshWeaveUI(dup);

  // On the pattern its source is on, which a launched clip may have put off
  // the scene (the loader put it on the scene); stopped if its source is.
  dup._clipOff = !!src._clipOff;
  if (slot !== state.activePattern) {
    aliasPattern(dup, slot);
    if (recallPatternSound(dup, slot)) refreshPatternSoundUI(dup);
    renderStepGrid(dup);
  }
  // Land the copy on the step its source is on: duplicating mid-play would
  // otherwise drop it in wherever createTrack seeded it, out of phase with the
  // original. speedAccum is the sub-step remainder at speeds other than 1x.
  dup.trackTick = src.trackTick ?? 0;
  dup.speedAccum = src.speedAccum ?? 0;

  // Move the duplicate right after the source in DOM + state order. It isn't
  // necessarily last: createTrack has already dropped it above any buses.
  const dupIdx = state.tracks.indexOf(dup);
  const srcIdx = state.tracks.indexOf(src);
  if (srcIdx >= 0 && dupIdx >= 0 && dupIdx !== srcIdx + 1) {
    state.tracks.splice(dupIdx, 1);
    state.tracks.splice(state.tracks.indexOf(src) + 1, 0, dup);
    src.el.parentNode.insertBefore(dup.el, src.el.nextSibling);
  }
  // A copy always lands in its source's own group, so this is a no-op — but
  // the splice above is the one place track order is written by hand.
  placeBusesLast();

  refreshCompSourceDropdowns();
  refreshOutputSelects();
  if (state.ready) {
    refreshAllTrackOutputs();
    applyBusMute(dup);
    applyCompressorConfig(dup);
    applySampleSpeed(dup);
  }
  refreshNoiseBeds();                    // a duplicated solo changes who is audible
  return dup;
}

// ---- copy / paste a track's pattern ------------------------------------------
//
// One clipboard for the page: the notes of one track's current pattern (every
// per-step array and its automation lanes, through clonePattern), pasted over
// whichever pattern another track (or the same one) is on. So "copy the bass
// from pattern 1, go to pattern 3, paste on the lead" is three clicks. The
// SOUND does not travel: a p-lock snapshot belongs to its track's engine, so
// the target pattern keeps its own lock and sound, and lanes the target's
// engine cannot play are left behind.

/** @type {{ pattern: import("./types.js").Pattern, name: string, patIdx: number, isDrumKit: boolean } | null} */
let trackClip = null;

export function hasTrackClip() { return !!trackClip; }

/** Copy the pattern `t` is on into the clipboard. */
export function copyTrackPattern(t) {
  const idx = t._patternIdx ?? state.activePattern;
  const src = t.patterns?.[idx];
  if (!src) return;
  trackClip = { pattern: clonePattern(src), name: t.name?.trim() || "track", patIdx: idx, isDrumKit: !!t.isDrumKit };
  refreshTrackPasteButtons();
  const notes = src.steps.reduce((n, v) => n + (v ? 1 : 0), 0);
  setStatus(`copied ${trackClip.name}, pattern ${idx + 1} (${notes} note${notes === 1 ? "" : "s"}). Paste it on any track, in any pattern`);
}

/**
 * Write a copy of `pattern` over slot `idx` of track `t`. The notes and lanes
 * travel; the sound (p-lock) stays the target slot's, and lanes `t`'s engine
 * cannot play are dropped. The one copy routine: the track head's paste and the
 * clip view's drag both come through here.
 * @param {Track} t @param {number} idx @param {import("./types.js").Pattern} pattern
 */
export function writePatternOnto(t, idx, pattern, fromSlot = null) {
  const old = t.patterns[idx];
  const p = clonePattern(pattern);
  p.soundLocked = !!old?.soundLocked;
  p.sound = old?.sound ?? null;
  for (const key of Object.keys(p.automation)) {
    if (!canAutomate(t, key)) delete p.automation[key];
  }
  t.patterns[idx] = p;
  // A clip from a column in another meter is fitted to this column's: the
  // nearest whole number of its bars (at the track's speed), padded with
  // rests or cut. A meter belongs to the pattern number, every track alike.
  const fit = fromSlot != null ? fitLength(t, p.steps.length, fromSlot, idx) : 0;
  if (fit && fit !== p.steps.length) { resizePattern(t, idx, fit); return; }
  if (trackSlot(t) === idx) {
    aliasPattern(t, idx);
    renderEuclidPanel(t);
    renderChancePanel(t);
    renderStepGrid(t);
    refreshAutIfOpen(t);
    refreshRollIfOpen(t);
    refreshParamIndicators(t);
  }
  renderPatternGrid();
}

/**
 * The best-fit length for `len` steps moving from slot `from`'s meter to slot
 * `to`'s, or 0 when the two meters' bars are the same length.
 * @param {Track} t @param {number} len @param {number} from @param {number} to
 */
export function fitLength(t, len, from, to) {
  const a = stepsPerBarForMeter(patternMeter(from)), b = stepsPerBarForMeter(patternMeter(to));
  if (a === b) return 0;
  const bar = Math.max(1, Math.round(b * (t.speed || 1)));
  return Math.max(1, Math.min(128, Math.max(1, Math.round(len / bar)) * bar));
}

/** Paste the clipboard over the pattern `t` is on. */
export function pasteTrackPattern(t) {
  if (!trackClip) { setStatus("nothing copied yet: press copy on a track first", true); return false; }
  const idx = t._patternIdx ?? state.activePattern;
  writePatternOnto(t, idx, trackClip.pattern, trackClip.patIdx);
  const kitNote = trackClip.isDrumKit !== !!t.isDrumKit
    ? (t.isDrumKit ? " (melodic notes on a drum kit)" : " (drum notes on a melodic track)") : "";
  setStatus(`pasted ${trackClip.name} pattern ${trackClip.patIdx + 1} → ${t.name?.trim() || "track"} pattern ${idx + 1}${kitNote}`);
  return true;
}

/** Enable every track's paste button once there is something to paste. */
export function refreshTrackPasteButtons() {
  for (const t of state.tracks) {
    const b = t.el?.querySelector(".sq-track__paste");
    if (!b) continue;
    b.disabled = !trackClip;
    b.title = trackClip
      ? `paste ${trackClip.name}'s pattern ${trackClip.patIdx + 1} over this track's current pattern (its sound stays)`
      : "paste a copied track pattern here (copy one first)";
  }
}

export function removeTrack(t) {
  if (t._trackMenuModal) t._trackMenuModal.close();
  if (t._euclidModal) t._euclidModal.close();
  if (t._chanceModal) t._chanceModal.close();
  if (t._weaveModal) t._weaveModal.close();
  disposeLFOs(t);
  if (t.voice) t.voice.dispose();
  if (t.fxRack) t.fxRack.dispose();
  if (t.compNode) t.compNode.dispose();
  t.el.remove();
  state.tracks = state.tracks.filter(x => x !== t);
  refreshCompSourceDropdowns();
  // Anything sending into the removed track goes back to the master. The
  // routing already falls back on its own, but the stored value has to follow
  // or a save would carry a send to a track that no longer exists.
  for (const x of state.tracks) {
    if (x.out && x.out !== "master" && !state.tracks.find(y => String(y.id) === String(x.out))) {
      x.out = "master";
    }
  }
  refreshOutputSelects();
  if (state.ready) refreshAllTrackOutputs();
  refreshNoiseBeds();                    // removing a soloed track un-solos the rest
  // Anything sidechained to the removed track resets to self — state, select
  // and compressor alike. That now lives in refreshCompSourceDropdowns (called
  // above), which rebuilds the options and so is the one place that knows a
  // source has stopped resolving.
}

export function resizePattern(t, patIdx, len) {
  len = Math.max(1, Math.min(128, len | 0));
  const p = t.patterns[patIdx];
  if (!p) return;
  const pad = (arr, fill) => new Array(len).fill(fill).map((_, i) => arr?.[i] ?? fill);
  p.steps       = pad(p.steps, 0);
  p.lengths     = pad(p.lengths, 0);
  p.notes       = pad(p.notes, null);
  p.velocities  = pad(p.velocities, 0.5);
  p.chords      = pad(p.chords, "");
  p.offsets     = pad(p.offsets, 0);
  p.arps        = pad(p.arps, false);
  p.arpRates    = pad(p.arpRates, 0.25);
  p.arpRanges   = pad(p.arpRanges, 1);
  p.arpDirs     = pad(p.arpDirs, "up");
  p.strums      = pad(p.strums, 0);
  p.complexities= pad(p.complexities, 0);
  p.ratchets    = pad(p.ratchets, 1);
  p.probs       = pad(p.probs, 1);
  p.conds       = pad(p.conds, "");
  p.words       = pad(p.words, "");
  p.sampleStarts    = pad(p.sampleStarts, 0);
  p.sampleEnds      = pad(p.sampleEnds, 1);
  p.sampleFadeIns   = pad(p.sampleFadeIns, 0);
  p.sampleFadeOuts  = pad(p.sampleFadeOuts, 0);
  p.sampleLoopModes = pad(p.sampleLoopModes, "off");
  p.extraNotes = pad(p.extraNotes, null);
  p.extraLengths = pad(p.extraLengths, null);
  // Resize automation lanes to match new pattern length.
  if (p.automation) {
    for (const key in p.automation) {
      const lane = p.automation[key];
      if (lane && Array.isArray(lane.values)) {
        lane.values = pad(lane.values, 0.5);
      }
    }
  }
  for (let i = 0; i < len; i++) {
    if (p.steps[i]) p.lengths[i] = Math.max(1, Math.min(p.lengths[i] || 1, len - i));
  }
  if ((t._patternIdx ?? state.activePattern) === patIdx) {
    aliasPattern(t, patIdx);
    t.length = len;
    t.accents = autoAccents(len, patternMeter(patIdx));
    if (t.el) t.el.querySelector(".sq-track__len").value = len;
    // The euclid counts and the chance window are bounded by the track length,
    // so their knobs have to be re-ranged before the grid is drawn from them.
    renderEuclidPanel(t);
    renderChancePanel(t);
    renderStepGrid(t);
    refreshAutIfOpen(t);
  }
  renderPatternGrid();
}

/**
 * Shift a pattern `by` steps, later when positive, wrapping round its own
 * length: every per-step array moves (notes, chords, arps, nudges, sample
 * regions...) and every automation lane with it, so the part is the same part,
 * starting somewhere else. A note that would now run past the end is cut there.
 * @param {Track} t @param {number} patIdx @param {number} by
 */
export function shiftPattern(t, patIdx, by) {
  const p = t.patterns?.[patIdx];
  const len = p?.steps?.length | 0;
  if (!p || len < 2) return;
  const k = ((Math.round(by) % len) + len) % len;
  if (!k) return;
  const rot = (arr) => arr.map((_, i) => arr[(i - k + len) % len]);
  for (const key of Object.keys(p)) {
    if (Array.isArray(p[key]) && p[key].length === len) p[key] = rot(p[key]);
  }
  for (const lane of Object.values(p.automation || {})) {
    if (lane && Array.isArray(lane.values) && lane.values.length === len) lane.values = rot(lane.values);
  }
  for (let i = 0; i < len; i++) {
    if (p.steps[i]) p.lengths[i] = Math.max(1, Math.min(p.lengths[i] || 1, len - i));
  }
  if (trackSlot(t) === patIdx) {
    aliasPattern(t, patIdx);
    renderStepGrid(t);
    refreshAutIfOpen(t);
    refreshRollIfOpen(t);
  }
  renderPatternGrid();
}

/**
 * shiftPattern on the pattern `t` is on, as its own undo step (quick presses
 * would otherwise settle into one), with a status line. The track head's
 * buttons and alt + , / . come here; vim's H / L are one vim edit each.
 * @param {Track} t @param {number} by steps, later when positive
 */
export function shiftPatternEdit(t, by) {
  if (!t || t.engineKey === "bus" || !by) return;
  const slot = trackSlot(t);
  const name = t.name?.trim() || "track";
  const n = Math.abs(by);
  flushHistory();
  shiftPattern(t, slot, by);
  markExternalEdit(`shift ${name} ${by < 0 ? "earlier" : "later"}`);
  setStatus(`${name}: pattern ${slot + 1} shifted ${n} step${n === 1 ? "" : "s"} ${by < 0 ? "earlier" : "later"}`);
}

/**
 * Move every note of the pattern `t` is on by `semis` semitones, the notes
 * stacked on a step with it, as its own undo step. All of it or none: a note
 * held at the end of the range would bend the part out of shape.
 * @param {Track} t @param {number} semis
 * @returns {number} the notes moved; 0 none to move; -1 no room
 */
export function transposePatternEdit(t, semis) {
  const slot = trackSlot(t), p = t?.patterns?.[slot];
  if (!p || t.engineKey === "bus" || !semis) return 0;
  const at = [];
  p.steps.forEach((on, i) => { if (on && p.notes[i] != null) at.push(i); });
  const all = at.flatMap(i => [p.notes[i], ...(p.extraNotes?.[i] || [])]);
  if (!all.length) return 0;
  if (Math.min(...all) + semis < 0 || Math.max(...all) + semis > 127) return -1;
  flushHistory();
  for (const i of at) {
    p.notes[i] += semis;
    if (p.extraNotes?.[i]) p.extraNotes[i] = p.extraNotes[i].map(n => n + semis);
  }
  const name = t.name?.trim() || "track";
  markExternalEdit(`transpose ${name}`);
  renderStepGrid(t);
  refreshRollIfOpen(t);
  renderPatternGrid();
  setStatus(`${name}: pattern ${slot + 1} ${semis > 0 ? "up" : "down"} ${Math.abs(semis)} semitone${Math.abs(semis) === 1 ? "" : "s"}`);
  return all.length;
}

// resizeTrack now resizes only the active pattern (per-pattern lengths).
export function resizeTrack(t, len) {
  resizePattern(t, t._patternIdx ?? state.activePattern, len);
}

// Shrink a pattern by slicing every per-step array down to `newLen`. Notes
// that started before newLen but extended past it get clamped. Mirror of
// extendPatternByDuplicate. Clamps to [1, 128].
export function truncatePattern(t, patIdx, newLen) {
  newLen = Math.max(1, Math.min(128, newLen | 0));
  const p = t.patterns[patIdx];
  if (!p) return;
  const oldLen = p.steps.length;
  if (newLen >= oldLen) return;
  const KEYS = [
    "steps","lengths","notes","velocities","chords","offsets",
    "arps","arpRates","arpRanges","arpDirs","strums","complexities","ratchets","probs","conds","words",
    "sampleStarts","sampleEnds","sampleFadeIns","sampleFadeOuts","sampleLoopModes",
    "extraNotes","extraLengths",
  ];
  for (const k of KEYS) if (Array.isArray(p[k])) p[k] = p[k].slice(0, newLen);
  if (p.automation) {
    for (const lane of Object.values(p.automation)) {
      if (lane && Array.isArray(lane.values)) lane.values = lane.values.slice(0, newLen);
    }
  }
  for (let i = 0; i < newLen; i++) {
    if (p.steps[i]) p.lengths[i] = Math.max(1, Math.min(p.lengths[i] || 1, newLen - i));
  }
  if ((t._patternIdx ?? state.activePattern) === patIdx) {
    aliasPattern(t, patIdx);
    t.length = newLen;
    t.accents = autoAccents(newLen, patternMeter(patIdx));
    if (t.el) t.el.querySelector(".sq-track__len").value = newLen;
    renderStepGrid(t);
    refreshAutIfOpen(t);
    refreshRollIfOpen(t);
  }
  renderPatternGrid();
}

// Extend a pattern's length while duplicating existing content into the new
// space. Two source modes:
//   "tile"    — `i % oldLen` wraps from index 0; right for x2 / x4 where the
//               whole pattern should repeat as a loop.
//   "lastBar" — the new region copies the LAST `barLen` steps of the old
//               pattern; right for +1 where the user wants another copy of
//               "what just played" rather than the start.
// Clamps to [1, 128].
export function extendPatternByDuplicate(t, patIdx, newLen, opts = {}) {
  const sourceMode = opts.sourceMode === "lastBar" ? "lastBar" : "tile";
  const barLen = Math.max(1, opts.barLen | 0 || stepsPerBarForMeter(patternMeter(patIdx)));
  newLen = Math.max(1, Math.min(128, newLen | 0));
  const p = t.patterns[patIdx];
  if (!p) return;
  const oldLen = p.steps.length;
  if (newLen <= oldLen) return;
  const FILL = {
    steps: 0, lengths: 0, notes: null, velocities: 0.5, chords: "",
    offsets: 0, arps: false, arpRates: 0.25, arpRanges: 1, arpDirs: "up", strums: 0,
    complexities: 0, ratchets: 1, probs: 1, conds: "", words: "",
    sampleStarts: 0, sampleEnds: 1, sampleFadeIns: 0, sampleFadeOuts: 0,
    sampleLoopModes: "off",
    extraNotes: null,
    extraLengths: null,
  };
  // For "lastBar" mode the source window starts `barLen` steps before the
  // boundary. Falls back to "tile" if there isn't a full bar to copy.
  const lastBarStart = Math.max(0, oldLen - Math.min(barLen, oldLen));
  const sourceLen    = Math.min(barLen, oldLen);
  const srcFor = (i) => {
    if (i < oldLen) return i;
    if (sourceMode === "lastBar" && sourceLen > 0) {
      return lastBarStart + ((i - oldLen) % sourceLen);
    }
    return i % oldLen;
  };
  for (const [key, fill] of Object.entries(FILL)) {
    const arr = p[key];
    if (!Array.isArray(arr)) continue;
    const next = new Array(newLen);
    for (let i = 0; i < newLen; i++) {
      next[i] = arr[srcFor(i)] ?? fill;
    }
    p[key] = next;
  }
  if (p.automation) {
    for (const lane of Object.values(p.automation)) {
      if (!lane || !Array.isArray(lane.values)) continue;
      const next = new Array(newLen);
      for (let i = 0; i < newLen; i++) {
        next[i] = lane.values[srcFor(i)] ?? 0.5;
      }
      lane.values = next;
    }
  }
  for (let i = 0; i < newLen; i++) {
    if (p.steps[i]) p.lengths[i] = Math.max(1, Math.min(p.lengths[i] || 1, newLen - i));
  }
  if ((t._patternIdx ?? state.activePattern) === patIdx) {
    aliasPattern(t, patIdx);
    t.length = newLen;
    t.accents = autoAccents(newLen, patternMeter(patIdx));
    if (t.el) t.el.querySelector(".sq-track__len").value = newLen;
    renderStepGrid(t);
    refreshAutIfOpen(t);
    refreshRollIfOpen(t);
  }
  renderPatternGrid();
}


export function resizeAllTracks() {
  const len = totalSteps();
  state.tracks.forEach(t => resizeTrack(t, len));
}

export function clearRange(t, from, to, keep) {
  for (let i = Math.max(0, from); i <= Math.min(t.steps.length - 1, to); i++) {
    if (!t.steps[i] || i === keep) continue;
    t.steps[i] = 0;
    t.lengths[i] = 0;
    t.notes[i] = null;
    t.velocities[i] = 0.5;
    t.chords[i] = "";
    if (t.extraNotes) t.extraNotes[i] = null;
    if (t.extraLengths) t.extraLengths[i] = null;
  }
}

export function maxLengthAt(t, anchor) {
  const total = t.steps.length;
  // A note can extend to the next active step, or to the end of the track —
  // including across bar rows (the step grid renders a cross-row held note as
  // per-row chunks). Only the track length (and the next note) bound it.
  let cap = total - anchor;
  for (let j = anchor + 1; j < total; j++) {
    if (t.steps[j]) { cap = Math.min(cap, j - anchor); break; }
  }
  return Math.max(1, cap);
}

export function anchorCovering(t, idx) {
  for (let i = idx; i >= 0; i--) {
    if (t.steps[i]) {
      const len = Math.max(1, t.lengths[i] || 1);
      if (i + len > idx) return i;
      return -1;
    }
  }
  return -1;
}

// What pitch should a fresh note take? Prefer the last note the user
// explicitly placed or moved on this track; fall back to the highest-index
// existing triggered note in the active pattern; finally an engine-appropriate
// root for empty patterns. Sampler tracks anchor to the slice root (sliceBase,
// set to the sample's natural octave on load) so the first note plays the sample
// naturally / triggers slice 0. Drum-kit tracks return C2.
export function lastUsedNote(t) {
  const isSampler = t.engineKey === "sampler";
  if (t.lastEditedNote != null && Number.isFinite(t.lastEditedNote)) return t.lastEditedNote;
  if (t.steps && t.notes) {
    for (let i = t.length - 1; i >= 0; i--) {
      if (t.steps[i] && t.notes[i] != null) return t.notes[i];
    }
  }
  if (isSampler) return t.sliceBase ?? (t.isDrumKit ? 36 : 60);
  if (t.isDrumKit) return 36;
  return 48 + (state.scale.root | 0);
}

/**
 * Stamp the keyboard's arp and strum settings onto a step that just received a
 * chord from the keyboard (record / capture / click-to-apply). `hasChord` gates
 * the arp because there's nothing to arpeggiate on a single note. Clears both
 * otherwise, so they don't ghost onto a step that's being rewritten without one.
 * The strum follows chord mode alone: a diatonic voicing with no chord type is
 * root + extras, and those strum too.
 */
export function applyKbdArpToStep(t, idx, hasChord) {
  if (Array.isArray(t.strums)) t.strums[idx] = state.kbdChordType ? (Number(state.kbdStrum) || 0) : 0;
  if (!Array.isArray(t.arps)) return;
  const on = !!(hasChord && state.kbdChordType && state.kbdArp);
  t.arps[idx] = on;
  if (!on) return;
  if (Array.isArray(t.arpRates))  t.arpRates[idx]  = Number(state.kbdArpRate) || 0.25;
  if (Array.isArray(t.arpRanges)) t.arpRanges[idx] = Math.max(1, Math.min(4, Number(state.kbdArpRange) || 1));
  if (Array.isArray(t.arpDirs))   t.arpDirs[idx]   = state.kbdArpDir || "up";
}

/**
 * Turn on the step at `anchor`. `noteHint` is the pitch the caller already knows
 * the step will take (the piano roll clicks a specific row), so chord mode can
 * build its chord on that root rather than guessing.
 */
export function startNote(t, anchor, noteHint = null) {
  clearRange(t, anchor, anchor, -1);
  // A note started under an earlier one ends that one here, which is what the
  // step grid draws. (The step grid used to do this by writing its drawn
  // length back on every render; the piano view lets notes overlap, so the
  // trim is the step editors' own now.)
  for (let j = anchor - 1; j >= 0; j--) {
    if (!t.steps[j]) continue;
    if (j + Math.max(1, t.lengths[j] || 1) > anchor) t.lengths[j] = anchor - j;
    break;
  }
  t.steps[anchor] = 1;
  t.lengths[anchor] = 1;
  if (t.notes[anchor] == null) {
    // If the keyboard is active and a note/chord was just played, paint that onto
    // the new step (root + chord type + inversion + polyphonic extras). Otherwise
    // drum-kit tracks pin to C2 and melodic tracks reuse the last placed pitch.
    const kbd = state.kbdNotesOn ? state.kbdLast : null;
    // Chord mode is a mode, not a memory of the last keypress: while it's on, a
    // plain step click gets the chord (and the keyboard's arp settings, via
    // applyKbdArpToStep below) built on whatever root the step would have taken.
    // Drum kits sit chord mode out entirely — chord mode is a global toggle and
    // a chord on a kit is just the same sample fired at three pitches, so the
    // step keeps its root and nothing else (also for a chord already sitting in
    // kbdLast from a keypress, and for the diatonic fallback's explicit tones).
    let sel = (state.kbdChordType && !t.isDrumKit)
      ? chordSelectionFor(noteHint ?? kbd?.root ?? lastUsedNote(t))
      : kbd;
    if (sel && t.isDrumKit && (sel.chord || state.kbdChordType)) {
      sel = { root: sel.root, chord: "", cpx: 0, extras: null };
    }
    if (sel) {
      t.notes[anchor] = sel.root;
      if (Array.isArray(t.chords)) t.chords[anchor] = sel.chord || "";
      if (Array.isArray(t.complexities)) t.complexities[anchor] = sel.cpx | 0;
      const extras = sel.extras && sel.extras.length ? sel.extras.slice() : null;
      if (Array.isArray(t.extraNotes)) t.extraNotes[anchor] = extras;
      if (Array.isArray(t.extraLengths)) t.extraLengths[anchor] = extras ? extras.map(() => 1) : null;
      applyKbdArpToStep(t, anchor, !!sel.chord);
      if (!t.isDrumKit) t.lastEditedNote = sel.root;
    } else {
      t.notes[anchor] = lastUsedNote(t);
      if (!t.isDrumKit) t.lastEditedNote = t.notes[anchor];
    }
  }
  applySampleDefaultsToStep(t, anchor);
}

// Bump every active step's pitch up by one note. Scale-aware: in scale mode
// it's a scale-degree; chromatic mode is +1 semitone. Drum kits also walk up
// (no semantic reason to skip; user can always undo by editing).
export function applyRollPitchUp(t) {
  const intervals = state.scale.active ? (SCALES[state.scale.mode] || null) : null;
  const root = state.scale.root;
  for (let i = 0; i < t.length; i++) {
    if (!t.steps[i] || t.notes[i] == null) continue;
    const p = t.notes[i];
    let next = p + 1;
    if (intervals) {
      const idx = midiToScaleIndex(p, root, intervals);
      if (idx != null) next = scaleIndexToMidi(idx + 1, root, intervals);
    }
    t.notes[i] = Math.max(0, Math.min(127, next));
    if (!t.isDrumKit) t.lastEditedNote = t.notes[i];
  }
}

// Shift every step's note on every pattern by `semis` semitones (±12 for
// octaves). Clamps to MIDI 24..95. Works for any track, including drum kits.
// Redraws the active pattern's grid.
export function shiftTrackOctave(t, semis) {
  let touched = 0;
  for (const p of t.patterns) {
    if (!p) continue;
    for (let i = 0; i < p.notes.length; i++) {
      const n = p.notes[i];
      if (n == null) continue;
      const next = Math.max(24, Math.min(95, n + semis));
      if (next !== n) { p.notes[i] = next; touched++; }
    }
  }
  renderStepGrid(t);
  if (touched) setStatus(`"${t.name}" shifted ${semis > 0 ? "+" : "−"}1 octave (${touched} note${touched === 1 ? "" : "s"})`);
}

// Seed a step's sample-settings (start/end/fades/loop) from the track default.
export function applySampleDefaultsToStep(t, idx) {
  const d = t.sampleDefaults;
  if (!d) return;
  if (!t.sampleStarts) t.sampleStarts = new Array(t.length).fill(0);
  if (!t.sampleEnds)   t.sampleEnds   = new Array(t.length).fill(1);
  if (!t.sampleFadeIns)  t.sampleFadeIns  = new Array(t.length).fill(0);
  if (!t.sampleFadeOuts) t.sampleFadeOuts = new Array(t.length).fill(0);
  if (!t.sampleLoopModes) t.sampleLoopModes = new Array(t.length).fill("off");
  t.sampleStarts[idx]   = d.start ?? 0;
  t.sampleEnds[idx]     = d.end ?? 1;
  t.sampleFadeIns[idx]  = d.fadeIn ?? 0;
  t.sampleFadeOuts[idx] = d.fadeOut ?? 0;
  t.sampleLoopModes[idx] = d.loopMode || "off";
}

// Overwrite every active step's sample settings across every pattern on the track.
export function applySampleSettingsToAllSteps(t, settings) {
  const { start, end, fadeIn, fadeOut, loopMode } = settings;
  for (const p of t.patterns) {
    if (!p) continue;
    const n = p.steps.length;
    if (!p.sampleStarts)    p.sampleStarts    = new Array(n).fill(0);
    if (!p.sampleEnds)      p.sampleEnds      = new Array(n).fill(1);
    if (!p.sampleFadeIns)   p.sampleFadeIns   = new Array(n).fill(0);
    if (!p.sampleFadeOuts)  p.sampleFadeOuts  = new Array(n).fill(0);
    if (!p.sampleLoopModes) p.sampleLoopModes = new Array(n).fill("off");
    for (let i = 0; i < n; i++) {
      if (!p.steps[i]) continue;
      p.sampleStarts[i]   = start;
      p.sampleEnds[i]     = end;
      p.sampleFadeIns[i]  = fadeIn;
      p.sampleFadeOuts[i] = fadeOut;
      p.sampleLoopModes[i] = loopMode;
    }
  }
}

export function extendNote(t, anchor, toIdx) {
  if (toIdx < anchor) toIdx = anchor;
  const desired = toIdx - anchor + 1;
  clearRange(t, anchor + 1, anchor + desired - 1, anchor);
  const cap = maxLengthAt(t, anchor);
  t.lengths[anchor] = Math.min(desired, cap);
}

export function removeNote(t, anchor) {
  t.steps[anchor] = 0;
  t.lengths[anchor] = 0;
  t.notes[anchor] = null;
  t.velocities[anchor] = 0.5;
  t.chords[anchor] = "";
  if (t.extraNotes) t.extraNotes[anchor] = null;
  if (t.extraLengths) t.extraLengths[anchor] = null;
  // A removed note takes its probability and condition with it, or the next
  // note written here would inherit a 30% nobody set on it.
  if (t.probs) t.probs[anchor] = 1;
  if (t.conds) t.conds[anchor] = "";
  if (t.words) t.words[anchor] = "";
}

// ---- rendering ---------------------------------------------------------

