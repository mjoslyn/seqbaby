// ---- The worklet stages' processors, as source text --------------------------
// Fourteen AudioWorklet processors (fxStageSpecs.js says what each one is), one
// shared prelude, all registered from one Blob URL by workletStages.js. Each
// processor is wrapped in its own block, so their helpers cannot collide.
// No imports but data, so the tests render them in Node.
//
// Every source here is inside a template literal: no backticks and no
// dollar-brace inside them, comments included (CLAUDE.md's gotchas).

import {
  DISTORTION_CONTOUR, FLANGER_RANGES, GRANULATOR_DIVS, GRANULATOR_JUMPS, HARMONIZER_DEGREES, HARMONIZER_SEMIS, MUTANT_ATTACK, MUTANT_HZ, MUTANT_RATE, MUTANT_RELEASE, MUTANT_STEPS, PUMP_RATES, RESONATOR_CHORDS, SHIMMER_INTERVALS, TAPEECHO_FREE, TAPEECHO_HEADS, TAPEECHO_STEPS, TAPESTOP_EVERY, TAPESTOP_LENGTH,
  WORKLET_STAGE_SPECS,
} from "./fxStageSpecs.js";

// Shared by every processor: the step clock (the repeat stage's: snapped to
// the transport's steps as they land, free-running at the last tempo heard
// when none come), notes queued to the instant they land, the selects.
export const STAGE_PRELUDE = `
const TAU = 6.283185307179586;
function clamp(x, lo, hi) { return x < lo ? lo : (x > hi ? hi : x); }
function pickI(n, v) { return Math.round(clamp(v, 0, 1) * (n - 1)); }
function hash(n, salt) {
  let h = Math.imul(n | 0, 0x9e3779b1) ^ Math.imul((salt | 0) + 0x632be5ab, 0x85ebca77);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function tanhA(x) {
  if (x > 4.97) return 1; if (x < -4.97) return -1;
  const x2 = x * x;
  return x * (27 + x2) / (27 + 9 * x2);
}
function knee(x) {
  const a = x < 0 ? -x : x;
  if (a <= 0.9) return x;
  const y = 0.9 + 0.1 * tanhA((a - 0.9) * 10);
  return x < 0 ? -y : y;
}
function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
function onePole(sec) { return 1 - Math.exp(-1 / (Math.max(1e-5, sec) * sampleRate)); }
class StepClock {
  constructor() {
    this.N = 64; this.qF = new Float64Array(64); this.qS = new Float64Array(64); this.qR = new Float64Array(64);
    this.head = 0; this.len = 0; this.running = false; this.pos = 0; this.sps = 8 / sampleRate; this.last = 0;
  }
  push(d) {
    const t = Number(d.time), step = Number(d.step), dur = Number(d.stepDur);
    if (!(t >= 0) || !Number.isFinite(step) || !(dur > 0)) return;
    if (this.len === this.N) { this.head = (this.head + 1) % this.N; this.len--; }
    const at = (this.head + this.len) % this.N;
    this.qF[at] = Math.round(t * sampleRate); this.qS[at] = step; this.qR[at] = 1 / (dur * sampleRate);
    this.len++;
  }
  stop() { this.running = false; this.len = 0; }
  at(fr) {
    while (this.len && this.qF[this.head] <= fr) {
      const h = this.head;
      this.pos = this.qS[h] + (fr - this.qF[h]) * this.qR[h];
      this.sps = this.qR[h]; this.running = true; this.last = fr;
      this.head = (h + 1) % this.N; this.len--;
    }
    if (this.running && fr - this.last > 4 / this.sps) this.running = false;
  }
}
class StageBase extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = options && options.processorOptions ? options.processorOptions : {};
    this.alive = true; this.frame = 0;
    this.clock = new StepClock();
    this.sel = Object.assign({}, o.set || {});
    this.nq = []; this.chord = null; this.scale = -1;
    this.port.onmessage = (e) => {
      const d = e.data;
      if (!d) return;
      if (d.type === "dispose") this.alive = false;
      else if (d.type === "clock") this.clock.push(d);
      else if (d.type === "stop") { this.clock.stop(); if (this.onStop) this.onStop(); }
      else if (d.type === "set") { Object.assign(this.sel, d.set || {}); if (this.onSet) this.onSet(); }
      else if (d.type === "notes" && Array.isArray(d.midis) && d.midis.length) {
        if (this.nq.length < 32) this.nq.push([Math.round(Number(d.time) * sampleRate) || 0, d.midis.slice(0, 6), d.scale == null ? -1 : d.scale | 0]);
      }
    };
  }
  // Notes whose instant has come: the latest chord wins.
  notesAt(fr) {
    let took = false;
    for (let i = 0; i < this.nq.length;) {
      if (this.nq[i][0] <= fr) { this.chord = this.nq[i][1]; this.scale = this.nq[i][2]; this.nq.splice(i, 1); took = true; }
      else i++;
    }
    if (took && this.onChord) this.onChord();
  }
  // The context's frame at the start of this block (the clock's and the
  // notes' times are the context's), and move on by n.
  tick(n) {
    const f0 = typeof currentFrame === "number" ? currentFrame : this.frame;
    this.frame = f0 + n;
    return f0;
  }
  params(parameters, knobs) {
    const P = {};
    for (let j = 0; j < knobs.length; j++) {
      const a = parameters[knobs[j][0]];
      P[knobs[j][0]] = a && a.length ? a[0] : knobs[j][1];
    }
    return P;
  }
}
`;

const knobsOf = (key) => JSON.stringify(Object.entries(WORKLET_STAGE_SPECS[key].knobs).map(([k, v]) => [k, v[0]]));
const descriptors = `
  static get parameterDescriptors() {
    return KNOBS.map((e) => ({ name: e[0], defaultValue: e[1], minValue: 0, maxValue: 1, automationRate: "k-rate" }));
  }`;
const J = JSON.stringify;

// ---- distortion -----------------------------------------------------------------
// After the Distortion (Steinberg / Spectral Design) of Cubase's VST and SX
// days: its controls, ranges and defaults, and its five factory presets, which
// its manual says are algorithms and not settings, so they are a select here.
// The circuits are our own.
//
// - It runs at eight times the rate: pushed this hard, four still folds back. The way up is a straight line between
//   samples and the way down a 4-pole Butterworth, not a linear-phase FIR: the
//   rack mixes the dry track beside this node, and a dozen samples of latency
//   would comb it in the mids.
// - The level is made up from what the curve does to a sine as loud as the
//   track, so it comes out about as loud as it went in, a quiet track or a hot
//   one, whatever the model and the drive.
// - A change of model or shape dips to silence, swaps and comes back (a few
//   ms), or the jump between two curves would click.
const DISTORTION = `{
const KNOBS = ${knobsOf("distortion")};
const CONTOUR = ${J(DISTORTION_CONTOUR)};
const MODELS = ${J(WORKLET_STAGE_SPECS.distortion.selects.model[0])};
const SHAPES = ${J(WORKLET_STAGE_SPECS.distortion.selects.shape[0])};
const LIFT = [0, 3, 9];
// How much of what is under 500Hz is held out of each curve: a bass note left
// whole takes all the clip for itself, and only comes out louder.
const CUT = [0.6, 0.85, 0.75, 0.5, 0.6];
const TRIM = [1, 1, 1, 0.6, 0.7];   // the folds sound louder than they measure
const OS = 8, UP = 1.5;
const BQ = [0.541196100146197, 1.306562964876377];   // 4-pole Butterworth
// Every curve is 0 at 0, so silence in is silence out. The last one turns the
// lower half of the wave up (the octave), and comes up to it slowly: squared
// off first, both halves would just be a pulse.
const CURVES = [
  (u) => Math.tanh(u) + 0.15 * Math.asinh(u),   // never quite flattens
  // one side early, the other late, and it keeps giving: even harmonics at any drive
  (u) => (u > 0 ? Math.tanh(2 * u) + 0.2 * Math.asinh(u) : Math.tanh(0.7 * u)),
  (u) => clamp(1.2 * u, -1, 1),
  (u) => Math.sin(2.4 * Math.asinh(u)),
  (u) => { const v = Math.asinh(u / 2) / 4; return Math.tanh(1.5 * (v + 1.8 * Math.abs(v))); },
];
// The shape: a curve through 0 and 1 that lifts what is under 1.
function lift(x, a) { return x * (1 + a) / (1 + a * Math.min(1, Math.abs(x))); }
class Distortion extends StageBase {
  ${descriptors}
  constructor(o) {
    super(o);
    this.idle = true; this.first = true;
    this.s = [new Float64Array(11), new Float64Array(11)];
    this.pre = 1; this.drv = 1; this.mk = 1; this.g = 1; this.duck = 1;
    this.v = 0; this.a = 0; this.env = 0; this.mkT = 1;
    const g = Math.tan(Math.PI * Math.min(17000, sampleRate * 0.38) / (sampleRate * OS));
    this.dn = [];
    for (const q of BQ) { const a1 = 1 / (1 + g * (g + 1 / q)); this.dn.push(a1, g * a1, g * g * a1); }
    this.low = 1 - Math.exp(-TAU * 500 / sampleRate);
    this.dc = Math.exp(-TAU * 12 / sampleRate);
  }
  // What brings a sine of the track's own peak back out as loud as it went in.
  makeup(gain, peak) {
    const f = CURVES[this.v];
    let m = 0, e = 0;
    for (let i = 0; i < 64; i++) { const y = f(gain * lift(peak * Math.sin(TAU * (i + 0.5) / 64), this.a)); m += y; e += y * y; }
    m /= 64;
    return Math.SQRT1_2 / Math.sqrt(Math.max(1e-9, e / 64 - m * m));
  }
  process(inputs, outputs, parameters) {
    if (!this.alive) return false;
    const out = outputs[0], oL = out[0], oR = out[1] || out[0], n = oL.length;
    const inp = inputs[0], iL = inp && inp[0], iR = inp && (inp[1] || inp[0]);
    let any = false;
    if (iL) for (let i = 0; i < n; i++) if (iL[i] !== 0 || iR[i] !== 0) { any = true; break; }
    if (this.idle && !any) { oL.fill(0); if (oR !== oL) oR.fill(0); return true; }
    this.idle = false;
    const P = this.params(parameters, KNOBS);
    const wantV = Math.max(0, MODELS.indexOf(this.sel.model)), wantA = LIFT[Math.max(0, SHAPES.indexOf(this.sel.shape))];
    if (this.first) { this.v = wantV; this.a = wantA; this.duck = 1; }
    const swap = wantV !== this.v || wantA !== this.a;
    const preT = Math.pow(10, 1.2 * (clamp(P.input, 0, 1) - 1)), outT = Math.pow(10, 1.2 * (clamp(P.output, 0, 1) - 1));
    const drvT = Math.pow(10, 1 + 2 * clamp(P.drive, 0, 1));   // 20 to 60 dB
    // The track's level: up at once, down over a second or two, so a note's own
    // decay is still squashed flat.
    let pk = 0;
    if (any) for (let i = 0; i < n; i++) { const a = Math.abs(iL[i]), b = Math.abs(iR[i]); if (a > pk) pk = a; if (b > pk) pk = b; }
    this.env = Math.max(pk, this.env * Math.exp(-n / (1.5 * sampleRate)));
    const level = clamp(this.env, 0.01, 0.7);
    this.mkT = level * this.makeup(drvT, level * preT) * UP * TRIM[this.v];
    const gT = Math.tan(Math.PI * Math.min(sampleRate * 0.45, CONTOUR[0] * Math.pow(CONTOUR[1], 1 - Math.pow(clamp(P.contour, 0, 1), 1.5))) / sampleRate);
    const mkT = this.mkT * outT;
    if (this.first) { this.pre = preT; this.drv = drvT; this.mk = mkT; this.g = gT; this.first = false; }
    const kc = onePole(0.008), km = onePole(0.003), kd = onePole(0.0015), dn = this.dn, dc = this.dc, f = CURVES[this.v], al = this.a, cut = CUT[this.v], low = this.low, kq = 1 / 1.3;
    const duckT = swap ? 0 : 1;
    let loud = 0;
    for (let i = 0; i < n; i++) {
      this.pre += (preT - this.pre) * kc; this.drv += (drvT - this.drv) * kc;
      this.mk += (mkT - this.mk) * km; this.g += (gT - this.g) * kc; this.duck += (duckT - this.duck) * kd;
      const g = this.g, b1 = 1 / (1 + g * (g + kq)), b2 = g * b1, b3 = g * b2, lvl = this.mk * this.duck;
      for (let ch = 0; ch < 2; ch++) {
        const s = this.s[ch], x0 = (ch ? (iR ? iR[i] : 0) : (iL ? iL[i] : 0)) * this.pre;
        s[9] += (x0 - s[9]) * low;
        const x = x0 - cut * s[9];
        const dx = (x - s[0]) / OS;
        let xi = s[0], y = 0;
        for (let m = 1; m <= OS; m++) {
          xi = m === OS ? x : xi + dx;
          y = f(this.drv * lift(xi, al));
          for (let q = 0; q < 2; q++) {
            const z = 1 + q * 2, v3 = y - s[z + 1];
            const v1 = dn[q * 3] * s[z] + dn[q * 3 + 1] * v3;
            const v2 = s[z + 1] + dn[q * 3 + 1] * s[z] + dn[q * 3 + 2] * v3;
            s[z] = 2 * v1 - s[z]; s[z + 1] = 2 * v2 - s[z + 1];
            y = v2;
          }
        }
        s[0] = x;
        // the curve's DC off, then the contour, then the level
        s[6] = y - s[5] + dc * s[6]; s[5] = y;
        const v3 = s[6] - s[8], v1 = b1 * s[7] + b2 * v3, v2 = s[8] + b2 * s[7] + b3 * v3;
        s[7] = 2 * v1 - s[7]; s[8] = 2 * v2 - s[8];
        y = 1.4 * knee(v2 * lvl / 1.4);
        const a = Math.abs(v2);
        if (a > loud) loud = a;
        if (ch) { if (oR !== oL) oR[i] = y; else oL[i] = 0.5 * (oL[i] + y); } else oL[i] = y;
      }
    }
    if (swap && this.duck < 0.02) { this.v = wantV; this.a = wantA; }
    if (!any && loud < 1e-7) { this.idle = true; this.first = true; this.s[0].fill(0); this.s[1].fill(0); }
    return true;
  }
}
registerProcessor("sq-ws-distortion", Distortion);
}`;

