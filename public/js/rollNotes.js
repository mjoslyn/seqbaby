/**
 * A pattern's notes as a free list, and back: what the piano view
 * (pianoView.js) edits. **No imports**, for chanceGen.js's reason: pure
 * functions over plain arrays, so `node --test` runs them
 * (`test/rollNotes.test.js`).
 *
 * The pattern stores notes per STEP: a step that is on is an anchor with a
 * root (`notes`, `lengths`, `velocities`, the chord and every other per-step
 * field) and stacked extras (`extraNotes` / `extraLengths`, never longer than
 * the root). A piano roll
 * wants a list of notes, each with a start, a length and a pitch, moved
 * about freely; `readNotes` flattens the steps into one and `writeNotes`
 * folds a list back into the steps, under the step model's rules:
 *
 * - Notes starting on one step share it: the root is the note carrying a
 *   chord if one does, else the longest (ties: the note that was the root
 *   before, then the lowest), and the rest become extras, clamped to its
 *   length.
 * - A step's per-step fields (chord, arp, ratchet, nudge, sample region ...)
 *   travel with its ROOT, from the step it was read from (`src`), so moving
 *   a note moves everything written on it. A note made fresh gets the
 *   pattern's blank values.
 * - The velocity is per step, so a stack takes its root's.
 * - Notes may overlap: a long note keeps its length under a later one (the
 *   transport plays each step's own length; the step grid draws it to the
 *   next note). Only the pattern's end cuts a note.
 */

/** Every per-step array a note's step carries (the pattern's own list). */
export const NOTE_STEP_KEYS = [
  "lengths", "notes", "velocities", "chords", "offsets",
  "arps", "arpRates", "arpRanges", "arpDirs", "strums", "complexities", "ratchets", "probs", "conds", "words",
  "sampleStarts", "sampleEnds", "sampleFadeIns", "sampleFadeOuts", "sampleLoopModes",
  "extraNotes", "extraLengths",
];

/** The value an empty step holds in each array (state.js's emptyPattern). */
export const BLANK_STEP = {
  steps: 0, lengths: 0, notes: null, velocities: 0.5, chords: "", offsets: 0,
  arps: false, arpRates: 0.25, arpRanges: 1, arpDirs: "up", strums: 0, complexities: 0, ratchets: 1, probs: 1, conds: "", words: "",
  sampleStarts: 0, sampleEnds: 1, sampleFadeIns: 0, sampleFadeOuts: 0, sampleLoopModes: "off",
  extraNotes: null, extraLengths: null,
};

const EPS = 1e-6;

/**
 * A note may carry `snap` (stepSnapshot of another pattern's step) instead of
 * a `src` in the pattern it is written to: that is a note moved between
 * patterns, bringing its step's fields along.
 * @typedef {{start: number, len: number, pitch: number, vel: number, off?: number,
 *   root: boolean, src: number|null, chord: string, cpx?: number}} RollNote
 * `off` is the step's nudge, a fraction of a step either side of the grid
 * (-0.5..0.5), shared by everything on the step. `chord` is a chord type the root plays (theoryData.js's CHORD_TYPES) and
 * `cpx` its inversion; both are the step's, so only a root carries them.
 */

/**
 * The notes a pattern plays, roots and extras alike, in step order.
 * @param {Record<string, any[]>} p  a pattern, or a track aliased to one
 * @param {number} [len]  steps to read (the pattern's own length by default)
 * @returns {RollNote[]}
 */
export function readNotes(p, len = p?.steps?.length ?? 0) {
  const out = [];
  if (!p?.steps) return out;
  const n = Math.min(len, p.steps.length);
  for (let i = 0; i < n; i++) {
    if (!p.steps[i] || p.notes?.[i] == null) continue;
    const rootLen = Math.max(1, Math.min(n - i, p.lengths?.[i] || 1));
    const vel = Number.isFinite(p.velocities?.[i]) ? p.velocities[i] : 0.5;
    const off = Number(p.offsets?.[i]) || 0;
    out.push({ start: i, len: rootLen, pitch: p.notes[i], vel, off, root: true, src: i, chord: p.chords?.[i] || "", cpx: p.complexities?.[i] || 0 });
    const extras = p.extraNotes?.[i];
    const eLens = p.extraLengths?.[i];
    if (!Array.isArray(extras)) continue;
    extras.forEach((m, e) => {
      if (m == null) return;
      const l = Math.max(1, Math.min(rootLen, (Array.isArray(eLens) ? eLens[e] : null) ?? rootLen));
      out.push({ start: i, len: l, pitch: m, vel, off, root: false, src: i, chord: "" });
    });
  }
  return out;
}

/**
 * Fold a list of notes back into the pattern's step arrays, IN PLACE (a
 * track's arrays are aliases of its pattern's, so they must be the same
 * arrays afterwards). Notes outside `[0, len)` are dropped or cut; two notes
 * of one pitch on one step are one note, the longer.
 * @param {Record<string, any[]>} p
 * @param {Array<Partial<RollNote> & {start: number, len: number, pitch: number}>} notes
 * @param {number} [len]
 * @returns {RollNote[]} the notes as written (readNotes of the result)
 */
