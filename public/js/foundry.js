// ---- foundry: one voice, eight machines ----------------------------------------
// The studio's machine synth, on the plan of the Elektron Monomachine: a track
// is one voice, what makes its sound is a MACHINE you swap, and every machine
// runs through the same amp, drive and band filter. The machines' insides, the
// waves, the names and the patches are ours. Its LFOs and parameter locks are
// the studio's own (LFOs, lanes, p-lock), and its delay is the rack's.
//
//   MACHINE ─▶ DRIVE ─▶ HIGHPASS (base) ─▶ LOWPASS (base + width) ─▶ AMP ─▶ (Σ) ─▶ RATE
//   swarm pulse stack chip      ▲                ▲                    ▲
//   table fm strike throat      └── FILTER ENV ──┘        attack, hold, decay, release
//
// - **Three sliders belong to the machine**: shape, edge and body mean what the
//   machine says they do (FOUNDRY_MACHINE_TIPS, engineData.js). The fourth is
//   the amp's decay, and all the way up a note holds.
// - **The filter is a band**: `base` is a 4-pole highpass and `wid` is how many
//   octaves above it a 4-pole lowpass sits, so moving the base alone slides a
//   window through the sound. The envelope moves either, up or down.
// - **`rate` is a sample and hold with no filter in front of it**, on the sum:
//   the aliasing is the effect. Everywhere else it is kept out: machines run at
//   2x, edges carry a two-point BLEP (a hard sync's too), the table's waves are
//   band-limited an octave at a time.
// - **It is mono, down the middle**, one voice with legato slides. `mode` poly
//   gives it six voices for chords.
//
// The processor source is a string registered from a Blob URL, like every
// other worklet here. Keep backticks and dollar-brace out of it.