// ---- overdrive ------------------------------------------------------------------
// After the Overdrive (Steinberg / Spectral Design) of Cubase's VST and SX
// days: its panel, with our own circuits. A style is an amp: how much bass is
// held out of the clip, a peak in front of it, the curve, a lowpass after it.
// Then bass / mid / hi, then the speaker.
//
// - The curve runs at four times the rate. The way up is a straight line
//   between samples and the way down a 4-pole Butterworth, not a linear-phase
//   FIR: the rack mixes the dry track beside this node, and a dozen samples of
//   latency would comb it in the mids.
// - The level is made up as the distortion's is.
// - A change of style dips to silence, swaps and comes back (a few ms), or the
//   jump between two curves would click. The speaker crossfades.
const OVERDRIVE = `{
const KNOBS = ${knobsOf("overdrive")};
const NAMES = ${J(WORKLET_STAGE_SPECS.overdrive.selects.style[0])};
const OS = 4, UP = 0.8;
const BQ = [0.541196100146197, 1.306562964876377];   // 4-pole Butterworth
// Every curve is 0 at 0, so silence in is silence out. The last one turns the
// lower half of the wave up (the octave), and comes up to it slowly: squared
// off first, both halves would just be a pulse.
const T1 = Math.tanh(0.25), T2 = Math.tanh(0.5), T3 = Math.tanh(0.3);
const STYLES = [
  { cut: 0.5, hz: 750, db: 7, lp: 6500, f: (u) => Math.tanh(u + 0.25) - T1 },
  { cut: 0.1, hz: 400, db: 2, lp: 4500, f: (u) => u / Math.sqrt(1 + u * u) },
  { cut: 0.4, hz: 1400, db: 4, lp: 9000, f: (u) => Math.tanh(1.3 * u + 0.5) - T2 },
  { cut: 0.7, hz: 2200, db: 6, lp: 12000, f: (u) => clamp(1.2 * u, -1, 1) },
  { cut: 0.6, hz: 900, db: 4, lp: 8000, f: (u) => Math.tanh(4 * Math.tanh(u) + 0.3) - T3 },
  { cut: 0.2, hz: 600, db: 3, lp: 7000, f: (u) => { const v = Math.asinh(u / 2) / 4; return Math.tanh(1.5 * (v + 1.8 * Math.abs(v))); } },
];
// Cookbook biquads, as five coefficients; the states are transposed form II.
function norm(b0, b1, b2, a0, a1, a2) { return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0]; }
function peak(hz, q, gain) {
  const A = Math.pow(10, gain / 40), w = TAU * Math.min(hz, sampleRate * 0.45) / sampleRate, c = Math.cos(w), al = Math.sin(w) / (2 * q);
  return norm(1 + al * A, -2 * c, 1 - al * A, 1 + al / A, -2 * c, 1 - al / A);
}
function shelf(hz, gain, high) {
  const A = Math.pow(10, gain / 40), w = TAU * Math.min(hz, sampleRate * 0.45) / sampleRate, c = (high ? -1 : 1) * Math.cos(w);
  const k = Math.SQRT2 * Math.sin(w) * Math.sqrt(A), h = high ? -1 : 1;
  return norm(A * (A + 1 - (A - 1) * c + k), h * 2 * A * (A - 1 - (A + 1) * c), A * (A + 1 - (A - 1) * c - k),
    A + 1 + (A - 1) * c + k, h * -2 * (A - 1 + (A + 1) * c), A + 1 + (A - 1) * c - k);
}
function pass(hz, q, high) {
  const w = TAU * Math.min(hz, sampleRate * 0.45) / sampleRate, c = Math.cos(w), al = Math.sin(w) / (2 * q);
  const b = high ? (1 + c) / 2 : (1 - c) / 2;
  return norm(b, high ? -2 * b : 2 * b, b, 1 + al, -2 * c, 1 - al);
}
function run(c, s, z, x) {
  const y = c[0] * x + s[z];
  s[z] = c[1] * x - c[3] * y + s[z + 1];
  s[z + 1] = c[2] * x - c[4] * y;
  return y;
}
class Overdrive extends StageBase {
  ${descriptors}
  constructor(o) {
    super(o);
    this.idle = true; this.first = true;
    this.s = [new Float64Array(32), new Float64Array(32)];
    this.pre = 1; this.drv = 1; this.mk = 1; this.duck = 1; this.spk = 1;
    this.v = 0; this.env = 0; this.mkT = 1; this.tone = [0, 0, 0]; this.eq = null;
    const g = Math.tan(Math.PI * Math.min(17000, sampleRate * 0.38) / (sampleRate * OS));
    this.dn = [];
    for (const q of BQ) { const a1 = 1 / (1 + g * (g + 1 / q)); this.dn.push(a1, g * a1, g * g * a1); }
    this.dc = Math.exp(-TAU * 12 / sampleRate);
    this.low = 1 - Math.exp(-TAU * 200 / sampleRate);
    this.amps = STYLES.map((a) => ({ pk: peak(a.hz, 0.7, a.db), lp: 1 - Math.exp(-TAU * a.lp / sampleRate) }));
    // one open-backed twelve: no rumble, a thump, a bark, and no fizz
    this.cab = [pass(75, 0.8, true), peak(130, 1, 2.5), peak(2600, 1.1, 5), pass(4800, 0.6, false), pass(5200, 1.1, false)];
  }
  // What brings a sine of the track's own peak back out as loud as it went in.
  makeup(gain, peak) {
    const f = STYLES[this.v].f;
    let m = 0, e = 0;
    for (let i = 0; i < 64; i++) { const y = f(gain * peak * Math.sin(TAU * (i + 0.5) / 64)); m += y; e += y * y; }
    m /= 64;
    return Math.SQRT1_2 / Math.sqrt(Math.max(1e-9, e / 64 - m * m));
  }
  process(inputs, outputs, parameters) {
    if (!this.alive) return false;
    const out = outputs[0], oL = out[0], oR = out[1] || out[0], n = oL.length;
    const inp = inputs[0], iL = inp && inp[0], iR = inp && (inp[1] || inp[0]);
    let any = false;
    if (iL) for (let i = 0; i < n; i++) if (iL[i] !== 0 || iR[i] !== 0) { any = true; break; }
    if (this.idle && !any) { oL.fill(0); if (oR !== oL) oR.fill(0); return true; }
    this.idle = false;
    const P = this.params(parameters, KNOBS);
    const want = Math.max(0, NAMES.indexOf(this.sel.style)), spkT = this.sel.speaker === "off" ? 0 : 1;
    if (this.first) { this.v = want; this.duck = 1; }
    const swap = want !== this.v;
    const preT = Math.pow(10, 1.5 * (clamp(P.input, 0, 1) - 0.5)), outT = Math.pow(10, 1.5 * (clamp(P.output, 0, 1) - 0.5));
    const drvT = Math.pow(10, 0.45 + 2 * clamp(P.drive, 0, 1));   // 9 to 49 dB
    // The track's level: up at once, down over a second or two, so a note's own
    // decay is still squashed flat.
    let pk = 0;
    if (any) for (let i = 0; i < n; i++) { const a = Math.abs(iL[i]), b = Math.abs(iR[i]); if (a > pk) pk = a; if (b > pk) pk = b; }
    this.env = Math.max(pk, this.env * Math.exp(-n / (1.5 * sampleRate)));
    const level = clamp(this.env, 0.01, 0.7);
    this.mkT = level * this.makeup(drvT, level * preT) * UP;
    const mkT = this.mkT * outT;
    if (this.first) { this.pre = preT; this.drv = drvT; this.mk = mkT; this.spk = spkT; }
    // The tone knobs, glided a block at a time.
    const kb = this.first ? 1 : 1 - Math.exp(-n / (0.012 * sampleRate));
    const want3 = [P.bass, P.mid, P.hi];
    let moved = !this.eq;
    for (let j = 0; j < 3; j++) {
      const d = (clamp(want3[j], 0, 1) - 0.5) * 30 - this.tone[j];
      if (d !== 0) { this.tone[j] += Math.abs(d) < 0.01 ? d : d * kb; moved = true; }
    }
    if (moved) this.eq = [shelf(160, this.tone[0], false), peak(750, 0.7, this.tone[1]), shelf(2800, this.tone[2], true)];
    this.first = false;
    const kc = onePole(0.008), km = onePole(0.003), kd = onePole(0.0015), dn = this.dn, dc = this.dc, low = this.low;
    const f = STYLES[this.v].f, cut = STYLES[this.v].cut, amp = this.amps[this.v], eq = this.eq, cab = this.cab;
    const duckT = swap ? 0 : 1;
    let loud = 0;
    for (let i = 0; i < n; i++) {
      this.pre += (preT - this.pre) * kc; this.drv += (drvT - this.drv) * kc;
      this.mk += (mkT - this.mk) * km; this.spk += (spkT - this.spk) * kc; this.duck += (duckT - this.duck) * kd;
      const lvl = this.mk * this.duck, spk = this.spk;
      for (let ch = 0; ch < 2; ch++) {
        const s = this.s[ch];
        let x = (ch ? (iR ? iR[i] : 0) : (iL ? iL[i] : 0)) * this.pre;
        s[8] += (x - s[8]) * low;
        x = run(amp.pk, s, 9, x - cut * s[8]);
        const dx = (x - s[0]) / OS;
        let xi = s[0], y = 0;
        for (let m = 1; m <= OS; m++) {
          xi = m === OS ? x : xi + dx;
          y = f(this.drv * xi);
          for (let q = 0; q < 2; q++) {
            const z = 1 + q * 2, v3 = y - s[z + 1];
            const v1 = dn[q * 3] * s[z] + dn[q * 3 + 1] * v3;
            const v2 = s[z + 1] + dn[q * 3 + 1] * s[z] + dn[q * 3 + 2] * v3;
            s[z] = 2 * v1 - s[z]; s[z + 1] = 2 * v2 - s[z + 1];
            y = v2;
          }
        }
        s[0] = x;
        s[6] = y - s[5] + dc * s[6]; s[5] = y;          // the curve's DC off
        s[7] += (s[6] - s[7]) * amp.lp;
        y = run(eq[2], s, 15, run(eq[1], s, 13, run(eq[0], s, 11, s[7])));
        let c = y;
        for (let q = 0; q < 5; q++) c = run(cab[q], s, 17 + q * 2, c);
        const a = Math.abs(y) + Math.abs(c);
        if (a > loud) loud = a;
        y = 1.4 * knee((y + (c - y) * spk) * lvl / 1.4);
        if (ch) { if (oR !== oL) oR[i] = y; else oL[i] = 0.5 * (oL[i] + y); } else oL[i] = y;
      }
    }
    if (swap && this.duck < 0.02) this.v = want;
    if (!any && loud < 1e-7) { this.idle = true; this.first = true; this.s[0].fill(0); this.s[1].fill(0); }
    return true;
  }
}
registerProcessor("sq-ws-overdrive", Overdrive);
}`;

