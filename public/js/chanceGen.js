/**
 * The chance generator proper — the dice, the note-value ladder and the walk
 * that turns a set of odds into a part.
 *
 * No imports, deliberately, and for the two reasons `sessionFormat.js` has
 * none. The first is that `constants.js` needs the mod-key tables at the top of
 * the module graph, and every other engine module touches the DOM or Tone at
 * import time. The second is the better one: the generator is a pure function
 * from a settings object to a list of notes, so `node --test` can exercise it
 * outside a browser — which for the one part of this app whose output is
 * *random* is worth a great deal. A generator you cannot assert on is a
 * generator you cannot tell from a broken one.
 *
 * chance.js is the track-and-DOM half: live modulation, the panel, writing the
 * pattern. Everything here is arithmetic.
 *
 * See chance.js for what the machine this models does with each control.
 */

/**
 * @typedef {Object} ChanceConfig
 * @property {boolean} on     Live mode: the transport generates instead of reading steps.
 * @property {number} note    Index into CHANCE_NOTE_VALUES — the base note length.
 * @property {number} var     −1..1. Below zero brings in longer values, above it shorter; 0 is off.
 * @property {number} leg     0..1 probability a note ties to the one before instead of gating.
 * @property {number} rest    0..1 probability a note becomes a rest.
 * @property {number[]|null} pcs   Twelve 0..1 probabilities, C first. Null is the
 *   default: follow the session's scale while one is on (the caller passes it to
 *   `normalizeChance`), else `CHANCE_DEFAULT_PCS`. Any edit makes it explicit.
 * @property {number} lo      Lowest playable note, MIDI.
 * @property {number} hi      Highest playable note, MIDI.
 * @property {number} first   First step of the generated window.
 * @property {number} last    Last step of the generated window.
 * @property {boolean} trips  Let variation reach the triplet values.
 * @property {boolean} x32    Let variation reach 1/32 notes.
 * @property {number} rseed   The rhythm section's current throw.
 * @property {number} mseed   The melody section's current throw.
 * @property {number} rrep    How many passes of the window the rhythm throw is held
 *                            for before a new one: 0 holds it for good (the dice
 *                            decide), 1 is a fresh throw every pass.
 * @property {number} mrep    The same for the melody throw.
 */

/**
 * The note-value ladder, longest first — the machine's own eight, in the order
 * its edit-parameter table prints them.
 *
 * `span` is how many sixteenth steps the value occupies on the grid and `hits`
 * how many notes are played inside it, which is what makes the triplets and the
 * 1/32s expressible at all: seqbaby's transport runs on sixteenths, so a 1/8
 * triplet is not a step length but three notes evenly across a quarter — which
 * is exactly the step ratchet the transport already has. A 1/32 is one step
 * ratcheted twice, a 1/8T four steps ratcheted three times, a 1/4T eight.
 */
export const CHANCE_NOTE_VALUES = [
  { label: "1/1",  span: 16, hits: 1 },
  { label: "1/2",  span: 8,  hits: 1 },
  { label: "1/4",  span: 4,  hits: 1 },
  { label: "1/4T", span: 8,  hits: 3 },
  { label: "1/8",  span: 2,  hits: 1 },
  { label: "1/8T", span: 4,  hits: 3 },
  { label: "1/16", span: 1,  hits: 1 },
  { label: "1/32", span: 1,  hits: 2 },
];
/** Which ladder entries are triplets / 1/32s — the two families `trips` and
 *  `x32` switch in and out of variation's reach. */
const TRIPLET_IDX = new Set([3, 5]);
const X32_IDX = new Set([7]);

/** The lowest and highest note the range knobs reach, and the widest span
 *  between them — five octaves, as on the machine. */
export const CHANCE_NOTE_MIN = 24, CHANCE_NOTE_MAX = 96, CHANCE_SPAN_MAX = 60;

// A minor pentatonic on C, so the first throw is already music rather than a
// chromatic scramble — and so the panel never arrives in the all-zero state,
// which has nothing it can play. What a track plays when no scale is on and
// nobody has touched a fader.
export const CHANCE_DEFAULT_PCS = [1, 0, 0, 0.7, 0, 0.6, 0, 0.9, 0, 0, 0.5, 0];

