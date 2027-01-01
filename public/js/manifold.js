// ---- manifold: the wave-scanning polysynth ------------------------------------
// An instrument of seqbaby's own, on the plan of the modern digital-hybrid
// polysynths (the ASM Hydrasynth is the best known): oscillators that scan
// through a row of waves, chained modifiers that bend each oscillator's cycle,
// and two filters after them. The waves, the names and the patches are ours.
//
//   OSC 1 (bank, scan) ─ MUT 1 ─ MUT 2 ─┐
//   OSC 2 (bank, scan) ─ MUT 3 ─ MUT 4 ─┼─ MIXER ─ DRIVE ─ FILTER 1 ─ FILTER 2 ─ VCA ─ PAN  x8
//   OSC 3 (one wave) ───────────────────┤            (series, parallel or split)
//   RING (1 x 2), NOISE ────────────────┘
//
// - **The waves are made here**, from formulas for their harmonics (eleven
//   banks of eight, spectrum()), by an inverse FFT when the module loads, one table
//   per octave of harmonics so none reaches past the top of the band. Every
//   partial is a sine at phase zero with the fundamental positive, so two
//   neighbours crossfade without cancelling and every wave starts at zero.
// - **A mutator is a function of phase** (warp()): it bends where in the cycle
//   the wave is read, so two of them chain by calling one after the other.
//   `stack` (five detuned copies) and `phase` (a second, shifted read) are the
//   two that need more than one read, and run around the chain.
// - **`mutate` scales all four depths**, the middle leaving the panel as
//   written, so one slider, lane or LFO moves the whole character.
// - **A warp that reads the wave faster makes it brighter**, so the table is
//   chosen for the fastest read (bandwidth()), and sync's reset is a polyBLEP.
//   Voices run at 2x into a 4-pole decimator.
// - **Filter 1** is a zero-delay 4-pole ladder saturating at its input, its
//   other responses mixed from the poles' taps, or three formants (`vowel`).
//   **Filter 2** is a 2-pole state-variable, morphing low / band / high.
// - **The filter envelope also reaches the scan and the mutators**, per voice,
//   which the track's own LFOs (one per track) cannot do.
// - **Simplifications**: two envelopes and no LFOs inside (the track's LFOs,
//   lanes and macro pads are the matrix), no built-in effects (the rack), no
//   per-note pressure. Figures are chosen by ear and measurement here, not
//   measured against a unit.
//
// The processor source is a string registered from a Blob URL, like every
// other worklet here. Keep backticks and `${` out of it.