// ---- mutant -----------------------------------------------------------------------
// After the Mutronics Mutator: two channels, each a resonant lowpass and a VCA,
// both worked by an envelope follower and an LFO. The architecture is the
// box's, and so are the times and the LFO's range (its manual); the circuits
// and the rest of the figures are ours.
//
// - The filter is a 4-pole ladder solved without a delay in its loop, at twice
//   the rate, the clip on what goes into it, so the peak is held and not the
//   output flattened. No FIR, so no latency against the dry track.
// - Past about 0.93 of the knob it oscillates. Once the track has been quiet for
//   half a second the loop is held under that, so a whistle always dies.
// - The envelope is a fast peak detector and then the attack and release, or a
//   slow attack on a rectified wave would never get to the top.
const MUTANT = `{
const KNOBS = ${knobsOf("mutant")};
const HZ = ${J(MUTANT_HZ)}, RATE = ${J(MUTANT_RATE)}, ATT = ${J(MUTANT_ATTACK)}, REL = ${J(MUTANT_RELEASE)};
const STEPS = ${J(MUTANT_STEPS)};
const CB = 8;
function ex(r, v) { return r[0] * Math.pow(r[1], clamp(v, 0, 1)); }
function wave(shape, t) {
  const c = Math.floor(t), p = t - c;
  if (shape === "saw up") return 2 * p - 1;
  if (shape === "saw down") return 1 - 2 * p;
  if (shape === "square") return p < 0.5 ? 1 : -1;
  if (shape === "random") return 2 * hash(c, 31) - 1;
  return p < 0.5 ? 4 * p - 1 : 3 - 4 * p;
}
class Mutant extends StageBase {
  ${descriptors}
  constructor(o) {
    super(o);
    this.idle = true; this.first = true; this.ph = 0; this.quiet = 0; this.hold = 0;
    this.ch = [0, 1].map(() => ({ s: new Float64Array(4), x: 0, pk: 0, env: 0, open: false, lfo: 0, g: 0, vca: 1 }));
    this.k = 0; this.pre = 1;
  }
  process(inputs, outputs, parameters) {
    if (!this.alive) return false;
    const out = outputs[0], oL = out[0], oR = out[1] || out[0], n = oL.length;
    const inp = inputs[0], iL = inp && inp[0], iR = inp && (inp[1] || inp[0]);
    const P = this.params(parameters, KNOBS), c = this.clock, sel = this.sel;
    c.at(this.tick(n));
    const synced = sel.sync !== "free", div = STEPS[pickI(STEPS.length, P.rate)], inc = ex(RATE, P.rate) / sampleRate;
    let any = false;
    if (iL) for (let i = 0; i < n; i++) if (Math.abs(iL[i]) > 1e-7 || Math.abs(iR[i]) > 1e-7) { any = true; break; }
    this.quiet = any ? 0 : this.quiet + n;
    if (this.idle && !any) {
      c.pos += c.sps * n; this.ph += inc * n;
      oL.fill(0); if (oR !== oL) oR.fill(0);
      return true;
    }
    this.idle = false;
    const sens = Math.pow(10, 2 * clamp(P.sens, 0, 1));       // 0 to 40 dB
    const up = 1 - Math.exp(-CB / (ex(ATT, P.attack) * sampleRate)), dn = 1 - Math.exp(-CB / (ex(REL, P.release) * sampleRate));
    const fall = Math.exp(-CB / (0.012 * sampleRate)), slew = 1 - Math.exp(-CB / (0.0015 * sampleRate));
    const base = Math.log2(HZ[0]) + Math.log2(HZ[1]) * clamp(P.cutoff, 0, 1);
    const envOct = (clamp(P.env, 0, 1) - 0.5) * 16, lfoOct = 4 * clamp(P.lfo, 0, 1);
    const gate = clamp(P.gate, 0, 1), trem = clamp(P.trem, 0, 1), wide = 0.5 * clamp(P.width, 0, 1);
    const SR2 = sampleRate * 2, top = Math.log2(Math.min(HZ[0] * HZ[1], sampleRate * 0.45));
    this.hold = clamp(this.hold + (this.quiet > 0.5 * sampleRate ? 1 : -1) * n / (0.05 * sampleRate), 0, 1);
    let kT = 4.3 * Math.pow(clamp(P.reso, 0, 1), 0.9);
    kT = Math.min(kT, 4.3 - 0.8 * this.hold);
    const preT = Math.pow(10, 1.2 * clamp(P.drive, 0, 1));
    if (this.first) { this.k = kT; this.pre = preT; }
    const dk = (kT - this.k) * 0.3 / n, dp = (preT - this.pre) * 0.3 / n;
    const k0 = this.k, p0 = this.pre, mono = oR === oL;
    const linked = sel.link !== "dual", gated = sel.follow === "gate";
    let loud = 0;
    for (let st = 0; st < n; st += CB) {
      const e = Math.min(n, st + CB), m = e - st;
      const t = synced ? c.pos / div : this.ph;
      let a = 0, b = 0;
      if (iL) for (let i = st; i < e; i++) { const u = Math.abs(iL[i]), v = Math.abs(iR[i]); if (u > a) a = u; if (v > b) b = v; }
      if (linked) a = b = Math.max(a, b);
      for (let ch = 0; ch < 2; ch++) {
        const C = this.ch[ch], s = C.s, x = ch ? iR : iL;
        C.pk = Math.max(ch ? b : a, C.pk * fall);
        const lvl = C.pk * sens;
        C.open = lvl > (C.open ? 0.35 : 0.5);
        const want = gated ? (C.open ? 1 : 0) : Math.min(1, lvl);
        C.env += (want - C.env) * (want > C.env ? up : dn);
        const w = wave(sel.shape, t + ch * wide);
        C.lfo = this.first ? w : C.lfo + (w - C.lfo) * slew;
        const oct = clamp(base + envOct * C.env + lfoOct * C.lfo, 4.3, top);
        const gT = Math.tan(Math.PI * Math.pow(2, oct) / SR2);
        const vT = (1 - gate + gate * C.env) * (1 - trem * 0.5 * (1 - C.lfo));
        if (this.first) { C.g = gT; C.vca = vT; }
        // the cutoff and the level ramped across the run, so neither steps
        const dg = (gT - C.g) / m, dv = (vT - C.vca) / m;
        let g = C.g, vca = C.vca;
        for (let i = st; i < e; i++) {
          g += dg; vca += dv;
          const k = k0 + dk * i, pre = p0 + dp * i;
          // the ladder loses bass as the peak comes up; half of it is put back
          const xi = (x ? x[i] : 0) * pre * (1 + 0.5 * k), mid = 0.5 * (C.x + xi);
          C.x = xi;
          const h = 1 / (1 + g), G = g * h, G2 = G * G, den = 1 / (1 + k * G2 * G2);
          let y = 0;
          for (let o = 0; o < 2; o++) {
            const S = h * (G2 * G * s[0] + G2 * s[1] + G * s[2] + s[3]);
            y = tanhA(((o ? xi : mid) - k * S) * den);
            for (let q = 0; q < 4; q++) { const v = (y - s[q]) * G; y = v + s[q]; s[q] = y + v; }
          }
          y *= Math.pow(pre, -0.6);
          const ab = Math.abs(y);
          if (ab > loud) loud = ab;
          y = knee(y * vca);
          if (!ch) oL[i] = y; else if (mono) oL[i] = 0.5 * (oL[i] + y); else oR[i] = y;
        }
        C.g = gT; C.vca = vT;
      }
      this.first = false;
      c.pos += c.sps * m; this.ph += inc * m;
    }
    this.k = k0 + dk * n; this.pre = p0 + dp * n;
    if (!any && loud < 1e-6 && this.ch[0].env < 1e-3 && this.ch[1].env < 1e-3) {
      this.idle = true; this.first = true;
      for (const C of this.ch) { C.s.fill(0); C.x = 0; C.pk = 0; C.env = 0; C.open = false; }
    }
    return true;
  }
}
registerProcessor("sq-ws-mutant", Mutant);
}`;

