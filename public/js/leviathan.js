// ---- leviathan: the wavetable bass monster -------------------------------------
// The big modern wavetable synth, on the plan of Native Instruments' Massive:
// oscillators that scan wavetables, a modulation oscillator, feedback, two
// filters, and a synced stepper that moves it all. The tables, the names, the
// patches and the code are ours.
//
//   OSC 1 (table, x7 unison) ─┐
//   OSC 2 (table, x7 unison) ─┤ ◀─ WARP, PHASE MOD ─▶ RING ─▶ FILTER 1 ─▶ FILTER 2 ─▶ AMP ─▶ Σ ─▶ DRIVE
//   OSC 3 (table, one, low) ──┤                          ▲       │  (series or parallel)
//   NOISE ────────────────────┘                          └ FEEDBACK
//
//   WOBBLE (a wave or eight steps, on the beat) ─▶ position, cutoff
//
// - **The wavetables are drawn as shapes, then band-limited**: six frames each,
//   taken apart into 128 harmonics and summed again for every octave up with
//   the top ones left off. Frames keep their phases, so a scan is smooth.
// - **The wobble only closes.** The cutoff knob is the open end and the wobble
//   pulls down from it, so turning it up never makes a patch brighter. It
//   starts with the note and runs in beats.
// - **Oscillator 3 is the floor**: no unison, no scan from the slider, down the
//   middle, so the low end stays in one piece however wide the rest goes.
// - **The width is mono-safe**: unison copies are panned in pairs, and the sum
//   of the two sides is the same with it up or down (before the drive).
// - **Feedback is taken before the amp**, through a saturator: it cannot run
//   away or outlive the note.
//
// The processor source is a string registered from a Blob URL, like every
// other worklet here. Keep backticks and dollar-brace out of it.