const MANIFOLD_PROCESSOR_SOURCE = `
const NV = 8;
const BLK = 16;
const QCAP = 1024;
const STACK = 32;
const TAU = 6.283185307179586;

// A rational tanh: within 1% of the real one to |x| 2.5, pinned past 3.
function tanhA(x) {
  if (x > 3) return 1;
  if (x < -3) return -1;
  const x2 = x * x;
  return x * (27 + x2) / (27 + 9 * x2);
}
// polyBLEP corrector for a discontinuity at phase 0.
function blep(t, dt) {
  if (t < dt) { const x = t / dt; return x + x - x * x - 1; }
  if (t > 1 - dt) { const x = (t - 1) / dt; return x * x + x + x + 1; }
  return 0;
}
// The output stage's knee: a wire to 0.75, a smooth bend to 1.
function knee(x) {
  const a = x < 0 ? -x : x;
  if (a <= 0.75) return x;
  const y = 0.75 + 0.25 * tanhA((a - 0.75) * 4);
  return x < 0 ? -y : y;
}

// ---- the event queue ------------------------------------------------------
// The same allocation-free queue as ladder.js / siege.js: parallel typed
// arrays, kept in order by inserting from the back, one scratch event reused
// by every shift().
class EventQueue {
  constructor() {
    this.at    = new Float64Array(QCAP);
    this.id    = new Float64Array(QCAP);
    this.note  = new Float64Array(QCAP);
    this.freq  = new Float64Array(QCAP);
    this.vel   = new Float64Array(QCAP);
    this.glide = new Float64Array(QCAP);
    this.off   = new Uint8Array(QCAP);
    this.head = 0;
    this.len = 0;
    this.ev = { at: 0, off: false, id: 0, note: 0, freq: 0, vel: 0, glide: 0 };
  }
  _move(d, s) {
    this.at[d] = this.at[s]; this.id[d] = this.id[s]; this.note[d] = this.note[s];
    this.freq[d] = this.freq[s]; this.vel[d] = this.vel[s]; this.glide[d] = this.glide[s];
    this.off[d] = this.off[s];
  }
  _compact() {
    const h = this.head, e = h + this.len;
    if (h === 0) return;
    this.at.copyWithin(0, h, e); this.id.copyWithin(0, h, e);
    this.note.copyWithin(0, h, e); this.freq.copyWithin(0, h, e);
    this.vel.copyWithin(0, h, e); this.glide.copyWithin(0, h, e);
    this.off.copyWithin(0, h, e);
    this.head = 0;
  }
  push(at, off, id, note, freq, vel, glide) {
    if (this.len >= QCAP) this.dropOldest();
    if (this.head + this.len >= QCAP) this._compact();
    let j = this.head + this.len - 1;
    while (j >= this.head && this.at[j] > at) { this._move(j + 1, j); j--; }
    const i = j + 1;
    this.at[i] = at; this.off[i] = off ? 1 : 0; this.id[i] = id;
    this.note[i] = note; this.freq[i] = freq; this.vel[i] = vel; this.glide[i] = glide;
    this.len++;
  }
  headAt() { return this.at[this.head]; }
  shift() {
    const i = this.head, e = this.ev;
    e.at = this.at[i]; e.off = this.off[i] === 1; e.id = this.id[i];
    e.note = this.note[i]; e.freq = this.freq[i]; e.vel = this.vel[i]; e.glide = this.glide[i];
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

// ---- the waves --------------------------------------------------------------
const TN = 2048;              // samples a cycle
const MIPS = 10;              // 512 harmonics down to 1
const FRAMES = 8;
const BANKS = ["analog", "drawbar", "glass", "vowel", "shard", "sweep", "brass", "reed", "strings", "tine", "chip"];

// The amplitude of harmonic n in frame i of a bank. The fundamental is always
// positive; the rest may carry a sign.
const FORMANTS = [[3, 7], [4, 9], [6, 10], [7, 12], [5, 15], [4, 18], [3, 22], [2, 26]];
const BARS = [
  [1, 0, 0, 0], [1, 0.6, 0, 0], [1, 0.7, 0.5, 0], [0.8, 0.9, 0.7, 0.3],
  [0.7, 1, 0.5, 0.8], [0.6, 0.5, 1, 0.9], [0.5, 0.9, 0.9, 1], [0.35, 0.6, 0.8, 1],
];
const BARN = [[1], [2, 3], [4, 6], [8, 10, 12, 16]];
// The chip bank's steps to a cycle.
const STEPS = [32, 16, 12, 8, 6, 5, 4, 3];
function spectrum(bank, i, n) {
  const odd = n & 1;
  if (bank === 0) {
    const saw = 1 / n, sq = odd ? 1 / n : 0;
    switch (i) {
      case 0: return n === 1 ? 1 : 0;
      case 1: return odd ? ((n & 3) === 1 ? 1 : -1) / (n * n) : 0;
      case 2: return saw * Math.exp(-(n - 1) / 6);
      case 3: return saw;
      case 4: return (saw + sq) * 0.5;
      case 5: return sq;
      case 6: return Math.sin(Math.PI * n * 0.25) / n;
      default: return Math.sin(Math.PI * n * 0.09) / n;
    }
  }
  if (bank === 1) {
    for (let g = 0; g < 4; g++) if (BARN[g].includes(n)) return BARS[i][g] / (g === 3 ? 2 : 1);
    return 0;
  }
  if (bank === 2) {
    // A fundamental and a few lonely partials, climbing with the frame.
    const a = 2 + i, b = 5 + 2 * i, c = 11 + 4 * i;
    if (n === 1) return 1;
    if (n === a) return 0.45;
    if (n === b) return 0.4;
    if (n === c) return 0.28;
    return n === c + 3 ? 0.14 : 0;
  }
  if (bank === 3) {
    const f = FORMANTS[i];
    const p = (c, w) => Math.exp(-((n - c) * (n - c)) / (2 * w * w));
    return 0.45 / n + 0.55 * p(f[0], 0.9) + 0.35 * p(f[1], 1.4) + 0.12 * p(f[1] + 12, 2.5);
  }
  if (bank === 4) {
    // A fixed hash: the same jagged spectrum every time, falling slower and
    // reaching higher with the frame.
    if (n === 1) return 1;
    let h = Math.imul(n * 73 + i * 1931 + 17, 2654435761) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    const r = h / 4294967296;
    if (n > 8 + i * 12 || r < 0.35) return 0;
    return ((h & 1) ? 1 : -1) * r * Math.pow(n, -0.95 + 0.07 * i);
  }
  if (bank === 6) {
    // A horn, blown harder with the frame: level to a corner, then steep.
    return Math.pow(n, -0.35) / (1 + Math.pow(n / (1.6 * Math.pow(1.5, i)), 4));
  }
  if (bank === 7) {
    // Clarinet low to high, then the double reeds, then a squeezebox.
    const p = (c, w) => Math.exp(-((n - c) * (n - c)) / (2 * w * w));
    switch (i) {
      case 0: return odd ? Math.pow(n, -1.6) : 0;
      case 1: return Math.pow(n, -1.2) * (odd ? 1 : 0.05);
      case 2: return Math.pow(n, -0.8) * (odd ? 1 : 0.25) / (1 + Math.pow(n / 11, 4));
      case 3: return 0.5 / n + 0.6 * p(3, 1) + 0.35 * p(8, 2);
      case 4: return 0.4 / n + 0.8 * p(4, 1.4) + 0.3 * p(11, 2.6);
      case 5: return 0.3 / n + 0.8 * p(5, 1.6) + 0.45 * p(14, 3);
      case 6: return Math.pow(n, -0.7) / (1 + Math.pow(n / 14, 4));
      default: return Math.pow(n, -0.5) / (1 + Math.pow(n / 26, 4));
    }
  }
  if (bank === 8) {
    // A bowed saw under a comb of notches that slides from frame to frame.
    const c = Math.cos(n * (0.42 + 0.07 * i) + i * 0.8);
    return Math.pow(n, -1.3 + 0.06 * i) * (0.12 + 0.88 * c * c);
  }
  if (bank === 9) {
    // A struck tine: the note, and the chime of the strike rising over it.
    if (n === 1) return 1;
    if (n === 2) return 0.04 + 0.05 * i;
    if (n === 3 || n === 5) return 0.03 * Math.max(0, i - 3);
    if (n === 7) return 0.07 * Math.min(i, 5);
    if (n === 14) return 0.08 * Math.max(0, i - 1);
    if (n === 13 || n === 15) return 0.04 * Math.max(0, i - 1);
    return n === 21 || n === 27 ? 0.08 * Math.max(0, i - 4) : 0;
  }
  if (bank === 10) {
    // A sine held in fewer and fewer steps: what the steps add sits either
    // side of every multiple of their number.
    if (n === 1) return 1;
    const k = Math.round(n / STEPS[i]), off = Math.abs(n - k * STEPS[i]);
    return k > 0 && off === 1 ? ((k & 1) ? -1 : 1) / n : 0;
  }
  // A saw under a resonant peak that climbs from frame to frame.
  const c = 2 * Math.pow(1.52, i), w = 0.6 + c * 0.09;
  const body = 1 / n / (1 + Math.pow(n / c, 4));
  return body + 0.55 * Math.exp(-((n - c) * (n - c)) / (2 * w * w));
}

// Two real tables per inverse FFT, one as the real part, one as the imaginary.
const FFT_COS = new Float64Array(TN / 2), FFT_SIN = new Float64Array(TN / 2);
for (let i = 0; i < TN / 2; i++) { FFT_COS[i] = Math.cos(TAU * i / TN); FFT_SIN[i] = Math.sin(TAU * i / TN); }
function ifft(re, im) {
  for (let i = 1, j = 0; i < TN; i++) {
    let bit = TN >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= TN; len <<= 1) {
    const half = len >> 1, step = TN / len;
    for (let i = 0; i < TN; i += len) {
      for (let j = 0, k = 0; j < half; j++, k += step) {
        const x = i + j, y = x + half, c = FFT_COS[k], s = FFT_SIN[k];
        const tr = re[y] * c - im[y] * s, ti = re[y] * s + im[y] * c;
        re[y] = re[x] - tr; im[y] = im[x] - ti; re[x] += tr; im[x] += ti;
      }
    }
  }
}
// TABLES[bank * FRAMES + frame][mip]: TN + 1 samples, the last one the first.
const TABLES = [];
function buildTables() {
  const re = new Float64Array(TN), im = new Float64Array(TN);
  const amp = [new Float64Array(513), new Float64Array(513)];
  for (let w = 0; w < BANKS.length * FRAMES; w += 2) {
    const out = [[], []];
    for (let k = 0; k < 2; k++) {
      const bank = Math.floor((w + k) / FRAMES), fr = (w + k) % FRAMES;
      let e = 0;
      for (let n = 1; n <= 512; n++) { const a = spectrum(bank, fr, n); amp[k][n] = a; e += a * a; }
      // Every wave at one RMS, 0.5, so a scan does not pump.
      const g = 0.5 / Math.sqrt(e / 2);
      for (let n = 1; n <= 512; n++) amp[k][n] *= g;
    }
    // The pair's highest harmonic: a table that would hold no less than the
    // one before it is that one.
    let last = 512;
    while (last > 1 && amp[0][last] === 0 && amp[1][last] === 0) last--;
    for (let m = 0; m < MIPS; m++) {
      if (m > 0 && 512 >> m >= last) { out[0].push(out[0][m - 1]); out[1].push(out[1][m - 1]); continue; }
      re.fill(0); im.fill(0);
      for (let n = 1, top = 512 >> m; n <= top; n++) {
        // sin(n x) has the spectrum -i/2 at n and +i/2 at -n; the second wave
        // is multiplied by i.
        const a = amp[0][n] / 2, b = amp[1][n] / 2;
        im[n] -= a; im[TN - n] += a;
        re[n] += b; re[TN - n] -= b;
      }
      ifft(re, im);
      const t0 = new Float32Array(TN + 1), t1 = new Float32Array(TN + 1);
      for (let i = 0; i < TN; i++) { t0[i] = re[i]; t1[i] = im[i]; }
      t0[TN] = t0[0]; t1[TN] = t1[0];
      out[0].push(t0); out[1].push(t1);
    }
    TABLES.push(out[0], out[1]);
  }
}
buildTables();

// The modulators' sine, at full scale.
const SINE = new Float32Array(TN + 1);
for (let i = 0; i <= TN; i++) SINE[i] = Math.sin(TAU * i / TN);

function look(t, q) {
  const x = q * TN, i = x | 0;
  return t[i] + (t[i + 1] - t[i]) * (x - i);
}
// The table for a wave read at f Hz: harmonics to 0.6 of the sample rate. What
// lies between there and Nyquist folds nowhere at 2x and the decimator has it.
function mipFor(f, sr) {
  const m = Math.ceil(Math.log2(512 * f / (0.6 * sr)));
  return m < 0 ? 0 : (m >= MIPS ? MIPS - 1 : m);
}

// ---- the mutators -------------------------------------------------------------
const MUTS = ["off", "fm", "fm2", "bell", "cross", "stack", "phase", "sync", "width", "squeeze", "mirror"];
const M_FM = 1, M_BELL = 3, M_CROSS = 4, M_STACK = 5, M_PHASE = 6, M_SYNC = 7, M_WIDTH = 8, M_SQUEEZE = 9, M_MIRROR = 10;
const FM_RATIO = [0, 1, 2, 3.5];
const FM_DEPTH = 0.55;        // cycles of phase at the top
const NC = 5;                 // the stack's copies
const STACK_CENTS = [0, -1, 1, -0.53, 0.61];

// Where the wave is read, given where the cycle is. q in 0..1, mod the
// frequency modulator's sample (used by the four fm kinds).
function warp(type, d, q, mod) {
  switch (type) {
    case 1: case 2: case 3: case 4: {
      const x = q + d * d * FM_DEPTH * mod;
      return x - Math.floor(x);
    }
    case 7: { const x = q * (1 + 7 * d); return x - Math.floor(x); }
    case 8: { const k = 0.5 - 0.45 * d; return q < k ? 0.5 * q / k : 0.5 + 0.5 * (q - k) / (1 - k); }
    case 9: { const s = 1 - 0.88 * d; return q < s ? q / s : 0; }
    case 10: { const m = 1 - 0.5 * d; return d <= 0 || q < m ? q / m : (1 - q) / (1 - m); }
  }
  return q;
}
// How much faster than the note the wave is read, at its fastest that matters.
function bandwidth(type, d) {
  switch (type) {
    case 1: case 2: case 3: return 1 + Math.PI * FM_DEPTH * d * d * FM_RATIO[type];
    case 4: return 1 + 4 * FM_DEPTH * d * d;
    case 7: return 1 + 7 * d;
    case 8: return Math.sqrt(0.5 / (0.5 - 0.45 * d));
    case 9: return 1 / (1 - 0.88 * d);
    case 10: return 1 + d;
  }
  return 1;
}

class Osc {
  constructor() {
    this.ph = new Float64Array(NC);
    this.mph = new Float64Array(2);       // the two mutators' own modulators
    // Set per block by plan().
    this.dt = 0; this.n = 1; this.stack = 0; this.off = 0; this.lev = 0; this.norm = 1;
    this.det = new Float64Array(NC).fill(1);
    this.lastDet = -1;
    this.t0 = null; this.t1 = null; this.mix = 0;
    this.jump = 0; this.isFm = [false, false]; this.bent = false; this.md = new Float64Array(2);
  }
  // The block's constants: the copies, the tables, the sync's reset.
  plan(freq, sr, bank, pos, ta, da, tb, db) {
    const sr2 = sr * 2;
    this.dt = freq / sr2;
    let st = 0, ph = 0, hasStack = false, hasPhase = false;
    if (ta === M_STACK) { st = da; hasStack = true; }
    if (tb === M_STACK) { st = Math.max(st, db); hasStack = true; }
    if (ta === M_PHASE) { ph = da; hasPhase = true; }
    if (tb === M_PHASE) { ph = Math.max(ph, db); hasPhase = true; }
    this.stack = hasStack ? 1 : 0;
    this.off = hasPhase ? ph * 0.5 : 0;
    if (hasStack) {
      this.n = NC;
      this.lev = Math.min(1, st * 6);
      this.norm = 1 / Math.sqrt(1 + 4 * this.lev * this.lev);
      if (st !== this.lastDet) {
        this.lastDet = st;
        for (let c = 0; c < NC; c++) this.det[c] = Math.pow(2, STACK_CENTS[c] * st * st * 60 / 1200);
      }
    } else {
      this.n = hasPhase ? 2 : 1;
      this.lev = 1;
      this.norm = hasPhase ? 0.5 + 0.2 * ph : 1;
    }
    this.bent = (ta !== 0 && ta !== M_STACK && ta !== M_PHASE) || (tb !== 0 && tb !== M_STACK && tb !== M_PHASE);
    this.isFm[0] = ta >= M_FM && ta <= M_BELL; this.isFm[1] = tb >= M_FM && tb <= M_BELL;
    this.md[0] = this.isFm[0] ? this.dt * FM_RATIO[ta] : 0;
    this.md[1] = this.isFm[1] ? this.dt * FM_RATIO[tb] : 0;
    const mip = mipFor(freq * bandwidth(ta, da) * bandwidth(tb, db), sr);
    const x = pos * (FRAMES - 1), i = Math.min(FRAMES - 2, x | 0);
    this.mix = x - i;
    this.t0 = TABLES[bank * FRAMES + i][mip]; this.t1 = TABLES[bank * FRAMES + i + 1][mip];
    this.jump = 0;
    if (ta === M_SYNC || tb === M_SYNC) {
      const e = warp(tb, db, warp(ta, da, 0.9999999, 0), 0), s = warp(tb, db, warp(ta, da, 0, 0), 0);
      this.jump = 0.5 * (this.read(s) - this.read(e));
    }
  }
  read(q) {
    const a = look(this.t0, q);
    return a + (look(this.t1, q) - a) * this.mix;
  }
  tick(ta, da, tb, db, cross) {
    if (!this.bent) return this.plain();
    let ma = cross, mb = cross;
    if (this.isFm[0]) { let m = this.mph[0] + this.md[0]; if (m >= 1) m -= 1; this.mph[0] = m; ma = look(SINE, m); }
    if (this.isFm[1]) { let m = this.mph[1] + this.md[1]; if (m >= 1) m -= 1; this.mph[1] = m; mb = look(SINE, m); }
    let y = 0;
    for (let c = 0; c < this.n; c++) {
      let q, d = this.dt;
      if (c === 0 || this.stack) {
        d *= this.det[c];
        q = this.ph[c] + d; if (q >= 1) q -= 1;
        this.ph[c] = q;
      } else q = this.ph[0];
      if (c & 1) { q += this.off; if (q >= 1) q -= 1; }
      let v = this.jump !== 0 ? this.jump * blep(q, d) : 0;
      if (ta) q = warp(ta, da, q, ma);
      if (tb) q = warp(tb, db, q, mb);
      v += this.read(q);
      y += c === 0 ? v : v * this.lev;
    }
    return y * this.norm;
  }
  // Nothing bends the phase (off, stack, phase): the same reads without the
  // chain, which is most patches' oscillators and most of the cost.
  plain() {
    const ph = this.ph, det = this.det, dt = this.dt, t0 = this.t0, t1 = this.t1, mix = this.mix;
    let q = ph[0] + dt; if (q >= 1) q -= 1; ph[0] = q;
    let x = q * TN, i = x | 0, f = x - i;
    let a = t0[i] + (t0[i + 1] - t0[i]) * f, b = t1[i] + (t1[i + 1] - t1[i]) * f;
    const y = a + (b - a) * mix;
    if (this.n === 1) return y;
    let sum = 0;
    for (let c = 1; c < this.n; c++) {
      if (this.stack) { q = ph[c] + dt * det[c]; if (q >= 1) q -= 1; ph[c] = q; } else q = ph[0];
      if (c & 1) { q += this.off; if (q >= 1) q -= 1; }
      x = q * TN; i = x | 0; f = x - i;
      a = t0[i] + (t0[i + 1] - t0[i]) * f; b = t1[i] + (t1[i + 1] - t1[i]) * f;
      sum += a + (b - a) * mix;
    }
    return (y + sum * this.lev) * this.norm;
  }
  scatter() {
    for (let c = 0; c < NC; c++) this.ph[c] = Math.random();
    this.mph[0] = this.ph[0]; this.mph[1] = this.ph[0];
  }
}

// ---- the filters --------------------------------------------------------------
const FTYPES = ["lp24", "lp12", "bp", "hp", "vowel"];
// u o a e i: the first three formants of a middling voice.
const VOW = [[320, 800, 2250], [450, 850, 2500], [750, 1150, 2600], [450, 1850, 2600], [290, 2200, 3000]];
const VOW_G = [1, 0.7, 0.4];

class Voice {
  constructor(i) {
    this.o1 = new Osc(); this.o2 = new Osc();
    this.ph3 = 0;
    this.env = 0; this.stage = 0;         // 0 idle 1 attack 2 decay 3 release
    this.fe = 0; this.fst = 0;
    this.logF = 8; this.logT = 8; this.glideC = 1;
    this.id = 0; this.held = false; this.vel = 1;
    this.s = new Float64Array(4);         // the ladder's poles
    this.v = new Float64Array(6);         // the vowel's three SVFs
    this.b1 = 0; this.b2 = 0;             // filter 2
    this.g1 = -1; this.g2 = -1;           // last block's coefficients
    this.vg = new Float64Array(3);
    // Where this voice sits when the width is up. The first is the middle, so
    // a line stays put and a chord spreads.
    this.seat = [0, -0.55, 0.55, -0.9, 0.9, -0.3, 0.3, 0][i];
  }
  active() { return this.stage !== 0; }
  clear() {
    this.s.fill(0); this.v.fill(0); this.b1 = 0; this.b2 = 0; this.g1 = -1; this.g2 = -1;
    this.fe = 0;
  }
}

class ManifoldProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    const p = (name, defaultValue, minValue = 0, maxValue = 1, automationRate = "k-rate") => ({ name, defaultValue, minValue, maxValue, automationRate });
    return [
      // The four track sliders: osc 1's scan / filter 1's cutoff / mutate / decay.
      p("scan1", 0.5, 0, 1, "a-rate"), p("cut", 0.5, 0, 1, "a-rate"), p("mutate", 0.5, 0, 1, "a-rate"), p("decay", 0.4),
      // The mixer: the three oscillators and the noise.
      p("osc1", 0.55), p("osc2", 0.45), p("osc3", 0.35), p("osc4", 0.4),
      // The panel.
      p("scan2", 0.3), p("tune2", 0, -24, 24), p("fine2", 6, -50, 50), p("tune3", -12, -24, 24),
      p("mut1", 0.3), p("mut2", 0), p("mut3", 0.25), p("mut4", 0), p("ring", 0),
      p("drive", 0.15), p("reso", 0.2), p("fenv", 0.35, -1, 1), p("track", 0.3),
      p("cut2", 1), p("reso2", 0.1), p("morph2", 0),
      p("fatk", 0.05), p("fdec", 0.45), p("fsus", 0.3), p("frel", 0.4),
      p("escan", 0, -1, 1), p("emut", 0, -1, 1),
      p("atk", 0.05), p("sus", 0.75), p("rel", 0.35), p("width", 0.4),
    ];
  }

  constructor() {
    super();
    const sr = this.sr = sampleRate;
    this.sr2 = sr * 2;
    this.alive = true;
    this.queue = new EventQueue();
    this.voices = [];
    for (let i = 0; i < NV; i++) this.voices.push(new Voice(i));
    this.glideSec = 0;
    this.mono = false;
    this.stkId = new Float64Array(STACK);
    this.stkF = new Float64Array(STACK);
    this.stkN = 0;
    this.bank1 = 0; this.bank2 = 2; this.wave3 = 0;
    this.mt = [M_STACK, 0, M_FM, 0];
    this.ftype = 0; this.route = 0;
    this.L = new Float64Array(BLK * 2); this.R = new Float64Array(BLK * 2);
    this.nz = new Float64Array(BLK * 2);
    // Smoothed controls: 5ms, so a slider or a stepped lane does not zip.
    this.sm = new Float64Array(4).fill(-1);
    this.smC = 1 - Math.exp(-BLK / (0.005 * sr));
    // The decimator: a 4-pole Butterworth at 0.42 sr, two biquads a side.
    this.dc = [];
    for (const qk of [0.5411961, 1.3065630]) {
      const w = Math.tan(Math.PI * 0.42 * sr / this.sr2), w2 = w * w, a0 = 1 + w / qk + w2;
      this.dc.push([w2 / a0, (2 * (w2 - 1)) / a0, (1 - w / qk + w2) / a0]);
    }
    this.dz = [new Float64Array(6), new Float64Array(6)];   // z1 z2 per biquad, then the DC blocker
    this.allOff = undefined;
    this.port.onmessage = (e) => this.onMessage(e.data);
  }

  onMessage(m) {
    if (!m) return;
    if (m.type === "note") {
      if (this.queue.len > 256) this.queue.dropOldest();
      const at = Math.max(0, Math.round(m.when * this.sr));
      this.queue.push(at, false, m.id, m.note, m.freq, m.vel, m.glide);
      this.queue.push(at + Math.max(1, Math.round(m.dur * this.sr)), true, m.id, 0, 0, 0, 0);
    } else if (m.type === "noteoff") {
      // One live key let go (keyTail.js), at its own time.
      this.queue.push(Math.max(0, Math.round(m.when * this.sr)), true, m.id, 0, 0, 0, 0);
    } else if (m.type === "off") {
      const at = Math.max(0, Math.round(m.when * this.sr));
      this.queue.keepOffsBefore(at);
      this.allOff = at;
    } else if (m.type === "set") {
      if (m.glide !== undefined) this.glideSec = Math.max(0, +m.glide || 0);
      if (m.mode !== undefined) {
        const mono = m.mode === "mono";
        if (mono !== this.mono) { this.mono = mono; this.stkN = 0; this.releaseAll(); }
      }
      const idx = (list, v) => Math.max(0, list.indexOf(v));
      if (m.bank1 !== undefined) this.bank1 = idx(BANKS, m.bank1);
      if (m.bank2 !== undefined) this.bank2 = idx(BANKS, m.bank2);
      if (m.wave3 !== undefined) this.wave3 = m.wave3 === "tri" ? 1 : (m.wave3 === "saw" ? 3 : (m.wave3 === "square" ? 5 : 0));
      for (let i = 0; i < 4; i++) if (m["type" + (i + 1)] !== undefined) this.mt[i] = idx(MUTS, m["type" + (i + 1)]);
      if (m.ftype !== undefined) {
        const f = idx(FTYPES, m.ftype);
        if (f !== this.ftype) { this.ftype = f; for (const v of this.voices) { v.s.fill(0); v.v.fill(0); } }
      }
      if (m.route !== undefined) this.route = m.route === "parallel" ? 1 : (m.route === "split" ? 2 : 0);
    } else if (m.type === "dispose") {
      this.alive = false;
    }
  }

  glideTo(v, freq, glide) {
    v.logT = Math.log2(freq);
    if (glide <= 0) { v.logF = v.logT; v.glideC = 1; }
    else v.glideC = 1 - Math.exp(-3 / Math.max(1, glide * this.sr / BLK));
  }

  start(v, ev) {
    v.id = ev.id; v.held = true; v.vel = ev.vel;
    // Free-running: an idle voice starts wherever its oscillators happen to
    // be; a ringing one keeps its phases and envelopes, so nothing steps.
    if (v.stage === 0) { v.clear(); v.o1.scatter(); v.o2.scatter(); v.ph3 = Math.random(); }
    v.stage = 1; v.fst = 1;
  }

  noteOn(ev) {
    const glide = ev.glide > 0 ? ev.glide : this.glideSec;
    if (this.mono) {
      const v = this.voices[0];
      if (this.stkN >= STACK) { this.stkId.copyWithin(0, 1); this.stkF.copyWithin(0, 1); this.stkN--; }
      this.stkId[this.stkN] = ev.id; this.stkF[this.stkN] = ev.freq; this.stkN++;
      if (v.held && v.stage !== 0) {
        // Legato: slide there, the envelopes carrying on.
        this.glideTo(v, ev.freq, glide);
        v.id = ev.id; v.vel = ev.vel;
        return;
      }
      this.glideTo(v, ev.freq, v.stage !== 0 ? glide : 0);
      this.start(v, ev);
      return;
    }
    let pick = -1;
    for (let i = 0; i < NV; i++) if (!this.voices[i].active()) { pick = i; break; }
    if (pick < 0) {
      let best = Infinity;
      for (let i = 0; i < NV; i++) {
        const v = this.voices[i], score = (v.held ? 10 : 0) + v.env;
        if (score < best) { best = score; pick = i; }
      }
    }
    const v = this.voices[pick];
    this.glideTo(v, ev.freq, v.stage !== 0 ? glide : 0);
    this.start(v, ev);
  }

  noteOff(id) {
    if (this.mono) {
      let j = -1;
      for (let i = 0; i < this.stkN; i++) if (this.stkId[i] === id) { j = i; break; }
      if (j < 0) return;
      const wasTop = j === this.stkN - 1;
      this.stkId.copyWithin(j, j + 1, this.stkN); this.stkF.copyWithin(j, j + 1, this.stkN);
      this.stkN--;
      if (!wasTop) return;
      const v = this.voices[0];
      if (this.stkN > 0) {
        this.glideTo(v, this.stkF[this.stkN - 1], this.glideSec);
        v.id = this.stkId[this.stkN - 1];
      } else v.held = false;
      return;
    }
    for (const v of this.voices) if (v.held && v.id === id) v.held = false;
  }

  releaseAll() {
    this.stkN = 0;
    for (const v of this.voices) v.held = false;
  }

  process(inputs, outputs, params) {
    if (!this.alive) return false;
    const out = outputs[0];
    if (!out || !out.length) return true;
    const oL = out[0], oR = out.length > 1 ? out[1] : null;
    const n128 = oL.length, sr = this.sr, sr2 = this.sr2, P = params;
    const kv = (p) => p[0];
    const clamp01 = (x) => (x < 0 ? 0 : (x > 1 ? 1 : x));

    const L1 = kv(P.osc1), L2 = kv(P.osc2), L3 = kv(P.osc3), nl = kv(P.osc4);
    const Ln = nl * nl * 0.3;                       // squared: the slider's default is a hiss otherwise
    const rg = kv(P.ring), Lr = rg * rg * 2;
    const r2 = (kv(P.tune2) + kv(P.fine2) / 100) / 12, r3 = kv(P.tune3) / 12;
    const M = [kv(P.mut1), kv(P.mut2), kv(P.mut3), kv(P.mut4)];
    const drv = kv(P.drive), reso = kv(P.reso), fenv = kv(P.fenv) * 6, track = kv(P.track);
    const reso2 = kv(P.reso2), m2 = kv(P.morph2);
    const escan = kv(P.escan), emut = kv(P.emut);
    const sus = kv(P.sus), fsus = kv(P.fsus), width = kv(P.width);
    // Attack 1ms..10s, release 5ms..10s, exponential in the knob; the decay
    // slider 50ms..2s as on the other synths, the filter's 5ms..10s.
    const attC = 1 - Math.exp(-1.6 / (0.001 * Math.pow(10, 4 * kv(P.atk)) * sr2));
    const decC = Math.exp(-4 / ((0.05 + 2 * kv(P.decay)) * sr2));
    const relC = Math.exp(-4 / (0.005 * Math.pow(2000, kv(P.rel)) * sr2));
    const fattC = 1 - Math.exp(-1.6 / (0.001 * Math.pow(10, 4 * kv(P.fatk)) * sr2));
    const fdecC = Math.exp(-4 / (0.005 * Math.pow(2000, kv(P.fdec)) * sr2));
    const frelC = Math.exp(-4 / (0.005 * Math.pow(2000, kv(P.frel)) * sr2));
    // The drive into filter 1: up to 26dB, mostly given back after.
    const pre = 0.6 * Math.pow(10, 1.3 * drv), post = 1 / (0.6 * Math.pow(10, 0.95 * drv));
    const kq = 4.1 * reso;                          // self-oscillates near the top
    const comp = 1 + 0.45 * kq;                     // the lows a ladder's feedback takes, part given back
    const k2 = 2 - 1.92 * reso2;
    const lpM = m2 < 0.5 ? 1 - 2 * m2 : 0, hpM = m2 > 0.5 ? 2 * m2 - 1 : 0, bpM = 1 - lpM - hpM;
    const ta = this.mt[0], tb = this.mt[1], tc = this.mt[2], td = this.mt[3];
    const ftype = this.ftype, route = this.route;

    for (let base = 0; base < n128; base += BLK) {
      const blk = Math.min(BLK, n128 - base), n2 = blk * 2;
      const at = currentFrame + base;
      if (this.allOff !== undefined && at >= this.allOff) { this.releaseAll(); this.allOff = undefined; }
      while (this.queue.len && this.queue.headAt() <= at) {
        const ev = this.queue.shift();
        if (ev.off) this.noteOff(ev.id); else this.noteOn(ev);
      }
      const ar = (p) => (p.length > 1 ? p[base] : p[0]);
      const sm = this.sm;
      const target = [ar(P.scan1), kv(P.scan2), ar(P.cut), kv(P.cut2)];
      for (let i = 0; i < 4; i++) sm[i] = sm[i] < 0 ? target[i] : sm[i] + (target[i] - sm[i]) * this.smC;
      const mutate = ar(P.mutate) * 2;

      let any = false;
      for (const v of this.voices) if (v.stage !== 0) { any = true; break; }
      if (!any) {
        for (let i = 0; i < blk; i++) { oL[base + i] = 0; if (oR) oR[base + i] = 0; }
        this.dz[0].fill(0); this.dz[1].fill(0);
        continue;
      }
      const L = this.L, R = this.R, nz = this.nz;
      for (let i = 0; i < n2; i++) { L[i] = 0; R[i] = 0; nz[i] = Math.random() * 2 - 1; }

      const G2 = Math.tan(Math.PI * Math.min(0.45 * sr2, 20 * Math.pow(2, 10 * sm[3])) / sr2);

      for (let vi = 0; vi < NV; vi++) {
        const v = this.voices[vi];
        if (v.stage === 0) continue;
        if (v.glideC < 1) {
          v.logF += (v.logT - v.logF) * v.glideC;
          if (Math.abs(v.logT - v.logF) < 1e-5) { v.logF = v.logT; v.glideC = 1; }
        }
        // ---- this block's oscillators, with the filter envelope on them ----
        const mk = Math.max(0, mutate + emut * 2 * v.fe);
        const da = clamp01(M[0] * mk), db = clamp01(M[1] * mk), dc = clamp01(M[2] * mk), dd = clamp01(M[3] * mk);
        const f1 = Math.pow(2, v.logF), f2 = f1 * Math.pow(2, r2), f3 = f1 * Math.pow(2, r3);
        const o1 = v.o1, o2 = v.o2;
        o1.plan(f1, sr, this.bank1, clamp01(sm[0] + escan * v.fe), ta, da, tb, db);
        o2.plan(f2, sr, this.bank2, clamp01(sm[1] + escan * v.fe), tc, dc, td, dd);
        const t3 = TABLES[this.wave3][mipFor(f3, sr)], d3 = f3 / sr2;

        // ---- this block's filter ----
        // Velocity opens the envelope: a soft note gets 40% of the sweep.
        const oct = 10 * sm[2] + fenv * v.fe * (0.4 + 0.6 * v.vel);
        let g1 = 0;
        if (ftype === 4) {
          let x = clamp01(oct / 10) * 4; const i = Math.min(3, x | 0); x -= i;
          for (let k = 0; k < 3; k++) v.vg[k] = Math.tan(Math.PI * VOW[i][k] * Math.pow(VOW[i + 1][k] / VOW[i][k], x) / sr2);
        } else {
          let hzc = 20 * Math.pow(2, oct + track * (v.logF - 8.0313597));
          if (hzc < 20) hzc = 20; else if (hzc > 20000) hzc = 20000;
          g1 = Math.tan(Math.PI * hzc / sr2);
        }
        if (v.g1 < 0) v.g1 = g1;
        if (v.g2 < 0) v.g2 = G2;
        const s1 = (g1 - v.g1) / n2, s2 = (G2 - v.g2) / n2;
        const vq = 1 / (4 + 16 * reso), vk = 2.2 * vq * (1 + 1.6 * reso);
        const pan = v.seat * width;
        const lv = v.vel * 0.58 * Math.sqrt(1 - Math.max(0, pan)), rv = v.vel * 0.58 * Math.sqrt(1 + Math.min(0, pan));
        const S = v.s, V = v.v;
        let ga = v.g1, gb = v.g2;

        for (let i = 0; i < n2; i++) {
          // ---- the envelopes ----
          if (!v.held) { if (v.stage !== 0) v.stage = 3; if (v.fst !== 0) v.fst = 3; }
          if (v.stage === 1) { v.env += (1.25 - v.env) * attC; if (v.env >= 1) { v.env = 1; v.stage = 2; } }
          else if (v.stage === 2) v.env = sus + (v.env - sus) * decC;
          else if (v.stage === 3) { v.env *= relC; if (v.env < 1e-5) { v.env = 0; v.stage = 0; v.fst = 0; } }
          if (v.fst === 1) { v.fe += (1.25 - v.fe) * fattC; if (v.fe >= 1) { v.fe = 1; v.fst = 2; } }
          else if (v.fst === 2) v.fe = fsus + (v.fe - fsus) * fdecC;
          else if (v.fst === 3) v.fe *= frelC;

          // ---- the oscillators; osc 3 first, since cross reads it ----
          let p = v.ph3 + d3; if (p >= 1) p -= 1; v.ph3 = p;
          const y3 = look(t3, p), xm = y3 * 1.41;
          const y1 = o1.tick(ta, da, tb, db, xm), y2 = o2.tick(tc, dc, td, dd, xm);
          let a = y1 * L1 + y3 * L3, b = y2 * L2 + nz[i] * Ln + y1 * y2 * Lr;
          if (route !== 2) { a += b; b = a; }

          // ---- filter 1 ----
          let x = a * pre, y;
          ga += s1;
          if (ftype === 4) {
            x = tanhA(x); y = 0;
            for (let k = 0; k < 3; k++) {
              const g = v.vg[k], h = 1 / (1 + g * (g + vq)), z1 = V[k * 2], z2 = V[k * 2 + 1];
              const bp = h * (z1 + g * (x - z2)), lp = z2 + g * bp;
              V[k * 2] = 2 * bp - z1; V[k * 2 + 1] = 2 * lp - z2;
              y += bp * vk * 0.75 * VOW_G[k];
            }
          } else {
            const h = 1 / (1 + ga), G = ga * h;
            const est = h * (G * (G * (G * S[0] + S[1]) + S[2]) + S[3]);
            const u = tanhA((x * comp - kq * est) / (1 + kq * G * G * G * G));
            let t = (u - S[0]) * G; const a1 = t + S[0]; S[0] = a1 + t;
            t = (a1 - S[1]) * G; const a2 = t + S[1]; S[1] = a2 + t;
            t = (a2 - S[2]) * G; const a3 = t + S[2]; S[2] = a3 + t;
            t = (a3 - S[3]) * G; const a4 = t + S[3]; S[3] = a4 + t;
            y = ftype === 0 ? a4 : ftype === 1 ? a2 : ftype === 2 ? 4 * (a2 - 2 * a3 + a4) : u - 4 * a1 + 6 * a2 - 4 * a3 + a4;
          }
          y *= post;

          // ---- filter 2 ----
          gb += s2;
          const in2 = route === 0 ? y : b;
          const h2 = 1 / (1 + gb * (gb + k2));
          const bp2 = h2 * (v.b1 + gb * (in2 - v.b2)), lp2 = v.b2 + gb * bp2, hp2 = in2 - k2 * bp2 - lp2;
          v.b1 = 2 * bp2 - v.b1; v.b2 = 2 * lp2 - v.b2;
          let z = lpM * lp2 + bpM * bp2 * k2 + hpM * hp2;
          if (route === 1) z = (z + y) * 0.7; else if (route === 2) z += y;

          z *= v.env;
          L[i] += z * lv; R[i] += z * rv;
        }
        v.g1 = g1; v.g2 = G2;
        if (v.stage === 0) v.held = false;
      }

      // ---- down to 1x, the DC out, and a knee so nothing passes full scale ----
      for (let ch = 0; ch < 2; ch++) {
        const o = ch ? oR : oL;
        if (!o) break;
        const bus = ch ? R : L, z = this.dz[ch], c0 = this.dc[0], c1 = this.dc[1];
        for (let i = 0; i < n2; i++) {
          let x = bus[i];
          let y = c0[0] * x + z[0]; z[0] = 2 * c0[0] * x - c0[1] * y + z[1]; z[1] = c0[0] * x - c0[2] * y;
          x = y;
          y = c1[0] * x + z[2]; z[2] = 2 * c1[0] * x - c1[1] * y + z[3]; z[3] = c1[0] * x - c1[2] * y;
          if (i & 1) {
            const w = y - z[4] + 0.9995 * z[5];
            z[4] = y; z[5] = w;
            o[base + (i >> 1)] = knee(w);
          }
        }
      }
    }
    return true;
  }
}

registerProcessor("manifold", ManifoldProcessor);
`;