// ---- tape stop ------------------------------------------------------------------
// A tape of the last twelve seconds, read by a head whose speed falls to zero
// over LENGTH steps ending on the bar line (every EVERY bars, with CHANCE), or
// when BRAKE is pulled past halfway. Then silence until the bar line (or the
// brake's release) and a spin back up over SPIN, reading from now, crossfaded
// back to the live input once it is up to speed. The level follows the speed
// near the bottom, as a real one fades into the motor's rumble.
const TAPESTOP = `{
const KNOBS = ${knobsOf("tapestop")};
const EVERY = ${J(TAPESTOP_EVERY)};
const LENGTH = ${J(TAPESTOP_LENGTH)};
class TapeStop extends StageBase {
  ${descriptors}
  constructor(o) {
    super(o);
    this.N = Math.round(12 * sampleRate); this.bL = null; this.bR = null; this.w = 0;
    this.state = 0;          // 0 live, 1 stopping, 2 stopped, 3 spinning up, 4 fading back
    this.rp = 0; this.rate = 1; this.t = 0; this.T = 1; this.m = 0;
    this.lastStep = -1e9; this.brakeOn = false; this.fb = 0;
    this.dcx = [0, 0]; this.dcy = [0, 0];
  }
  onStop() { if (this.state === 1 || this.state === 2) this.startSpin(this.spinT); }
  startStop(samples) { this.state = 1; this.rp = this.w; this.rate = 1; this.t = 0; this.T = Math.max(64, samples); }
  // Back up to speed, reading from now, DELAY samples from now (to land on
  // the bar line inside a block). With no spin it is a cut back to live.
  startSpin(samples, delay = 0) {
    this.rp = this.w; this.rate = 0; this.t = -Math.max(0, Math.round(delay)); this.T = samples;
    if (samples < 64) { this.state = 4; this.fb = 0; this.m = 1; return; }
    this.state = 3;
  }
  read(buf, p) {
    const N = this.N; let i = Math.floor(p); const f = p - i;
    i = ((i % N) + N) % N; const j = i + 1 === N ? 0 : i + 1;
    return buf[i] + (buf[j] - buf[i]) * f;
  }
  process(inputs, outputs, parameters) {
    if (!this.alive) return false;
    const out = outputs[0], oL = out[0], oR = out[1] || out[0], n = oL.length;
    const inp = inputs[0], iL = inp && inp[0], iR = inp && (inp[1] || inp[0]);
    if (!this.bL) { this.bL = new Float32Array(this.N); this.bR = new Float32Array(this.N); }
    const P = this.params(parameters, KNOBS);
    const c = this.clock, f0 = this.tick(n);
    c.at(f0);
    const len = LENGTH[pickI(LENGTH.length, P.length)];
    const every = EVERY[pickI(EVERY.length, P.every)] * 16;
    const stepS = 1 / c.sps;
    this.spinT = clamp(P.spin, 0, 1) * 1.5 * sampleRate;
    const shape = 1 + 3 * clamp(P.curve, 0, 1);
    // The brake: pulled is a stop now, let go a spin up.
    const pulled = P.brake > 0.5;
    if (pulled && !this.brakeOn) { this.brakeOn = true; if (this.state === 0 || this.state >= 3) this.startStop(len * stepS); }
    else if (!pulled && this.brakeOn) { this.brakeOn = false; if (this.state === 1 || this.state === 2) this.startSpin(this.spinT); }
    // The steps this block covers: a stop starts LENGTH steps before a bar
    // line it lands on, a spin starts on the line.
    if (c.running && every > 0 && !this.brakeOn) {
      const s = Math.floor(c.pos);
      for (let st = Math.max(this.lastStep + 1, s); st <= Math.floor(c.pos + c.sps * n); st++) {
        const m = ((st % every) + every) % every;
        if (m === every - len && this.state === 0 && hash(Math.floor(st / every), 11) < P.chance) {
          this.startStop(len * stepS);
          this.t = -Math.max(0, Math.round((st - c.pos) * stepS));
        } else if (m === 0 && (this.state === 1 || this.state === 2) && st !== this.lastStep) {
          this.startSpin(this.spinT, (st - c.pos) * stepS);
        }
      }
      this.lastStep = Math.floor(c.pos + c.sps * n);
    }
    const ga = onePole(0.003);
    for (let i = 0; i < n; i++) {
      const xl = iL ? iL[i] : 0, xr = iR ? iR[i] : 0;
      this.bL[this.w] = xl; this.bR[this.w] = xr;
      let target = 0, amp = 1, tl = 0, tr = 0;
      if (this.state === 1 || this.state === 3) {
        if (this.t < 0) { this.t++; target = this.state === 1 ? 0 : 1; if (this.state === 1) { tl = xl; tr = xr; this.rp = this.w; } }
        else {
          const u = clamp(this.t / this.T, 0, 1);
          this.rate = this.state === 1 ? 1 - Math.pow(u, shape) : Math.pow(u, 1 / shape);
          tl = this.read(this.bL, this.rp); tr = this.read(this.bR, this.rp);
          this.rp += this.rate; this.t++;
          amp = Math.min(1, this.rate * 3); amp *= amp;
          target = 1;
          if (u >= 1) { if (this.state === 1) this.state = 2; else { this.state = 4; this.fb = 0; } }
        }
      } else if (this.state === 2) { target = 1; amp = 0; }
      else if (this.state === 4 && this.t < 0) { this.t++; target = 1; amp = 0; this.rp = this.w; }
      else if (this.state === 4) {
        // back up to speed: read on at speed while crossfading to the live input
        tl = this.read(this.bL, this.rp); tr = this.read(this.bR, this.rp); this.rp += 1;
        this.fb += 1 / (0.02 * sampleRate);
        target = 0; if (this.fb >= 1) this.state = 0;
        this.m = Math.min(this.m, 1 - Math.min(1, this.fb));
      }
      if (this.state !== 4) this.m += (target - this.m) * ga;
      const m = this.m;
      let yl = xl + (tl * amp - xl) * m, yr = xr + (tr * amp - xr) * m;
      this.w = this.w + 1 === this.N ? 0 : this.w + 1;
      c.pos += c.sps;
      oL[i] = yl; if (oR !== oL) oR[i] = yr;
    }
    return true;
  }
}
registerProcessor("sq-ws-tapestop", TapeStop);
}`;

// ---- pump -----------------------------------------------------------------------
const PUMP = `{
const KNOBS = ${knobsOf("pump")};
const RATES = ${J(PUMP_RATES)};
const SHAPES = ${J(WORKLET_STAGE_SPECS.pump.selects.shape[0])};
const TRANCE = [1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0];
class Pump extends StageBase {
  ${descriptors}
  constructor(o) { super(o); this.g = 1; }
  process(inputs, outputs, parameters) {
    if (!this.alive) return false;
    const out = outputs[0], oL = out[0], oR = out[1] || out[0], n = oL.length;
    const inp = inputs[0], iL = inp && inp[0], iR = inp && (inp[1] || inp[0]);
    const P = this.params(parameters, KNOBS);
    const c = this.clock; c.at(this.tick(n));
    const L = RATES[pickI(RATES.length, P.rate)];
    const shape = Math.max(0, SHAPES.indexOf(this.sel.shape));
    const depth = clamp(P.depth, 0, 1);
    const rel = 0.04 + 0.6 * clamp(P.release, 0, 1);
    const a = onePole(0.0006 + 0.03 * clamp(P.attack, 0, 1));
    for (let i = 0; i < n; i++) {
      let ph = c.pos / L - clamp(P.offset, 0, 1); ph -= Math.floor(ph);
      let dip;
      if (shape === 0) dip = Math.exp(-ph / rel);
      else if (shape === 1) dip = ph < 0.5 ? 0 : 1;
      else if (shape === 2) dip = ph;
      else if (shape === 3) dip = 1 - ph;
      else { const s = ((Math.floor(c.pos) % 16) + 16) % 16, fr = c.pos - Math.floor(c.pos); dip = TRANCE[s] && fr < 0.75 ? 0 : 1; }
      this.g += (1 - depth * dip - this.g) * a;
      const xl = iL ? iL[i] : 0, xr = iR ? iR[i] : 0;
      oL[i] = xl * this.g; if (oR !== oL) oR[i] = xr * this.g;
      c.pos += c.sps;
    }
    return true;
  }
}
registerProcessor("sq-ws-pump", Pump);
}`;

// ---- resonator --------------------------------------------------------------------
// Up to eight tuned comb strings (a delay a period long, a one-pole in the
// loop, feedback for a T60), struck by the track. Each string's input is
// scaled by sqrt(1 - g^2), so broadband in comes out near the level it went in.
const RESONATOR = `{
const KNOBS = ${knobsOf("resonator")};
const CHORDS = ${J(RESONATOR_CHORDS)};
const LN = 8192;
class Resonator extends StageBase {
  ${descriptors}
  constructor(o) {
    super(o);
    this.buf = []; this.lp = new Float64Array(8); this.w = 0;
    for (let i = 0; i < 8; i++) this.buf.push(new Float32Array(LN));
    this.notes = [48]; this.lines = 0; this.D = new Float64Array(8); this.pan = new Float64Array(8);
    this.dc = [0, 0, 0, 0]; this.retune = true;
  }
  onChord() { this.retune = true; }
  onSet() { this.retune = true; }
  tune(pitch) {
    const base = this.sel.tune === "fixed" || !this.chord ? [48] : this.chord.slice(0, 4);
    const iv = CHORDS[this.sel.chord] || CHORDS.octaves;
    const set = [];
    for (const b of base) for (const v of iv) {
      const m = b + v + pitch;
      if (set.indexOf(m) < 0 && set.length < 8) set.push(m);
    }
    this.lines = set.length;
    for (let i = 0; i < set.length; i++) {
      const f = clamp(mtof(set[i]), 25, sampleRate * 0.3);
      this.D[i] = Math.min(LN - 4, sampleRate / f - 0.5);
    }
  }
  process(inputs, outputs, parameters) {
    if (!this.alive) return false;
    const out = outputs[0], oL = out[0], oR = out[1] || out[0], n = oL.length;
    const inp = inputs[0], iL = inp && inp[0], iR = inp && (inp[1] || inp[0]);
    const P = this.params(parameters, KNOBS);
    this.notesAt(this.tick(n) + n);
    const pitch = Math.round((clamp(P.pitch, 0, 1) - 0.5) * 48);
    if (this.retune || pitch !== this.lastPitch) { this.tune(pitch); this.retune = false; this.lastPitch = pitch; }
    const T = 0.1 * Math.pow(80, clamp(P.decay, 0, 1));
    const a = 0.02 + 0.93 * (1 - clamp(P.bright, 0, 1));
    const spread = clamp(P.spread, 0, 1);
    const drive = 1 + 6 * clamp(P.drive, 0, 1);
    const dnorm = 1 / tanhA(0.2 * drive) * 0.2;
    const L = this.lines, g = new Float64Array(8), k = new Float64Array(8), pl = new Float64Array(8), pr = new Float64Array(8);
    for (let j = 0; j < L; j++) {
      g[j] = Math.pow(10, -3 * this.D[j] / (T * sampleRate));
      k[j] = Math.sqrt(1 - g[j] * g[j]) * 1.8;
      const p = (j % 2 ? 1 : -1) * spread * (0.4 + 0.6 * j / Math.max(1, L - 1));
      pl[j] = Math.sqrt(0.5 * (1 - p)); pr[j] = Math.sqrt(0.5 * (1 + p));
    }
    const norm = 1 / Math.sqrt(Math.max(1, L));
    for (let i = 0; i < n; i++) {
      const x = tanhA(0.5 * ((iL ? iL[i] : 0) + (iR ? iR[i] : 0)) * drive) * dnorm;
      let yl = 0, yr = 0;
      for (let j = 0; j < L; j++) {
        const b = this.buf[j];
        const rp = this.w - this.D[j];
        let ip = Math.floor(rp); const f = rp - ip;
        const i0 = ip & (LN - 1), i1 = (ip + 1) & (LN - 1);
        const v = b[i0] + (b[i1] - b[i0]) * f;
        this.lp[j] = v + (this.lp[j] - v) * a;
        const y = x * k[j] + g[j] * this.lp[j];
        b[this.w & (LN - 1)] = y;
        yl += y * pl[j]; yr += y * pr[j];
      }
      yl *= norm; yr *= norm;
      // dc
      const dl = yl - this.dc[0] + 0.999 * this.dc[1]; this.dc[0] = yl; this.dc[1] = dl;
      const dr = yr - this.dc[2] + 0.999 * this.dc[3]; this.dc[2] = yr; this.dc[3] = dr;
      oL[i] = tanhA(dl); if (oR !== oL) oR[i] = tanhA(dr);
      this.w++;
    }
    if (this.w > 1e9) this.w &= (LN - 1);
    return true;
  }
}
registerProcessor("sq-ws-resonator", Resonator);
}`;

