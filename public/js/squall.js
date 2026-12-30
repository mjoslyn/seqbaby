// ---- squall: the drum machine voice -------------------------------------------
// An instrument of seqbaby's own, on the plan of the analog / digital hybrid
// drum machines (the Dave Smith Instruments Tempest is the best known): every
// sound, a kick, a snare, a hat, a bass or a stab, is the same whole synth
// voice patched differently. The digital sounds, names and patches are ours.
//
//   OSC 1 (+ sub) ─┐
//   OSC 2 (sync)  ─┴─ TONE ENV ─┐
//                               ├─ + ─▶ 4-POLE LP ─▶ AMP ENV ─▶ HP ─▶ (x6) ─▶ DRIVE ─▶ SQUASH ─▶ out
//   HIT 1 ─┐                    │  ▲                             │
//   HIT 2 ─┴──── HIT ENV ───────┘  └────────── feedback ─────────┘
//
// - **Two layers, two lengths.** The oscillators and the digital hits each
//   have a decay of their own under the amp envelope: a snare is a short tone
//   under long wires, a kick a long tone under a short stick. At the top of
//   its knob a layer has no envelope but the amp's.
// - **The hits are made here** (makeHits), from formulas, when the module
//   loads: nobody's samples. Noise, metal and grit loop; the rest are struck
//   once. They follow the note (C2 plays them as made) and never the bend.
// - **The bend goes both ways.** The middle of the slider is none; above it
//   the pitch falls onto the note, below it it rises, four octaves at the ends.
// - **The feedback is taken after the amp envelope**, so it dies with the
//   note: a little is weight, a lot is a howl that only lasts the hit.
// - **Osc 1 can move the cutoff** at audio rate (fm): the clang in a cowbell.
// - **Six voices, or one.** Mono cuts the last hit in 3ms, as a drum pad
//   does; poly lets hits ring over each other and plays chords. A cut voice
//   fades in its own slot, so nothing clicks.
// - **Drive and squash are on the sum**, where the machine has them, so a
//   chord intermodulates and a loud hit ducks what is still ringing.
// - Oscillators, filter and drive run 2x oversampled, every edge (a wrap, a
//   pulse's fall, a sync reset) a two-point BLEP.
//
// One list, three namespaces, as in siege.js: every panel control is `squ` + a
// short key, which spells its LFO target (`squall_<short>`) and its lane
// (`squall.<short>`). The four track sliders are CUTOFF / ENV / BEND / DECAY.

