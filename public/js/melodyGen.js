/**
 * What the dice rolls on a melodic track: a short phrase instead of a random
 * walk. No imports, so `node --test` can run it (test/melodyGen.test.js);
 * generate.js writes the result onto the track.
 *
 * A motif (a rhythm and a shape) is made once and comes back: repeated,
 * moved up or down the scale, or answered, then closed with a cadence.
 */

/** @typedef {{step: number, len: number, pitch: number, vel: number}} MelodyNote */

/** The lowest and highest note a roll may use. */
export const MELODY_LO = 36, MELODY_HI = 84;

/** How settled each semitone above the root sounds. Strong beats lean on it. */
const STABILITY = [1, 0.15, 0.45, 0.8, 0.8, 0.45, 0.12, 0.9, 0.3, 0.45, 0.45, 0.25];

/** How likely a move of this many semitones is: mostly steps, some thirds,
 *  few leaps, and the awkward sizes (tritone, sevenths) almost never. */
function moveWeight(semis) {
  const d = Math.abs(semis);
  if (d === 0) return 0.5;
  if (d <= 2) return 4;
  if (d <= 4) return 1.8;
  if (d <= 5) return 0.4;
  if (d === 7) return 0.25;
  if (d === 12) return 0.08;
  return 0.02;
}

function pickWeighted(items, weightOf, rng) {
  const w = items.map(weightOf);
  let r = rng() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) if ((r -= w[i]) < 0) return items[i];
  return items[items.length - 1];
}

/** Which motif each unit of the phrase plays. */
const FORMS = {
  2: ["AA", "AA", "AB"],
  3: ["AAB", "ABA"],
  4: ["AABA", "ABAB", "AAAB", "ABAC"],
};

/**
 * @param {Object} o
 * @param {number} o.len          steps to fill
 * @param {number} o.stepsPerBeat
 * @param {number} o.stepsPerBar
 * @param {number} o.density      0 (empty) .. 1 (every step)
 * @param {number} [o.length]     0 (all short) .. 1 (long and tied); 0.5 mixes them
 * @param {number[]} o.intervals  the scale, semitones above the root
 * @param {number} o.root         root pitch class
 * @param {number} o.near         a MIDI note whose register to stay in
 * @param {() => number} [o.rng]
 * @returns {{notes: MelodyNote[], tonic: number}} notes in order, none overlapping
 */