// ---- harmonizer -------------------------------------------------------------------
// Two pitch-shifted copies (a delay line read by two taps sweeping across a
// 50ms window, crossfaded on sine windows). In key, the interval is counted
// in the song's scale from the note the track last played.
const HARMONIZER = `{
const KNOBS = ${knobsOf("harmonizer")};
const DEGREES = ${J(HARMONIZER_DEGREES)};
const SEMIS = ${J(HARMONIZER_SEMIS)};
const MAJOR = 2741;   // C D E F G A B as a 12-bit mask
const BN = 8192;
function stepScale(note, deg, mask) {
  if (!deg) return note;
  if (!(mask > 0)) mask = MAJOR;
  const inS = (m) => (mask >> (((m % 12) + 12) % 12)) & 1;
  let m = note;
  while (!inS(m)) m--;           // count from the scale tone at or under it
  const dir = deg > 0 ? 1 : -1;
  for (let k = 0; k < Math.abs(deg); k++) { m += dir; while (!inS(m)) m += dir; }
  return m + (note - Math.floor(note));
}
class Harmonizer extends StageBase {
  ${descriptors}
  constructor(o) {
    super(o);
    this.buf = new Float32Array(BN); this.w = 0;
    this.ph = [0, 0]; this.semi = [0, 0]; this.dcx = 0;
    this.W = Math.round(0.0437 * sampleRate);
  }
  // The window a whole even number of the note's periods (~40ms), so the
  // two taps are in phase on the note being played; 43.7ms with no note.
  onChord() {
    const f = mtof(this.chord[0]);
    const per = sampleRate / f;
    this.W = Math.round(2 * Math.max(1, Math.ceil(0.02 * f)) * per);
    if (this.W > 6000) this.W = Math.round(per * 2 * Math.max(1, Math.floor(6000 / (2 * per))));
  }
  targets(P) {
    const key = this.sel.mode !== "fixed";
    const note = this.chord ? this.chord[0] : 60;
    const out = [];
    for (const k of ["first", "second"]) {
      if (key) {
        const d = DEGREES[pickI(DEGREES.length, P[k])];
        out.push(d ? [stepScale(note, d, this.scale) - note, true] : [0, false]);
      } else {
        const s = SEMIS[pickI(SEMIS.length, P[k])];
        out.push([s, s !== 0]);
      }
    }
    return out;
  }
  process(inputs, outputs, parameters) {
    if (!this.alive) return false;
    const out = outputs[0], oL = out[0], oR = out[1] || out[0], n = oL.length;
    const inp = inputs[0], iL = inp && inp[0], iR = inp && (inp[1] || inp[0]);
    const P = this.params(parameters, KNOBS);
    this.notesAt(this.tick(n) + n);
    const tg = this.targets(P);
    const cents = clamp(P.detune, 0, 1) * 0.25;
    const lv = clamp(P.level, 0, 1) * 1.2, bl = clamp(P.blend, 0, 1);
    const gv = [lv * Math.min(1, 2 * (1 - bl)) * (tg[0][1] ? 1 : 0), lv * Math.min(1, 2 * bl) * (tg[1][1] ? 1 : 0)];
    const sp = clamp(P.spread, 0, 1);
    const pan = [[Math.sqrt(0.5 * (1 + sp)), Math.sqrt(0.5 * (1 - sp))], [Math.sqrt(0.5 * (1 - sp)), Math.sqrt(0.5 * (1 + sp))]];
    const gs = onePole(0.02), W = this.W;
    for (let i = 0; i < n; i++) {
      const xl = iL ? iL[i] : 0, xr = iR ? iR[i] : 0;
      this.buf[this.w & (BN - 1)] = 0.5 * (xl + xr);
      let vl = 0, vr = 0;
      for (let v = 0; v < 2; v++) {
        if (!gv[v]) continue;
        this.semi[v] += (tg[v][0] + (v ? -cents : cents) - this.semi[v]) * gs;
        const ratio = Math.pow(2, this.semi[v] / 12);
        this.ph[v] += (1 - ratio) / W; this.ph[v] -= Math.floor(this.ph[v]);
        let s = 0;
        for (let tap = 0; tap < 2; tap++) {
          let p = this.ph[v] + tap * 0.5; p -= Math.floor(p);
          const rp = this.w - 2 - p * W;
          const ip = Math.floor(rp), f = rp - ip;
          const a = this.buf[ip & (BN - 1)], b = this.buf[(ip + 1) & (BN - 1)];
          const wn = Math.sin(Math.PI * p);
          s += (a + (b - a) * f) * wn * wn;
        }
        s *= gv[v];
        vl += s * pan[v][0]; vr += s * pan[v][1];
      }
      oL[i] = knee(xl + vl); if (oR !== oL) oR[i] = knee(xr + vr);
      this.w++;
    }
    if (this.w > 1e9) this.w &= (BN - 1);
    return true;
  }
}
registerProcessor("sq-ws-harmonizer", Harmonizer);
}`;

// ---- ott ---------------------------------------------------------------------------
// Three bands split so they always sum back (each split is a 4th-order
// lowpass and the rest), each pushed down above -20dB and pulled up below
// -32dB, the two together, the band levels after, then the output.
const OTT = `{
const KNOBS = ${knobsOf("ott")};
function lpCoef(f) {
  const w = TAU * f / sampleRate, c = Math.cos(w), s = Math.sin(w) / (2 * 0.7071067811865476);
  const a0 = 1 + s;
  return [(1 - c) / 2 / a0, (1 - c) / a0, (1 - c) / 2 / a0, -2 * c / a0, (1 - s) / a0];
}
function bq(c, st, x) {
  const y = c[0] * x + st[0];
  st[0] = c[1] * x - c[3] * y + st[1];
  st[1] = c[2] * x - c[4] * y;
  return y;
}
class Ott extends StageBase {
  ${descriptors}
  constructor(o) {
    super(o);
    this.c1 = lpCoef(120); this.c2 = lpCoef(2500);
    this.st = []; for (let i = 0; i < 8; i++) this.st.push([0, 0]);
    this.env = [1e-6, 1e-6, 1e-6];
  }
  process(inputs, outputs, parameters) {
    if (!this.alive) return false;
    const out = outputs[0], oL = out[0], oR = out[1] || out[0], n = oL.length;
    const inp = inputs[0], iL = inp && inp[0], iR = inp && (inp[1] || inp[0]);
    const P = this.params(parameters, KNOBS);
    const depth = clamp(P.depth, 0, 1);
    const tm = 0.3 + 2.7 * clamp(P.time, 0, 1);
    const att = onePole(0.002 * tm), rel = onePole(0.06 * tm);
    const Rd = 1 + 15 * clamp(P.down, 0, 1), Ru = 1 + 4 * clamp(P.up, 0, 1);
    const kd = 1 - 1 / Rd, ku = 1 - 1 / Ru;
    const bandDb = [(P.low - 0.5) * 12, (P.mid - 0.5) * 12, (P.high - 0.5) * 12];
    const outG = Math.pow(10, (P.out - 0.5) * 24 / 20);
    const makeup = depth * 3;
    const bands = [[0, 0, 0], [0, 0, 0]];
    for (let i = 0; i < n; i++) {
      const xl = iL ? iL[i] : 0, xr = iR ? iR[i] : 0;
      for (let ch = 0; ch < 2; ch++) {
        const x = ch ? xr : xl, o = ch * 4;
        const lo = bq(this.c1, this.st[o + 1], bq(this.c1, this.st[o], x));
        const rest = x - lo;
        const mid = bq(this.c2, this.st[o + 3], bq(this.c2, this.st[o + 2], rest));
        bands[ch][0] = lo; bands[ch][1] = mid; bands[ch][2] = rest - mid;
      }
      let yl = 0, yr = 0;
      for (let b = 0; b < 3; b++) {
        const lv = Math.max(Math.abs(bands[0][b]), Math.abs(bands[1][b]));
        this.env[b] += (lv - this.env[b]) * (lv > this.env[b] ? att : rel);
        const e = 20 * Math.log10(this.env[b] + 1e-9);
        let gdb = 0;
        if (e > -20) gdb -= (e + 20) * kd;
        if (e < -32) gdb += Math.min(24, (-32 - e) * ku) * clamp((e + 80) / 20, 0, 1);
        const g = Math.pow(10, (depth * gdb + makeup + bandDb[b]) / 20);
        yl += bands[0][b] * g; yr += bands[1][b] * g;
      }
      oL[i] = tanhA(yl * outG); if (oR !== oL) oR[i] = tanhA(yr * outG);
    }
    return true;
  }
}
registerProcessor("sq-ws-ott", Ott);
}`;

// ---- flanger ------------------------------------------------------------------------
// After the Dynacord TAM 21: two bucket-brigade lines, a short and a long
// delay, regeneration, a manual knob, a triangle sweep with a depth, and an
// envelope follower. Known about the machine: that panel, and an effect path
// of 30Hz to 12.5kHz. Everything else here (the delay times, the regeneration's
// top, the overload) is reasoned, not measured.
//
//   in -+- hp 30 - lp 12.5k -(+)- soft clip - LINE -+- lp 12.5k -> out
//                             +------ fbk (+/-) ----+
//
// The sweep moves the lines' CLOCK, so a triangle is a straight line in the
// delay's logarithm: the notches climb by equal intervals. The filters sit in
// the loop, as a bucket brigade's do, so every pass is a little duller, and
// the soft clip is what holds the howl.
const FLANGER = `{
const KNOBS = ${knobsOf("flanger")};
const RANGES = ${J(FLANGER_RANGES)};
const CB = 16;
class Flanger extends StageBase {
  ${descriptors}
  constructor(o) {
    super(o);
    let N = 1024; while (N < 0.06 * sampleRate) N *= 2;
    this.N = N; this.buf = [new Float32Array(N), new Float32Array(N)]; this.w = 0;
    this.ph = 0; this.env = 0; this.quiet = 1e9; this.peak = 0;
    this.mode = RANGES[this.sel.mode] ? this.sel.mode : "flange"; this.gate = 1;
    this.ld = [NaN, NaN];        // each line's delay, as a logarithm, smoothed
    this.d = [0, 0];
    this.sgn = this.sel.phase === "minus" ? -1 : 1;
    this.z = [new Float64Array(6), new Float64Array(6)];   // hp x, hp y, in lp z1 z2, out lp z1 z2
    // a two-pole Butterworth at 12.5kHz, held under Nyquist
    const w0 = TAU * Math.min(12500, 0.42 * sampleRate) / sampleRate, c = Math.cos(w0), al = Math.sin(w0) * Math.SQRT1_2, a0 = 1 + al;
    this.b0 = (1 - c) / 2 / a0; this.b1 = (1 - c) / a0; this.a1 = -2 * c / a0; this.a2 = (1 - al) / a0;
    this.hp = Math.exp(-TAU * 30 / sampleRate);
  }
  process(inputs, outputs, parameters) {
    if (!this.alive) return false;
    const out = outputs[0], oL = out[0], oR = out[1] || out[0], n = oL.length;
    const inp = inputs[0], iL = inp && inp[0], iR = inp && (inp[1] || inp[0]);
    const P = this.params(parameters, KNOBS);
    const inc = (0.05 + 3.95 * clamp(P.rate, 0, 1)) / sampleRate;
    const depth = clamp(P.depth, 0, 1), man = clamp(P.manual, 0, 1), foll = clamp(P.follow, 0, 1);
    const wide = clamp(P.width, 0, 1) * 0.5;
    // Regeneration: the knob's first three quarters as it always was, then on
    // to the edge of a howl. Under one, so it always dies.
    const f = clamp(P.fbk, 0, 1);
    const g = f < 0.8 ? f * 0.9 : 0.72 + (f - 0.8) * 1.32;
    const norm = Math.pow(1 - g * g, 0.35);
    const want = this.sel.phase === "minus" ? -1 : 1;
    let peak = 0;
    for (let i = 0; i < n; i++) {
      const a = iL ? Math.abs(iL[i]) : 0, b = iR ? Math.abs(iR[i]) : 0;
      if (a > peak) peak = a; if (b > peak) peak = b;
    }
    this.quiet = peak > 1e-7 ? 0 : this.quiet + n;
    if (this.quiet > this.N && this.peak < 1e-6) {
      // Nothing in, nothing left going round: keep the sweep moving, do no work.
      if (this.quiet < 1e9) {
        this.buf[0].fill(0); this.buf[1].fill(0); this.z[0].fill(0); this.z[1].fill(0); this.env = 0; this.quiet = 1e9; this.peak = 0;
      }
      this.ph += inc * n; this.ph -= Math.floor(this.ph);
      oL.fill(0); if (oR !== oL) oR.fill(0);
      return true;
    }
    const mask = this.N - 1, hpk = this.hp, b0 = this.b0, b1 = this.b1, a1 = this.a1, a2 = this.a2;
    const smooth = 1 - Math.exp(-CB / (0.008 * sampleRate));
    const rel = Math.exp(-CB / (0.25 * sampleRate)), att = 1 - Math.exp(-CB / (0.006 * sampleRate));
    const gstep = 1 / (0.01 * sampleRate), sstep = 2 * gstep;
    for (let s = 0; s < n; s += CB) {
      const e = Math.min(n, s + CB), m = e - s;
      let pk = 0;
      for (let i = s; i < e; i++) { const a = Math.abs(iL ? iL[i] : 0) + Math.abs(iR ? iR[i] : 0); if (a > pk) pk = a; }
      this.env = pk > this.env ? this.env + (pk - this.env) * att : this.env * rel;
      const push = 1 - foll * Math.min(1, this.env);
      // The other delay range: faded out, moved, faded back, or the lines
      // would swoop across an octave and a half.
      const other = RANGES[this.sel.mode] && this.sel.mode !== this.mode;
      let jump = false;
      if (other && this.gate <= 0) { this.mode = this.sel.mode; jump = true; }
      const R = RANGES[this.mode], lo = Math.log(R[0]), span = Math.log(R[1] / R[0]), dep = depth * R[2];
      const step = [0, 0];
      for (let c = 0; c < 2; c++) {
        let p = this.ph + (c ? wide : 0); p -= Math.floor(p);
        const tri = p < 0.5 ? 2 * p : 2 - 2 * p;
        const at = lo + span * (man * (1 - dep) + tri * dep) * push;
        if (jump || Number.isNaN(this.ld[c])) { this.ld[c] = at; this.d[c] = Math.exp(at) * sampleRate; }
        else this.ld[c] += (at - this.ld[c]) * smooth;
        step[c] = (Math.exp(this.ld[c]) * sampleRate - this.d[c]) / m;
      }
      this.ph += inc * m; this.ph -= Math.floor(this.ph);
      const down = RANGES[this.sel.mode] && this.sel.mode !== this.mode;
      const w0 = this.w, g0 = this.gate, s0 = this.sgn;
      let gt = g0, sg = s0;
      for (let c = 0; c < 2; c++) {
        const x = c ? iR : iL, y = c ? oR : oL, buf = this.buf[c], z = this.z[c];
        if (c && oR === oL) break;
        let w = w0, d = this.d[c]; gt = g0; sg = s0;
        for (let i = s; i < e; i++) {
          d += step[c];
          gt = down ? Math.max(0, gt - gstep) : Math.min(1, gt + gstep);
          sg = want > sg ? Math.min(want, sg + sstep) : Math.max(want, sg - sstep);
          // read: four points, Catmull-Rom
          const rp = w - d, k = Math.floor(rp), t = rp - k;
          const p0 = buf[(k - 1) & mask], p1 = buf[k & mask], p2 = buf[(k + 1) & mask], p3 = buf[(k + 2) & mask];
          const v = p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
          const o = b0 * v + z[4];
          z[4] = b1 * v - a1 * o + z[5]; z[5] = b0 * v - a2 * o;
          // into the line: the input and what goes round, band-limited, then the clip
          // (faded with the range change too, or the jump would come round again)
          const xin = (x ? x[i] : 0) + g * sg * gt * o;
          const h = xin - z[0] + hpk * z[1]; z[0] = xin; z[1] = h;
          const l = b0 * h + z[2];
          z[2] = b1 * h - a1 * l + z[3]; z[3] = b0 * h - a2 * l;
          buf[w & mask] = 1.5 * tanhA(l / 1.5);
          w++;
          y[i] = knee(o * sg * norm * gt);
        }
        this.d[c] = d;
      }
      this.w = (w0 + m) & mask; this.gate = gt; this.sgn = sg;
    }
    let q = 0;
    for (let i = 0; i < n; i++) { const a = Math.abs(oL[i]), b = Math.abs(oR[i]); if (a > q) q = a; if (b > q) q = b; }
    // falling slowly, since the range change's fade is a silence too
    this.peak = Math.max(q, this.peak * Math.exp(-n / (0.1 * sampleRate)));
    return true;
  }
}
registerProcessor("sq-ws-flanger", Flanger);
}`;

