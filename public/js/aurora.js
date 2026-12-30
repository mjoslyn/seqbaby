// ---- aurora: the pad synth ---------------------------------------------------
// Pads and swells, as one instrument. It takes one idea from each of four:
// the layered, breathing textures of Omnisphere, the morphing wavetables and
// per-voice movement of Pigments, the drifting voice cards and the saturating
// ladder of Diva, and the tuned resonators of Iridium.
//
//   LAYER A (wavetable, up to 7 detuned) ─┐
//   LAYER B (wavetable, 3, an interval) ──┴▶ LADDER L/R ─┐
//   SUB (sine, -1 oct) ──────────────────────────────────┼▶ VCA ─┐  x8 voices
//   AIR (noise through 3 tuned resonators, L/R) ─────────┘       │
//                                                                ▼
//                  Σ ─▶ ENSEMBLE (3 taps a side) ─▶ SPACE (8-line FDN) ─▶ L/R
//                                                     ▲      │
//                                                     └ +12 ◀┘ shimmer
//
// - **A swell knows how long its note is.** The sequencer hands every note its
//   length, so the four shapes are drawn against it: `hold` rises and stays,
//   `hairpin` peaks in the middle, `reverse` grows until the step ends and
//   stops, `breathe` goes round at the bloom time. An attack or a bloom longer
//   than its note is fitted to it, so a slow pad on a short step is a quick
//   swell and never silence. A key held live has no length: there the bloom
//   time stands in.
// - **The swell slider is one contour on three things**: the filter (up to four
//   octaves), the wave position, and in `breathe` the level.
// - **The wavetables are additive**: eighteen sources of five frames, every
//   harmonic at the same phase in every frame, so a crossfade between two
//   frames is exactly the spectrum between them and nothing cancels. Sixteen
//   band-limited copies of each, half an octave apart, so nothing aliases.
//   Built once per context, when the module loads. The bell's cycle and
//   the mallet's are ten periods of the note, which is where their in-between
//   partials fit.
// - **Motion is per voice**: three slow random curves each (wave, filter,
//   place and balance), so a held chord shimmers from the inside where one
//   LFO would move it as a block.
// - **The space is the engine's own**, so a preset is the whole sound: a
//   feedback delay network with moving lines, and an octave-up shifter in its
//   loop. Both are normalised by the loop's own gain, so a longer tail is
//   longer and not louder.
// - **Simplifications**: no samples, no user tables, one filter a voice, the
//   sources a fixed list. The LFOs are the track's matrix.
//
// The processor source is a string registered from a Blob URL, like every
// other worklet here. Keep backticks and `${` out of it.