const SQUALL_PROCESSOR_SOURCE = `
const BLK = 16;        // control-block size, at the host rate
const SLOTS = 10;      // six live voices, and room for cut ones to fade
const LIVE = 6;

function bq() { return { b0: 1, b1: 0, b2: 0, a1: 0, a2: 0, z1: 0, z2: 0 }; }
function bqRun(f, x) {
  const y = f.b0 * x + f.z1;
  f.z1 = f.b1 * x - f.a1 * y + f.z2;
  f.z2 = f.b2 * x - f.a2 * y;
  return y;
}
function bqLP(f, sr, freq, q) {
  const w = 2 * Math.PI * Math.min(freq, sr * 0.45) / sr;
  const c = Math.cos(w), a = Math.sin(w) / (2 * q), n = 1 / (1 + a);
  f.b0 = f.b2 = (1 - c) / 2 * n; f.b1 = (1 - c) * n; f.a1 = -2 * c * n; f.a2 = (1 - a) * n;
}
// A bounded, smooth saturator: x at small signals, +/-1 at the ends.
function sat(x) {
  if (x > 3) return 1;
  if (x < -3) return -1;
  const x2 = x * x;
  return x * (27 + x2) / (27 + 9 * x2);
}

// ---- the digital hits -----------------------------------------------------
// Every one from a formula and a seeded random, so each load makes the same
// sounds. Names are HIT_NAMES' order, which the panel's options follow.
const HIT_NAMES = ["off", "noise", "metal", "grit", "wires", "clap", "stick", "skin", "bell", "shaker", "zap"];
const LOOPED = { noise: 1, metal: 1, grit: 1 };
function makeHits(sr) {
  let seed = 0x2f6e2b1;
  const rnd = () => {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    return (seed >>> 0) / 2147483648 - 1;
  };
  const TAU = 2 * Math.PI;
  const hp = (a, f) => {           // a one-pole highpass, in place
    const c = Math.exp(-TAU * f / sr);
    let x0 = 0, y = 0;
    for (let i = 0; i < a.length; i++) { y = c * (y + a[i] - x0); x0 = a[i]; a[i] = y; }
    return a;
  };
  const lp = (a, f) => {
    const c = 1 - Math.exp(-TAU * f / sr);
    let y = 0;
    for (let i = 0; i < a.length; i++) { y += c * (a[i] - y); a[i] = y; }
    return a;
  };
  const buf = (secs, fn) => {
    const a = new Float32Array(Math.round(secs * sr));
    for (let i = 0; i < a.length; i++) a[i] = fn(i / sr, i);
    return a;
  };
  const modes = (secs, list) => {
    const a = new Float32Array(Math.round(secs * sr));
    for (const [f, amp, t60] of list) {
      const w = TAU * f / sr, d = Math.exp(-6.91 / (t60 * sr));
      let e = amp;
      for (let i = 0; i < a.length; i++) { a[i] += e * Math.sin(w * i); e *= d; }
    }
    return a;
  };
  const make = {
    noise: () => buf(1.3, rnd),
    // Six detuned squares on inharmonic ratios, the old analog cymbal circuit.
    metal: () => {
      const f = [317, 465, 563, 810, 1183, 1497];
      return hp(hp(buf(1.1, (t) => {
        let s = 0;
        for (let k = 0; k < 6; k++) { const p = f[k] * 1.7 * t; s += p - Math.floor(p) < 0.5 ? 1 : -1; }
        return s;
      }), 5200), 5200);
    },
    // Noise held at 7kHz and cut to three bits: a console's.
    grit: () => {
      const step = sr / 7000;
      let next = 0, v = 0;
      return buf(0.9, (t, i) => { if (i >= next) { next += step; v = Math.round(rnd() * 4) / 4; } return v; });
    },
    // Snare wires: bright noise that rattles as it falls.
    wires: () => hp(lp(buf(0.6, (t) => rnd() * Math.exp(-9 * t) * (0.75 + 0.25 * Math.sin(TAU * 187 * t))), 9500), 1500),
    clap: () => {
      const at = [0, 0.011, 0.021, 0.033];
      return hp(lp(buf(0.5, (t) => {
        let e = 0;
        for (let k = 0; k < 4; k++) if (t >= at[k]) e = Math.max(e, k < 3 ? Math.exp(-260 * (t - at[k])) : 0.8 * Math.exp(-17 * (t - at[k])));
        return rnd() * e;
      }), 3800), 750);
    },
    stick: () => {
      const a = modes(0.12, [[1720, 1, 0.03], [2630, 0.7, 0.022], [4410, 0.5, 0.012]]);
      for (let i = 0; i < a.length; i++) a[i] += rnd() * 0.6 * Math.exp(-i / (0.0012 * sr));
      return a;
    },
    // A circular membrane's first modes, over a slap of low noise.
    skin: () => {
      const n = lp(buf(0.7, (t) => rnd() * Math.exp(-70 * t)), 1400);
      const a = modes(0.7, [[131, 1, 0.55], [209, 0.6, 0.34], [280, 0.42, 0.26], [301, 0.3, 0.2], [382, 0.22, 0.15]]);
      for (let i = 0; i < a.length; i++) a[i] += n[i] * 1.5;
      return a;
    },
    bell: () => modes(1.6, [[523, 1, 1.5], [1181, 0.6, 1], [1557, 0.5, 0.8], [2371, 0.35, 0.5], [3349, 0.2, 0.3]]),
    shaker: () => hp(buf(0.25, (t) => rnd() * Math.min(1, t / 0.022) * Math.exp(-26 * Math.max(0, t - 0.022))), 5600),
    zap: () => {
      let p = 0;
      return buf(0.4, (t) => { p += (70 + 5200 * Math.exp(-38 * t)) / sr; return Math.sin(TAU * p) * Math.exp(-9 * t); });
    },
  };
  return HIT_NAMES.map((name) => {
    if (name === "off") return null;
    let a = make[name]();
    if (LOOPED[name]) {
      // The tail is faded into the head, so the loop has no seam.
      const x = Math.round(0.03 * sr), n = a.length - x, b = a.slice(0, n);
      for (let i = 0; i < x; i++) { const w = i / x; b[i] = a[i] * Math.sqrt(w) + a[n + i] * Math.sqrt(1 - w); }
      a = b;
    } else {
      const x = Math.round(0.01 * sr);
      for (let i = 0; i < x; i++) a[a.length - 1 - i] *= i / x;
    }
    // A struck hit is levelled by its peak, a loop by its loudness.
    let pk = 0, sq = 0;
    for (let i = 0; i < a.length; i++) { pk = Math.max(pk, Math.abs(a[i])); sq += a[i] * a[i]; }
    const g = LOOPED[name] ? 0.45 / Math.sqrt(sq / a.length) : 1 / pk;
    for (let i = 0; i < a.length; i++) a[i] *= g;
    return { a, loop: !!LOOPED[name] };
  });
}
const HITS = makeHits(sampleRate);

// ---- the oscillators -------------------------------------------------------
// Waves: 0 tri, 1 saw, 2 saw + tri, 3 pulse. A pulse has its mean taken off,
// so a narrow one does not thump. Each starts where its wave crosses zero.
const START = [0.75, 0.5, 0.5, 0];
function wave(w, p, pw) {
  if (w === 1) return 2 * p - 1;
  if (w === 3) return (p < pw ? 1 : -1) - (2 * pw - 1);
  const tri = 4 * Math.abs(p - 0.5) - 1;
  return w === 0 ? tri : (2 * p - 1 - tri) * 0.6;
}
const EDGE = [0, -2, -1.2, 2];   // the jump each wave makes at its wrap

class Osc {
  constructor() { this.p = 0; this.prev = 0; this.fix = 0; this.wrapped = false; this.at = 0; }
  start(w) { this.p = START[w]; this.prev = 0; this.fix = 0; }
  // One sample late, so an edge can correct the sample before it too.
  // reset: how long ago in this sample a sync landed, or -1.
  run(w, inc, pw, reset) {
    let p = this.p + inc, before = 0, after = 0;
    this.wrapped = false;
    const edge = (h, t) => { before += h * t * t * 0.5; after -= h * (1 - t) * (1 - t) * 0.5; };
    if (w === 3 && this.p < pw && p >= pw) edge(-2, Math.min(1, (p - pw) / inc));
    if (p >= 1) {
      p -= Math.floor(p);
      this.wrapped = true; this.at = Math.min(1, p / inc);
      if (EDGE[w]) edge(EDGE[w], this.at);
    }
    if (reset >= 0) {
      let old = p - reset * inc;
      old -= Math.floor(old);
      edge(wave(w, 0, pw) - wave(w, old, pw), reset);
      p = reset * inc;
    }
    this.p = p;
    const out = this.prev + before;
    this.prev = wave(w, p, pw) + after;
    return out;
  }
}

// ---- the event queue ------------------------------------------------------
// The same allocation-free queue as siege.js / ladder.js: parallel typed
// arrays, kept in order by inserting from the back, one scratch event reused
// by every shift(). See subbass.js for why each of those matters.
const QCAP = 1024;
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
    this.o1 = new Osc(); this.o2 = new Osc(); this.sub = new Osc();
    this.on = false;
  }
  start(ev, freq, from, ga, P, S, rnd) {
    this.on = true; this.id = ev.id; this.held = true; this.born = ev.at;
    this.cut = 0; this.cutStep = 0;
    this.freq = from; this.target = freq; this.ga = ga;
    // Slop: each hit is tuned, filtered and sized a little differently.
    const s = P.slop;
    this.d1 = Math.pow(2, s * rnd() * 0.35 / 12);
    this.d2 = Math.pow(2, s * rnd() * 0.35 / 12);
    this.dc = s * rnd() * 0.35;
    this.level = (1 - P.vel * (1 - ev.vel)) * (1 - s * 0.12 * (1 + rnd()));
    this.vcut = P.vel * (ev.vel - 1) * 1.5;    // octaves: a soft hit is darker
    this.hr = Math.pow(2, (ev.note - 36) / 12) * this.d1;
    this.o1.start(S.wave1); this.o2.start(S.wave2); this.sub.start(3);
    this.h1 = 0; this.h2 = 0;
    this.amp = 0; this.rising = true;
    this.fe = 1; this.be = 1; this.te = 1; this.he = 1;
    this.s1 = this.s2 = this.s3 = this.s4 = 0;
    this.i1 = this.i2 = 0;
    this.fb = 0; this.x1 = 0;
  }
  kill(sr) { if (!this.cutStep) { this.cut = 1; this.cutStep = 1 / (0.003 * sr); } }
}

// The numeric panel, in one place: [name, min, max, default].
const PANEL = [
  ["lev1", 0, 1, 0.8], ["lev2", 0, 1, 0], ["tune2", -24, 24, 0], ["pw", 0.05, 0.95, 0.5], ["sub", 0, 1, 0],
  ["hlev1", 0, 1, 0.4], ["hlev2", 0, 1, 0], ["htune1", -24, 24, 0], ["htune2", -24, 24, 0],
  ["tune", -12, 12, 0], ["bdec", 0, 1, 0.4], ["tdec", 0, 1, 1], ["hdec", 0, 1, 1],
  ["reso", 0, 1, 0.1], ["fdec", 0, 1, 0.4], ["fm", 0, 1, 0], ["hp", 0, 1, 0],
  ["atk", 0, 1, 0], ["vel", 0, 1, 0.6], ["feed", 0, 1, 0], ["drive", 0, 1, 0.1], ["squash", 0, 1, 0], ["slop", 0, 1, 0.1],
];
const SMOOTH = ["lev1", "lev2", "sub", "hlev1", "hlev2", "feed", "drive"];

class SquallProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    const a = (name, defaultValue) => ({ name, defaultValue, minValue: 0, maxValue: 1, automationRate: "a-rate" });
    return [
      a("cutoff", 0.5), a("env", 0.5), a("bend", 0.5), a("decay", 0.4),
      ...PANEL.map(([name, minValue, maxValue, defaultValue]) => ({ name, minValue, maxValue, defaultValue, automationRate: "k-rate" })),
    ];
  }

  constructor() {
    super();
    this.sr = sampleRate;
    this.alive = true;
    this.queue = new EventQueue();
    this.voices = Array.from({ length: SLOTS }, () => new Voice());
    this.set = { wave1: 0, wave2: 1, sync: 0, hit1: HIT_NAMES.indexOf("stick"), hit2: 0, gate: 0, poly: 0 };
    this.glideSec = 0;
    this.lastFreq = 0;
    this.P = {};
    this.sm = { lev1: 0, lev2: 0, sub: 0, hlev1: 0, hlev2: 0, feed: 0, drive: 0 };
    this.idle = true;
    this.dec1 = bq(); this.dec2 = bq();
    bqLP(this.dec1, this.sr * 2, this.sr * 0.42, 0.54);
    bqLP(this.dec2, this.sr * 2, this.sr * 0.42, 1.31);
    this.dcX = 0; this.dcY = 0; this.det = 0;
    let seed = 0x51a11e5;
    this.rnd = () => {
      seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
      return (seed >>> 0) / 2147483648 - 1;
    };
    this.port.onmessage = (e) => this.onMessage(e.data);
  }

  onMessage(m) {
    if (!m) return;
    if (m.type === "note") {
      if (this.queue.len > 256) this.queue.dropOldest();
      const at = Math.max(0, Math.round(m.when * this.sr));
      this.queue.push(at, false, m.id, m.note, m.freq, m.vel, m.glide);
      this.queue.push(at + Math.max(1, Math.round(m.dur * this.sr)), true, m.id, 0, 0, 0, 0);
    } else if (m.type === "off") {
      const at = Math.max(0, Math.round(m.when * this.sr));
      this.queue.keepOffsBefore(at);
      this.allOff = at;
    } else if (m.type === "set") {
      if (m.glide !== undefined) this.glideSec = Math.max(0, m.glide);
      for (const k in this.set) if (Number.isFinite(m[k])) this.set[k] = m[k];
    } else if (m.type === "dispose") {
      this.alive = false;
    }
  }

  noteOn(ev) {
    const P = this.P;
    const freq = ev.freq * Math.pow(2, P.tune / 12);
    let live = 0, oldest = null, slot = null, sounding = false;
    for (const v of this.voices) {
      if (!v.on) { slot = slot || v; continue; }
      sounding = true;
      if (v.cutStep) continue;
      if (!this.set.poly) { v.kill(this.sr); continue; }
      live++;
      if (!oldest || v.born < oldest.born) oldest = v;
    }
    if (live >= LIVE) oldest.kill(this.sr);
    // Every slot busy: the one furthest through its fade.
    if (!slot) for (const v of this.voices) if (!slot || (v.cutStep ? v.cut : 2) < (slot.cutStep ? slot.cut : 2)) slot = v;
    const gl = ev.glide > 0 ? ev.glide : this.glideSec;
    const slide = gl > 0 && sounding && this.lastFreq > 0;
    if (this.idle) { for (const k of SMOOTH) this.sm[k] = P[k]; this.idle = false; }
    slot.start(ev, freq, slide ? this.lastFreq : freq, slide ? 1 - Math.exp(-3 / (gl * this.sr)) : 1, P, this.set, this.rnd);
    this.lastFreq = freq;
  }

  process(inputs, outputs, params) {
    if (!this.alive) return false;
    const o = outputs[0] && outputs[0][0];
    if (!o) return true;
    const sr = this.sr, sr2 = sr * 2, P = this.P, S = this.set, sm = this.sm;
    for (let i = 0; i < PANEL.length; i++) { const k = PANEL[i][0]; P[k] = params[k][0]; }
    const at0 = (p, i) => (p.length > 1 ? p[i] : p[0]);
    const fall = (secs) => Math.exp(-6.91 / (secs * sr));
    const TAU = 2 * Math.PI;

    const attC = 1 / (0.0004 * Math.pow(1500, P.atk) * sr);
    const beC = fall(0.004 * Math.pow(300, P.bdec));
    const feC = fall(0.008 * Math.pow(500, P.fdec));
    // At the top of its knob a layer has only the amp envelope.
    const teC = P.tdec > 0.995 ? 1 : fall(0.008 * Math.pow(300, P.tdec));
    const heC = P.hdec > 0.995 ? 1 : fall(0.008 * Math.pow(300, P.hdec));
    const ratio2 = Math.pow(2, P.tune2 / 12);
    const T1 = HITS[S.hit1], T2 = HITS[S.hit2];
    const hr1 = Math.pow(2, (P.tune + P.htune1) / 12), hr2 = Math.pow(2, (P.tune + P.htune2) / 12);
    const k = P.reso * 4.15;
    const lift = 1 + k * 0.35;            // some of the lows resonance takes
    const hpOn = P.hp > 0.001;
    const hg = Math.tan(Math.PI * 20 * Math.pow(400, P.hp) / sr2);
    const hk = 1.2, ha = 1 / (1 + hg * (hg + hk));
    const cAtt = 1 - Math.exp(-1 / (0.002 * sr)), cRel = 1 - Math.exp(-1 / (0.09 * sr));
    const thr = 1 - 0.86 * P.squash, slope = P.squash * 0.85, makeup = Math.pow(thr, -slope * 0.6);

    for (let base = 0; base < o.length; base += BLK) {
      const end = Math.min(base + BLK, o.length);
      const now = currentFrame + base;
      if (this.allOff !== undefined && now >= this.allOff) {
        // A stop: a short release, whatever the decay says.
        for (const v of this.voices) if (v.on && !v.cutStep) { v.cut = 1; v.cutStep = 1 / (0.03 * sr); }
        this.allOff = undefined;
      }
      while (this.queue.len && this.queue.headAt() <= now) {
        const ev = this.queue.shift();
        if (!ev.off) this.noteOn(ev);
        else for (const v of this.voices) if (v.on && v.id === ev.id) v.held = false;
      }
      if (this.idle) { o.fill(0, base, end); continue; }

      const decC = fall(0.03 * Math.pow(200, at0(params.decay, base)));
      const bend = (at0(params.bend, base) - 0.5) * 2;
      const bendOct = Math.abs(bend) < 0.01 ? 0 : bend * Math.abs(bend) * 4;
      let any = false, loud = 0;

      for (let s = base; s < end; s++) {
        for (let i = 0; i < SMOOTH.length; i++) { const n = SMOOTH[i]; sm[n] += (P[n] - sm[n]) * 0.01; }
        const cut = at0(params.cutoff, s), env = at0(params.env, s);
        const cutOct = cut * 8.8, envOct = env * env * 8;
        let y0 = 0, y1 = 0;
        any = false;

        for (let vi = 0; vi < SLOTS; vi++) {
          const v = this.voices[vi];
          if (!v.on) continue;
          any = true;
          // ---- the envelopes, once a sample ----
          if (v.rising) { v.amp += attC; if (v.amp >= 1) { v.amp = 1; v.rising = false; } }
          else if (!(S.gate && v.held)) v.amp *= decC;
          let g = v.amp * v.level;
          if (v.cutStep) {
            v.cut -= v.cutStep;
            if (v.cut <= 0) { v.on = false; continue; }
            g *= v.cut * v.cut * (3 - 2 * v.cut);
          }
          if (!v.rising && v.amp < 1e-5) { v.on = false; continue; }
          v.fe *= feC; v.be *= beC; v.te *= teC; v.he *= heC;
          if (v.ga < 1) v.freq += (v.target - v.freq) * v.ga;
          const f = bendOct && v.be > 1e-4 ? v.freq * Math.pow(2, bendOct * v.be) : v.freq;
          const inc1 = Math.min(0.24, f * v.d1 / sr2), inc2 = Math.min(0.24, f * v.d2 * ratio2 / sr2);

          // ---- the digital hits ----
          let hits = 0;
          if (T1 && sm.hlev1 > 1e-4) { hits += this.hit(T1, v.h1) * sm.hlev1; }
          if (T2 && sm.hlev2 > 1e-4) { hits += this.hit(T2, v.h2) * sm.hlev2; }
          v.h1 += v.hr * hr1; v.h2 += v.hr * hr2;
          hits *= v.he * 0.8;

          // ---- the cutoff: exponential, 40Hz to 18kHz ----
          let oct = cutOct + envOct * v.fe + v.vcut + v.dc;
          if (P.fm > 0) oct += v.x1 * P.fm * 3;
          const fc = Math.min(sr * 0.44, 40 * Math.pow(2, Math.max(-1, oct)));
          const gg = Math.tan(Math.PI * fc / sr2), g1 = 1 / (1 + gg), G = gg * g1, G2 = G * G;
          const den = 1 / (1 + k * G2 * G2);

          for (let os = 0; os < 2; os++) {
            const a = v.o1.run(S.wave1, inc1, P.pw, -1);
            const b = v.o2.run(S.wave2, inc2, P.pw, S.sync && v.o1.wrapped ? v.o1.at : -1);
            v.x1 = a;
            let x = a * sm.lev1 + b * sm.lev2;
            if (sm.sub > 1e-4) x += v.sub.run(3, inc1 * 0.5, 0.5, -1) * sm.sub;
            x = x * v.te * 0.6 + hits + v.fb * sm.feed * 2.2;

            // The ladder: zero-delay, the loop solved, saturated at its input.
            const fbk = ((v.s1 * G + v.s2) * G + v.s3) * G + v.s4;
            const u = sat((x * lift - k * fbk * g1) * den * 0.7) / 0.7;
            let d = (u - v.s1) * G, z = d + v.s1; v.s1 = z + d;
            d = (z - v.s2) * G; z = d + v.s2; v.s2 = z + d;
            d = (z - v.s3) * G; z = d + v.s3; v.s3 = z + d;
            d = (z - v.s4) * G; z = d + v.s4; v.s4 = z + d;

            let out = z * g;
            v.fb = sat(out);
            if (hpOn) {
              const hi = (out - (hk + hg) * v.i1 - v.i2) * ha;
              const bp = hi * hg + v.i1; v.i1 = bp + hi * hg;
              const lo = bp * hg + v.i2; v.i2 = lo + bp * hg;
              out = hi;
            }
            if (os === 0) y0 += out; else y1 += out;
          }
        }

        // ---- the sum: drive at 2x, then the squash ----
        const dg = 1 + sm.drive * sm.drive * 14, dn = 1 / Math.pow(dg, 0.55);
        const shape = (x) => (sm.drive < 0.001 ? x : sat(x * dg) * dn);
        bqRun(this.dec2, bqRun(this.dec1, shape(y0)));
        let y = bqRun(this.dec2, bqRun(this.dec1, shape(y1)));
        const dc = y - this.dcX + 0.9995 * this.dcY;
        this.dcX = y; this.dcY = dc; y = dc;
        const m = Math.abs(y);
        this.det += (m - this.det) * (m > this.det ? cAtt : cRel);
        if (P.squash > 0.001) y *= (this.det > thr ? Math.pow(this.det / thr, -slope) : 1) * makeup;
        // The ceiling: linear to 0.75, then a smooth bend to 1 (siege's knee).
        const w = Math.abs(y);
        if (w > 0.75) { const q = (w - 0.75) * 4; y = (y < 0 ? -1 : 1) * (0.75 + 0.25 * q / (1 + q)); }
        o[s] = y;
        if (w > loud) loud = w;
      }

      // Nothing left ringing: from here on the node is digital silence.
      if (!any && loud < 1e-5) {
        this.idle = true;
        this.dec1.z1 = this.dec1.z2 = this.dec2.z1 = this.dec2.z2 = 0;
        this.dcX = this.dcY = this.det = 0;
      }
    }
    return true;
  }

  hit(T, pos) {
    const a = T.a, n = a.length;
    if (T.loop) pos %= n; else if (pos >= n - 1) return 0;
    const i = Math.floor(pos), f = pos - i, b = i + 1 < n ? a[i + 1] : a[0];
    return a[i] + (b - a[i]) * f;
  }
}

registerProcessor("squall", SquallProcessor);
`;