// ---- rotary ------------------------------------------------------------------------
// A horn (above 800Hz) and a drum (below) turning at speeds that chase the
// speed knob with a rotor's inertia, the horn quick and the drum slow. Each
// is heard by two mics: its level and its distance (a delay, the doppler)
// follow the angle between the rotor and the mic.
const ROTARY = `{
const KNOBS = ${knobsOf("rotary")};
const RN = 2048;
class Rotary extends StageBase {
  ${descriptors}
  constructor(o) {
    super(o);
    this.fh = 0.8; this.fd = 0.67; this.ah = 0; this.ad = 1.3;
    this.lp = [0, 0, 0, 0];
    this.hb = new Float32Array(RN); this.db = new Float32Array(RN); this.w = 0;
  }
  process(inputs, outputs, parameters) {
    if (!this.alive) return false;
    const out = outputs[0], oL = out[0], oR = out[1] || out[0], n = oL.length;
    const inp = inputs[0], iL = inp && inp[0], iR = inp && (inp[1] || inp[0]);
    const P = this.params(parameters, KNOBS);
    const s = clamp(P.speed, 0, 1);
    const th = s < 0.5 ? (s / 0.5) * 0.8 : 0.8 + (s - 0.5) / 0.5 * 5.9;
    const td = s < 0.5 ? (s / 0.5) * 0.67 : 0.67 + (s - 0.5) / 0.5 * 4.9;
    const acc = 0.3 + 1.7 * clamp(P.accel, 0, 1);
    this.fh += (th - this.fh) * (1 - Math.exp(-n / (0.35 * acc * sampleRate)));
    this.fd += (td - this.fd) * (1 - Math.exp(-n / (2.5 * acc * sampleRate)));
    const drv = 1 + 8 * clamp(P.drive, 0, 1), dn = 0.3 / tanhA(0.3 * drv);
    const bal = clamp(P.balance, 0, 1), gh = Math.min(1, 2 * bal) * 1.1, gd = Math.min(1, 2 * (1 - bal)) * 1.1;
    const dop = clamp(P.doppler, 0, 1);
    const mic = clamp(P.width, 0, 1) * Math.PI / 2;
    const dh = dop * 0.0009 * sampleRate, dd = dop * 0.0003 * sampleRate;
    const xo = Math.exp(-TAU * 800 / sampleRate);
    const ih = TAU * this.fh / sampleRate, id = TAU * this.fd / sampleRate;
    for (let i = 0; i < n; i++) {
      const x = tanhA(0.5 * ((iL ? iL[i] : 0) + (iR ? iR[i] : 0)) * drv) * dn;
      // split: a 2-pole lowpass for the drum, the rest for the horn
      this.lp[0] = x + (this.lp[0] - x) * xo;
      this.lp[1] = this.lp[0] + (this.lp[1] - this.lp[0]) * xo;
      const lo = this.lp[1], hi = x - lo;
      this.hb[this.w & (RN - 1)] = hi; this.db[this.w & (RN - 1)] = lo;
      let yl = 0, yr = 0;
      for (let m = 0; m < 2; m++) {
        const mp = m ? mic : -mic;
        const ch = Math.cos(this.ah - mp), cd = Math.cos(this.ad - mp);
        const rh = this.w - 4 - dh * (1 + Math.sin(this.ah - mp));
        const rd = this.w - 4 - dd * (1 + Math.sin(this.ad - mp));
        let ip = Math.floor(rh), f = rh - ip;
        const vh = this.hb[ip & (RN - 1)] + (this.hb[(ip + 1) & (RN - 1)] - this.hb[ip & (RN - 1)]) * f;
        ip = Math.floor(rd); f = rd - ip;
        const vd = this.db[ip & (RN - 1)] + (this.db[(ip + 1) & (RN - 1)] - this.db[ip & (RN - 1)]) * f;
        const y = vh * gh * (0.65 + 0.35 * ch) + vd * gd * (0.85 + 0.15 * cd);
        if (m) yr = y; else yl = y;
      }
      this.ah += ih; if (this.ah > TAU) this.ah -= TAU;
      this.ad += id; if (this.ad > TAU) this.ad -= TAU;
      oL[i] = yl; if (oR !== oL) oR[i] = yr;
      this.w++;
    }
    if (this.w > 1e9) this.w &= (RN - 1);
    return true;
  }
}
registerProcessor("sq-ws-rotary", Rotary);
}`;

// ---- shimmer ----------------------------------------------------------------------
// A four-line feedback delay network (Hadamard mix, a one-pole a line, gains
// for a T60) with a pitch shifter in a second feedback path: the tail is
// shifted up by INTERVAL and fed back in, so it climbs as it decays. The
// shifted path goes through a soft limit, and its gain is held under the
// tank's own loss, so the climb dies with the tail.
const SHIMMER = `{
const KNOBS = ${knobsOf("shimmer")};
const INTERVALS = ${J(SHIMMER_INTERVALS)};
const LENS = [0.0297, 0.0371, 0.0411, 0.0437];
const PN = 16384, SN = 8192;
// Into the tank along two different directions: a uniform vector is a mode
// of the Hadamard mix and would only ever visit two lines.
const IN_W = [0.6, 0.4, -0.5, 0.45], FB_W = [0.4, -0.6, -0.45, 0.5];
function primeOver(n) { n = Math.ceil(n) | 1; for (;; n += 2) { let p = true; for (let d = 3; d * d <= n; d += 2) if (n % d === 0) { p = false; break; } if (p) return n; } }
class Shimmer extends StageBase {
  ${descriptors}
  constructor(o) {
    super(o);
    this.L = LENS.map((t) => primeOver(t * sampleRate));
    this.lines = this.L.map((l) => new Float32Array(l + 64));
    this.wi = [0, 0, 0, 0]; this.lp = [0, 0, 0, 0]; this.out = [0, 0, 0, 0];
    this.pre = new Float32Array(PN); this.pw = 0;
    this.sb = new Float32Array(SN); this.sw = 0; this.sph = 0;
    this.fl = [0, 0, 0]; this.hx = 0; this.hy = 0; this.mph = [0, 1.3, 2.1, 3.7];
  }
  process(inputs, outputs, parameters) {
    if (!this.alive) return false;
    const out = outputs[0], oL = out[0], oR = out[1] || out[0], n = oL.length;
    const inp = inputs[0], iL = inp && inp[0], iR = inp && (inp[1] || inp[0]);
    const P = this.params(parameters, KNOBS);
    const T = 0.5 * Math.pow(30, clamp(P.decay, 0, 1));
    const g = this.L.map((l) => Math.pow(10, -3 * l / (T * sampleRate)));
    const amt = clamp(P.amount, 0, 1) * 1.6;
    const ratio = Math.pow(2, INTERVALS[pickI(INTERVALS.length, P.interval)] / 12);
    const damp = 0.05 + 0.8 * (1 - clamp(P.tone, 0, 1));
    const pd = Math.max(1, Math.round(clamp(P.predelay, 0, 1) * 0.2 * sampleRate));
    const modD = clamp(P.mod, 0, 1) * 0.0006 * sampleRate;
    const W = Math.round(0.0573 * sampleRate);
    // the climb's own lowpass: what it pushes past ~7kHz falls away, so the
    // climb always ends
    const fa = Math.exp(-TAU * 7000 / sampleRate);
    const hpa = Math.exp(-TAU * 120 / sampleRate);
    for (let i = 0; i < n; i++) {
      const x = 0.5 * ((iL ? iL[i] : 0) + (iR ? iR[i] : 0));
      this.pre[this.pw & (PN - 1)] = x;
      const xd = this.pre[(this.pw - pd) & (PN - 1)];
      this.pw++;
      for (let j = 0; j < 4; j++) {
        const len = this.L[j], buf = this.lines[j], N = buf.length;
        this.mph[j] += (0.11 + 0.07 * j) * TAU / sampleRate;
        const rp = this.wi[j] - len + modD * (1 + Math.sin(this.mph[j]));
        let ip = Math.floor(rp); const f = rp - ip;
        ip = ((ip % N) + N) % N; const i2 = ip + 1 === N ? 0 : ip + 1;
        const v = buf[ip] + (buf[i2] - buf[ip]) * f;
        this.lp[j] = v + (this.lp[j] - v) * damp;
        this.out[j] = this.lp[j] * g[j];
      }
      const a = this.out[0], b = this.out[1], c = this.out[2], d = this.out[3];
      const mono = 0.5 * (a + b + c + d);
      this.sb[this.sw & (SN - 1)] = mono;
      this.sph += (1 - ratio) / W; this.sph -= Math.floor(this.sph);
      let sh = 0;
      for (let tap = 0; tap < 2; tap++) {
        let p = this.sph + tap * 0.5; p -= Math.floor(p);
        const rp = this.sw - 2 - p * W, ip = Math.floor(rp), f = rp - ip;
        const s0 = this.sb[ip & (SN - 1)], s1 = this.sb[(ip + 1) & (SN - 1)];
        const wn = Math.sin(Math.PI * p);
        sh += (s0 + (s1 - s0) * f) * wn * wn;
      }
      this.sw++;
      for (let k = 0; k < 3; k++) { this.fl[k] = sh + (this.fl[k] - sh) * fa; sh = this.fl[k]; }
      // and its highpass: no DC or rumble goes round
      const hp = sh - this.hx + hpa * this.hy; this.hx = sh; this.hy = hp;
      const fb = tanhA(hp * amt) * 0.5;
      const xin = 0.5 * xd;
      const h = [0.5 * (a + b + c + d), 0.5 * (a - b + c - d), 0.5 * (a + b - c - d), 0.5 * (a - b - c + d)];
      for (let j = 0; j < 4; j++) {
        const buf = this.lines[j];
        buf[this.wi[j]] = h[j] + xin * IN_W[j] + fb * FB_W[j];
        this.wi[j]++;
        if (this.wi[j] >= buf.length) this.wi[j] = 0;
      }
      oL[i] = 0.6 * (a - c + 0.5 * (b + d)); if (oR !== oL) oR[i] = 0.6 * (b - d + 0.5 * (a + c));
    }
    return true;
  }
}
registerProcessor("sq-ws-shimmer", Shimmer);
}`;