/** The processor source, for test/manifold.test.js, which evaluates it
 *  against the worklet globals a test stubs, as oracle.test.js does. */
export function manifoldProcessorSource() { return MANIFOLD_PROCESSOR_SOURCE; }

const _loads = new WeakMap();
const _ready = new WeakSet();

/**
 * Register the processor on this context. Called at init() so the await on
 * the play path has already resolved by the time a voice is built.
 * @param {BaseAudioContext} ctx @returns {Promise<void>}
 */
export function loadManifoldWorklet(ctx) {
  if (!ctx?.audioWorklet) return Promise.reject(new Error("no AudioWorklet"));
  let p = _loads.get(ctx);
  if (!p) {
    const url = URL.createObjectURL(new Blob([MANIFOLD_PROCESSOR_SOURCE], { type: "text/javascript" }));
    p = ctx.audioWorklet.addModule(url)
      .then(() => { URL.revokeObjectURL(url); _ready.add(ctx); })
      .catch((e) => { URL.revokeObjectURL(url); _loads.delete(ctx); throw e; });
    _loads.set(ctx, p);
  }
  return p;
}

/** Has the processor finished registering on this context? */
export function manifoldReady(ctx) { return !!ctx && _ready.has(ctx); }

// ---- the panel ----------------------------------------------------------
// Keys are `mfd` + short key -> `manifold_<short>` / `manifold.<short>`. The
// lists, the ranges, the defaults and the patches are data in engineData.js;
// re-exported here.
import { MANIFOLD_MOD_KEYS, MANIFOLD_SEL_KEYS } from "./engineData.js";
export {
  MANIFOLD_NUM_CTLS, MANIFOLD_SEL_CTLS, MANIFOLD_MOD_KEYS, MANIFOLD_NUM_KEYS, MANIFOLD_SEL_KEYS,
  MANIFOLD_MOD_RANGE, MANIFOLD_MOD_LABELS, MANIFOLD_DEFAULTS, manifoldFromUnit,
  MANIFOLD_TONE_NAMES, manifoldToneDescription, manifoldTone, MANIFOLD_MUT_TIPS,
} from "./engineData.js";