const LEVIATHAN_PROCESSOR_SOURCE = `
const NV = 6;
const BLK = 16;
const QCAP = 1024;
const TAU = 6.283185307179586;
const STACK = 16;
const MAXU = 7;
const CLEN = 8192;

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

// ---- the wavetables -------------------------------------------------------------
// f(p, x): p the phase 0..1, x the frame 0..1.
const TLEN = 1024;
const TMIPS = 8;
const FRAMES = 6;
const triW = (p) => p < 0.25 ? 4 * p : (p < 0.75 ? 2 - 4 * p : 4 * p - 4);
const SHAPES = {
  // Sine, triangle, saw, square, thin pulse.
  plain: (p, x) => {
    const w = [Math.sin(TAU * p), triW(p), 1 - 2 * p, p < 0.5 ? 1 : -1, p < 0.12 ? 1.6 : -0.22, p < 0.05 ? 2 : -0.1];
    return w[Math.round(x * 5)];
  },
  // Phase modulation at two ratios, deeper with every frame.
  growl: (p, x) => Math.sin(TAU * p + (0.6 + 4.2 * x) * Math.sin(2 * TAU * p) + 2.2 * x * Math.sin(3 * TAU * p)),
  // Two formants passing each other inside a dying cycle.
  talk: (p, x) => Math.exp(-5 * p) * (Math.sin(TAU * p * (1.5 + 9 * x)) + 0.7 * Math.sin(TAU * p * (13 - 6 * x))) + 0.35 * Math.sin(TAU * p),
  // A hard sync sweep, drawn.
  rip: (p, x) => { const q = p * (1 + 5.4 * x); return (1 - 2 * (q - Math.floor(q))) * (1 - 0.5 * p); },
  // A triangle folded over and over.
  grind: (p, x) => Math.sin((0.8 + 6.5 * x) * 1.5708 * triW(p) + 0.5 * x),
  // A sine in fewer and fewer steps.
  shard: (p, x) => { const k = 1.4 + 4.6 * (1 - x) * (1 - x); return Math.round(Math.sin(TAU * p) * k + 0.4 * x * Math.sin(5 * TAU * p) * k) / k; },
  // One bump a cycle, narrowing.
  reed: (p, x) => { const w = 0.92 - 0.82 * x; return p < w ? Math.sin(3.14159 * p / w) : 0; },
  // Twenty four harmonics behind a comb that moves.
  hive: (p, x) => {
    let s = 0;
    for (let h = 1; h <= 24; h++) s += Math.sin(TAU * h * p) * Math.abs(Math.cos(h * (0.25 + 1.3 * x))) / Math.pow(h, 0.65);
    return s;
  },
};
// An FFT in place, TLEN long. Its own inverse, but for the sign of the turn.
const COS = new Float64Array(TLEN / 2), SIN = new Float64Array(TLEN / 2);
for (let i = 0; i < TLEN / 2; i++) { COS[i] = Math.cos(TAU * i / TLEN); SIN[i] = Math.sin(TAU * i / TLEN); }
function fft(re, im, sign) {
  for (let i = 1, j = 0; i < TLEN; i++) {
    let bit = TLEN >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= TLEN; len <<= 1) {
    const half = len >> 1, step = TLEN / len;
    for (let i = 0; i < TLEN; i += len) for (let k = 0; k < half; k++) {
      const c = COS[k * step], d = sign * SIN[k * step], a = i + k, b = a + half;
      const x = re[b] * c - im[b] * d, y = re[b] * d + im[b] * c;
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
    }
  }
}
const TABLES = (() => {
  const out = {}, zero = () => new Float64Array(TLEN);
  for (const name in SHAPES) {
    out[name] = [];
    for (let fr = 0; fr < FRAMES; fr++) {
      const re = zero(), im = zero(), mips = [];
      for (let i = 0; i < TLEN; i++) re[i] = SHAPES[name]((i + 0.5) / TLEN, fr / (FRAMES - 1));
      fft(re, im, -1);
      let g = 1;
      for (let m = 0; m < TMIPS; m++) {
        // Harmonics 1..128 for the lowest notes, half as many each octave up.
        const x = zero(), y = zero(), t = new Float32Array(TLEN + 1);
        for (let h = 1; h <= (128 >> m); h++) { x[h] = 2 * re[h] / TLEN; y[h] = 2 * im[h] / TLEN; }
        fft(x, y, 1);
        if (m === 0) {
          let pk = 1e-9, sq = 0;
          for (const v of x) { pk = Math.max(pk, Math.abs(v)); sq += v * v; }
          g = Math.min(1.3 / pk, 0.5 / Math.sqrt(sq / TLEN));
        }
        for (let i = 0; i < TLEN; i++) t[i] = x[i] * g;
        t[TLEN] = t[0];
        mips.push(t);
      }
      out[name].push(mips);
    }
  }
  return out;
})();

const WARPS = { bend: 0, sync: 1, squash: 2 };
const FILTERS = { off: 0, low: 1, band: 2, high: 3, notch: 4, comb: 5 };
const WAVES = { sine: 0, fall: 1, rise: 2, square: 3, steps: 4 };
// Beats a cycle, or a step.
const RATES = { "1/1": 4, "1/2": 2, "1/4": 1, "1/4t": 2 / 3, "1/8": 0.5, "1/8t": 1 / 3, "1/16": 0.25, "1/16t": 1 / 6, "1/32": 0.125 };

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

// One filter's memory: two 2-pole stages, or a comb's line.
class Mem {
  constructor() { this.z = new Float64Array(4); this.line = null; this.w = 0; this.lp = 0; }
  clear() { this.z.fill(0); if (this.line) this.line.fill(0); this.lp = 0; }
  copy(o) {
    this.z.set(o.z); this.w = o.w; this.lp = o.lp;
    if (o.line) { if (!this.line) this.line = new Float32Array(CLEN); this.line.set(o.line); }
  }
}

class Voice {
  constructor() {
    this.p1 = new Float64Array(MAXU); this.p2 = new Float64Array(MAXU);
    this.p3 = 0; this.pm = 0;
    this.m = [new Mem(), new Mem(), new Mem(), new Mem()];   // filter 1 L R, filter 2 L R
    this.fbL = 0; this.fbR = 0; this.dcL = 0; this.dcR = 0;
    this.wide = false;
    this.env = 0; this.stage = 0;            // 0 idle 1 attack 2 decay 3 release
    this.fenv = 0; this.fup = false;
    this.beats = 0; this.wob = 1;            // the wobble's clock, and where it is
    this.pos = -1; this.c1 = -1; this.c2 = -1;
    this.logF = 8; this.logT = 8; this.glideC = 1;
    this.id = 0; this.held = false; this.vel = 1;
  }
  active() { return this.stage !== 0; }
}

class LeviathanProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    const a = (name, defaultValue) => ({ name, defaultValue, minValue: 0, maxValue: 1, automationRate: "a-rate" });
    const k = (name, defaultValue, minValue, maxValue) => ({ name, defaultValue, minValue: minValue || 0, maxValue: maxValue || 1, automationRate: "k-rate" });
    return [
      // The four track sliders: position / cutoff / wobble / decay.
      a("scan", 0.5), a("cutoff", 0.5), a("wobble", 0.5), k("decay", 0.4),
      // The mixer.
      k("osc1", 0.55), k("osc2", 0.45), k("osc3", 0.35), k("osc4", 0.4),
      // The oscillators.
      k("pos2", 0.15, -1), k("tune2", 0, -24, 24), k("fine2", 7, -50, 50),
      k("pos3", 0), k("tune3", -12, -24, 24), k("warp", 0),
      k("uni", 3, 1, 7), k("det", 0.25), k("width", 0.5),
      k("mtune", 12, -24, 36), k("pm", 0), k("ring", 0),
      // The filters.
      k("reso", 0.2), k("fenv", 0.25, -1), k("fatk", 0), k("fdec", 0.4), k("epos", 0, -1), k("key", 0.3),
      k("cut2", 0.5), k("reso2", 0.1), k("fb", 0),
      // The wobble.
      k("wcut", 0.7), k("wpos", 0.2, -1),
      k("st1", 1), k("st2", 0.3), k("st3", 0.7), k("st4", 0), k("st5", 1), k("st6", 0.5), k("st7", 0.2), k("st8", 0.8),
      // The amp.
      k("atk", 0), k("sus", 0.8), k("rel", 0.2), k("vel", 0.5), k("drive", 0.2),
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
    this.glideSec = 0; this.mono = true; this.bpm = 120;
    this.t1 = TABLES.growl; this.t2 = TABLES.plain; this.t3 = TABLES.plain;
    this.warpMode = 0; this.type1 = 1; this.type2 = 0; this.parallel = false;
    this.wave = 0; this.rate = 0.5;
    this.stkId = new Float64Array(STACK);
    this.stkF = new Float64Array(STACK);
    this.stkN = 0;
    const buf = () => new Float64Array(BLK * 2);
    this.busL = buf(); this.busR = buf();
    this.mid = buf(); this.side = buf(); this.low = buf(); this.mod = buf();
    this.a = [buf(), buf()]; this.b = [buf(), buf()];
    this.steps = new Float64Array(8);
    // The decimator: a 4-pole Butterworth at 0.42 sr, from 2x, as two biquads.
    const w = Math.tan(Math.PI * 0.42 * this.sr / this.sr2), w2 = w * w;
    this.dec = [0.541196, 1.306563].map((q) => {
      const a0 = 1 + w / q + w2;
      return [w2 / a0, 2 * (w2 - 1) / a0, (1 - w / q + w2) / a0];
    });
    this.zL = new Float64Array(4); this.zR = new Float64Array(4);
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
      const pick = (table, key, was) => table[key] === undefined ? was : table[key];
      if (m.glide !== undefined) this.glideSec = Math.max(0, +m.glide || 0);
      if (m.bpm !== undefined) this.bpm = Math.max(20, +m.bpm || 120);
      if (m.mode !== undefined) {
        const mono = m.mode !== "poly";
        if (mono !== this.mono) { this.mono = mono; this.releaseAll(); }
      }
      if (m.tab1 !== undefined) this.t1 = pick(TABLES, m.tab1, this.t1);
      if (m.tab2 !== undefined) this.t2 = pick(TABLES, m.tab2, this.t2);
      if (m.tab3 !== undefined) this.t3 = pick(TABLES, m.tab3, this.t3);
      if (m.wmode !== undefined) this.warpMode = pick(WARPS, m.wmode, 0);
      // A filter's memory means nothing to another kind.
      if (m.type1 !== undefined) {
        const n = pick(FILTERS, m.type1, 1);
        if (n !== this.type1) { this.type1 = n; for (const v of this.voices) { v.m[0].clear(); v.m[1].clear(); } }
      }
      if (m.type2 !== undefined) {
        const n = pick(FILTERS, m.type2, 0);
        if (n !== this.type2) { this.type2 = n; for (const v of this.voices) { v.m[2].clear(); v.m[3].clear(); } }
      }
      if (m.route !== undefined) this.parallel = m.route === "parallel";
      if (m.wave !== undefined) this.wave = pick(WAVES, m.wave, 0);
      if (m.rate !== undefined) this.rate = pick(RATES, m.rate, 0.5);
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
      // The first copy starts at the top, so a bass hits the same every time.
      for (let i = 0; i < MAXU; i++) { v.p1[i] = i === 0 ? 0 : Math.random(); v.p2[i] = i === 0 ? 0 : Math.random(); }
      v.p3 = 0; v.pm = 0;
      for (const m of v.m) m.clear();
      v.fbL = 0; v.fbR = 0; v.dcL = 0; v.dcR = 0;
      v.env = 0; v.fenv = 0; v.wob = -1; v.pos = -1; v.c1 = -1; v.c2 = -1;
    }
    v.stage = 1; v.fup = true; v.beats = 0;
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

  // How open the wobble is, 0..1, this many beats into the note.
  wobbleAt(beats) {
    const c = beats / this.rate, p = c - Math.floor(c);
    switch (this.wave) {
      case 1: return 1 - p;
      case 2: return p;
      case 3: return p < 0.5 ? 1 : 0;
      case 4: return clamp01(this.steps[Math.floor(c) % 8]);
      default: return 0.5 + 0.5 * Math.cos(TAU * p);
    }
  }

  // One table oscillator, copies and all, added into mid and side.
  osc(table, pos, f, ph, nU, det, wide, warp, pm, lvl, n, mid, side) {
    const x = clamp01(pos) * (FRAMES - 1.0001), fr = Math.floor(x), fx = x - fr;
    const mode = this.warpMode;
    // How much faster than the phase the table is read, for the octave to read.
    const kb = 0.5 - 0.44 * warp;
    const slope = mode === 0 ? Math.sqrt(0.5 / kb) : (mode === 1 ? 1 + 3 * warp : 1 + 4 * warp);
    const m = Math.max(0, Math.min(TMIPS - 1, Math.ceil(Math.log2(128 * f * slope / (0.5 * this.sr)))));
    const A = table[fr][m], B = table[fr + 1][m];
    const g = lvl / Math.sqrt(nU), mod = this.mod;
    for (let u = 0; u < nU; u++) {
      // Copies in pairs, either side of the note; an odd one sits on it.
      const o = u + (nU % 2 ? 0 : 1), sgn = o % 2 ? 1 : -1;
      const far = nU < 2 ? 0 : sgn * Math.ceil(o / 2) / Math.floor(nU / 2);
      const dt = Math.min(0.45, f * Math.pow(2, far * det * det * 0.6 / 12) / this.sr2);
      const gs = g * far * wide;
      let p = ph[u];
      for (let i = 0; i < n; i++) {
        p += dt; if (p >= 1) p -= 1;
        let q = p + pm * mod[i];
        q -= Math.floor(q);
        let amp = 1;
        if (warp > 0) {
          if (mode === 0) q = q < kb ? 0.5 * q / kb : 0.5 + 0.5 * (q - kb) / (1 - kb);
          else if (mode === 1) {
            // A sync with its edge faded out: a formant.
            const w = q * q * q * q; amp = 1 - w * w * Math.min(1, warp * 8);
            q *= 1 + 3 * warp; q -= Math.floor(q);
          } else { q *= 1 + 4 * warp; if (q >= 1) q = 0; }
        }
        const r = q * TLEN, j = r | 0, fy = r - j;
        const a = A[j] + (A[j + 1] - A[j]) * fy, b = B[j] + (B[j + 1] - B[j]) * fy;
        const s = (a + (b - a) * fx) * amp;
        mid[i] += g * s;
        side[i] += gs * s;
      }
      ph[u] = p;
    }
  }

  // One filter over n samples of src into dst (they may be the same).
  filter(type, mem, src, dst, n, hz, res) {
    if (type === 0) { for (let i = 0; i < n; i++) dst[i] = src[i]; return; }
    if (type === 5) {
      if (!mem.line) mem.line = new Float32Array(CLEN);
      const line = mem.line, d = Math.max(2, Math.min(CLEN - 2, this.sr2 / hz));
      const g = 0.985 * Math.sqrt(res), out = 1 - 0.6 * g;
      let w = mem.w, lp = mem.lp;
      for (let i = 0; i < n; i++) {
        let r = w - d; if (r < 0) r += CLEN;
        const j = r | 0, x = r - j;
        const y = line[j] + (line[(j + 1) & (CLEN - 1)] - line[j]) * x;
        lp += (y - lp) * 0.6;
        const s = src[i] + g * lp;
        line[w] = s; w = (w + 1) & (CLEN - 1);
        dst[i] = s * out;
      }
      mem.w = w; mem.lp = lp;
      return;
    }
    const g = Math.tan(Math.PI * Math.min(0.45 * this.sr, hz) / this.sr2), z = mem.z;
    const q = 0.707 * Math.pow(24, res), pad = 1 / (1 + 0.6 * res);
    for (let s = 0; s < (type === 1 ? 2 : 1); s++) {
      const k = type === 1 && s === 0 ? 1.848 : 1 / q;
      const a1 = 1 / (1 + g * (g + k)), a2 = g * a1, gn = s === 0 ? pad : 1;
      let z1 = z[s * 2], z2 = z[s * 2 + 1];
      const inb = s === 0 ? src : dst;
      for (let i = 0; i < n; i++) {
        const x = inb[i] * gn, v3 = x - z2, bp = a1 * z1 + a2 * v3, lp = z2 + g * bp;
        z1 = 2 * bp - z1; z2 = 2 * lp - z2;
        dst[i] = type === 1 ? lp : (type === 2 ? k * bp * (1 + 1.5 * res) : (type === 3 ? x - k * bp - lp : x - k * bp));
      }
      z[s * 2] = z1; z[s * 2 + 1] = z2;
    }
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
    for (let i = 0; i < 8; i++) this.steps[i] = P["st" + (i + 1)][0];

    for (let base = 0; base < n128; base += BLK) {
      const blk = Math.min(BLK, n128 - base), n = blk * 2;
      const at = startFrame + base;
      if (this.allOff !== undefined && at >= this.allOff) { this.releaseAll(); this.allOff = undefined; }
      while (this.queue.len && this.queue.headAt() <= at) {
        const ev = this.queue.shift();
        if (ev.off) this.noteOff(ev.id); else this.noteOn(ev);
      }

      const scan = clamp01(at0(P.scan, base)), cutoff = clamp01(at0(P.cutoff, base)), wobble = clamp01(at0(P.wobble, base));
      const L1 = P.osc1[0], L2 = P.osc2[0], L3 = P.osc3[0];
      // The noise is squared, as the other engines' is, for the slider's default.
      const L4 = 0.35 * P.osc4[0] * P.osc4[0];
      const nU = Math.max(1, Math.min(MAXU, Math.round(P.uni[0]))), det = P.det[0];
      const wide = nU > 1 ? P.width[0] : 0;
      const warp = P.warp[0], pm = 0.5 * P.pm[0] * P.pm[0], ring = P.ring[0], fb = P.fb[0], sus = P.sus[0], vel = P.vel[0];
      const r2 = Math.pow(2, (P.tune2[0] + P.fine2[0] / 100) / 12), r3 = Math.pow(2, P.tune3[0] / 12), rm = Math.pow(2, P.mtune[0] / 12);
      const attC = 1 - Math.exp(-1.6 / (0.001 * Math.pow(3000, P.atk[0]) * sr2));    // 1ms..3s
      const decC = Math.exp(-4 / (0.03 * Math.pow(150, P.decay[0]) * sr2));          // 30ms..4.5s
      const relC = Math.exp(-4 / (0.008 * Math.pow(600, P.rel[0]) * sr2));           // 8ms..4.8s
      const fUp = 1 / Math.max(1, 0.001 * Math.pow(3000, P.fatk[0]) * sr / blk);
      const fDn = Math.exp(-4 / (0.02 * Math.pow(250, P.fdec[0]) * sr / blk));       // 20ms..5s
      const wC = 1 - Math.exp(-blk / (0.0025 * sr));
      const dcC = TAU * 12 / sr2;

      const busL = this.busL, busR = this.busR, mid = this.mid, side = this.side, mod = this.mod;
      for (let i = 0; i < n; i++) { busL[i] = 0; busR[i] = 0; }
      let anyActive = false;

      for (let vi = 0; vi < NV; vi++) {
        const v = this.voices[vi];
        if (!v.active()) continue;
        anyActive = true;
        if (v.glideC < 1) {
          v.logF += (v.logT - v.logF) * v.glideC;
          if (Math.abs(v.logT - v.logF) < 1e-5) { v.logF = v.logT; v.glideC = 1; }
        }
        const f = Math.min(0.4 * sr, Math.pow(2, v.logF));
        if (v.fup) { v.fenv += fUp; if (v.fenv >= 1) { v.fenv = 1; v.fup = false; } }
        else v.fenv *= fDn;

        // ---- the wobble, 2.5ms of smoothing on it ----
        const open = this.wobbleAt(v.beats + 1e-9);
        v.beats += blk / sr * this.bpm / 60;
        v.wob = v.wob < 0 ? open : v.wob + (open - v.wob) * wC;
        const shut = wobble * (1 - v.wob);
        const pos = clamp01(scan + P.epos[0] * v.fenv + P.wpos[0] * wobble * (v.wob - 0.5) * 2);
        const c = cutoff + 0.7 * P.fenv[0] * v.fenv - 0.75 * P.wcut[0] * shut
          + P.key[0] * (v.logF - 7.03) / 10 - 0.1 * vel * (1 - v.vel);
        if (v.pos < 0) { v.pos = pos; v.c1 = clamp01(c); v.c2 = P.cut2[0]; }
        else { v.pos += (pos - v.pos) * 0.35; v.c1 += (clamp01(c) - v.c1) * 0.35; v.c2 += (P.cut2[0] - v.c2) * 0.35; }

        // ---- the oscillators ----
        for (let i = 0; i < n; i++) { mid[i] = 0; side[i] = 0; }
        if (pm > 0 || ring > 0) {
          const dm = Math.min(0.45, f * rm / sr2);
          for (let i = 0; i < n; i++) { v.pm += dm; if (v.pm >= 1) v.pm -= 1; mod[i] = Math.sin(TAU * v.pm); }
        }
        if (L1 > 0) this.osc(this.t1, v.pos, f, v.p1, nU, det, wide, warp, pm, L1, n, mid, side);
        if (L2 > 0) this.osc(this.t2, v.pos + P.pos2[0], Math.min(0.4 * sr, f * r2), v.p2, nU, det, wide, warp, pm, L2, n, mid, side);
        if (ring > 0) for (let i = 0; i < n; i++) { const g = 1 - ring + 1.4 * ring * mod[i]; mid[i] *= g; side[i] *= g; }
        if (L3 > 0) {
          // The floor: one copy, no warp, no modulation.
          const f3 = Math.min(0.4 * sr, f * r3), x = P.pos3[0] * (FRAMES - 1.0001), fr = Math.floor(x), fx = x - fr;
          const m = Math.max(0, Math.min(TMIPS - 1, Math.ceil(Math.log2(128 * f3 / (0.5 * sr)))));
          const A = this.t3[fr][m], B = this.t3[fr + 1][m], dt = f3 / sr2;
          for (let i = 0; i < n; i++) {
            v.p3 += dt; if (v.p3 >= 1) v.p3 -= 1;
            const r = v.p3 * TLEN, j = r | 0, fy = r - j;
            const a = A[j] + (A[j + 1] - A[j]) * fy, b = B[j] + (B[j + 1] - B[j]) * fy;
            mid[i] += 1.2 * L3 * (a + (b - a) * fx);
          }
        }
        if (L4 > 0) for (let i = 0; i < n; i++) mid[i] += L4 * (Math.random() * 2 - 1);

        // ---- the filters: one side only while there is no other ----
        const two = wide > 0;
        if (two && !v.wide) { v.m[1].copy(v.m[0]); v.m[3].copy(v.m[2]); v.fbR = v.fbL; v.dcR = v.dcL; }
        v.wide = two;
        const hz1 = 20 * Math.pow(2, 10 * v.c1), hz2 = 20 * Math.pow(2, 10 * v.c2);
        for (let ch = 0; ch < (two ? 2 : 1); ch++) {
          const a = this.a[ch], b = this.b[ch], s = ch === 0 ? 1 : -1;
          const last = ch === 0 ? v.fbL : v.fbR;
          let dc = ch === 0 ? v.dcL : v.dcR;
          for (let i = 0; i < n; i++) {
            const x = mid[i] + s * side[i];
            dc += (x - dc) * dcC;
            a[i] = x - dc;
          }
          if (ch === 0) v.dcL = dc; else v.dcR = dc;
          // The feedback is a block late: a short comb of its own, about 3kHz.
          if (fb > 0) {
            const fbuf = v["f" + ch] || (v["f" + ch] = new Float64Array(BLK * 2));
            if (last === 0) fbuf.fill(0);
            for (let i = 0; i < n; i++) a[i] += 0.95 * fb * tanhA(1.6 * fbuf[i]);
          }
          if (this.parallel && this.type2 !== 0) {
            this.filter(this.type2, v.m[2 + ch], a, b, n, hz2, P.reso2[0]);
            this.filter(this.type1, v.m[ch], a, a, n, hz1, P.reso[0]);
            for (let i = 0; i < n; i++) a[i] = 0.75 * (a[i] + b[i]);
          } else {
            this.filter(this.type1, v.m[ch], a, a, n, hz1, P.reso[0]);
            if (this.type2 !== 0) this.filter(this.type2, v.m[2 + ch], a, a, n, hz2, P.reso2[0]);
          }
          if (fb > 0) { v["f" + ch].set(a); if (ch === 0) v.fbL = 1; else v.fbR = 1; }
          else if (ch === 0) v.fbL = 0; else v.fbR = 0;
        }

        // ---- the amp ----
        const aL = this.a[0], aR = two ? this.a[1] : this.a[0];
        const lvl = 0.42 * (1 - vel + vel * v.vel);
        for (let i = 0; i < n; i++) {
          if (!v.held && v.stage !== 3) v.stage = 3;
          if (v.stage === 1) { v.env += (1.25 - v.env) * attC; if (v.env >= 1) { v.env = 1; v.stage = 2; } }
          else if (v.stage === 2) v.env = sus + (v.env - sus) * decC;
          else {
            v.env *= relC;
            if (v.env < 1e-5) { v.stage = 0; v.env = 0; break; }
          }
          const g = v.env * lvl;
          busL[i] += aL[i] * g; busR[i] += aR[i] * g;
        }
      }

      if (!anyActive) {
        this.quiet += blk;
        if (this.quiet > 0.1 * sr) {
          if (!this.clean) { this.zL.fill(0); this.zR.fill(0); this.clean = true; }
          for (let i = 0; i < blk; i++) { oL[base + i] = 0; if (oR) oR[base + i] = 0; }
          continue;
        }
      } else { this.quiet = 0; this.clean = false; }

      // ---- the drive, on everything at once, at 2x; then down ----
      const drive = P.drive[0], dg = 1 + 14 * drive * drive, wet = Math.min(1, drive * 4), mk = Math.pow(dg, -0.6);
      if (wet > 0) for (let i = 0; i < n; i++) {
        busL[i] = busL[i] * (1 - wet) + wet * mk * tanhA(dg * busL[i]);
        busR[i] = busR[i] * (1 - wet) + wet * mk * tanhA(dg * busR[i]);
      }
      for (let i = 0; i < blk; i++) {
        oL[base + i] = knee(this.decimate(this.zL, busL[i * 2], busL[i * 2 + 1]));
        const r = this.decimate(this.zR, busR[i * 2], busR[i * 2 + 1]);
        if (oR) oR[base + i] = knee(r);
      }
    }
    return true;
  }
}

registerProcessor("leviathan", LeviathanProcessor);
`;