const AURORA_PROCESSOR_SOURCE = `
const NV = 8;
const BLK = 16;
const QCAP = 1024;
const NA = 7;                 // layer A's oscillators
const NB = 3;                 // layer B's
const NO = NA + NB;
const TAU = 6.283185307179586;
const SOURCES = ["analog", "strings", "vocal", "glass", "sweep", "brass", "organ", "reed", "tine", "digital", "bell",
  "sync", "fm", "fold", "chip", "flute", "mallet", "throat"];
// How many periods of the note one cycle of a source's table holds.
const CYCLES = SOURCES.map((s) => s === "bell" || s === "mallet" ? 10 : 1);
const SHAPES = ["hold", "hairpin", "reverse", "breathe"];
const FILTERS = ["lp24", "lp12", "band"];
const INTERVALS = { unison: 0, fifth: 7, octave: 12, "two octaves": 24, under: -12 };

function tanhA(x) {
  if (x > 3) return 1;
  if (x < -3) return -1;
  const x2 = x * x;
  return x * (27 + x2) / (27 + 9 * x2);
}
// cos(pi t) for |t| <= 0.5, to 1e-8: Math.sin is a call out of compiled code,
// and an oscillator here would make one a sample.
function cosPi(t) {
  const y = t * t;
  return 1 + y * (-4.934802200544679 + y * (4.058712126416768 + y * (-1.3352627688545893
    + y * (0.2353306303588935 + y * (-0.02580689139001406 + y * 0.001929574309403923)))));
}
// 2^x for |x| <= 0.25, to 1e-9: an oscillator's detune around a pitch already
// raised. Math.pow for each one, every 16 samples, cost more than its samples.
function pow2n(x) {
  const y = x * 0.6931471805599453;
  return 1 + y * (1 + y * (0.5 + y * (0.16666666666666666 + y * (0.041666666666666664
    + y * (0.008333333333333333 + y * (0.001388888888888889 + y * 0.0001984126984126984))))));
}
// sin(2 pi p), p in 0..1.
function sin1(p) { return p < 0.5 ? cosPi(2 * p - 0.5) : -cosPi(2 * p - 1.5); }
// The output's knee: a wire to 0.75, a smooth bend to 1.
function knee(x) {
  const a = x < 0 ? -x : x;
  if (a <= 0.75) return x;
  const y = 0.75 + 0.25 * tanhA((a - 0.75) * 4);
  return x < 0 ? -y : y;
}
const smooth01 = (x) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);

// ---- the wavetables ---------------------------------------------------------
const TN = 2048, TM = TN - 1;
const NF = 5;                 // frames per source
const LEVELS = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128, 192, 256];
const bump = (h, c, w) => { const d = Math.log2(h / c) / w; return Math.exp(-d * d); };
const GLASS = [[1, 2], [1, 3, 6], [1, 4, 7, 10], [1, 5, 9, 14, 19], [1, 6, 11, 17, 23, 31]];
// oo, oh, ah, eh, ee, as harmonics of a note near C4.
const VOWELS = [[1.1, 3.1, 0.35], [1.8, 3.4, 0.5], [2.8, 4.6, 0.8], [2.1, 7, 0.7], [1.1, 8.8, 0.6]];
// The sources that are a short list of partials: harmonic -> level, by frame.
const LISTS = {
  // Drawbars: a stopped flute, the first three, gospel, a principal, full.
  6: [{ 1: 1, 2: 0.15 }, { 1: 1, 2: 0.8, 3: 0.6 }, { 1: 1, 2: 0.9, 3: 0.6, 4: 0.4, 8: 0.5 },
    { 1: 0.8, 2: 1, 4: 0.8, 6: 0.5, 8: 0.7 }, { 1: 1, 2: 1, 3: 0.8, 4: 0.9, 5: 0.5, 6: 0.7, 8: 0.8, 10: 0.4, 12: 0.5, 16: 0.6 }],
  // A struck tine: the note, and further up the chime of the strike.
  8: [{ 1: 1, 2: 0.06 }, { 1: 1, 2: 0.2, 7: 0.15 }, { 1: 1, 2: 0.3, 3: 0.1, 13: 0.12, 14: 0.25, 15: 0.12 },
    { 1: 0.9, 2: 0.35, 4: 0.2, 7: 0.35, 14: 0.35, 21: 0.15 },
    { 1: 0.7, 2: 0.3, 3: 0.3, 5: 0.3, 9: 0.35, 14: 0.4, 19: 0.3, 27: 0.2 }],
  // Tenths of the note: hum 0.5, prime 1, tierce 1.2, quint 1.5, nominal 2, and
  // the stretched ones over them.
  10: [{ 10: 1, 20: 0.25 }, { 5: 0.4, 10: 1, 12: 0.25, 20: 0.5 }, { 5: 0.5, 10: 1, 12: 0.4, 15: 0.3, 20: 0.8, 30: 0.35 },
    { 5: 0.4, 10: 0.9, 12: 0.4, 15: 0.35, 20: 1, 25: 0.3, 30: 0.5, 41: 0.4 },
    { 5: 0.3, 10: 0.7, 12: 0.35, 20: 0.9, 27: 0.4, 30: 0.5, 41: 0.55, 53: 0.45, 68: 0.35, 82: 0.25 }],
  // Ocarina, stopped pipe, flute, flute blown over to its octave, bamboo.
  15: [{ 1: 1, 2: 0.03 }, { 1: 1, 3: 0.3, 5: 0.08 }, { 1: 1, 2: 0.45, 3: 0.2, 4: 0.08 },
    { 1: 0.55, 2: 1, 3: 0.15, 4: 0.4, 6: 0.12 }, { 1: 0.9, 2: 0.6, 3: 0.7, 4: 0.3, 5: 0.4, 6: 0.15, 7: 0.2, 9: 0.1 }],
  // Struck bars, in tenths: marimba (1 4 10), vibraphone, xylophone (1 3 6),
  // and bars nobody has tuned (1 2.8 5.4 8.9 13.3), soft and hard.
  16: [{ 10: 1, 40: 0.1 }, { 10: 1, 40: 0.4, 100: 0.12 }, { 10: 1, 30: 0.55, 60: 0.35, 100: 0.12 },
    { 10: 1, 28: 0.5, 54: 0.25 }, { 10: 0.8, 28: 0.7, 54: 0.55, 89: 0.4, 133: 0.25 }],
};
const SYNC = [1.3, 1.9, 2.7, 3.6, 4.8];     // the slave's pitch over the note's
const FM = [0.3, 1, 2, 3.3, 5];             // modulation index
const FOLD = [0.9, 1.8, 2.9, 4.6, 6.2];     // gain into the folder
const THROAT = [6, 8, 9, 10, 12];           // the harmonic the mouth picks out
// The Bessel function J_n(x), from its integral.
function bessel(n, x) {
  let s = 0;
  for (let i = 0; i < 96; i++) { const t = Math.PI * (i + 0.5) / 96; s += Math.cos(n * t - x * Math.sin(t)); }
  return s / 96;
}
// Harmonic h's level in frame f (0..4) of a source.
function partial(src, f, h) {
  const odd = h & 1;
  if (src === 0) {            // triangle, soft saw, saw, square, narrow pulse
    if (f === 0) return odd ? 1 / (h * h) : 0;
    if (f === 1) return Math.pow(h, -1.6);
    if (f === 2) return 1 / h;
    if (f === 3) return odd ? 1 / h : 0;
    return Math.abs(Math.sin(Math.PI * h * 0.14)) / h * 1.6;
  }
  if (src === 1) {            // a bowed saw under a comb of notches that slides
    const c = Math.cos(h * (0.42 + 0.11 * f) + f * 1.3);
    return Math.pow(h, -1.25 + 0.08 * f) * (0.12 + 0.88 * c * c);
  }
  if (src === 2) {            // vowels
    const v = VOWELS[f];
    return bump(h, v[0], 0.55) + v[2] * bump(h, v[1], 0.28) + 0.12 / h + 0.25 * bump(h, 12, 0.3) * v[2] * 0.4;
  }
  if (src === 3) {            // a few partials, wider and wider apart
    const i = GLASS[f].indexOf(h);
    return i < 0 ? 0 : Math.pow(i + 1, -0.8);
  }
  if (LISTS[src]) return LISTS[src][f][h] || 0;
  if (src === 5) {            // brass: level to a corner, then steep; louder is brighter
    return Math.pow(h, -0.35) / (1 + Math.pow(h / [2, 3.5, 6, 10, 16][f], 4));
  }
  if (src === 7) {            // clarinet low, clarinet high, oboe, bassoon, free reeds
    if (f === 0) return Math.pow(h, -1.3) * (odd ? 1 : 0.05);
    if (f === 1) return Math.pow(h, -0.8) * (odd ? 1 : 0.25) / (1 + Math.pow(h / 11, 4));
    if (f === 2) return 0.35 / h + bump(h, 4, 0.55) + 0.3 * bump(h, 11, 0.35);
    if (f === 3) return 0.5 / h + bump(h, 2.4, 0.5) + 0.35 * bump(h, 7, 0.4);
    return Math.pow(h, -0.55) / (1 + Math.pow(h / 24, 4));
  }
  if (src === 9) {            // an early digital table: harmonics on and off by no rule
    if (h === 1) return 1;
    const x = Math.sin(h * 12.9898 + f * 78.233) * 43758.5453, r = x - Math.floor(x);
    return Math.pow(h, -0.9 + 0.1 * f) * (r < 0.5 ? 0.04 : r) / (1 + Math.pow(h / (12 + 9 * f), 4));
  }
  if (src === 11) {           // hard sync: a saw cut short by the note, its exact series
    const r = SYNC[f], w = Math.floor(r);
    let a = r - w, b = 0;
    for (let k = 1; k <= w; k++) { a += Math.cos(TAU * h * k / r); b += Math.sin(TAU * h * k / r); }
    return Math.hypot(a, b) / h;
  }
  if (src === 12) {           // fm, one to one: sin(x + I sin x)
    if (h > 24) return 0;
    return Math.abs(bessel(h - 1, FM[f]) - (odd ? 1 : -1) * bessel(h + 1, FM[f]));
  }
  if (src === 13) {           // a sine into a folder, a little off centre for the evens
    if (h > 24) return 0;
    return Math.abs(bessel(h, FOLD[f])) * (odd ? 1 : 0.5);
  }
  if (src === 14) {           // a stepped triangle, then pulses: 1/2, 1/4, 1/8, 1/16
    if (f === 0) { const m = h % 32; return odd ? (h < 16 ? 1 / (h * h) : m === 1 || m === 31 ? 1 / h : 0) : 0; }
    return Math.abs(Math.sin(Math.PI * h / Math.pow(2, f))) / h;
  }
  if (src === 17) {           // overtone singing: a buzz, and one harmonic whistling over it
    const c = THROAT[f];
    return 0.4 * Math.pow(h, -0.9) / (1 + Math.pow(h / 16, 4)) + (h === c ? 0.6 : 0) + (Math.abs(h - c) === 1 ? 0.08 : 0);
  }
  const c = Math.pow(2, 0.5 + f * 1.1);   // a resonance climbing the series
  return Math.pow(h, -1.5) + 0.7 * bump(h, c, 0.3);
}
function buildTables() {
  const sine = new Float32Array(TN);
  for (let i = 0; i < TN; i++) sine[i] = Math.sin(TAU * i / TN);
  const all = [];
  // All sines, so the second half of a table is the first, turned over.
  const half = TN / 2, acc = new Float64Array(half), amp = new Float64Array(257);
  for (let s = 0; s < SOURCES.length; s++) for (let f = 0; f < NF; f++) {
    let e = 0;
    for (let h = 1; h <= 256; h++) { const a = amp[h] = partial(s, f, h); e += a * a; }
    const norm = 0.32 / Math.sqrt(e / 2);
    acc.fill(0);
    const levels = [];
    let h = 1;
    for (const top of LEVELS) {
      let more = false;
      for (; h <= top; h++) {
        const a = amp[h] * norm;
        if (a < 1e-6) continue;
        more = true;
        for (let i = 0, p = 0; i < half; i++, p = (p + h) & TM) acc[i] += a * sine[p];
      }
      // Nothing new in this half octave: the table under it is this one.
      if (!more && levels.length) { levels.push(levels[levels.length - 1]); continue; }
      const t = new Float32Array(TN + 1);
      for (let i = 1; i < half; i++) { t[i] = acc[i]; t[TN - i] = -acc[i]; }
      levels.push(t);
    }
    all.push(levels);
  }
  return all;
}
const TABLES = buildTables();

// ---- the event queue ------------------------------------------------------
// The same allocation-free queue as oracle.js / ladder.js, with the note's
// length carried on it: the swell shapes are drawn against it.
class EventQueue {
  constructor() {
    this.at    = new Float64Array(QCAP);
    this.id    = new Float64Array(QCAP);
    this.note  = new Float64Array(QCAP);
    this.freq  = new Float64Array(QCAP);
    this.vel   = new Float64Array(QCAP);
    this.glide = new Float64Array(QCAP);
    this.dur   = new Float64Array(QCAP);
    this.off   = new Uint8Array(QCAP);
    this.head = 0;
    this.len = 0;
    this.ev = { at: 0, off: false, id: 0, note: 0, freq: 0, vel: 0, glide: 0, dur: 0 };
  }
  _move(d, s) {
    this.at[d] = this.at[s]; this.id[d] = this.id[s]; this.note[d] = this.note[s];
    this.freq[d] = this.freq[s]; this.vel[d] = this.vel[s]; this.glide[d] = this.glide[s];
    this.dur[d] = this.dur[s]; this.off[d] = this.off[s];
  }
  _compact() {
    const h = this.head, e = h + this.len;
    if (h === 0) return;
    this.at.copyWithin(0, h, e); this.id.copyWithin(0, h, e);
    this.note.copyWithin(0, h, e); this.freq.copyWithin(0, h, e);
    this.vel.copyWithin(0, h, e); this.glide.copyWithin(0, h, e);
    this.dur.copyWithin(0, h, e);
    this.off.copyWithin(0, h, e);
    this.head = 0;
  }
  push(at, off, id, note, freq, vel, glide, dur) {
    if (this.len >= QCAP) this.dropOldest();
    if (this.head + this.len >= QCAP) this._compact();
    let j = this.head + this.len - 1;
    while (j >= this.head && this.at[j] > at) { this._move(j + 1, j); j--; }
    const i = j + 1;
    this.at[i] = at; this.off[i] = off ? 1 : 0; this.id[i] = id;
    this.note[i] = note; this.freq[i] = freq; this.vel[i] = vel; this.glide[i] = glide;
    this.dur[i] = dur || 0;
    this.len++;
  }
  headAt() { return this.at[this.head]; }
  shift() {
    const i = this.head, e = this.ev;
    e.at = this.at[i]; e.off = this.off[i] === 1; e.id = this.id[i];
    e.note = this.note[i]; e.freq = this.freq[i]; e.vel = this.vel[i]; e.glide = this.glide[i];
    e.dur = this.dur[i];
    this.head++; this.len--;
    if (this.len === 0) this.head = 0;
    return e;
  }
  keepOffsBefore(limit) {
    const h = this.head, end = h + this.len;
    let w = h;
    for (let r = h; r < end; r++) {
      if (this.off[r] === 1 && this.at[r] < limit) { if (w !== r) this._move(w, r); w++; }
    }
    this.len = w - h;
    if (this.len === 0) this.head = 0;
  }
  dropOldest() {
    if (this.len === 0) return;
    this.head++; this.len--;
    if (this.len === 0) this.head = 0;
  }
}

const PARAMS = [
  // The four track sliders: wave / bright / swell / release.
  ["wave", 0.5], ["bright", 0.5], ["swell", 0.5], ["rel", 0.4],
  // The mixer: layer A, layer B, the sub, the air.
  ["osc1", 0.55], ["osc2", 0.45], ["osc3", 0.35], ["osc4", 0.4],
  // The panel.
  ["swarm", 0.45], ["drift", 0.35], ["width", 0.75], ["res", 0.15], ["airq", 0.45],
  ["atk", 0.55], ["sus", 0.85], ["bloom", 0.5], ["motion", 0.4], ["rate", 0.35],
  ["ens", 0.4], ["space", 0.4], ["tail", 0.5], ["shim", 0],
];
const PI = {};
PARAMS.forEach((p, i) => { PI[p[0]] = i; });

// Where each oscillator sits in the detune and across the field, -1..1. Not
// quite symmetrical: matched pairs beat in step.
const DET = [0, 0.33, -0.37, 0.66, -0.71, 1, -0.96, 0, 0.62, -0.58];
const PAN = [0, 0.5, -0.5, -0.8, 0.8, 1, -1, 0, -0.9, 0.9];

class Voice {
  constructor(i) {
    this.ph = new Float64Array(NO);
    this.inc = new Float64Array(NO);
    this.gL = new Float64Array(NO); this.gR = new Float64Array(NO);
    this.tA = new Array(NO); this.tB = new Array(NO);
    // The voice card: a fixed offset per oscillator and a walk on top.
    this.cal = new Float64Array(NO);
    this.walk = new Float64Array(NO); this.walkT = new Float64Array(NO);
    for (let k = 0; k < NO; k++) this.cal[k] = Math.random() * 2 - 1;
    this.place = ((i * 5) % NV) / (NV - 1) * 2 - 1;   // where the card sits
    this.subPh = 0;
    // Three slow random curves: the wave, the filter, the place and balance.
    this.mP = new Float64Array(3); this.mA = new Float64Array(3); this.mB = new Float64Array(3);
    for (let k = 0; k < 3; k++) { this.mP[k] = Math.random(); this.mA[k] = Math.random() * 2 - 1; this.mB[k] = Math.random() * 2 - 1; }
    this.z = new Float64Array(8);         // the two ladders
    this.a1 = new Float64Array(6); this.a2 = new Float64Array(6);   // the air
    this.G = -1;
    this.srcA = 0; this.srcB = 0; this.bint = 12; this.shape = 0; this.filt = 0;
    this.stage = 0;                       // 0 idle, 1 sounding, 2 released
    this.env = 0; this.resid = 0; this.rel0 = 0; this.relG = 1; this.cont = 0; this.cont0 = 0;
    this.age = 0; this.len = 1; this.live = false;
    this.logF = 8; this.logT = 8; this.glideC = 1;
    this.id = 0; this.vel = 1;
  }
}

class AuroraProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return PARAMS.map((p) => ({ name: p[0], defaultValue: p[1], minValue: 0, maxValue: 1, automationRate: "k-rate" }));
  }

  constructor() {
    super();
    const sr = this.sr = sampleRate;
    this.alive = true;
    this.queue = new EventQueue();
    this.voices = [];
    for (let i = 0; i < NV; i++) this.voices.push(new Voice(i));
    this.glideSec = 0;
    this.sel = { srca: 0, srcb: 3, bint: 12, shape: 0, filt: 0 };
    this.p = new Float64Array(PARAMS.length);
    this.primed = false;
    this.bL = new Float64Array(BLK); this.bR = new Float64Array(BLK);
    this.vL = new Float64Array(BLK); this.vR = new Float64Array(BLK);
    this.nL = new Float64Array(BLK); this.nR = new Float64Array(BLK);
    this.wl = new Float64Array(BLK); this.wr = new Float64Array(BLK);
    this.sR = new Float64Array(8 * BLK);

    // The ensemble: a line a side, three taps on each a third of a turn apart
    // under a slow sweep and a fast one, the string machines' arrangement.
    this.eLen = 2048;
    while (this.eLen < sr * 0.03) this.eLen *= 2;
    this.eL = new Float64Array(this.eLen); this.eR = new Float64Array(this.eLen);
    this.eW = 0; this.ePh = 0; this.eFast = 0;
    this.eD = new Float64Array(6).fill(0.007 * sr);

    // The space: eight lines, about 40 to 90ms.
    const base = [1931, 2153, 2417, 2689, 3001, 3331, 3719, 4133];
    this.sN = base.map((n) => n * sr / 48000);
    this.sMask = 8191;
    while (this.sMask < this.sN[7] + 64) this.sMask = this.sMask * 2 + 1;
    this.sBuf = base.map(() => new Float64Array(this.sMask + 1));
    this.sW = 0;
    this.sLp = new Float64Array(8); this.sG = new Float64Array(8);
    this.sD = Float64Array.from(this.sN); this.sPh = 0;
    this.sHL = 0; this.sHR = 0;
    // Two allpasses a side ahead of it, so an attack is never a slap.
    this.apN = [347, 797, 419, 911].map((n) => Math.round(n * sr / 48000));
    this.ap = this.apN.map((n) => new Float64Array(n));
    this.apI = [0, 0, 0, 0];
    this.sOn = false;
    // The shimmer: the space's own output read back at twice the speed by two
    // heads half a window apart.
    this.hLen = 8192;
    while (this.hLen < sr * 0.17) this.hLen *= 2;
    this.hBuf = new Float64Array(this.hLen);
    this.hW = 0; this.hPh = 0; this.hWin = Math.round(0.08 * sr);
    this.hLp = 0; this.hHp = 0;

    this.quiet = 0; this.asleep = true;
    this.allOff = undefined;
    this.port.onmessage = (e) => this.onMessage(e.data);
  }

  onMessage(m) {
    if (!m) return;
    if (m.type === "note") {
      if (this.queue.len > 256) this.queue.dropOldest();
      const at = Math.max(0, Math.round(m.when * this.sr));
      const n = Math.max(1, Math.round(m.dur * this.sr));
      this.queue.push(at, false, m.id, m.note, m.freq, m.vel, m.glide, n);
      this.queue.push(at + n, true, m.id, 0, 0, 0, 0, 0);
    } else if (m.type === "off") {
      const at = Math.max(0, Math.round(m.when * this.sr));
      this.queue.keepOffsBefore(at);
      this.allOff = at;
    } else if (m.type === "set") {
      if (m.glide !== undefined) this.glideSec = Math.max(0, +m.glide || 0);
      const s = this.sel;
      if (SOURCES.includes(m.srca)) s.srca = SOURCES.indexOf(m.srca);
      if (SOURCES.includes(m.srcb)) s.srcb = SOURCES.indexOf(m.srcb);
      if (INTERVALS[m.bint] !== undefined) s.bint = INTERVALS[m.bint];
      if (SHAPES.includes(m.shape)) s.shape = SHAPES.indexOf(m.shape);
      if (FILTERS.includes(m.filt)) s.filt = FILTERS.indexOf(m.filt);
    } else if (m.type === "dispose") {
      this.alive = false;
    }
  }

  noteOn(ev) {
    const glide = ev.glide > 0 ? ev.glide : this.glideSec;
    let pick = -1;
    for (let i = 0; i < NV; i++) if (this.voices[i].stage === 0) { pick = i; break; }
    if (pick < 0) {
      let best = Infinity;
      for (let i = 0; i < NV; i++) {
        const v = this.voices[i];
        // A voice let go first, then the quietest.
        const score = (v.stage === 1 ? 10 : 0) + v.env;
        if (score < best) { best = score; pick = i; }
      }
    }
    const v = this.voices[pick];
    const was = v.stage !== 0;
    v.logT = Math.log2(ev.freq);
    if (!was || glide <= 0) { v.logF = v.logT; v.glideC = 1; }
    else v.glideC = 1 - Math.exp(-3 / Math.max(1, glide * this.sr / BLK));
    if (!was) {
      for (let k = 0; k < NO; k++) v.ph[k] = Math.random();
      v.subPh = 0;
      v.z.fill(0); v.a1.fill(0); v.a2.fill(0);
      v.G = -1; v.env = 0; v.cont = 0;
    }
    // Read once a note: a source swapped under a sounding note would click.
    const s = this.sel;
    v.srcA = s.srca; v.srcB = s.srcb; v.bint = s.bint; v.shape = s.shape; v.filt = s.filt;
    v.resid = v.env; v.cont0 = v.cont;    // a stolen voice falls from where it was
    v.id = ev.id; v.vel = ev.vel; v.age = 0;
    v.len = Math.max(BLK, ev.dur);
    v.live = ev.dur > 25 * this.sr;       // a key held live: no length to fit
    v.relG = 1;
    v.stage = 1;
  }

  noteOff(id) {
    for (const v of this.voices) if (v.stage === 1 && v.id === id) this.letGo(v);
  }
  letGo(v) { v.stage = 2; v.rel0 = v.env; v.relG = 1; }
  releaseAll() { for (const v of this.voices) if (v.stage === 1) this.letGo(v); }

  /** Move a voice's two contours one block on: v.env (the level) and v.cont. */
  contours(v, blk, tAtk, tBloom, sus, swell, tRel) {
    if (v.stage === 2) {
      // A reverse swell stops dead: what rings after it is the space.
      const t = v.shape === 2 ? Math.min(tRel, 0.03 * this.sr) : tRel;
      v.relG *= Math.exp(-5 * blk / t);
      v.env = v.rel0 * v.relG;
      v.cont *= Math.exp(-2.5 * blk / t);
      if (v.env < 2e-5) { v.env = 0; v.stage = 0; }
      return;
    }
    v.age += blk;
    const a = v.age, len = v.live ? tBloom : v.len;
    const atk = v.live ? tAtk : Math.min(tAtk, len * 0.8);
    let e, c;
    if (v.shape === 1) {
      const span = v.live ? 2 * tBloom : len;
      const s = Math.sin(Math.PI * Math.min(1, a / span));
      e = c = s * s;
    } else if (v.shape === 2) {
      const x = Math.min(1, a / len);
      e = (Math.exp(3 * x) - 1) / 19.085536923187668;
      c = x * x;
    } else if (v.shape === 3) {
      c = 0.5 - 0.5 * Math.cos(Math.PI * a / tBloom);
      e = smooth01(a / atk) * (1 - 0.85 * swell * (1 - c));
    } else {
      const bl = v.live ? tBloom : Math.min(tBloom, len);
      c = smooth01(a / bl);
      e = smooth01(a / atk);
      if (a > atk) e = sus + (1 - sus) * Math.exp(-(a - atk) / (0.5 * tBloom + 0.1 * this.sr));
    }
    // What a stolen voice was still sounding, gone in about 30ms.
    if (v.resid > 1e-5) {
      const k = Math.exp(-a / (0.03 * this.sr));
      e += v.resid * k * (1 - e);
      c += v.cont0 * k * (1 - c);
      if (k < 1e-4) v.resid = 0;
    }
    v.env = e; v.cont = c;
  }

  process(inputs, outputs, params) {
    if (!this.alive) return false;
    const out = outputs[0];
    if (!out || !out.length) return true;
    const oL = out[0], oR = out.length > 1 ? out[1] : null;
    const n128 = oL.length, sr = this.sr, p = this.p;
    const startFrame = currentFrame;

    for (let base = 0; base < n128; base += BLK) {
      const blk = Math.min(BLK, n128 - base);
      const at = startFrame + base;
      if (this.allOff !== undefined && at >= this.allOff) { this.releaseAll(); this.allOff = undefined; }
      while (this.queue.len && this.queue.headAt() <= at) {
        const ev = this.queue.shift();
        if (ev.off) this.noteOff(ev.id); else this.noteOn(ev);
      }
      let active = false;
      for (let i = 0; i < NV; i++) if (this.voices[i].stage !== 0) { active = true; break; }
      if (active) { if (this.asleep) this.primed = false; this.asleep = false; }
      if (this.asleep) {
        for (let i = 0; i < blk; i++) { oL[base + i] = 0; if (oR) oR[base + i] = 0; }
        continue;
      }
      // The knobs, smoothed over a few blocks: a lane or an LFO lands here
      // once a render quantum and would step otherwise.
      for (let i = 0; i < PARAMS.length; i++) {
        const x = params[PARAMS[i][0]][0];
        p[i] = this.primed ? p[i] + (x - p[i]) * 0.12 : x;
      }
      this.primed = true;

      const bL = this.bL, bR = this.bR;
      for (let i = 0; i < blk; i++) { bL[i] = 0; bR[i] = 0; }
      if (active) this.renderVoices(blk);
      this.ensemble(blk);
      this.space(blk);

      let loud = 0;
      for (let i = 0; i < blk; i++) {
        const l = knee(bL[i]), r = knee(bR[i]);
        loud = Math.max(loud, Math.abs(l), Math.abs(r));
        if (oR) { oL[base + i] = l; oR[base + i] = r; }
        else oL[base + i] = 0.5 * (l + r);
      }
      // Nothing sounding and the tail gone: digital silence, and the lines
      // emptied rather than left to ring down into denormals.
      if (!active && loud < 1e-5) {
        this.quiet += blk;
        if (this.quiet > sr * 0.25) this.sleep();
      } else this.quiet = 0;
    }
    return true;
  }

  sleep() {
    this.asleep = true; this.quiet = 0;
    this.eL.fill(0); this.eR.fill(0);
    this.clearSpace();
  }
  clearSpace() {
    for (const b of this.sBuf) b.fill(0);
    for (const b of this.ap) b.fill(0);
    this.hBuf.fill(0);
    this.sLp.fill(0); this.sHL = this.sHR = this.hLp = this.hHp = 0;
    this.sOn = false;
  }

  renderVoices(blk) {
    const sr = this.sr, p = this.p, bL = this.bL, bR = this.bR, nL = this.nL, nR = this.nR;
    const wave = p[PI.wave], bright = p[PI.bright], swell = p[PI.swell];
    const L1 = p[PI.osc1], L2 = p[PI.osc2], L3 = p[PI.osc3], L4 = p[PI.osc4];
    const swarm = p[PI.swarm], drift = p[PI.drift], width = p[PI.width];
    const motion = p[PI.motion];
    const tRel = 0.05 * Math.pow(2, p[PI.rel] * 8.3) * sr;        // 50ms..16s
    const tAtk = 0.005 * Math.pow(2, p[PI.atk] * 11) * sr;        // 5ms..10s
    const tBloom = 0.1 * Math.pow(2, p[PI.bloom] * 7.3) * sr;     // 0.1s..16s
    const k = p[PI.res] * p[PI.res] * 1.6 + p[PI.res] * 2;        // to 3.6: rings, never whistles
    const mInc = 0.05 * Math.pow(2, p[PI.rate] * 6.6) * blk / sr; // 0.05..5Hz
    const cents = 45 * swarm * Math.sqrt(swarm) / 1200;
    const side = Math.min(1, swarm * 4);
    const aSides = side > 0.001 ? NA : 1;
    const nrmA = 1 / Math.sqrt(1 + (NA - 1) * side * side);
    const nrmB = 1 / Math.sqrt(1 + (NB - 1) * side * side);
    const airG = L4 * L4 * 0.9;
    const airQ = 1.5 * Math.pow(60, p[PI.airq]);
    if (airG > 1e-4) for (let i = 0; i < blk; i++) { nL[i] = Math.random() * 2 - 1; nR[i] = Math.random() * 2 - 1; }

    for (let vi = 0; vi < NV; vi++) {
      const v = this.voices[vi];
      if (v.stage === 0) continue;
      const e0 = v.env;
      this.contours(v, blk, tAtk, tBloom, p[PI.sus], swell, tRel);
      const gain = v.vel * 0.62;
      const dE = (v.env - e0) / blk;

      if (v.glideC < 1) {
        v.logF += (v.logT - v.logF) * v.glideC;
        if (Math.abs(v.logT - v.logF) < 1e-5) { v.logF = v.logT; v.glideC = 1; }
      }
      // ---- the motion ----
      for (let m = 0; m < 3; m++) {
        v.mP[m] += mInc * (1 + 0.23 * m);
        if (v.mP[m] >= 1) { v.mP[m] -= 1; v.mA[m] = v.mB[m]; v.mB[m] = Math.random() * 2 - 1; }
      }
      const m0 = (v.mA[0] + (v.mB[0] - v.mA[0]) * smooth01(v.mP[0])) * motion;
      const m1 = (v.mA[1] + (v.mB[1] - v.mA[1]) * smooth01(v.mP[1])) * motion;
      const m2 = (v.mA[2] + (v.mB[2] - v.mA[2]) * smooth01(v.mP[2])) * motion;

      // ---- the wave position, the pitch and the place of each oscillator ----
      const pos = Math.max(0, Math.min(1, wave + swell * 0.3 * v.cont + m0 * 0.3)) * (NF - 1);
      let fi = pos | 0; if (fi > NF - 2) fi = NF - 2;
      const fr = pos - fi;
      const card = Math.max(-1, Math.min(1, v.place * 0.35 + m2 * 0.6)) * width;
      const lA = L1 * nrmA, lB = L2 * nrmB * (1 - 0.6 * Math.max(0, m2));
      const nB = L2 > 0.001 ? (side > 0.001 ? NB : 1) : 0;
      const f0 = Math.pow(2, v.logF) / sr;
      const incA = f0 / CYCLES[v.srcA], incB = f0 * Math.pow(2, v.bint / 12) / CYCLES[v.srcB];
      for (let o = 0; o < NO; o++) {
        const isB = o >= NA;
        if (isB ? o - NA >= nB : (o >= aSides || L1 <= 0.001)) { v.tA[o] = null; continue; }
        v.walkT[o] = Math.max(-1, Math.min(1, v.walkT[o] + (Math.random() * 2 - 1) * 0.03));
        v.walk[o] += (v.walkT[o] - v.walk[o]) * 0.003;
        const off = DET[o] * cents + (v.cal[o] * 7 + v.walk[o] * 6) * drift / 1200;
        const src = isB ? v.srcB : v.srcA;
        const inc = (isB ? incB : incA) * pow2n(off);
        v.inc[o] = inc;
        let lv = LEVELS.length - 1;
        while (lv > 0 && LEVELS[lv] * inc > 0.47) lv--;
        const row = src * NF + fi;
        v.tA[o] = TABLES[row][lv]; v.tB[o] = TABLES[row + 1][lv];
        const lvl = (isB ? lB : lA) * (o === 0 || o === NA ? 1 : side);
        const a = (Math.max(-1, Math.min(1, PAN[o] * width + card)) + 1) * 0.25;   // in half turns
        v.gL[o] = lvl * cosPi(a) * 1.4142; v.gR[o] = lvl * cosPi(a - 0.5) * 1.4142;
      }

      // ---- the filter: where it is, ramped across the block ----
      const oct = 5.9 + bright * 8 + 0.4 * (v.logF - 8.03) + swell * 4 * v.cont + m1 * 0.8 + (v.vel - 0.7) * 0.8;
      const fc = Math.max(30, Math.min(sr * 0.42, Math.pow(2, oct)));
      const g = Math.tan(Math.PI * fc / sr);
      const G1 = g / (1 + g);
      if (v.G < 0) v.G = G1;
      const dG = (G1 - v.G) / blk;
      const z = v.z, filt = v.filt, comp = 1 + 0.55 * k;

      // ---- the sub and the air ----
      const subInc = f0 * 0.5;
      const subL = L3 * 0.42;
      const air = airG > 1e-4;
      let c0 = 0, c1 = 0, c2 = 0, g0 = 0, g1 = 0, g2 = 0, h0 = 0, h1 = 0, h2 = 0;
      const R = 1 / airQ;
      if (air) {
        // The second, third and fifth harmonics. Each is levelled by its own
        // bandwidth, so turning the ring up tunes the noise and leaves it as loud.
        const f = Math.pow(2, v.logF);
        const f0 = Math.min(f * 2, sr * 0.4), f1 = Math.min(f * 3, sr * 0.41), f2 = Math.min(f * 5, sr * 0.42);
        g0 = Math.tan(Math.PI * f0 / sr); g1 = Math.tan(Math.PI * f1 / sr); g2 = Math.tan(Math.PI * f2 / sr);
        c0 = 1 / (1 + g0 * (g0 + R)); c1 = 1 / (1 + g1 * (g1 + R)); c2 = 1 / (1 + g2 * (g2 + R));
        const lev = airG * 0.2 / 0.577 * R;
        h0 = lev / Math.sqrt(Math.PI * f0 * R / sr);
        h1 = lev * 0.7 / Math.sqrt(Math.PI * f1 * R / sr);
        h2 = lev * 0.5 / Math.sqrt(Math.PI * f2 * R / sr);
      }
      const a1 = v.a1, a2 = v.a2;

      // ---- the oscillators, one at a time across the block ----
      const vL = this.vL, vR = this.vR;
      for (let i = 0; i < blk; i++) { vL[i] = 0; vR[i] = 0; }
      for (let o = 0; o < NO; o++) {
        const ta = v.tA[o];
        if (ta === null) continue;
        const tb = v.tB[o], inc = v.inc[o], gl = v.gL[o], gr = v.gR[o];
        let ph = v.ph[o];
        for (let i = 0; i < blk; i++) {
          ph += inc; if (ph >= 1) ph -= 1;
          const x = ph * TN, j = x | 0, f = x - j;
          const ya = ta[j] + (ta[j + 1] - ta[j]) * f;
          const y = ya + (tb[j] + (tb[j + 1] - tb[j]) * f - ya) * fr;
          vL[i] += y * gl; vR[i] += y * gr;
        }
        v.ph[o] = ph;
      }

      // ---- the ladder, a side at a time: zero-delay, saturating where it feeds back ----
      for (let c = 0; c < 8; c += 4) {
        const buf = c ? vR : vL;
        let G = v.G, z0 = z[c], z1 = z[c + 1], z2 = z[c + 2], z3 = z[c + 3];
        for (let i = 0; i < blk; i++) {
          G += dG;
          const q = 1 - G, G2 = G * G, d = 1 / (1 + k * G2 * G2);
          const S = q * (G2 * G * z0 + G2 * z1 + G * z2 + z3);
          const u = tanhA((buf[i] * comp - k * S) * d);
          let t = (u - z0) * G;    const y1 = t + z0; z0 = y1 + t;
          t = (y1 - z1) * G;       const y2 = t + z1; z1 = y2 + t;
          t = (y2 - z2) * G;       const y3 = t + z2; z2 = y3 + t;
          t = (y3 - z3) * G;       const y4 = t + z3; z3 = y4 + t;
          buf[i] = filt === 0 ? y4 : filt === 1 ? y2 : 4 * (y2 - 2 * y3 + y4);
        }
        z[c] = z0; z[c + 1] = z1; z[c + 2] = z2; z[c + 3] = z3;
      }
      // ---- the sub ----
      let subPh = v.subPh;
      for (let i = 0; i < blk; i++) {
        subPh += subInc; if (subPh >= 1) subPh -= 1;
        const sb = sin1(subPh) * subL;
        vL[i] += sb; vR[i] += sb;
      }
      v.subPh = subPh;
      // ---- the air ----
      if (air) {
        for (let c = 0; c < 6; c += 3) {
          const nz = c ? nR : nL, buf = c ? vR : vL;
          let p0 = a1[c], p1 = a1[c + 1], p2 = a1[c + 2], s0 = a2[c], s1 = a2[c + 1], s2 = a2[c + 2];
          for (let i = 0; i < blk; i++) {
            const n = nz[i];
            let v3 = n - s0, b = c0 * (p0 + g0 * v3), w = s0 + g0 * b;
            p0 = 2 * b - p0; s0 = 2 * w - s0;
            let y = b * h0;
            v3 = n - s1; b = c1 * (p1 + g1 * v3); w = s1 + g1 * b;
            p1 = 2 * b - p1; s1 = 2 * w - s1;
            y += b * h1;
            v3 = n - s2; b = c2 * (p2 + g2 * v3); w = s2 + g2 * b;
            p2 = 2 * b - p2; s2 = 2 * w - s2;
            buf[i] += y + b * h2;
          }
          a1[c] = p0; a1[c + 1] = p1; a1[c + 2] = p2; a2[c] = s0; a2[c + 1] = s1; a2[c + 2] = s2;
        }
      }
      let env = e0;
      for (let i = 0; i < blk; i++) {
        env += dE;
        bL[i] += vL[i] * env * gain; bR[i] += vR[i] * env * gain;
      }
      v.G = G1;
    }
  }

  ensemble(blk) {
    const wet = this.p[PI.ens], sr = this.sr, m = this.eLen - 1;
    const eL = this.eL, eR = this.eR, bL = this.bL, bR = this.bR, D = this.eD;
    this.ePh += 0.63 * blk / sr; if (this.ePh >= 1) this.ePh -= 1;
    this.eFast += 5.7 * blk / sr; if (this.eFast >= 1) this.eFast -= 1;
    const w = Math.sin(wet * 1.25), d = Math.cos(wet * 1.25) , tg = w * 0.6;
    const step = this._eStep || (this._eStep = new Float64Array(6));
    for (let t = 0; t < 6; t++) {
      // The right side's three are a sixth of a turn off the left's.
      const o = t / 3 + (t > 2 ? 1 / 6 : 0);
      const to = (0.007 + 0.0021 * Math.sin(TAU * (this.ePh + o)) + 0.00018 * Math.sin(TAU * (this.eFast + o))) * sr;
      step[t] = (to - D[t]) / blk;
    }
    // The taps are never nearer than 4ms, so a block is written and then read,
    // a tap at a time.
    const W0 = this.eW, len = this.eLen, wl = this.wl, wr = this.wr;
    for (let i = 0; i < blk; i++) { const W = (W0 + i) & m; eL[W] = bL[i]; eR[W] = bR[i]; wl[i] = 0; wr[i] = 0; }
    this.eW = (W0 + blk) & m;
    for (let t = 0; t < 6; t++) {
      const b = t < 3 ? eL : eR, to = t < 3 ? wl : wr, st = step[t];
      let dd = D[t];
      for (let i = 0; i < blk; i++) {
        dd += st;
        const x = ((W0 + i) & m) - dd + len, j = x | 0, f = x - j, y0 = b[j & m];
        to[i] += y0 + (b[(j + 1) & m] - y0) * f;
      }
      D[t] = dd;
    }
    for (let i = 0; i < blk; i++) { bL[i] = bL[i] * d + wl[i] * tg; bR[i] = bR[i] * d + wr[i] * tg; }
  }

  allpass(i, x) {
    const b = this.ap[i], n = this.apI[i], y = b[n];
    const v = x + 0.6 * y;
    b[n] = v; this.apI[i] = n + 1 >= b.length ? 0 : n + 1;
    return y - 0.6 * v;
  }

  space(blk) {
    const amt = this.p[PI.space];
    if (amt < 0.001) { if (this.sOn) this.clearSpace(); return; }
    this.sOn = true;
    const sr = this.sr, m = this.sMask, D = this.sD, G = this.sG, bufs = this.sBuf;
    const rt = 0.6 * Math.pow(2, this.p[PI.tail] * 5);            // 0.6..19s
    this.sPh += 0.21 * blk / sr; if (this.sPh >= 1) this.sPh -= 1;
    const step = this._sStep || (this._sStep = new Float64Array(8));
    let g2 = 0;
    for (let j = 0; j < 8; j++) {
      if (rt !== this.sRt) G[j] = Math.pow(10, -3 * this.sN[j] / (rt * sr));
      g2 += G[j] * G[j] / 8;
      const to = this.sN[j] + 9 * sr / 48000 * Math.sin(TAU * (this.sPh * (1 + (j & 3)) + j / 8));
      step[j] = (to - D[j]) / blk;
    }
    this.sRt = rt;
    // What goes in, scaled by what comes round: the level holds as the tail grows.
    const inG = Math.sqrt(1 - g2) * 0.5;
    const shim = this.p[PI.shim] * 1.15 * Math.sqrt(1 - g2);
    const w = Math.sin(amt * 1.3), d = Math.cos(amt * 1.3);
    const bL = this.bL, bR = this.bR;
    const hc = 1 - Math.exp(-TAU * 110 / sr);                     // the tail's low cut
    const lc = 1 - Math.exp(-TAU * 6500 / sr);                    // the damping
    const sc = 1 - Math.exp(-TAU * 5000 / sr);
    const hm = this.hLen - 1, win = this.hWin, H = this.hBuf, rd = this.sR;
    // The lines are 40ms and up, so a block of each is read before any of it
    // is written, a line at a time.
    const W0 = this.sW;
    for (let j = 0; j < 8; j++) {
      const b = bufs[j], st = step[j], gj = G[j], o = j * BLK;
      let dd = D[j], lp = this.sLp[j];
      for (let i = 0; i < blk; i++) {
        dd += st;
        const x = ((W0 + i) & m) - dd + m + 1, n = x | 0, f = x - n, y0 = b[n & m];
        lp += ((y0 + (b[(n + 1) & m] - y0) * f) * gj - lp) * lc;
        rd[o + i] = lp;
      }
      D[j] = dd; this.sLp[j] = lp;
    }
    const b0 = bufs[0], b1 = bufs[1], b2 = bufs[2], b3 = bufs[3], b4 = bufs[4], b5 = bufs[5], b6 = bufs[6], b7 = bufs[7];
    const N8 = 0.35355339059327373;
    let hW = this.hW, hLp = this.hLp, sHL = this.sHL, sHR = this.sHR;
    for (let i = 0; i < blk; i++) {
      const xl = this.allpass(1, this.allpass(0, bL[i])) * inG;
      const xr = this.allpass(3, this.allpass(2, bR[i])) * inG;
      let oct = 0;
      if (shim > 0.0005) {
        // Two heads catching the write head up at one sample a sample.
        this.hPh += 1 / win; if (this.hPh >= 1) this.hPh -= 1;
        const q = this.hPh < 0.5 ? this.hPh + 0.5 : this.hPh - 0.5;
        const s0 = Math.sin(Math.PI * this.hPh), s1 = Math.sin(Math.PI * q);
        const x0 = hW - win * (1 - this.hPh) + this.hLen, x1 = hW - win * (1 - q) + this.hLen;
        const j0 = x0 | 0, j1 = x1 | 0, f0 = x0 - j0, f1 = x1 - j1;
        oct = (H[j0 & hm] * (1 - f0) + H[(j0 + 1) & hm] * f0) * s0 + (H[j1 & hm] * (1 - f1) + H[(j1 + 1) & hm] * f1) * s1;
        oct *= shim;
      }
      const v0 = rd[i], v1 = rd[BLK + i], v2 = rd[2 * BLK + i], v3 = rd[3 * BLK + i];
      const v4 = rd[4 * BLK + i], v5 = rd[5 * BLK + i], v6 = rd[6 * BLK + i], v7 = rd[7 * BLK + i];
      const l = v0 + v2 - v4 + v6, r = v1 - v3 + v5 + v7;
      // Hadamard, by butterflies.
      const a0 = v0 + v1, a1 = v0 - v1, a2 = v2 + v3, a3 = v2 - v3, a4 = v4 + v5, a5 = v4 - v5, a6 = v6 + v7, a7 = v6 - v7;
      const c0 = a0 + a2, c1 = a1 + a3, c2 = a0 - a2, c3 = a1 - a3, c4 = a4 + a6, c5 = a5 + a7, c6 = a4 - a6, c7 = a5 - a7;
      const W = (W0 + i) & m, o2 = oct * 0.5;
      b0[W] = (c0 + c4) * N8 + xl - o2; b1[W] = (c1 + c5) * N8 + xr - o2;
      b2[W] = (c2 + c6) * N8 - xl - o2; b3[W] = (c3 + c7) * N8 - xr - o2;
      b4[W] = (c0 - c4) * N8 + xl + o2; b5[W] = (c1 - c5) * N8 + xr + o2;
      b6[W] = (c2 - c6) * N8 - xl + o2; b7[W] = (c3 - c7) * N8 - xr + o2;
      // Into the shifter: the tail, rolled off so its octave does not alias.
      hLp += ((l + r) * 0.5 - hLp) * sc;
      H[hW] = hLp; hW = (hW + 1) & hm;
      sHL += (l - sHL) * hc; sHR += (r - sHR) * hc;
      bL[i] = bL[i] * d + (l - sHL) * w;
      bR[i] = bR[i] * d + (r - sHR) * w;
    }
    this.sW = (W0 + blk) & m;
    this.hW = hW; this.hLp = hLp; this.sHL = sHL; this.sHR = sHR;
  }
}

registerProcessor("aurora", AuroraProcessor);
`;