const FOUNDRY_PROCESSOR_SOURCE = `
const NV = 6;
const BLK = 16;
const QCAP = 1024;
const TAU = 6.283185307179586;
const STACK = 16;

function tanhA(x) {
  if (x > 3) return 1;
  if (x < -3) return -1;
  const x2 = x * x;
  return x * (27 + x2) / (27 + 9 * x2);
}
// The output stage's knee: a wire to 0.75, a smooth bend to 1.
function knee(x) {
  const a = x < 0 ? -x : x;
  if (a <= 0.75) return x;
  const y = 0.75 + 0.25 * tanhA((a - 0.75) * 4);
  return x < 0 ? -y : y;
}
function clamp01(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
// The two-point BLEP for a plain wrap at phase 0.
function blep(p, dt) {
  if (p < dt) { const x = p / dt; return x + x - x * x - 1; }
  if (p > 1 - dt) { const x = (p - 1) / dt; return x * x + x + x + 1; }
  return 0;
}
function sawAt(p, dt) { return 2 * p - 1 - blep(p, dt); }
// A pulse of width w, its mean off.
function pulseAt(p, dt, w) {
  let q = p - w; if (q < 0) q += 1;
  return (p < w ? 1 : -1) + blep(p, dt) - blep(q, dt) - (2 * w - 1);
}

const MACHINES = { swarm: 0, pulse: 1, stack: 2, chip: 3, table: 4, fm: 5, strike: 6, throat: 7 };

// ---- swarm: seven saws, in cents at full detune -------------------------------
const SWARM = [0, -11, 12, -31, 29, -52, 55];
// ---- stack: four voices of a chord --------------------------------------------
const CHORDS = [
  [0, 0, 0, 0], [0, 12, 0, 12], [0, 7, 12, 19], [0, 3, 7, 12], [0, 4, 7, 12],
  [0, 5, 7, 12], [0, 3, 7, 10], [0, 4, 7, 11],
];
const STACK_CENTS = [-9, 7, -4, 11];
// ---- fm: the modulator's ratios -----------------------------------------------
const RATIOS = [0.5, 1, 2, 3, 4, 5, 7, 9, 11, 14];
// ---- throat: four formants a vowel --------------------------------------------
const VOWELS = [
  [300, 870, 2240, 3200], [570, 840, 2410, 3300], [730, 1090, 2440, 3400],
  [530, 1840, 2480, 3500], [270, 2290, 3010, 3700],
];
const FORM_BW = [80, 100, 140, 200];
const FORM_AMP = [1, 0.7, 0.4, 0.25];

// ---- the table: sixteen waves from formulas -----------------------------------
// Each is a list of harmonics, h = 1..128, summed again for every octave up with
// the top ones left off. Kept in 8 bits, which is the grain of it.
const TLEN = 1024;
const TMIPS = 8;
const TWAVES = [
  (h) => h === 1 ? 1 : 0,
  (h) => h % 2 ? (h % 4 === 1 ? 1 : -1) / (h * h) : 0,
  (h) => h % 2 ? 1 / h : 0,
  (h) => 1 / h,
  (h) => (h === 1 || h === 2 || h === 4 || h === 8 || h === 16) ? 1 / Math.sqrt(h) : 0,
  (h) => h % 3 === 1 ? 1 / h : 0,
  (h) => h % 2 ? 1 / Math.sqrt(h) * Math.exp(-h / 9) : 0,
  (h) => Math.exp(-(h - 4) * (h - 4) / 3) + (h === 1 ? 0.6 : 0),
  (h) => Math.exp(-(h - 7) * (h - 7) / 5) + (h === 1 ? 0.6 : 0) + (h === 2 ? 0.3 : 0),
  (h) => Math.exp(-(h - 12) * (h - 12) / 8) + (h === 1 ? 0.7 : 0),
  (h) => (h % 4 === 1 ? 1 : 0) / Math.pow(h, 0.6),
  (h) => [2, 3, 5, 7, 11, 13, 17, 19, 23].includes(h) || h === 1 ? 1 / Math.pow(h, 0.5) : 0,
  (h) => h <= 24 ? (h % 2 ? 1 : -1) * 0.5 : 0,
  (h) => (h === 1 ? 1 : 0) + (h > 9 && h < 20 ? 0.35 : 0),
  (h) => Math.abs(Math.sin(h * 1.7)) / Math.pow(h, 0.7),
  (h) => (h === 1 ? 0.8 : 0) + (h >= 16 && h <= 40 && h % 3 === 0 ? 0.4 : 0),
];
const TABLES = (() => {
  const sin = new Float64Array(TLEN);
  for (let i = 0; i < TLEN; i++) sin[i] = Math.sin(TAU * i / TLEN);
  return TWAVES.map((fn) => {
    const mips = [];
    let gain = 1;
    for (let m = 0; m < TMIPS; m++) {
      const top = 128 >> m, sum = new Float64Array(TLEN);
      for (let h = 1; h <= top; h++) {
        const a = fn(h);
        if (Math.abs(a) < 1e-4) continue;
        for (let i = 0; i < TLEN; i++) sum[i] += a * sin[(i * h) & (TLEN - 1)];
      }
      if (m === 0) {
        let pk = 0, sq = 0;
        for (const x of sum) { pk = Math.max(pk, Math.abs(x)); sq += x * x; }
        gain = Math.min(1 / pk, 0.6 / Math.sqrt(sq / TLEN));
      }
      const t = new Float32Array(TLEN + 1);
      for (let i = 0; i < TLEN; i++) t[i] = Math.round(sum[i] * gain * 127) / 127;
      t[TLEN] = t[0];
      mips.push(t);
    }
    return mips;
  });
})();
function readTable(t, p) {
  const x = p * TLEN, i = x | 0;
  return t[i] + (t[i + 1] - t[i]) * (x - i);
}

// ---- the event queue ------------------------------------------------------
// The same allocation-free queue as oracle.js / ladder.js: parallel typed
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

class Voice {
  constructor() {
    this.ph = new Float64Array(8);           // the machine's phases, 0..1
    this.z = new Float64Array(8);            // the throat's formants
    this.f = new Float64Array(8);            // the band filter: hp, hp, lp, lp
    this.fb1 = 0; this.fb2 = 0;              // the fm modulator's last two
    this.hold1 = 0;                          // chip: the sample held back for its BLEP
    this.src = 0;                            // throat: the glottal rounding
    this.env = 0; this.stage = 0;            // 0 idle 1 attack 2 hold 3 decay 4 release
    this.left = 0;                           // samples of hold left
    this.fenv = 0; this.fup = false;
    this.menv = 0; this.mk = 0;              // strike: the modulators' decay, rounded
    this.cb = -1; this.cw = 0;               // the filter's place, smoothed
    this.logF = 8; this.logT = 8; this.glideC = 1;
    this.id = 0; this.held = false; this.vel = 1;
  }
  active() { return this.stage !== 0; }
}

class FoundryProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    const a = (name, defaultValue) => ({ name, defaultValue, minValue: 0, maxValue: 1, automationRate: "a-rate" });
    const k = (name, defaultValue, minValue, maxValue) => ({ name, defaultValue, minValue: minValue || 0, maxValue: maxValue || 1, automationRate: "k-rate" });
    return [
      // The four track sliders: the machine's three, and the amp's decay.
      a("shape", 0.5), a("edge", 0.5), a("body", 0.5), k("decay", 0.4),
      // The panel.
      k("tune", 0, -24, 24), k("dist", 0.1),
      k("base", 0), k("wid", 0.75), k("hpq", 0), k("lpq", 0.15), k("key", 0.2),
      k("fatk", 0), k("fdec", 0.4), k("bofs", 0, -1), k("wofs", 0.2, -1),
      k("atk", 0), k("hold", 0.2), k("rel", 0.2), k("vel", 0.5), k("rate", 0),
    ];
  }

  constructor() {
    super();
    this.sr = sampleRate;
    this.sr2 = sampleRate * 2;
    this.alive = true;
    this.queue = new EventQueue();
    this.voices = [];
    for (let i = 0; i < NV; i++) this.voices.push(new Voice());
    this.glideSec = 0;
    this.mono = true;
    this.machine = 0;
    this.stkId = new Float64Array(STACK);
    this.stkF = new Float64Array(STACK);
    this.stkN = 0;
    this.bus = new Float64Array(BLK * 2);
    this.vb = new Float64Array(BLK * 2);
    // The decimator: a 4-pole Butterworth at 0.42 sr, from 2x, as two biquads.
    const w = Math.tan(Math.PI * 0.42 * this.sr / this.sr2), w2 = w * w;
    this.dec = [0.541196, 1.306563].map((q) => {
      const a0 = 1 + w / q + w2;
      return [w2 / a0, 2 * (w2 - 1) / a0, (1 - w / q + w2) / a0];
    });
    this.zM = new Float64Array(4);
    this.shP = 1; this.shV = 0;              // the rate reducer's clock and its hold
    this.quiet = 0; this.clean = true;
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
        const mono = m.mode !== "poly";
        if (mono !== this.mono) { this.mono = mono; this.releaseAll(); }
      }
      if (m.machine !== undefined) {
        const n = MACHINES[m.machine];
        this.machine = n === undefined ? 0 : n;
      }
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
    if (v.stage === 0) {
      // From silence: free running saws, everything else from the top.
      for (let i = 0; i < 8; i++) v.ph[i] = this.machine === 0 || this.machine === 2 ? Math.random() : 0;
      v.z.fill(0); v.f.fill(0);
      v.fb1 = 0; v.fb2 = 0; v.hold1 = 0; v.src = 0;
      v.env = 0; v.fenv = 0; v.mk = 0; v.cb = -1;
    }
    v.stage = 1; v.fup = true; v.menv = 1;
  }

  noteOn(ev) {
    const glide = ev.glide > 0 ? ev.glide : this.glideSec;
    if (this.mono) {
      const v = this.voices[0];
      if (this.stkN >= STACK) {
        this.stkId.copyWithin(0, 1); this.stkF.copyWithin(0, 1); this.stkN--;
      }
      this.stkId[this.stkN] = ev.id; this.stkF[this.stkN] = ev.freq; this.stkN++;
      if (v.held && v.stage !== 0) {
        // Legato: slide there, no new envelopes.
        this.glideTo(v, ev.freq, glide);
        v.id = ev.id; v.vel = ev.vel;
        return;
      }
      this.glideTo(v, ev.freq, v.stage !== 0 ? glide : 0);
      this.start(v, ev);
      return;
    }
    // A free voice, else the quietest one being stolen.
    let pick = -1;
    for (let i = 0; i < NV; i++) if (!this.voices[i].active()) { pick = i; break; }
    if (pick < 0) {
      let best = Infinity;
      for (let i = 0; i < NV; i++) {
        const v = this.voices[i];
        const score = (v.held ? 10 : 0) + v.env;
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
      const v = this.voices[0];
      if (this.stkN === 0) v.held = false;
      else if (wasTop) {
        // Back to the note still held.
        this.glideTo(v, this.stkF[this.stkN - 1], this.glideSec);
        v.id = this.stkId[this.stkN - 1];
      }
      return;
    }
    for (const v of this.voices) if (v.held && v.id === id) v.held = false;
  }

  releaseAll() {
    this.stkN = 0;
    for (const v of this.voices) v.held = false;
  }

  decimate(z, a, b) {
    // Two samples at 2x in, one out.
    let y = 0;
    for (let k = 0; k < 2; k++) {
      y = k === 0 ? a : b;
      for (let s = 0; s < 2; s++) {
        const c = this.dec[s], i = s * 2;
        const x = y;
        y = c[0] * x + z[i];
        z[i] = 2 * c[0] * x - c[1] * y + z[i + 1];
        z[i + 1] = c[0] * x - c[2] * y;
      }
    }
    return y;
  }

  // ---- the machines: n samples at 2x into out, about half of full scale --------

  swarm(v, f, n, out, shape, edge, body) {
    const sr2 = this.sr2, ph = v.ph, det = shape * shape;
    const side = edge, g = 0.62 / Math.sqrt(1 + 6 * side * side + 1.2 * body * body);
    for (let i = 0; i < n; i++) out[i] = 0;
    for (let o = 0; o < 7; o++) {
      const lvl = o === 0 ? g : g * side;
      const dt = Math.min(0.45, f * Math.pow(2, SWARM[o] * det / 1200) / sr2);
      let p = ph[o];
      for (let i = 0; i < n; i++) { p += dt; if (p >= 1) p -= 1; out[i] += lvl * sawAt(p, dt); }
      ph[o] = p;
    }
    this.sub(v, f, n, out, g * body);
  }

  // A square an octave down, on the last phase.
  sub(v, f, n, out, lvl) {
    const dt = 0.5 * f / this.sr2;
    let p = v.ph[7];
    for (let i = 0; i < n; i++) { p += dt; if (p >= 1) p -= 1; out[i] += lvl * 0.8 * pulseAt(p, dt, 0.5); }
    v.ph[7] = p;
  }

  pulse(v, f, n, out, shape, edge, body) {
    // Half way is a square; either end is a sliver.
    const w = 0.04 + 0.92 * shape, ph = v.ph;
    const g = 0.5 / Math.sqrt(1 + edge + body * body);
    const d1 = Math.min(0.45, f / this.sr2), d2 = Math.min(0.45, f * Math.pow(2, 0.35 * edge * edge / 12) / this.sr2);
    let p = ph[0], q = ph[1];
    const l2 = edge > 0 ? Math.min(1, edge * 4) : 0;
    for (let i = 0; i < n; i++) {
      p += d1; if (p >= 1) p -= 1;
      q += d2; if (q >= 1) q -= 1;
      out[i] = g * (pulseAt(p, d1, w) + l2 * pulseAt(q, d2, 1 - w));
    }
    ph[0] = p; ph[1] = q;
    this.sub(v, f, n, out, g * body);
  }

  stack(v, f, n, out, shape, edge, body) {
    const ch = CHORDS[Math.min(7, Math.floor(shape * 7.999))], ph = v.ph;
    const w = 0.5 - 0.3 * Math.max(0, edge - 0.5), mix = Math.min(1, edge * 2);
    for (let i = 0; i < n; i++) out[i] = 0;
    for (let o = 0; o < 4; o++) {
      const dt = Math.min(0.45, f * Math.pow(2, (ch[o] + STACK_CENTS[o] * 2 * body * body / 100) / 12) / this.sr2);
      let p = ph[o];
      for (let i = 0; i < n; i++) {
        p += dt; if (p >= 1) p -= 1;
        // The saw falls, so its fundamental adds to the pulse's.
        out[i] += 0.4 * (mix * 0.75 * pulseAt(p, dt, w) - (1 - mix) * sawAt(p, dt));
      }
      ph[o] = p;
    }
  }

  chip(v, f, n, out, shape, edge, body) {
    // Triangle to saw to square to a sliver, hard synced to a hidden master at
    // the note, times a triangle a fifth up. Edges are found inside the sample:
    // each adds half its BLEP to the sample before, which is why one is held.
    const aSaw = shape < 0.4 ? shape / 0.4 : clamp01((0.6 - shape) / 0.2);
    const aTri = shape < 0.4 ? 1 - shape / 0.4 : 0;
    const aPul = clamp01((shape - 0.4) / 0.2);
    const w = shape < 0.6 ? 0.5 : 0.5 - 0.45 * (shape - 0.6) / 0.4;
    const dm = Math.min(0.45, f / this.sr2), ds = Math.min(0.45, dm * Math.pow(2, 3 * edge));
    const dr = Math.min(0.45, 1.5 * dm), dc = aPul * (2 * w - 1);
    const W = (p) => aTri * (p < 0.5 ? 4 * p - 1 : 3 - 4 * p) + aSaw * (1 - 2 * p) + aPul * (p < w ? 1 : -1);
    let m = v.ph[0], p = v.ph[1], r = v.ph[2], prev = v.hold1;
    let cur = 0;
    const step = (h, t) => { prev += h * t * t * 0.5; cur -= h * (1 - t) * (1 - t) * 0.5; };
    const run = (len, rest) => {
      const p1 = p + ds * len;
      if (p < w && p1 >= w && aPul > 0) step(-2 * aPul, Math.min(1, rest + (p1 - w) / ds));
      if (p1 >= 1) { step(2 * aPul + 2 * aSaw, Math.min(1, rest + (p1 - 1) / ds)); p = p1 - 1; }
      else p = p1;
    };
    for (let i = 0; i < n; i++) {
      cur = 0;
      m += dm;
      if (m >= 1) {
        m -= 1;
        const t = Math.min(1, m / dm);
        run(1 - t, t);
        step(W(0) - W(p), t);
        p = 0;
        run(t, 0);
      } else run(1, 0);
      cur += W(p) - dc;
      r += dr; if (r >= 1) r -= 1;
      const tri = r < 0.5 ? 4 * r - 1 : 3 - 4 * r;
      out[i] = 0.5 * prev * (1 - body + body * 1.6 * tri);
      prev = cur;
    }
    v.ph[0] = m; v.ph[1] = p; v.ph[2] = r; v.hold1 = prev;
  }

  table(v, f, n, out, shape, edge, body) {
    const pos = shape * 14.999, a = Math.floor(pos), fx = pos - a;
    const k = 0.5 - 0.44 * edge;                             // the bend: where half the cycle is read by
    const s1 = 0.5 / k, s2 = 0.5 / (1 - k);
    const lvl = (hz) => Math.max(0, Math.min(TMIPS - 1, Math.ceil(Math.log2(128 * hz / (0.5 * this.sr)))));
    const m1 = lvl(f * Math.sqrt(s1)), m2 = lvl(f * 0.5 * Math.sqrt(s1));
    const A = TABLES[a][m1], B = TABLES[a + 1][m1], C = TABLES[a][m2], D = TABLES[a + 1][m2];
    const d1 = Math.min(0.45, f / this.sr2), d2 = d1 * 0.5 * 1.003;
    const g = 0.62 / Math.sqrt(1 + body * body);
    let p = v.ph[0], q = v.ph[1];
    for (let i = 0; i < n; i++) {
      p += d1; if (p >= 1) p -= 1;
      q += d2; if (q >= 1) q -= 1;
      const x = p < k ? p * s1 : 0.5 + (p - k) * s2;
      const y = q < k ? q * s1 : 0.5 + (q - k) * s2;
      out[i] = g * (readTable(A, x) * (1 - fx) + readTable(B, x) * fx
        + body * (readTable(C, y) * (1 - fx) + readTable(D, y) * fx));
    }
    v.ph[0] = p; v.ph[1] = q;
  }

  // High notes take less index, or the sidebands run past the top and fold.
  indexAt(f, ratio, x) { return x * x * Math.min(9, 0.35 * this.sr / (f * Math.max(1, ratio))); }

  fm(v, f, n, out, shape, edge, body) {
    const ratio = RATIOS[Math.min(9, Math.floor(shape * 9.999))];
    const idx = this.indexAt(f, ratio, edge) / TAU, fb = 0.16 * body;
    const dc = f / this.sr2, dm = Math.min(0.45, dc * ratio);
    let c = v.ph[0], m = v.ph[1], a = v.fb1, b = v.fb2;
    for (let i = 0; i < n; i++) {
      c += dc; if (c >= 1) c -= 1;
      m += dm; if (m >= 1) m -= 1;
      const y = Math.sin(TAU * (m + fb * (a + b)));
      b = a; a = y;
      out[i] = 0.6 * Math.sin(TAU * (c + idx * y));
    }
    v.ph[0] = c; v.ph[1] = m; v.fb1 = a; v.fb2 = b;
  }

  strike(v, f, n, out, shape, edge, body) {
    // Two modulators side by side, tuned apart, dying faster than the note.
    const r1 = 0.5 * Math.pow(2, 4.5 * shape), r2 = 1.47 * r1 + 0.5;
    const i1 = this.indexAt(f, r1, edge) / TAU, i2 = 0.6 * this.indexAt(f, r2, edge) / TAU;
    const dc = f / this.sr2, d1 = Math.min(0.45, dc * r1), d2 = Math.min(0.45, dc * r2);
    const mc = Math.exp(-4 / (0.015 * Math.pow(200, body) * this.sr2));   // 15ms..3s
    const kc = 1 - Math.exp(-1 / (0.0005 * this.sr2));
    let c = v.ph[0], p = v.ph[1], q = v.ph[2];
    for (let i = 0; i < n; i++) {
      c += dc; if (c >= 1) c -= 1;
      p += d1; if (p >= 1) p -= 1;
      q += d2; if (q >= 1) q -= 1;
      v.menv *= mc;
      v.mk += (v.menv - v.mk) * kc;
      out[i] = 0.6 * Math.sin(TAU * (c + v.mk * (i1 * Math.sin(TAU * p) + i2 * v.mk * Math.sin(TAU * q))));
    }
    v.ph[0] = c; v.ph[1] = p; v.ph[2] = q;
  }

  throat(v, f, n, out, shape, edge, body) {
    const pos = shape * 3.999, a = Math.floor(pos), fx = pos - a;
    const shift = Math.pow(2, (edge - 0.5) * 1.6), dt = Math.min(0.45, f / this.sr2);
    const sc = 1 - Math.exp(-TAU * Math.min(3000, 400 + 4 * f) / this.sr2);
    const air = body * body, buzz = 1 - 0.75 * body;
    let p = v.ph[0], s = v.src;
    const src = this.srcBuf || (this.srcBuf = new Float64Array(BLK * 2));
    for (let i = 0; i < n; i++) {
      p += dt; if (p >= 1) p -= 1;
      s += (sawAt(p, dt) - s) * sc;
      src[i] = buzz * s + air * 1.3 * (Math.random() * 2 - 1);
      out[i] = 0.12 * src[i];
    }
    v.ph[0] = p; v.src = s;
    for (let b = 0; b < 4; b++) {
      const fc = Math.min(0.4 * this.sr, shift * VOWELS[a][b] * Math.pow(VOWELS[a + 1][b] / VOWELS[a][b], fx));
      const g = Math.tan(Math.PI * fc / this.sr2), k = Math.max(FORM_BW[b], 0.4 * f) / fc;
      const a1 = 1 / (1 + g * (g + k)), a2 = g * a1, amp = 2.6 * FORM_AMP[b] * k;
      let z1 = v.z[b * 2], z2 = v.z[b * 2 + 1];
      for (let i = 0; i < n; i++) {
        const v3 = src[i] - z2, bp = a1 * z1 + a2 * v3, lp = z2 + g * bp;
        z1 = 2 * bp - z1; z2 = 2 * lp - z2;
        out[i] += amp * bp;
      }
      v.z[b * 2] = z1; v.z[b * 2 + 1] = z2;
    }
  }

  // One 2-pole stage of the band filter over the buffer.
  svf(z, at, buf, n, hz, q, high) {
    const g = Math.tan(Math.PI * Math.min(0.45 * this.sr, hz) / this.sr2), k = 1 / q;
    const a1 = 1 / (1 + g * (g + k)), a2 = g * a1;
    let z1 = z[at], z2 = z[at + 1];
    for (let i = 0; i < n; i++) {
      const x = buf[i], v3 = x - z2, bp = a1 * z1 + a2 * v3, lp = z2 + g * bp;
      z1 = 2 * bp - z1; z2 = 2 * lp - z2;
      buf[i] = high ? x - k * bp - lp : lp;
    }
    z[at] = z1; z[at + 1] = z2;
  }

  process(inputs, outputs, params) {
    if (!this.alive) return false;
    const out = outputs[0];
    if (!out || !out.length) return true;
    const oL = out[0], oR = out.length > 1 ? out[1] : null;
    const n128 = oL.length;
    const sr = this.sr, sr2 = this.sr2, P = params;
    const startFrame = currentFrame;
    const at0 = (p, i) => p.length > 1 ? p[i] : p[0];

    for (let base = 0; base < n128; base += BLK) {
      const blk = Math.min(BLK, n128 - base), n = blk * 2;
      const at = startFrame + base;
      if (this.allOff !== undefined && at >= this.allOff) { this.releaseAll(); this.allOff = undefined; }
      while (this.queue.len && this.queue.headAt() <= at) {
        const ev = this.queue.shift();
        if (ev.off) this.noteOff(ev.id); else this.noteOn(ev);
      }

      const shape = clamp01(at0(P.shape, base)), edge = clamp01(at0(P.edge, base)), body = clamp01(at0(P.body, base));
      const decay = P.decay[0], hold = P.hold[0], rate = P.rate[0], dist = P.dist[0], vel = P.vel[0];
      const attC = 1 - Math.exp(-1.6 / (0.0008 * Math.pow(2500, P.atk[0]) * sr2));   // 0.8ms..2s
      const holdN = hold <= 0 ? 0 : 0.005 * Math.pow(400, hold) * sr2;               // 5ms..2s
      const decC = decay >= 0.99 ? 1 : Math.exp(-4 / (0.03 * Math.pow(200, decay) * sr2)); // 30ms..6s
      const relC = Math.exp(-4 / (0.006 * Math.pow(700, P.rel[0]) * sr2));           // 6ms..4s
      const fatk = P.fatk[0];
      const fUp = 1 / Math.max(1, 0.001 * Math.pow(2000, fatk) * sr / blk);          // 1ms..2s
      const fDn = Math.exp(-4 / (0.015 * Math.pow(400, P.fdec[0]) * sr / blk));      // 15ms..6s
      const drv = 1 + 24 * dist * dist, wet = Math.min(1, dist * 5), mk = Math.pow(drv, -0.55);
      const hq = 1.307 * Math.pow(14, P.hpq[0]), lq = 1.307 * Math.pow(14, P.lpq[0]);
      const pad = 1 / (1 + 0.5 * P.hpq[0] + 0.7 * P.lpq[0]);

      const bus = this.bus, vb = this.vb;
      for (let i = 0; i < n; i++) bus[i] = 0;
      let anyActive = false;

      for (let vi = 0; vi < NV; vi++) {
        const v = this.voices[vi];
        if (!v.active()) continue;
        anyActive = true;
        if (v.glideC < 1) {
          v.logF += (v.logT - v.logF) * v.glideC;
          if (Math.abs(v.logT - v.logF) < 1e-5) { v.logF = v.logT; v.glideC = 1; }
        }
        const f = Math.min(0.4 * sr, Math.pow(2, v.logF + P.tune[0] / 12));
        switch (this.machine) {
          case 1: this.pulse(v, f, n, vb, shape, edge, body); break;
          case 2: this.stack(v, f, n, vb, shape, edge, body); break;
          case 3: this.chip(v, f, n, vb, shape, edge, body); break;
          case 4: this.table(v, f, n, vb, shape, edge, body); break;
          case 5: this.fm(v, f, n, vb, shape, edge, body); break;
          case 6: this.strike(v, f, n, vb, shape, edge, body); break;
          case 7: this.throat(v, f, n, vb, shape, edge, body); break;
          default: this.swarm(v, f, n, vb, shape, edge, body);
        }
        if (wet > 0) for (let i = 0; i < n; i++) vb[i] = vb[i] * (1 - wet) + wet * mk * tanhA(vb[i] * drv);

        // ---- the band filter ----
        if (v.fup) { v.fenv += fUp; if (v.fenv >= 1) { v.fenv = 1; v.fup = false; } }
        else v.fenv *= fDn;
        const track = P.key[0] * (v.logF - 8.03) / 10;
        const b = clamp01(P.base[0] + P.bofs[0] * v.fenv + (P.base[0] > 0 ? track : 0));
        const l = clamp01(P.base[0] + P.bofs[0] * v.fenv + P.wid[0] + P.wofs[0] * v.fenv + track - 0.12 * vel * (1 - v.vel));
        // A millisecond of smoothing, so a lane's step does not zip.
        if (v.cb < 0) { v.cb = b; v.cw = l; }
        else { v.cb += (b - v.cb) * 0.3; v.cw += (l - v.cw) * 0.3; }
        const hpHz = 20 * Math.pow(2, 10 * v.cb), lpHz = 20 * Math.pow(2, 10 * v.cw);
        this.svf(v.f, 0, vb, n, hpHz, 0.541, true);
        this.svf(v.f, 2, vb, n, hpHz, hq, true);
        this.svf(v.f, 4, vb, n, lpHz, 0.541, false);
        this.svf(v.f, 6, vb, n, lpHz, lq, false);

        // ---- the amp ----
        const lvl = 0.6 * pad * (1 - vel + vel * v.vel);
        for (let i = 0; i < n; i++) {
          if (!v.held && v.stage !== 4) v.stage = 4;
          if (v.stage === 1) { v.env += (1.25 - v.env) * attC; if (v.env >= 1) { v.env = 1; v.stage = 2; v.left = holdN; } }
          else if (v.stage === 2) { if (--v.left <= 0) v.stage = 3; }
          else if (v.stage === 3) v.env *= decC;
          else {
            v.env *= relC;
            if (v.env < 1e-5) { v.stage = 0; v.env = 0; break; }
          }
          bus[i] += vb[i] * v.env * lvl;
        }
      }

      if (!anyActive) {
        this.quiet += blk;
        if (this.quiet > 0.1 * sr) {
          if (!this.clean) { this.zM.fill(0); this.shV = 0; this.shP = 1; this.clean = true; }
          for (let i = 0; i < blk; i++) { oL[base + i] = 0; if (oR) oR[base + i] = 0; }
          continue;
        }
      } else { this.quiet = 0; this.clean = false; }

      // ---- decimate, then the rate reducer ----
      const inc = rate <= 0 ? 1 : Math.min(1, 24000 * Math.pow(2, -5 * rate) / sr);  // 24k..750Hz
      for (let i = 0; i < blk; i++) {
        let y = this.decimate(this.zM, bus[i * 2], bus[i * 2 + 1]);
        if (inc < 1) {
          this.shP += inc;
          if (this.shP >= 1) { this.shP -= 1; this.shV = y; }
          y = this.shV;
        }
        y = knee(y);
        oL[base + i] = y;
        if (oR) oR[base + i] = y;
      }
    }
    return true;
  }
}

registerProcessor("foundry", FoundryProcessor);
`;