// ---- talk box ---------------------------------------------------------------------
// Three formant bandpasses (TPT svf, unity peak) on vowel tables, the vowel
// a knob, or picked anew on every step when SEQ is up, gliding between.
const TALKBOX = `{
const KNOBS = ${knobsOf("talkbox")};
const VOWELS = [[300, 870, 2240], [570, 840, 2410], [730, 1090, 2440], [530, 1840, 2480], [270, 2290, 3010]];
const LEVELS = [1, 0.5, 0.28];
class TalkBox extends StageBase {
  ${descriptors}
  constructor(o) {
    super(o);
    this.s = new Float64Array(12); this.v = -1; this.coef = new Float64Array(9);
  }
  process(inputs, outputs, parameters) {
    if (!this.alive) return false;
    const out = outputs[0], oL = out[0], oR = out[1] || out[0], n = oL.length;
    const inp = inputs[0], iL = inp && inp[0], iR = inp && (inp[1] || inp[0]);
    const P = this.params(parameters, KNOBS);
    const c = this.clock; c.at(this.tick(n));
    const seq = clamp(P.seq, 0, 1);
    let target = clamp(P.vowel, 0, 1);
    if (seq > 0) target = clamp(target + (hash(Math.floor(c.pos), 5) - 0.5) * 2 * seq, 0, 1);
    if (this.v < 0) this.v = target;
    this.v += (target - this.v) * (1 - Math.exp(-n / ((0.005 + 0.2 * clamp(P.glide, 0, 1)) * sampleRate)));
    const pos = this.v * 4, i0 = Math.min(3, Math.floor(pos)), fr = pos - i0;
    const sz = Math.pow(2, (clamp(P.size, 0, 1) - 0.5) * 1.2);
    const Q = 3 + 17 * clamp(P.q, 0, 1), k = 1 / Q;
    for (let f = 0; f < 3; f++) {
      const hz = (VOWELS[i0][f] * (1 - fr) + VOWELS[i0 + 1][f] * fr) * sz;
      const g = Math.tan(Math.PI * clamp(hz, 40, sampleRate * 0.45) / sampleRate);
      const a1 = 1 / (1 + g * (g + k));
      this.coef[f * 3] = a1; this.coef[f * 3 + 1] = g * a1; this.coef[f * 3 + 2] = g * g * a1;
    }
    const drv = 1 + 8 * clamp(P.drive, 0, 1), dn = 0.3 / tanhA(0.3 * drv);
    const gain = 2.2 * Math.sqrt(Q / 8);
    for (let i = 0; i < n; i++) {
      for (let ch = 0; ch < 2; ch++) {
        const x = tanhA((ch ? (iR ? iR[i] : 0) : (iL ? iL[i] : 0)) * drv) * dn;
        let y = 0;
        for (let f = 0; f < 3; f++) {
          const o = ch * 6 + f * 2, a1 = this.coef[f * 3], a2 = this.coef[f * 3 + 1], a3 = this.coef[f * 3 + 2];
          const v3 = x - this.s[o + 1];
          const v1 = a1 * this.s[o] + a2 * v3;
          const v2 = this.s[o + 1] + a2 * this.s[o] + a3 * v3;
          this.s[o] = 2 * v1 - this.s[o]; this.s[o + 1] = 2 * v2 - this.s[o + 1];
          y += v1 * k * LEVELS[f];
        }
        y *= gain;
        if (ch) { if (oR !== oL) oR[i] = y; } else oL[i] = y;
      }
      c.pos += c.sps;
    }
    return true;
  }
}
registerProcessor("sq-ws-talkbox", TalkBox);
}`;

// ---- granulator -------------------------------------------------------------------
// The track goes round a ring of about five seconds, and grains are read out
// of it: each a windowed read head with its own place, speed, direction and
// pan, all fixed when it starts. FREEZE stops the writing. Grains started
// before the freeze still run against the moving write head, so the writing
// goes on until the last of them ends, and then fades out; the frozen grains
// read from where the head was at the freeze. It fades back in on release, so
// the seam in the ring never clicks. A grain never starts where its read head
// would cross the write head.
const GRANULATOR = `{
const KNOBS = ${knobsOf("granulator")};
const DIVS = ${J(GRANULATOR_DIVS)};
const JUMPS = ${J(GRANULATOR_JUMPS)};
const VOICES = 40, MAX_OVER = 32, WN = 1024;
const WINDOWS = {};
function makeWindow(fn) {
  const w = new Float32Array(WN + 2);
  let m1 = 0, m2 = 0, top = 0;
  for (let i = 0; i <= WN; i++) top = Math.max(top, fn(i / WN));
  for (let i = 0; i <= WN; i++) { w[i] = fn(i / WN) / top; m1 += w[i]; m2 += w[i] * w[i]; }
  return { w, m1: m1 / WN, m2: m2 / WN };
}
function ease(x) { return 0.5 - 0.5 * Math.cos(Math.PI * clamp(x, 0, 1)); }
const pluck = (p) => ease(p / 0.04) * Math.exp(-4 * p) * ease((1 - p) / 0.2);
WINDOWS.smooth = makeWindow((p) => ease(2 * p) * ease(2 - 2 * p));
WINDOWS.pluck = makeWindow(pluck);
WINDOWS.swell = makeWindow((p) => pluck(1 - p));
WINDOWS.flat = makeWindow((p) => ease(p / 0.08) * ease((1 - p) / 0.08));
class Granulator extends StageBase {
  ${descriptors}
  constructor(o) {
    super(o);
    this.N = 1; while (this.N < 5 * sampleRate) this.N *= 2;
    this.bL = null; this.bR = null;        // made on the first sound: most racks never use one
    this.w = 0; this.wg = 1; this.filled = 0; this.held = false; this.anchor = 0; this.heldFill = 0;
    this.g = []; for (let i = 0; i < VOICES; i++) this.g.push({ on: false, live: false, pos: 0, inc: 1, ph: 0, dph: 0, win: null, gl: 1, gr: 1 });
    this.loop = 1; this.wait = 0; this.n = 0; this.last = null; this.halted = false;
    this.fL = 0; this.fR = 0; this.xL = 0; this.xR = 0; this.yL = 0; this.yR = 0;
  }
  // The transport stopped: a frozen cloud would go on for ever, so it waits
  // for the next play.
  onStop() { this.halted = true; this.n = 0; this.last = null; }
  launch(P, id, step) {
    let v = null;
    for (let i = 0; i < VOICES; i++) if (!this.g[i].on) { v = this.g[i]; break; }
    if (!v) return;
    const sync = this.sel.sync === "sync", h = (k) => hash(id, k);
    const size = this.size * sampleRate, spray = clamp(P.spray, 0, 1);
    let semi = Math.round((clamp(P.pitch, 0, 1) - 0.5) * 48);
    if (h(1) < P.scatter) semi += JUMPS[Math.floor(h(2) * JUMPS.length)];
    const inc = Math.pow(2, semi / 12), back = h(3) < P.reverse, span = size * inc;
    let d;
    if (sync) {
      const hi = Math.floor(this.N * 0.55 / step);
      d = (Math.round(clamp(P.position, 0, 1) * 16) + Math.round(h(4) * spray * 8));
      if (d > hi) d %= Math.max(1, hi + 1);
      d *= step;
    } else {
      d = (2 * P.position * P.position + h(4) * spray * spray) * sampleRate;
    }
    // where it may start: clear of the write head, inside what was recorded
    const lo = 4 + (back ? 0 : this.held ? span : Math.max(0, span - size));
    let top = this.N - 8 - 0.6 * sampleRate - (back ? span + size : 0);
    if (this.held) top = Math.min(top, this.heldFill - (back ? span : 0));
    d = Math.max(lo, Math.min(d, top));
    const win = WINDOWS[this.sel.shape] || WINDOWS.smooth;
    // Level: grains that line up add as amplitudes, scattered ones as power.
    const over = this.rate * this.size;
    const same = semi === 0 ? (1 - clamp(P.reverse, 0, 1)) * (1 - clamp(P.scatter, 0, 1)) * Math.exp(-(sync ? 20 * spray : 200 * spray * spray)) : 0;
    const norm = Math.min(1.2, 1 / (same * over * win.m1 + (1 - same) * Math.sqrt(over * win.m2)));
    // Round the feedback loop, grains on the same few delays (sync's whole
    // steps, a small spray) add up in phase whatever the level above assumed:
    // the loop is turned down by what they could come to, so it always dies.
    const inPhase = sync ? 1 : 1 - ease((spray - 0.15) / 0.25);
    this.loop = Math.pow(Math.max(1, over * win.m1 * norm), -inPhase);
    const a = (0.5 + (h(5) - 0.5) * clamp(P.width, 0, 1)) * Math.PI / 2;
    v.on = true; v.live = !this.held; v.win = win.w; v.ph = 0; v.dph = 1 / size;
    v.pos = (this.held ? this.anchor : this.w) - d; v.inc = back ? -inc : inc;
    v.gl = Math.SQRT2 * Math.cos(a) * norm; v.gr = Math.SQRT2 * Math.sin(a) * norm;
  }
  process(inputs, outputs, parameters) {
    if (!this.alive) return false;
    const out = outputs[0], oL = out[0], oR = out[1] || out[0], n = oL.length;
    const inp = inputs[0], iL = inp && inp[0], iR = inp && (inp[1] || inp[0]);
    const P = this.params(parameters, KNOBS);
    const f0 = this.tick(n), c = this.clock;
    c.at(f0);
    if (!this.bL) {
      let any = false;
      if (iL) for (let i = 0; i < n; i++) if (iL[i] !== 0 || iR[i] !== 0) { any = true; break; }
      if (!any) { c.pos += c.sps * n; return true; }
      this.bL = new Float32Array(this.N); this.bR = new Float32Array(this.N);
    }
    const sync = this.sel.sync === "sync", M = this.N - 1, bL = this.bL, bR = this.bR;
    const div = DIVS[pickI(DIVS.length, P.density)];
    this.size = 0.015 * Math.pow(500 / 15, clamp(P.size, 0, 1));
    this.rate = Math.min(MAX_OVER / this.size, sync ? c.sps * sampleRate / div : 2 * Math.pow(50, clamp(P.density, 0, 1)));
    const spray = clamp(P.spray, 0, 1), fbk = 0.8 * clamp(P.fbk, 0, 1);
    const hpa = Math.exp(-TAU * 40 / sampleRate), fade = 1 / (0.005 * sampleRate);
    // Freeze, once there is something to hold: on from the start, it takes
    // the first second it hears.
    const want = P.freeze > 0.5;
    if (want && !this.held && this.filled >= sampleRate) { this.held = true; this.anchor = this.w; this.heldFill = Math.min(this.filled, this.N); }
    else if (!want) this.held = false;
    if (c.running || !this.held) this.halted = false;
    for (let i = 0; i < n; i++) {
      c.at(f0 + i);
      if (sync) {
        const at = Math.floor(c.pos / div + 1e-6);
        // the clock snapping back a hair must not fire the same grain twice
        if (this.last === null || at > this.last || at < this.last - 1) {
          this.last = at;
          if (!(this.held && this.halted)) this.launch(P, at, 1 / c.sps);
        }
      } else if (--this.wait <= 0) {
        const id = this.n++;
        this.wait = sampleRate / this.rate * (1 + 0.9 * spray * (2 * hash(id, 9) - 1));
        if (!(this.held && this.halted)) this.launch(P, id, 1 / c.sps);
      }
      let yl = 0, yr = 0, live = false;
      for (let k = 0; k < VOICES; k++) {
        const v = this.g[k];
        if (!v.on) continue;
        if (v.live) live = true;
        const wp = v.ph * WN, wi = wp | 0, wn = v.win[wi] + (v.win[wi + 1] - v.win[wi]) * (wp - wi);
        const ip = Math.floor(v.pos), f = v.pos - ip;
        const a = (ip - 1) & M, b = ip & M, d = (ip + 1) & M, e = (ip + 2) & M;
        // Catmull-Rom weights, one set for both sides
        const w0 = f * (-0.5 + f * (1 - 0.5 * f)), w1 = 1 + f * f * (-2.5 + 1.5 * f);
        const w2 = f * (0.5 + f * (2 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
        yl += (bL[a] * w0 + bL[b] * w1 + bL[d] * w2 + bL[e] * w3) * wn * v.gl;
        yr += (bR[a] * w0 + bR[b] * w1 + bR[d] * w2 + bR[e] * w3) * wn * v.gr;
        v.pos += v.inc; v.ph += v.dph;
        if (v.ph >= 1) v.on = false;
      }
      yl = 1.4 * knee(yl / 1.4); yr = 1.4 * knee(yr / 1.4);
      // the cloud back into the ring, without its rumble
      this.yL = yl - this.xL + hpa * this.yL; this.xL = yl;
      this.yR = yr - this.xR + hpa * this.yR; this.xR = yr;
      this.wg = this.held && !live ? Math.max(0, this.wg - fade) : Math.min(1, this.wg + fade);
      if (this.wg > 0) {
        const at = this.w & M;
        bL[at] = this.wg * ((iL ? iL[i] : 0) + tanhA(this.yL * fbk * this.loop));
        bR[at] = this.wg * ((iR ? iR[i] : 0) + tanhA(this.yR * fbk * this.loop));
        this.w++; this.filled++;
      }
      if (oR !== oL) { oL[i] = yl; oR[i] = yr; } else oL[i] = 0.5 * (yl + yr);
      c.pos += c.sps;
    }
    return true;
  }
}
registerProcessor("sq-ws-granulator", Granulator);
}`;