/** The processor source, for test/leviathan.test.js, which evaluates it
 *  against the worklet globals a test stubs, as hellsine.test.js does. */
export function leviathanProcessorSource() { return LEVIATHAN_PROCESSOR_SOURCE; }

const _loads = new WeakMap();
const _ready = new WeakSet();

/**
 * Register the processor on this context. Called at init() so the await on
 * the play path has already resolved by the time a voice is built.
 * @param {BaseAudioContext} ctx @returns {Promise<void>}
 */
export function loadLeviathanWorklet(ctx) {
  if (!ctx?.audioWorklet) return Promise.reject(new Error("no AudioWorklet"));
  let p = _loads.get(ctx);
  if (!p) {
    const url = URL.createObjectURL(new Blob([LEVIATHAN_PROCESSOR_SOURCE], { type: "text/javascript" }));
    p = ctx.audioWorklet.addModule(url)
      .then(() => { URL.revokeObjectURL(url); _ready.add(ctx); })
      .catch((e) => { URL.revokeObjectURL(url); _loads.delete(ctx); throw e; });
    _loads.set(ctx, p);
  }
  return p;
}

/** Has the processor finished registering on this context? */
export function leviathanReady(ctx) { return !!ctx && _ready.has(ctx); }

// ---- the panel ----------------------------------------------------------
// Keys are `lvn` + short key -> `leviathan_<short>` / `leviathan.<short>`. The
// lists, the ranges, the defaults and the patches are data in engineData.js;
// re-exported here.
import { LEVIATHAN_MOD_KEYS, LEVIATHAN_SEL_KEYS } from "./engineData.js";
export {
  LEVIATHAN_NUM_CTLS, LEVIATHAN_SEL_CTLS, LEVIATHAN_MOD_KEYS, LEVIATHAN_NUM_KEYS, LEVIATHAN_SEL_KEYS,
  LEVIATHAN_MOD_RANGE, LEVIATHAN_MOD_LABELS, LEVIATHAN_DEFAULTS, leviathanFromUnit,
  LEVIATHAN_TONE_NAMES, leviathanToneDescription, leviathanTone, LEVIATHAN_TABLE_TIPS,
} from "./engineData.js";