// Tone wrappers don't accept a native connect() — unwrap to the node underneath.
const nativeIn = (node) => node?.input?.input ?? node?.input ?? node;

/**
 * Build the manifold voice. Returns null when the worklet isn't registered
 * yet, so the caller can fall back rather than leave the track silent.
 * @param {*} output Tone node the voice writes into.
 */
export function buildManifoldVoice(output) {
  const ctx = Tone.getContext().rawContext;
  if (!manifoldReady(ctx)) { loadManifoldWorklet(ctx).catch(() => {}); return null; }

  let node;
  try {
    node = new AudioWorkletNode(ctx, "manifold",
      { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
  } catch (e) {
    console.warn("manifold worklet node failed", e);
    return null;
  }
  node.connect(nativeIn(output));

  const PARAM_OF = {
    harm: "scan1", timb: "cut", morph: "mutate", decay: "decay",
    osc1: "osc1", osc2: "osc2", osc3: "osc3", osc4: "osc4",
  };
  for (const k of MANIFOLD_MOD_KEYS) PARAM_OF[`mfd${k}`] = k;

  const SEL = new Set(MANIFOLD_SEL_KEYS);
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
      if (SEL.has(key)) { post({ type: "set", [key.slice(3)]: String(val) }); return; }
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
    lastNoteId: () => noteId,
    releaseNote: (id, time) => post({ type: "noteoff", id, when: Math.max(Number(time) || 0, ctx.currentTime) }),
  };
}