// ---- tape echo -------------------------------------------------------------------
// A loop of tape past one record head and three playback heads, after the
// machines dub was made on (the Roland Space Echo is the best known). The
// panel's idea is theirs; every figure here is by ear and measurement.
//
// - The heads sit at one, two and three times TIME, and the sum of the ones
//   that are on goes back to the record head, so two heads are a rhythm.
// - TIME is the motor. The delay runs to its new length at a limited speed, so
//   what is on the tape is heard up to an octave up or down on the way, and
//   lands exactly on the note value.
// - The saturation and both filters are inside the loop, so each repeat has
//   been through them once more. DRIVE turns the track up into the tape, not
//   the loop, so it never changes how long the trail is.
// - REPEATS goes past unity. The tape's saturation holds the howl, and once the
//   track has been quiet for four seconds the loop is let down under unity, so
//   it always dies, on a muted track or after a stop too.
// - Hiss follows what is on the tape: silence in is silence out.
const TAPEECHO = `{
const KNOBS = ${knobsOf("tapeecho")};
const STEPS = ${J(TAPEECHO_STEPS)};
const FREE = ${J(TAPEECHO_FREE)};
const HEADS = ${J(TAPEECHO_HEADS)};
class TapeEcho extends StageBase {
  ${descriptors}
  constructor(o) {
    super(o);
    this.N = Math.round(6.2 * sampleRate); this.bL = null; this.bR = null; this.w = 0;
    this.d = -1; this.g = [0, 0, 0]; this.lp = new Float64Array(6); this.first = true;
    this.fb = 0; this.dr = 1; this.pg = 0; this.fd = 1;
    this.wp = 0; this.fp = 0; this.walk = 0; this.walkT = 0; this.wowV = 0;
    this.drop = 1; this.dropT = 1; this.dropN = 0; this.nd = 0;
    this.env = 0; this.quiet = 0; this.empty = 0; this.idle = true; this.cap = 2;
  }
  // Four-point Hermite, behind the write head by p samples.
  read(b, p) {
    const N = this.N; let x = this.w - p; if (x < 0) x += N;
    const i = x | 0, f = x - i;
    const y0 = b[i === 0 ? N - 1 : i - 1], y1 = b[i], y2 = b[i + 1 >= N ? i + 1 - N : i + 1], y3 = b[i + 2 >= N ? i + 2 - N : i + 2];
    const c1 = 0.5 * (y2 - y0), c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3, c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
    return ((c3 * f + c2) * f + c1) * f + y1;
  }
  process(inputs, outputs, parameters) {
    if (!this.alive) return false;
    const out = outputs[0], oL = out[0], oR = out[1] || out[0], n = oL.length;
    const inp = inputs[0], iL = inp && inp[0], iR = inp && (inp[1] || inp[0]);
    const f0 = this.tick(n), sr = sampleRate, N = this.N;
    this.clock.at(f0);
    const P = this.params(parameters, KNOBS);
    let pk = 0;
    if (iL) for (let i = 0; i < n; i++) { const a = Math.abs(iL[i]), b = Math.abs(iR[i]); if (a > pk) pk = a; if (b > pk) pk = b; }
    if (this.idle) {
      if (pk < 1e-6) { oL.fill(0); if (oR !== oL) oR.fill(0); return true; }
      if (!this.bL) { this.bL = new Float32Array(N); this.bR = new Float32Array(N); }
      this.idle = false; this.empty = 0;
    }
    // ---- where the motor is headed ----
    const on = HEADS[this.sel.heads] || HEADS["1"];
    const far = on[2] ? 3 : on[1] ? 2 : 1, count = on[0] + on[1] + on[2];
    let D = this.sel.sync === "free" ? FREE[0] * Math.pow(FREE[1], clamp(P.time, 0, 1)) * sr
      : STEPS[pickI(STEPS.length, P.time)] / this.clock.sps;
    // Past the end of the tape: half as far, which is still on the grid.
    while (D * 3 > N - 2000) D *= 0.5;
    if (this.d < 0 || this.first) this.d = D;
    const slewC = 1 / (0.1 * sr), up = 0.5 / far, down = 1 / far;
    // ---- this block's knobs ----
    if (pk > 1e-4) this.quiet = 0; else this.quiet += n;
    const capT = this.quiet > 4 * sr ? 0.8 : 2;
    this.cap += (capT - this.cap) * (1 - Math.exp(-n / (0.5 * sr)));
    const fbT = Math.min(P.repeats * 1.22, this.cap);
    const drT = Math.pow(8, P.drive), mk = Math.pow(drT, -0.65);
    if (this.first) { this.fb = fbT; this.dr = drT; this.pg = P.ping; this.fd = P.feed; for (let h = 0; h < 3; h++) this.g[h] = on[h]; }
    this.first = false;
    const kc = onePole(0.01), hd = onePole(0.012);
    const lc = 1 - Math.exp(-TAU * Math.min(0.45 * sr, 1200 * Math.pow(12, P.tone)) / sr);
    const hc = 1 - Math.exp(-TAU * 30 * Math.pow(20, P.lowcut) / sr);
    // ---- the wobble: slow wow, quick flutter, a walk; per block, ramped ----
    this.wp += 0.63 * n / sr; this.fp += 6.7 * n / sr;
    this.wp -= Math.floor(this.wp); this.fp -= Math.floor(this.fp);
    this.walkT += (Math.random() * 2 - 1 - this.walkT * 0.3) * 0.12; this.walk += (this.walkT - this.walk) * 0.02;
    const ww = P.wow * P.wow, was = this.wowV;
    this.wowV = ww * sr * (0.0042 * Math.sin(TAU * this.wp) + 0.00016 * Math.sin(TAU * this.fp) + 0.003 * this.walk);
    const dw = (this.wowV - was) / n;
    // ---- the wear ----
    this.dropN -= n;
    if (this.dropN <= 0) {
      const r = hash(this.nd++, 11);
      this.dropT = r < 0.45 ? 1 - P.age * (0.25 + 0.65 * hash(this.nd, 12)) : 1;
      this.dropN = (this.dropT < 1 ? 0.03 + 0.09 * hash(this.nd, 13) : 0.15 + 0.9 * hash(this.nd, 14)) * sr;
    }
    const dropC = onePole(0.012), hiss = P.age * P.age * 0.02;
    const envR = Math.exp(-1 / (0.8 * sr));
    const bL = this.bL, bR = this.bR, lp = this.lp, g = this.g, norm = 1 / Math.sqrt(count);
    let wow = was, loud = 0;
    for (let i = 0; i < n; i++) {
      const e = (D - this.d) * slewC;
      this.d += e > up ? up : e < -down ? -down : (Math.abs(D - this.d) < 0.01 ? D - this.d : e);
      wow += dw;
      this.fb += (fbT - this.fb) * kc; this.dr += (drT - this.dr) * kc;
      this.pg += (P.ping - this.pg) * kc; this.fd += (P.feed - this.fd) * kc;
      this.drop += (this.dropT - this.drop) * dropC;
      let sl = 0, sr2 = 0;
      for (let h = 0; h < 3; h++) {
        g[h] += (on[h] - g[h]) * hd;
        if (g[h] < 1e-4) continue;
        let p = this.d * (h + 1) + wow; if (p < 3) p = 3;
        sl += this.read(bL, p) * g[h]; sr2 += this.read(bR, p) * g[h];
      }
      // ---- the playback side: the top and the bottom each pass loses ----
      lp[0] += (sl - lp[0]) * lc; lp[1] += (lp[0] - lp[1]) * lc; lp[2] += (lp[1] - lp[2]) * hc;
      lp[3] += (sr2 - lp[3]) * lc; lp[4] += (lp[3] - lp[4]) * lc; lp[5] += (lp[4] - lp[5]) * hc;
      let l = lp[1] - lp[2], r = lp[4] - lp[5];
      const a = Math.max(Math.abs(l), Math.abs(r));
      this.env = a > this.env ? a : this.env * envR;
      if (hiss > 0) {
        const hz = hiss * Math.min(1, this.env * 8);
        l = l * this.drop + (Math.random() * 2 - 1) * hz; r = r * this.drop + (Math.random() * 2 - 1) * hz;
      }
      // ---- the record head ----
      const xl = iL ? iL[i] * this.fd * this.dr : 0, xr = iR ? iR[i] * this.fd * this.dr : 0;
      const pg = this.pg, k = this.fb / count;
      let wl = tanhA(xl * (1 - pg * 0.5) + xr * pg * 0.5 + (l * (1 - pg) + r * pg) * k);
      let wr = tanhA(xr * (1 - pg) + (r * (1 - pg) + l * pg) * k);
      if (wl < 1e-9 && wl > -1e-9) wl = 0;
      if (wr < 1e-9 && wr > -1e-9) wr = 0;
      bL[this.w] = wl; bR[this.w] = wr;
      this.w = this.w + 1 === N ? 0 : this.w + 1;
      if (a > loud) loud = a;
      const yl = knee(l * mk * norm), yr = knee(r * mk * norm);
      if (oR !== oL) { oL[i] = yl; oR[i] = yr; } else oL[i] = 0.5 * (yl + yr);
    }
    // Nothing going on or coming off for a whole tape: stop the motor.
    this.empty = pk < 1e-6 && loud < 1e-6 ? this.empty + n : 0;
    if (this.empty > N) { this.idle = true; this.first = true; this.env = 0; bL.fill(0); bR.fill(0); lp.fill(0); }
    return true;
  }
}
registerProcessor("sq-ws-tapeecho", TapeEcho);
}`;

export const STAGE_SOURCES = {
  distortion: DISTORTION, overdrive: OVERDRIVE, mutant: MUTANT,
  tapestop: TAPESTOP, pump: PUMP, resonator: RESONATOR, harmonizer: HARMONIZER,
  ott: OTT, flanger: FLANGER, granulator: GRANULATOR, rotary: ROTARY, tapeecho: TAPEECHO, shimmer: SHIMMER, talkbox: TALKBOX,
};

/** One module registering every stage's processor. */
export function allStagesSource() {
  return STAGE_PRELUDE + Object.values(STAGE_SOURCES).join("\n");
}