/** The processor source, for test/foundry.test.js, which evaluates it
 *  against the worklet globals a test stubs, as hellsine.test.js does. */
export function foundryProcessorSource() { return FOUNDRY_PROCESSOR_SOURCE; }

const _loads = new WeakMap();
const _ready = new WeakSet();

/**
 * Register the processor on this context. Called at init() so the await on
 * the play path has already resolved by the time a voice is built.
 * @param {BaseAudioContext} ctx @returns {Promise<void>}
 */
export function loadFoundryWorklet(ctx) {
  if (!ctx?.audioWorklet) return Promise.reject(new Error("no AudioWorklet"));
  let p = _loads.get(ctx);
  if (!p) {
    const url = URL.createObjectURL(new Blob([FOUNDRY_PROCESSOR_SOURCE], { type: "text/javascript" }));
    p = ctx.audioWorklet.addModule(url)
      .then(() => { URL.revokeObjectURL(url); _ready.add(ctx); })
      .catch((e) => { URL.revokeObjectURL(url); _loads.delete(ctx); throw e; });
    _loads.set(ctx, p);
  }
  return p;
}

/** Has the processor finished registering on this context? */
export function foundryReady(ctx) { return !!ctx && _ready.has(ctx); }

// ---- the panel ----------------------------------------------------------
// Keys are `fdy` + short key -> `foundry_<short>` / `foundry.<short>`. The
// lists, the ranges, the defaults and the patches are data in engineData.js;
// re-exported here.
import { FOUNDRY_MOD_KEYS, FOUNDRY_SEL_KEYS } from "./engineData.js";
export {
  FOUNDRY_NUM_CTLS, FOUNDRY_SEL_CTLS, FOUNDRY_MOD_KEYS, FOUNDRY_NUM_KEYS, FOUNDRY_SEL_KEYS,
  FOUNDRY_MOD_RANGE, FOUNDRY_MOD_LABELS, FOUNDRY_DEFAULTS, foundryFromUnit,
  FOUNDRY_TONE_NAMES, foundryToneDescription, foundryTone, FOUNDRY_MACHINE_TIPS,
} from "./engineData.js";

const SEL = new Set(FOUNDRY_SEL_KEYS);

// Tone wrappers don't accept a native connect() — unwrap to the node underneath.
const nativeIn = (node) => node?.input?.input ?? node?.input ?? node;

/**
 * Build the foundry voice. Returns null when the worklet isn't registered
 * yet, so the caller can fall back rather than leave the track silent.
 * @param {*} output Tone node the voice writes into.
 */
export function buildFoundryVoice(output) {
  const ctx = Tone.getContext().rawContext;
  if (!foundryReady(ctx)) { loadFoundryWorklet(ctx).catch(() => {}); return null; }

  let node;
  try {
    node = new AudioWorkletNode(ctx, "foundry",
      { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
  } catch (e) {
    console.warn("foundry worklet node failed", e);
    return null;
  }
  node.connect(nativeIn(output));

  const PARAM_OF = {
    harm: "shape", timb: "edge", morph: "body", decay: "decay",
  };
  for (const k of FOUNDRY_MOD_KEYS) PARAM_OF[`fdy${k}`] = k;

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