/** The processor source, for test/aurora.test.js, which evaluates it against
 *  the worklet globals a test stubs, as ladder.test.js does. */
export function auroraProcessorSource() { return AURORA_PROCESSOR_SOURCE; }

const _loads = new WeakMap();
const _ready = new WeakSet();

/**
 * Register the aurora processor on this context. Called at init() so the
 * await on the play path has already resolved by the time a voice is built.
 * @param {BaseAudioContext} ctx @returns {Promise<void>}
 */
export function loadAuroraWorklet(ctx) {
  if (!ctx?.audioWorklet) return Promise.reject(new Error("no AudioWorklet"));
  let p = _loads.get(ctx);
  if (!p) {
    const url = URL.createObjectURL(new Blob([AURORA_PROCESSOR_SOURCE], { type: "text/javascript" }));
    p = ctx.audioWorklet.addModule(url)
      .then(() => { URL.revokeObjectURL(url); _ready.add(ctx); })
      .catch((e) => { URL.revokeObjectURL(url); _loads.delete(ctx); throw e; });
    _loads.set(ctx, p);
  }
  return p;
}

/** Has the processor finished registering on this context? */
export function auroraReady(ctx) { return !!ctx && _ready.has(ctx); }

// ---- the panel ----------------------------------------------------------
// Keys are `aur` + short key -> `aurora_<short>` / `aurora.<short>`. The
// lists, the ranges, the defaults and the patches are data in engineData.js;
// re-exported here.
import { AURORA_MOD_KEYS, AURORA_SEL_KEYS } from "./engineData.js";
export {
  AURORA_NUM_CTLS, AURORA_SEL_CTLS, AURORA_MOD_KEYS, AURORA_NUM_KEYS, AURORA_SEL_KEYS,
  AURORA_MOD_RANGE, AURORA_MOD_LABELS, AURORA_DEFAULTS, auroraFromUnit,
  AURORA_TONE_NAMES, auroraToneDescription, auroraTone,
} from "./engineData.js";