export function writeNotes(p, notes, len = p.steps.length) {
  // What each source step carried, taken before anything is cleared. A note
  // from another pattern brings its own (`snap`, from stepSnapshot).
  const snaps = new Map();
  for (const nt of notes) {
    const s = nt.src;
    if (nt.snap || s == null || snaps.has(s) || s < 0 || s >= p.steps.length) continue;
    snaps.set(s, stepSnapshot(p, s));
  }
  const snapOf = (nt) => nt?.snap ?? (nt?.src != null ? snaps.get(nt.src) : undefined);
  for (let i = 0; i < len; i++) {
    for (const k of ["steps", ...NOTE_STEP_KEYS]) if (Array.isArray(p[k])) p[k][i] = BLANK_STEP[k];
  }

  // Group by start, one note per pitch per step (the longer one).
  /** @type {Map<number, Map<number, any>>} */
  const groups = new Map();
  for (const raw of notes) {
    const start = Math.round(raw.start);
    if (!(start >= 0 && start < len) || !Number.isFinite(raw.pitch)) continue;
    const nt = { ...raw, start, len: Math.max(1, Math.min(len - start, Math.round(raw.len) || 1)) };
    let g = groups.get(start);
    if (!g) groups.set(start, (g = new Map()));
    const key = Math.round(nt.pitch / EPS);
    const had = g.get(key);
    if (!had || nt.len > had.len || (nt.len === had.len && nt.root && !had.root)) g.set(key, nt);
  }
  const starts = [...groups.keys()].sort((a, b) => a - b);
  starts.forEach((start) => {
    const group = [...groups.get(start).values()];
    group.sort((a, b) =>
      (b.chord ? 1 : 0) - (a.chord ? 1 : 0) || b.len - a.len || (b.root ? 1 : 0) - (a.root ? 1 : 0) || a.pitch - b.pitch);
    const root = group[0];
    const rootLen = Math.max(1, root.len);
    const snap = snapOf(root) ?? group.map(snapOf).find(Boolean) ?? null;
    if (snap) for (const k of NOTE_STEP_KEYS) if (Array.isArray(p[k]) && snap[k] !== undefined) {
      p[k][start] = Array.isArray(snap[k]) ? snap[k].slice() : snap[k];
    }
    p.steps[start] = 1;
    p.notes[start] = root.pitch;
    p.lengths[start] = rootLen;
    if (Array.isArray(p.velocities)) {
      const v = Number(root.vel);
      p.velocities[start] = Number.isFinite(v) ? Math.max(0.05, Math.min(1, v)) : (snap?.velocities ?? 0.5);
    }
    if (Array.isArray(p.chords)) p.chords[start] = root.chord || "";
    if (Array.isArray(p.offsets) && root.off != null) p.offsets[start] = Math.max(-0.5, Math.min(0.5, Number(root.off) || 0));
    if (Array.isArray(p.complexities) && root.cpx != null) p.complexities[start] = root.chord ? root.cpx | 0 : 0;
    const extras = group.slice(1);
    if (Array.isArray(p.extraNotes)) p.extraNotes[start] = extras.length ? extras.map((e) => e.pitch) : null;
    if (Array.isArray(p.extraLengths)) p.extraLengths[start] = extras.length ? extras.map((e) => Math.min(rootLen, e.len)) : null;
  });
  return readNotes(p, len);
}

/**
 * Everything a step carries, by value, for a note moving to another pattern
 * (pass it on the note as `snap`, with `src` null).
 * @param {Record<string, any[]>} p @param {number} i
 */
export function stepSnapshot(p, i) {
  const snap = {};
  for (const k of NOTE_STEP_KEYS) {
    if (!Array.isArray(p?.[k])) continue;
    const v = p[k][i];
    snap[k] = Array.isArray(v) ? v.slice() : v;
  }
  return snap;
}

/**
 * The notes sounding at a step (for the keys to light under the playhead).
 * @param {RollNote[]} notes @param {number} step @returns {number[]} pitches
 */
export function pitchesAt(notes, step) {
  const out = [];
  for (const n of notes) if (step >= n.start && step < n.start + n.len) out.push(n.pitch);
  return out;
}

// ---- a gesture taken back (stepGrid.js) ------------------------------------

/** Every per-step array of the pattern on the track, copied. */
export function snapshotSteps(t) {
  const pattern = t.patterns[t._patternIdx];
  const arrays = {};
  for (const [k, v] of Object.entries(pattern)) if (Array.isArray(v)) arrays[k] = v.slice();
  return { pattern, arrays, lastEditedNote: t.lastEditedNote };
}

/** Write a snapshot back in place (the track's own fields alias these arrays).
 *  Left alone when the track has moved to another pattern or been resized. */
export function restoreSteps(t, snap) {
  const p = t.patterns[t._patternIdx];
  if (p !== snap.pattern || p.steps.length !== snap.arrays.steps.length) return false;
  for (const [k, was] of Object.entries(snap.arrays)) {
    if (Array.isArray(p[k])) p[k].splice(0, p[k].length, ...was);
  }
  t.lastEditedNote = snap.lastEditedNote;
  return true;
}

/** A note held this many seconds, in steps of a track at `speed`: the nearest whole step, one at least. */
export function stepsHeld(seconds, bpm, speed = 1) {
  const step = 60 / (bpm || 120) / 4 / (speed || 1);
  return Math.max(1, Math.round(Math.max(0, seconds) / step));
}