/** The processor source, for test/squall.test.js, evaluated there against the
 *  worklet globals a test stubs, as drone.js's is. */
export function squallProcessorSource() { return SQUALL_PROCESSOR_SOURCE; }

const _loads = new WeakMap();
const _ready = new WeakSet();

/**
 * Register the squall processor on this context. Called at init() so the await
 * on the play path has already resolved by the time a voice is built.
 * @param {BaseAudioContext} ctx @returns {Promise<void>}
 */
export function loadSquallWorklet(ctx) {
  if (!ctx?.audioWorklet) return Promise.reject(new Error("no AudioWorklet"));
  let p = _loads.get(ctx);
  if (!p) {
    const url = URL.createObjectURL(new Blob([SQUALL_PROCESSOR_SOURCE], { type: "text/javascript" }));
    p = ctx.audioWorklet.addModule(url)
      .then(() => { URL.revokeObjectURL(url); _ready.add(ctx); })
      .catch((e) => { URL.revokeObjectURL(url); _loads.delete(ctx); throw e; });
    _loads.set(ctx, p);
  }
  return p;
}

/** Has the processor finished registering on this context? */
export function squallReady(ctx) { return !!ctx && _ready.has(ctx); }

// ---- the panel ----------------------------------------------------------
// The list, the ranges, the defaults and the patches are data in
// engineData.js; re-exported here.
import { SQUALL_HITS, SQUALL_MOD_KEYS, SQUALL_WAVES } from "./engineData.js";
export {
  SQUALL_NUM_CTLS, SQUALL_SEL_CTLS, SQUALL_MOD_KEYS, SQUALL_NUM_KEYS, SQUALL_SEL_KEYS,
  SQUALL_MOD_RANGE, SQUALL_MOD_LABELS, SQUALL_DEFAULTS, squallFromUnit,
  SQUALL_TONE_NAMES, squallToneDescription, squallTone,
} from "./engineData.js";