/** @type {ChanceConfig} */
export const CHANCE_DEFAULTS = {
  on: false,
  note: 4, var: 0, leg: 0, rest: 0,
  // Null: the session's scale when one is on, else CHANCE_DEFAULT_PCS.
  pcs: null,
  lo: 48, hi: 72,
  // Null `last`: the whole track, whatever its length. A window is only fixed
  // once the last-step knob has been turned.
  first: 0, last: null,
  trips: false, x32: false,
  rseed: 1, mseed: 1,
  rrep: 0, mrep: 0,
};

/** The repeat counts a section's throw can be held for, as the panel offers
 *  them: hold (0), then a new throw every 1, 2, 4, 8 or 16 passes. A song can
 *  hold any count; the list is what the dropdown spells. */
export const CHANCE_REPEATS = [0, 1, 2, 4, 8, 16];
/** The longest hold a song may ask for. */
export const CHANCE_REPEAT_MAX = 64;

/**
 * The six modulatable controls, in every namespace they answer to:
 * `p-chn<key>` / `chance_<key>` / `chance.<key>`, as in hexop.js.
 *
 * Six and not eighteen: these are precisely the ones the hardware puts under
 * control voltage (CV IN 2 doubles the four rhythm knobs, CV IN 1 the two range
 * faders). The twelve semitone probabilities, the window and the dice are knobs
 * and buttons only — which is also what keeps one generator from adding a
 * seventh of the app's mod targets on its own.
 */
export const CHANCE_MOD_KEYS = ["note", "var", "leg", "rest", "lo", "hi"];
export const CHANCE_MOD_LABELS = {
  note: "chance note value", var: "chance variation", leg: "chance legato",
  rest: "chance rest", lo: "chance range low", hi: "chance range high",
};
/**
 * Each control's span. A constant table, unlike euclid's — none of these six is
 * bounded by the track's length, so nothing here is a function of a track.
 */
export const CHANCE_MOD_RANGE = {
  note: [0, CHANCE_NOTE_VALUES.length - 1], var: [-1, 1], leg: [0, 1], rest: [0, 1],
  lo: [CHANCE_NOTE_MIN, CHANCE_NOTE_MAX], hi: [CHANCE_NOTE_MIN, CHANCE_NOTE_MAX],
};
/** The ones that are counts rather than amounts, so a modulated value rounds. */
export const CHANCE_MOD_INT = new Set(["note", "lo", "hi"]);

const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
const clampNum = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(+v) ? +v : lo));

// ---- the dice ------------------------------------------------------------

/**
 * 0..1 for one decision. `seed` is the throw, `n` the step it is being made at
 * and `stream` which decision it is — so length, rest, tie and pitch are
 * independent sequences off one throw, and turning one knob cannot reshuffle
 * another's answers.
 *
 * Mixed in the same shape as the random square LFO's hash (lfo.js), for the same
 * reason: several code paths have to agree on the answer from the step index
 * alone, with nothing shared between them and nothing extra in the saved song.
 * @param {number} seed @param {number} n @param {number} stream @returns {number}
 */