const SEL = new Set(LEVIATHAN_SEL_KEYS);

// Tone wrappers don't accept a native connect() — unwrap to the node underneath.
const nativeIn = (node) => node?.input?.input ?? node?.input ?? node;

/**
 * Build the leviathan voice. Returns null when the worklet isn't registered
 * yet, so the caller can fall back rather than leave the track silent.
 * @param {*} output Tone node the voice writes into.
 */
export function buildLeviathanVoice(output) {
  const ctx = Tone.getContext().rawContext;
  if (!leviathanReady(ctx)) { loadLeviathanWorklet(ctx).catch(() => {}); return null; }

  let node;
  try {
    node = new AudioWorkletNode(ctx, "leviathan",
      { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
  } catch (e) {
    console.warn("leviathan worklet node failed", e);
    return null;
  }
  node.connect(nativeIn(output));

  const PARAM_OF = {
    harm: "scan", timb: "cutoff", morph: "wobble", decay: "decay",
    osc1: "osc1", osc2: "osc2", osc3: "osc3", osc4: "osc4",
  };
  for (const k of LEVIATHAN_MOD_KEYS) PARAM_OF[`lvn${k}`] = k;

  const P = {};
  for (const name of Object.values(PARAM_OF)) P[name] = node.parameters.get(name);
  const post = (m) => { try { node.port.postMessage(m); } catch {} };

  let noteId = 0;
  let glide = 0;
  let bpm = 0;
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
      // The wobble is in beats: the processor needs the tempo to time it.
      const now = Number(Tone.getTransport().bpm.value) || 120;
      if (now !== bpm) { bpm = now; post({ type: "set", bpm }); }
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