// Tone wrappers don't accept a native connect() — unwrap to the node underneath.
const nativeIn = (node) => node?.input?.input ?? node?.input ?? node;

/**
 * Build the aurora voice. Returns null when the worklet isn't registered yet,
 * so the caller can fall back rather than leave the track silent.
 * @param {*} output Tone node the voice writes into.
 */
export function buildAuroraVoice(output) {
  const ctx = Tone.getContext().rawContext;
  if (!auroraReady(ctx)) { loadAuroraWorklet(ctx).catch(() => {}); return null; }

  let node;
  try {
    node = new AudioWorkletNode(ctx, "aurora",
      { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
  } catch (e) {
    console.warn("aurora worklet node failed", e);
    return null;
  }
  node.connect(nativeIn(output));

  const PARAM_OF = {
    harm: "wave", timb: "bright", morph: "swell", decay: "rel",
    osc1: "osc1", osc2: "osc2", osc3: "osc3", osc4: "osc4",
  };
  for (const k of AURORA_MOD_KEYS) PARAM_OF[`aur${k}`] = k;

  const P = {};
  for (const name of Object.values(PARAM_OF)) P[name] = node.parameters.get(name);
  const post = (m) => { try { node.port.postMessage(m); } catch {} };

  let noteId = 0;
  let glide = 0;
  const paramFor = (key) => P[PARAM_OF[key]] ?? null;

  return {
    nodes: [{ dispose() { try { node.port.postMessage({ type: "dispose" }); } catch {} try { node.disconnect(); } catch {} } }],
    setGlide: (g) => { glide = Math.max(0, Number(g) || 0); post({ type: "set", glide }); },
    setParam: (key, val) => {
      if (AURORA_SEL_KEYS.includes(key)) { post({ type: "set", [key.slice(3)]: String(val) }); return; }
      const p = paramFor(key);
      if (!p) return;
      const v = Number(val);
      if (!Number.isFinite(v)) return;
      p.value = Math.max(p.minValue, Math.min(p.maxValue, v));
    },
    getAudioParam: (key) => paramFor(key),
    trigger: (note, time, dur, vel) => {
      const when = Math.max(Number(time) || 0, ctx.currentTime);
      post({
        type: "note", when, id: ++noteId, note,
        freq: 440 * Math.pow(2, (note - 69) / 12),
        dur: Math.max(0.01, Number(dur) || 0.1),
        vel: Math.max(0.05, Math.min(1, vel ?? 1)),
        glide,
      });
    },
    release: (time) => post({ type: "off", when: Math.max(Number(time) || 0, ctx.currentTime) }),
  };
}