export function generateMelody({ len, stepsPerBeat, stepsPerBar, density, length = 0.5, intervals, root, near, rng = Math.random }) {
  const d = Math.max(0, Math.min(1, density));
  const long = Math.max(0, Math.min(1, length));

  // Home: the root nearest `near` with an octave of room above it.
  let tonic = null;
  for (let p = root; p <= MELODY_HI - 12; p += 12) {
    if (p >= MELODY_LO && (tonic == null || Math.abs(p - near) < Math.abs(tonic - near))) tonic = p;
  }
  if (!(d > 0) || len < 1) return { notes: [], tonic };

  // The playable notes: a fourth or so under home to an octave above it.
  const pool = [];
  for (let oct = -12; oct <= 12; oct += 12) {
    for (const iv of intervals) {
      const p = tonic + oct + iv;
      if (p >= Math.max(MELODY_LO, tonic - 5) && p <= tonic + 12) pool.push(p);
    }
  }
  const stability = (p) => STABILITY[Math.floor((((p - tonic) % 12) + 12) % 12)];

  // A motif is a bar, or half of one when a bar or less is all there is.
  const beatsPerBar = Math.max(1, Math.round(stepsPerBar / stepsPerBeat));
  const unit = len > stepsPerBar ? stepsPerBar : Math.max(1, Math.ceil(beatsPerBar / 2)) * stepsPerBeat;
  const units = Math.ceil(len / unit);

  const strengthAt = (s) => {
    if (s === 0) return 1;
    if (s % stepsPerBeat === 0) return 0.7;
    return s % 2 === 0 ? 0.45 : 0.15;
  };

  // Rhythm: how many notes comes from the density, where from the meter.
  const makeRhythm = () => {
    const want = unit * Math.pow(d, 1.1);
    let count = Math.floor(want + rng());
    if (d < 1 && want > 2) count += Math.floor(rng() * 3) - 1;
    count = Math.max(1, Math.min(unit, count));
    let free = Array.from({ length: unit }, (_, i) => i);
    const hits = [];
    // A held note: a beat to three beats kept clear after it, with the rest of
    // the notes moving around it. Likelier the emptier the roll and the
    // longer the notes are asked to be, which also makes it longer.
    let held = -1;
    if (rng() < 3 * long * (1 - d)) {
      const holds = [1, 1.5, 2, 3].map((b) => Math.round(b * stepsPerBeat)).filter((h) => h > 1 && h <= unit);
      const hold = holds[Math.floor(Math.pow(rng(), 0.5 / long) * holds.length)];
      if (hold) {
        const starts = free.filter((i) => i % Math.max(1, stepsPerBeat / 2) === 0 && i + hold <= unit);
        held = pickWeighted(starts, strengthAt, rng);
        hits.push(held);
        free = free.filter((i) => i < held || i >= held + hold);
        count = Math.min(free.length + 1, 1 + Math.round((count - 1) * (1 - hold / unit)));
      }
    }
    while (hits.length < count) {
      const s = pickWeighted(free, strengthAt, rng);
      free.splice(free.indexOf(s), 1);
      hits.push(s);
    }
    hits.sort((a, b) => a - b);
    return hits.map((step, i) => {
      const gap = (hits[i + 1] ?? unit) - step;
      const hold = step === held || rng() < 1.1 * long ? gap : Math.ceil(gap * long);
      return {
        step, len: Math.max(1, Math.min(hold, step === held ? stepsPerBar : Math.round(stepsPerBeat * 4 * long))),
        vel: 0.55 + 0.3 * strengthAt(step) + rng() * 0.12,
      };
    });
  };

  // Pitch: the next note from the last two, leaning towards `aim`.
  const nextPitch = (prev, before, strong, aim) => pickWeighted(pool, (p) => {
    const s = stability(p);
    let w = strong ? s : 0.35 + 0.65 * s;
    w *= Math.exp(-Math.abs(p - aim) / 6);
    if (prev == null) return w * (s >= 0.8 ? 1 : 0.05);
    w *= moveWeight(p - prev);
    const leap = before == null ? 0 : prev - before;
    // A leap is answered by a step back the other way; a note already
    // repeated once moves on.
    if (Math.abs(leap) >= 5 && (p - prev) * leap >= 0) w *= 0.1;
    if (leap === 0 && before != null && p === prev) w *= 0.15;
    return w;
  }, rng);

  const makeMotif = (rhythm, from = null) => {
    const base = tonic + rng() * 5;
    const rise = 3 + rng() * 5;
    const shape = Math.floor(rng() * 3); // an arch, a climb, a fall
    let prev = from, before = null;
    return rhythm.map((r) => {
      const x = r.step / unit;
      const y = shape === 0 ? Math.sin(Math.PI * x) : shape === 1 ? x : 1 - x;
      const pitch = nextPitch(prev, before, r.step % stepsPerBeat === 0, base + rise * y);
      before = prev;
      prev = pitch;
      return { ...r, pitch };
    });
  };

  // The same shape a step or two along the scale; as it was if that runs out
  // of notes. A chromatic scale has no steps to move by, so it only repeats.
  const sequence = (motif) => {
    if (intervals.length >= 12) return motif;
    const by = (rng() < 0.5 ? -1 : 1) * (rng() < 0.6 ? 1 : 2);
    const moved = motif.map((n) => ({ ...n, pitch: pool[pool.indexOf(n.pitch) + by] }));
    return moved.every((n) => n.pitch != null) ? moved : motif;
  };

  const last = (m) => m[m.length - 1].pitch;
  const A = makeMotif(makeRhythm());
  const motifs = {
    A,
    // The answer usually keeps the question's rhythm.
    B: makeMotif(rng() < 0.6 ? A.map(({ step, len: l, vel }) => ({ step, len: l, vel })) : makeRhythm(), last(A)),
  };
  motifs.C = makeMotif(makeRhythm(), last(motifs.B));

  /** @type {MelodyNote[]} */
  const notes = [];
  for (let start = 0; start < units; start += 4) {
    const size = Math.min(4, units - start);
    const form = size === 1 ? "A" : FORMS[size][Math.floor(rng() * FORMS[size].length)];
    for (let u = 0; u < size; u++) {
      let m = motifs[form[u]];
      if (u > 0 && form[u] === form[u - 1] && rng() < 0.5) m = sequence(m);
      for (const n of m) {
        const step = (start + u) * unit + n.step;
        if (step < len) notes.push({ ...n, step });
      }
    }
  }
  // The end of the pattern can cut the motif's notes off a short track.
  if (!notes.length) notes.push({ step: 0, len: 1, pitch: tonic, vel: 0.85 });

  // The cadence: home most of the time, else a settled note that leads back
  // round the loop. Approached by the nearest one, so it is never a leap.
  const end = notes[notes.length - 1];
  const prev = notes.length > 1 ? notes[notes.length - 2].pitch : tonic;
  const home = notes.length === 1 || rng() < 0.65;
  const ends = pool.filter((p) => (home ? stability(p) === 1 : stability(p) >= 0.8 && stability(p) < 1));
  if (ends.length) end.pitch = ends.reduce((a, b) => (Math.abs(b - prev) < Math.abs(a - prev) ? b : a));
  end.len = Math.max(end.len, rng() < long ? stepsPerBar : Math.round(stepsPerBeat * 2 * long));

  notes.forEach((n, i) => {
    // Past halfway, notes start to tie over into the next motif too.
    if (rng() < 2 * long - 1) n.len = stepsPerBar;
    n.len = Math.max(1, Math.min(n.len, (notes[i + 1]?.step ?? len) - n.step));
  });
  return { notes, tonic };
}