/** A select control as the processor's own number, or null for a key that is
 *  not one. Exported for the test, which sets a patch up the same way. */
export function squallSetting(key, val) {
  const at = (list) => Math.max(0, list.indexOf(val));
  switch (key) {
    case "squwave1": return { wave1: at(SQUALL_WAVES) };
    case "squwave2": return { wave2: at(SQUALL_WAVES) };
    case "squhit1":  return { hit1: at(SQUALL_HITS) };
    case "squhit2":  return { hit2: at(SQUALL_HITS) };
    case "squsync":  return { sync: val === "on" ? 1 : 0 };
    case "squgate":  return { gate: val === "gate" ? 1 : 0 };
    case "squvoice": return { poly: val === "poly" ? 1 : 0 };
    default: return null;
  }
}

// Tone wrappers don't accept a native connect(), so unwrap to the node underneath.
const nativeIn = (node) => node?.input?.input ?? node?.input ?? node;

/**
 * Build the squall voice. Returns null when the worklet isn't registered yet, so
 * the caller can fall back rather than leave the track silent.
 * @param {*} output Tone node the voice writes into.
 */
export function buildSquallVoice(output) {
  const ctx = Tone.getContext().rawContext;
  if (!squallReady(ctx)) { loadSquallWorklet(ctx).catch(() => {}); return null; }

  let node;
  try {
    node = new AudioWorkletNode(ctx, "squall",
      { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] });
  } catch (e) {
    console.warn("squall worklet node failed", e);
    return null;
  }
  node.connect(nativeIn(output));

  const PARAM_OF = { harm: "cutoff", timb: "env", morph: "bend", decay: "decay" };
  for (const k of SQUALL_MOD_KEYS) PARAM_OF[`squ${k}`] = k;
  const post = (m) => { try { node.port.postMessage(m); } catch {} };
  const paramFor = (key) => (PARAM_OF[key] ? node.parameters.get(PARAM_OF[key]) ?? null : null);

  let noteId = 0;
  let glide = 0;
  return {
    nodes: [{ dispose() { post({ type: "dispose" }); try { node.disconnect(); } catch {} } }],
    setGlide: (g) => { glide = Math.max(0, Number(g) || 0); post({ type: "set", glide }); },
    setParam: (key, val) => {
      const setting = squallSetting(key, val);
      if (setting) { post({ type: "set", ...setting }); return; }
      const p = paramFor(key);
      const v = Number(val);
      if (p && Number.isFinite(v)) p.value = Math.max(p.minValue, Math.min(p.maxValue, v));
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
