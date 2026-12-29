import { setStatus } from "./dom.js";
import { generateMelody } from "./melodyGen.js";
import { patternMeter, stepsPerBarForMeter, stepsPerBeatForMeter } from "./meter.js";
import { setParam } from "./params.js";
import { trackControl } from "./paramTargets.js";
import { state } from "./state.js";
import { renderStepGrid } from "./stepGrid.js";
import { SCALES } from "./theory.js";
import { lastUsedNote, maxLengthAt } from "./track.js";


/** @typedef {import("./types.js").Track} Track */
export const RAND_KEYS = ["harm", "timb", "morph", "decay"];
export function randomizeTimbre(t) {
  for (const k of RAND_KEYS) {
    const v = Math.random();
    setParam(t, k, v);
    const input = trackControl(t, `.p-${k}`);
    if (input) input.value = String(v);
  }
}

// Pick a weighted drum hit length capped at cap (in sixteenth-note steps),
// skewed very short. `long` is the dice's length level: 0 is all single steps,
// 1 holds every hit to the longest.
function pickDrumLength(cap, long) {
  const r = Math.pow(Math.random(), Math.min(1, 2 - long * 2)) * Math.min(1, long * 2);
  const len = r < 0.82 ? 1 : r < 0.95 ? 2 : long > 0.75 ? 4 : 3;
  return Math.max(1, Math.min(len, cap | 0));
}

// Replace the active pattern with a random one. Drum-kit tracks get a random
// rhythm pinned to C2; melodic tracks get a phrase from melodyGen.js, in the
// register of lastUsedNote().
/**
 * Fill a track's active pattern with a scale-aware random melody.
 * @param {Track} t
 */
export function randomizeMelody(t) {
  const len = t.length;
  t.steps.fill(0);
  t.lengths.fill(0);
  t.notes.fill(null);
  t.velocities.fill(0.7);
  t.chords.fill("");
  t.offsets?.fill(0);
  // Stacked notes would otherwise sound on under the new line.
  t.extraNotes?.fill(null);
  t.extraLengths?.fill(null);
  t.strums?.fill(0);
  if (t.arps)         t.arps.fill(false);
  if (t.ratchets)     t.ratchets.fill(1);
  if (t.probs)        t.probs.fill(1);
  if (t.conds)        t.conds.fill("");
  if (t.words)        t.words.fill("");
  if (t.complexities) t.complexities.fill(0);

  const meter = patternMeter(t._patternIdx ?? state.activePattern);
  const spb = stepsPerBeatForMeter(meter);

  // How full the roll comes out: the level on the track's dice button (drag it
  // up/down). Downbeats stay weighted heavier, but proportionally, so a level of
  // 0 really is empty and 1 really is every step.
  const density = Math.max(0, Math.min(1, t.density ?? 0.5));
  // How long the notes come out: the same button, dragged left/right.
  const long = Math.max(0, Math.min(1, t.noteLength ?? 0.5));
  const onBeatP = Math.min(0.98, density * 1.5);

  if (t.isDrumKit) {
    // Rhythmic: downbeat-biased, all notes pinned to C2.
    let i = 0;
    while (i < len) {
      const onBeat = (i % spb) === 0;
      const p = onBeat ? onBeatP : density;
      if (Math.random() > p) { i++; continue; }
      const dur = pickDrumLength(maxLengthAt(t, i), long);
      t.steps[i] = 1;
      t.lengths[i] = dur;
      t.notes[i] = 36;
      t.velocities[i] = onBeat ? 0.75 + Math.random() * 0.25 : 0.5 + Math.random() * 0.35;
      i += dur;
    }
    renderStepGrid(t);
    setStatus(`"${t.name}" — random pattern`);
    return;
  }

  // Always in the selected scale (root + mode), even when the global
  // scale-quantize toggle is off: the dice is a deliberate musical act and
  // should follow the chosen key.
  const { notes, tonic } = generateMelody({
    len, density, length: long, stepsPerBeat: spb, stepsPerBar: stepsPerBarForMeter(meter),
    intervals: SCALES[state.scale.mode] || SCALES.minor,
    root: state.scale.root | 0,
    near: lastUsedNote(t),
  });
  for (const n of notes) {
    t.steps[n.step] = 1;
    t.lengths[n.step] = n.len;
    t.notes[n.step] = n.pitch;
    t.velocities[n.step] = n.vel;
  }

  // Home, not the last note, so roll after roll stays in the same register.
  t.lastEditedNote = tonic;
  renderStepGrid(t);
  setStatus(`"${t.name}" — random melody`);
}

// ---- track model --------------------------------------------------------