export function roll(seed, n, stream) {
  let h = ((seed | 0) ^ Math.imul((n | 0) + 1, 0x9e3779b1) ^ Math.imul(stream | 0, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}
const S_LEN = 1, S_DIST = 2, S_REST = 3, S_TIE = 4, S_PITCH = 5;

/** A fresh throw. Never 0 — a zero seed is indistinguishable from an unset one. */
export function newThrow() {
  return ((Math.random() * 0xffffffff) >>> 0) || 1;
}

/** Which throw a section is on: the pass count divided by how many passes a
 *  throw is held for. 0 holds for good, so every pass is throw 0. Exported
 *  because the panel caches its plan on it: a plan only moves when this does. */
export function chanceThrowIndex(rep, pass) {
  const r = rep | 0;
  return r > 0 ? Math.floor(Math.max(0, pass | 0) / r) : 0;
}

/** How a section's throw moves on when it is not held for good: the throw's
 *  index mixed into the seed, so the pass count is the only state it needs. */
const passSeed = (seed, idx, salt) => ((seed | 0) ^ Math.imul((idx | 0) + 1, salt)) >>> 0;

/** A stored repeat count, with the flag it replaced (`rfree` / `mfree`: a new
 *  throw every pass) read as 1 when the count is absent. */
function repeatOf(rep, free) {
  if (rep != null && Number.isFinite(Number(rep))) return clampInt(Number(rep), 0, CHANCE_REPEAT_MAX);
  return free ? 1 : 0;
}

// ---- settings ------------------------------------------------------------

/**
 * A settings object copied deep enough to be independent — `pcs` is an array, so
 * a spread alone would share it between a track and its duplicate.
 * @param {ChanceConfig|null|undefined} c
 */
export function cloneChance(c) {
  if (!c) return null;
  const out = { ...c, pcs: Array.isArray(c.pcs) ? c.pcs.slice() : null };
  if (Array.isArray(c.rhist)) out.rhist = c.rhist.slice();
  if (Array.isArray(c.mhist)) out.mhist = c.mhist.slice();
  if (Array.isArray(c.rauto)) out.rauto = c.rauto.slice();
  if (Array.isArray(c.mauto)) out.mauto = c.mauto.slice();
  return out;
}

/** Where each section keeps its throw, its hold, its history (`hist`) and
 *  which of the history moved on by themselves (`auto`). */
export const CHANCE_SECTIONS = {
  rhythm: { seed: "rseed", rep: "rrep", hist: "rhist", auto: "rauto", salt: 0x27d4eb2d },
  melody: { seed: "mseed", rep: "mrep", hist: "mhist", auto: "mauto", salt: 0x165667b1 },
};

/**
 * The seed a section is sounding on a pass of the window: its own when held,
 * or the one its count of passes has moved on to. Held as the section's own
 * seed it plays the identical part, which is what lets a throw nobody rolled
 * be put in the history and gone back to.
 * @param {ChanceConfig} c @param {"rhythm"|"melody"} which @param {number} [pass]
 */
export function playingSeed(c, which, pass = 0) {
  const s = CHANCE_SECTIONS[which];
  return (c[s.rep] ? passSeed(c[s.seed], chanceThrowIndex(c[s.rep], pass), s.salt) | 0 : c[s.seed] | 0) || 1;
}

/** How many throws a section remembers, of each kind: this many rolled by hand
 *  and this many that moved on by themselves. Counted apart, so a section
 *  throwing every pass cannot push out what somebody rolled. */
export const CHANCE_HISTORY_MAX = 32;

// Seeds are int32, as normalizeChance reads them (`| 0`). newThrow makes a
// uint32, and a history holding the unsigned spelling of a seed the config
// holds signed never found it: every roll appended the current seed again,
// the 3/5 readout stayed blank and ‹ went nowhere (half of all throws are over
// 2^31). Histories saved that way are read back signed here.
const seedsOf = (hist) => (Array.isArray(hist) ? hist.filter((v) => Number.isInteger(v) && v !== 0).map((v) => v | 0) : []);

/**
 * A section's throw history after rolling `seed` while `cur` was playing: a
 * seed list, oldest first. `cur` goes in first if it is not there yet (the
 * part before the first roll is a throw too, so it can be gone back to). A
 * roll made after going back is added at the END, not over what came after:
 * nothing rolled is ever lost, only pushed out past CHANCE_HISTORY_MAX.
 * @param {number[]|undefined} hist @param {number} cur @param {number} seed
 * @returns {number[]}
 */
export function recordThrow(hist, cur, seed, autos) {
  const h = seedsOf(hist);
  cur |= 0; seed |= 0;
  if (cur && !h.includes(cur)) h.push(cur);
  if (seed && seed !== h[h.length - 1]) h.push(seed);
  return trimThrows(h, autos).hist;
}

/** A history cut to CHANCE_HISTORY_MAX of each kind, oldest out, and `autos`
 *  cut to the seeds still in it. */
function trimThrows(h, autos) {
  const auto = new Set(seedsOf(autos));
  let over = { a: 0, h: 0 };
  for (const s of h) over[auto.has(s) ? "a" : "h"]++;
  over = { a: over.a - CHANCE_HISTORY_MAX, h: over.h - CHANCE_HISTORY_MAX };
  const hist = h.filter((s) => over[auto.has(s) ? "a" : "h"]-- <= 0);
  return { hist, autos: [...auto].filter((s) => hist.includes(s)) };
}

/**
 * A history with a throw that moved on by itself put on the end, or null when
 * it is there already (the same passes come round again on every play).
 * @param {number[]|undefined} hist @param {number[]|undefined} autos @param {number} seed
 * @returns {{hist: number[], autos: number[]}|null}
 */
export function recordAutoThrow(hist, autos, seed) {
  const h = seedsOf(hist);
  seed |= 0;
  if (!seed || h.includes(seed)) return null;
  return trimThrows([...h, seed], [...seedsOf(autos), seed]);
}

/** A chance config without its histories: what the part is made from. The
 *  histories fill up as it plays, which is not an edit. */
export function chanceSansThrows(c) {
  if (!c) return null;
  const { rhist, mhist, rauto, mauto, ...rest } = c;
  return rest;
}

/**
 * `next` with the throws `mine` remembers kept in its histories: a settings
 * object arriving on a running track (an undo, a jam peer's roll) does not
 * take back what the track has played since. A throw either side rolled by
 * hand counts as rolled by hand. Writes onto `next` and returns it.
 */
export function keepThrows(next, mine) {
  if (!next || !mine) return next;
  for (const { hist, auto } of Object.values(CHANCE_SECTIONS)) {
    const a = seedsOf(mine[hist]), b = seedsOf(next[hist]);
    if (!a.length) continue;
    const aAuto = seedsOf(mine[auto]), bAuto = seedsOf(next[auto]);
    const byHand = (s) => (a.includes(s) && !aAuto.includes(s)) || (b.includes(s) && !bAuto.includes(s));
    const all = [...a, ...b.filter((s) => !a.includes(s))];
    const r = trimThrows(all, [...aAuto, ...bAuto].filter((s) => !byHand(s)));
    next[hist] = r.hist;
    if (r.autos.length) next[auto] = r.autos; else delete next[auto];
  }
  return next;
}

/**
 * Where `cur` sits in a history: `{ i, n }`, `i` -1 when it is not in it (a
 * seed set some other way, or no history yet).
 * @param {number[]|undefined} hist @param {number} cur
 */
export function throwPosition(hist, cur) {
  const h = seedsOf(hist);
  return { i: h.lastIndexOf(cur | 0), n: h.length };
}

/**
 * The seed one step back (`dir` -1) or forward (+1) from `cur`, or null at
 * either end. From a seed not in the history, back is its newest throw.
 * @param {number[]|undefined} hist @param {number} cur @param {number} dir
 * @returns {number|null}
 */
export function stepThrow(hist, cur, dir) {
  const h = seedsOf(hist);
  const i = h.lastIndexOf(cur | 0);
  if (i < 0) return dir < 0 && h.length ? h[h.length - 1] : null;
  const j = i + (dir < 0 ? -1 : 1);
  return j >= 0 && j < h.length ? h[j] : null;
}

/**
 * A stored settings object filled in and clamped — defaults for anything absent,
 * and the two one-sided bounds the machine has: the range cannot run backwards
 * or span more than five octaves, and the last step cannot precede the first.
 * The track's length is the only thing from outside, and it can shrink
 * underneath a window (the length buttons). A `last` that was never set is the
 * track's last step, so the default window is the whole track. `defaultPcs` is
 * what an unset `pcs` becomes (the session's scale, from the caller, which
 * knows it); without one it is the pentatonic.
 * @param {Partial<ChanceConfig>|null|undefined} src @param {number} len
 * @param {number[]} [defaultPcs]
 * @returns {ChanceConfig}
 */
export function normalizeChance(src, len, defaultPcs) {
  const n = Math.max(1, len | 0);
  const s = src || {};
  const first = clampInt(s.first ?? 0, 0, n - 1);
  const lo = clampInt(s.lo ?? CHANCE_DEFAULTS.lo, CHANCE_NOTE_MIN, CHANCE_NOTE_MAX);
  const basePcs = Array.isArray(defaultPcs) && defaultPcs.length === 12 ? defaultPcs : CHANCE_DEFAULT_PCS;
  return {
    on: !!s.on,
    note: clampInt(s.note ?? CHANCE_DEFAULTS.note, 0, CHANCE_NOTE_VALUES.length - 1),
    var: clampNum(s.var ?? 0, -1, 1),
    leg: clampNum(s.leg ?? 0, 0, 1),
    rest: clampNum(s.rest ?? 0, 0, 1),
    pcs: Array.from({ length: 12 }, (_, i) =>
      clampNum(Array.isArray(s.pcs) ? s.pcs[i] : basePcs[i], 0, 1)),
    lo,
    hi: clampInt(s.hi ?? CHANCE_DEFAULTS.hi, lo, Math.min(CHANCE_NOTE_MAX, lo + CHANCE_SPAN_MAX)),
    first,
    last: clampInt(s.last ?? n - 1, first, n - 1),
    trips: !!s.trips,
    x32: !!s.x32,
    rseed: (s.rseed | 0) || 1,
    mseed: (s.mseed | 0) || 1,
    rrep: repeatOf(s.rrep, s.rfree),
    mrep: repeatOf(s.mrep, s.mfree),
  };
}

/** The generated window's length in steps. @param {ChanceConfig} c */
export function chanceWindow(c) {
  return Math.max(1, (c.last | 0) - (c.first | 0) + 1);
}

/** A 0..1 modulation value in a control's own units. */
export function chanceFromUnit(key, u) {
  const [lo, hi] = CHANCE_MOD_RANGE[key] || [0, 1];
  const v = lo + Math.max(0, Math.min(1, u)) * (hi - lo);
  return CHANCE_MOD_INT.has(key) ? clampInt(v, lo, hi) : clampNum(v, lo, hi);
}

/** A control's value back to the 0..1 an LFO swings around. */
export function chanceToUnit(key, v) {
  const [lo, hi] = CHANCE_MOD_RANGE[key] || [0, 1];
  return hi > lo ? Math.max(0, Math.min(1, (Number(v) - lo) / (hi - lo))) : 0;
}

// ---- the draws -----------------------------------------------------------

/**
 * Which ladder entries variation is allowed to reach. The base NOTE VALUE is
 * always chosen from all eight — the machine is explicit that switching the
 * triplets off restricts variation and not the knob.
 * @param {ChanceConfig} c @returns {number[]} ladder indices, longest first
 */
function ladderFor(c) {
  const out = [];
  for (let i = 0; i < CHANCE_NOTE_VALUES.length; i++) {
    if (TRIPLET_IDX.has(i) && !c.trips) continue;
    if (X32_IDX.has(i) && !c.x32) continue;
    out.push(i);
  }
  return out;
}

/**
 * The note value for a note starting at window position `p`: the base one, or —
 * with probability |var| — one that many places longer (var below zero) or
 * shorter (above it) along the ladder.
 *
 * |var| does double duty, as it does under the knob: it is both how often
 * another value turns up and how far from the base it strays.
 * @param {ChanceConfig} c @param {number[]} lad @param {number} p @param {number} seed
 */
function drawValue(c, lad, p, seed) {
  const base = CHANCE_NOTE_VALUES[c.note];
  const amt = Math.abs(c.var);
  if (amt < 1e-3 || !lad.length) return base;
  if (roll(seed, p, S_LEN) >= amt) return base;
  // Where the base sits among the values variation may use. It need not be one
  // of them (a 1/8T base with triplets switched off), so take the nearest.
  let at = 0;
  for (let i = 1; i < lad.length; i++) {
    if (Math.abs(lad[i] - c.note) < Math.abs(lad[at] - c.note)) at = i;
  }
  // Longer values are earlier in the ladder, so variation turned left (var < 0)
  // walks towards the front.
  const reach = 1 + Math.floor(amt * 2.999);
  const dist = 1 + Math.floor(roll(seed, p, S_DIST) * reach);
  const to = Math.max(0, Math.min(lad.length - 1, at + (c.var < 0 ? -dist : dist)));
  return CHANCE_NOTE_VALUES[lad[to]];
}

/**
 * The notes the semitone probabilities and the range make available, and the
 * weight of each. One entry per playable MIDI note, weighted by its pitch
 * class's fader — so raising one fader adds that note in every octave of the
 * range at once, which is what makes twelve faders a scale rather than twelve
 * notes.
 *
 * A pitch class raised but out of range contributes nothing, exactly as the
 * manual says it should.
 * @param {ChanceConfig} c
 */
export function chanceCandidates(c) {
  const notes = [], weights = [];
  let total = 0;
  for (let n = c.lo; n <= c.hi; n++) {
    const w = c.pcs[((n % 12) + 12) % 12];
    if (w <= 0) continue;
    notes.push(n); weights.push(w); total += w;
  }
  return { notes, weights, total };
}

/**
 * Pick a note. A weighted draw over the candidates, so a fader at 50% against
 * one at 100% turns up half as often — and a single raised fader is certain
 * whatever height it sits at, exactly as the manual promises.
 *
 * With every fader down there is nothing to choose from. Rather than fall silent
 * (the rhythm is still there, and a silent generator reads as a broken one) the
 * range's low note plays, and the panel says why.
 */
function drawNote(cand, c, p, seed) {
  if (!cand.total) return c.lo;
  let r = roll(seed, p, S_PITCH) * cand.total;
  for (let i = 0; i < cand.notes.length; i++) {
    r -= cand.weights[i];
    if (r <= 0) return cand.notes[i];
  }
  return cand.notes[cand.notes.length - 1];
}

// ---- the walk ------------------------------------------------------------

/**
 * One throw, as one entry per step of the window: `{span, hits, vel, note}`
 * where a note starts, null everywhere else — both the rests and the steps a
 * note already sounding covers.
 *
 * This walk IS the generator, and it is what separates it from euclid's: the
 * rhythm is a chain of note values laid end to end from the window's first step
 * — draw a length, decide what happens over that length, advance — rather than a
 * yes/no per step. A rest empties a slot, a tie hands the slot to the note
 * before it, and anything else is a note of its own. That is why the part has
 * phrasing instead of holes.
 *
 * @param {ChanceConfig} c
 * @param {Object} [opts]
 * @param {number} [opts.spb]   Steps per beat, for where the accents fall.
 * @param {number} [opts.rpass] Which pass of the window, for a rhythm throw held for a count of passes.
 * @param {number} [opts.mpass] Which pass, for the melody throw.
 * @returns {({span: number, hits: number, vel: number, note: number}|null)[]}
 */
export function buildChancePlan(c, opts = {}) {
  const spb = Math.max(1, opts.spb || 4);
  const win = chanceWindow(c);
  const lad = ladderFor(c);
  const cand = chanceCandidates(c);
  // A repeat count moves the throw on every so many passes; held (0), the dice
  // decide it, which is the whole point of the dice.
  const rseed = playingSeed(c, "rhythm", opts.rpass);
  const mseed = playingSeed(c, "melody", opts.mpass);

  const plan = new Array(win).fill(null);
  let prev = -1;                       // window position of the last note placed
  let p = 0;
  while (p < win) {
    const val = drawValue(c, lad, p, rseed);
    // A value that would run off the end of the window is cut to what is left:
    // the window loops, so no note crosses its seam.
    const span = Math.max(1, Math.min(val.span, win - p));
    // A cut value loses its ratchet with its length. The triplets and the 1/32s
    // are a span AND a number of strikes inside it, so a 1/4T squeezed from
    // eight steps into six would play three notes across a dotted quarter —
    // which is not a triplet, it is a wrong note value wearing a triplet's name.
    // Cut, it is a plain note of whatever room was left.
    const hits = span === val.span ? val.hits : 1;
    if (roll(rseed, p, S_REST) < c.rest) {
      // A rest. Nothing sounds, and the note before it has already ended.
      prev = -1;
    } else if (prev >= 0 && roll(rseed, p, S_TIE) < c.leg) {
      // A tie: the pitch would change with no new gate, so the note before is
      // held across this slot instead. That is legato at one pitch — a tie — and
      // it is what legato at the far right means: a single held note.
      plan[prev].span += span;
    } else {
      plan[p] = {
        span,
        hits,
        note: drawNote(cand, c, p, mseed),
        // On the beat is louder, as everywhere else in the app that generates a
        // rhythm. The window can start anywhere, so beats are counted from the
        // track's step rather than the window's position.
        vel: ((c.first + p) % spb) === 0 ? 0.95 : 0.68,
      };
      prev = p;
    }
    p += span;
  }
  return plan;
}

// ---- throwing the dice ---------------------------------------------------

/**
 * What one section's dice actually decides, as a string two plans can be
 * compared by. The rhythm's is where the notes fall and how long they are held
 * (a rest and a tie both read as an empty slot, which is what they are on the
 * grid); the melody's is the pitches, and nothing else.
 * @param {({span: number, hits: number, vel: number, note: number}|null)[]} plan
 * @param {"rhythm"|"melody"} which
 */
export function chancePlanSignature(plan, which) {
  return plan.map((h) => (h ? (which === "melody" ? String(h.note) : `${h.span}:${h.hits}`) : "."))
    .join(",");
}

/**
 * Throw one section's dice: a fresh seed that actually changes the part, rather
 * than whatever number comes up first.
 *
 * A throw is only a seed, and a seed only matters where there is a decision left
 * to make with it — so a dice pressed against a part with nothing random in it
 * (variation, legato and rest all at zero is the panel's *default*) rolls a new
 * number and produces the identical rhythm, and one pressed with a single
 * semitone raised produces the identical note. Both read as a dead button.
 *
 * The generator is pure and cheap, so the honest fix is to look: draw until the
 * part differs, and when nothing could differ say which of the reasons it is
 * rather than pretending something happened. `why` is never a guess — it is only
 * read once `tries` throws have all come back the same.
 *
 * @param {ChanceConfig} c   The config the part is currently generated from.
 * @param {"rhythm"|"melody"} which
 * @param {Object} [opts]    The same build options the caller generates with.
 * @param {number} [tries]
 * @returns {{seed: number|null, why: string}} `seed` null when the dice is dead.
 */
export function throwChanceDice(c, which, opts = {}, tries = 48) {
  const key = which === "melody" ? "mseed" : "rseed";
  const sig = (cfg) => chancePlanSignature(buildChancePlan(cfg, opts), which);
  const before = sig(c);
  for (let i = 0; i < tries; i++) {
    const seed = newThrow() | 0;
    if (!seed || seed === (c[key] | 0)) continue;
    if (sig({ ...c, [key]: seed }) !== before) return { seed, why: "" };
  }
  return { seed: null, why: chanceDiceDead(c, which, opts) || "same" };
}

/**
 * Why a section's dice has nothing to throw, or "" when it has. The reasons a
 * settings object states outright — no decision is left in the rhythm, or the
 * melody has at most one note to choose from — so the panel can mark a dead
 * button without throwing anything, and `throwChanceDice` can name the cause
 * once its own throws have all come back the same.
 *
 * Deliberately conservative: "" means "worth throwing", not "guaranteed to
 * differ". A short window with few outcomes can still land on the part it is
 * already playing, and only the throwing loop can know that.
 * @param {ChanceConfig} c @param {"rhythm"|"melody"} which
 * @param {Object} [opts] The build options, for the one reason that needs a plan.
 * @returns {"" | "no-variance" | "no-pitch" | "one-pitch" | "no-notes"}
 */
export function chanceDiceDead(c, which, opts = {}) {
  if (which === "melody") {
    const cand = chanceCandidates(c);
    if (!cand.total) return "no-pitch";
    if (cand.notes.length === 1) return "one-pitch";
    // Nothing sounds, so there is no pitch to decide. Cheap: the plan is already
    // built for every other reason the panel repaints.
    if (!buildChancePlan(c, opts).some(Boolean)) return "no-notes";
    return "";
  }
  // Variation, legato and rest are the whole of the rhythm's randomness — with
  // all three at zero (which is the panel's DEFAULT state) the walk lays the
  // base note value end to end and the seed is never consulted.
  if (Math.abs(c.var) < 1e-3 && c.leg <= 0 && c.rest <= 0) return "no-variance";
  return "";
}
