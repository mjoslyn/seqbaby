// ---- Fuzz gun: the track fired as shots of fuzz, on the transport's grid ----
// One rack stage. The track is chopped into SHOTS on the sequencer's grid
// (RATE, 1/64 to a quarter), each one open for GATE of its length, through an
// octave fuzz, with a falling ZAP on every shot: a resonant lowpass swept down
// from high above TONE, and a ring modulator falling with it (LASER). The
// PATTERN says which shots of a cycle fire (a gallop, bursts), SPRAY skips a
// few at random. The machine gun of industrial and metal production, made
// from whatever the track plays.
//
//   in ─▶ FUZZ (asymmetric + rectified octave, 2x) ─▶ ZAP (svf lowpass, falling)
//        ─▶ LASER (ring mod, falling) ─▶ dc ─▶ GATE (shots) ─▶ out
//                     ▲                       ▲
//                     └──── each shot ────────┴── the transport's step clock
//
// - **The clock is the transport's**, as the repeat stage's is (repeat.js): a
//   step position snapped to every step the scheduler posts, so a shot lands
//   on the grid sample for sample and the pattern counts from the bar. With
//   no clock (stopped, a key played by hand) it free-runs at the last tempo it
//   heard, 120 until it has heard one, so the gun still fires.
// - **Every decision is a hash of the shot's number**, never a running random
//   generator: the same song fires the same shots.
// - **Insert, not mix**: between shots the output is silence. The rack's
//   linear crossfade around the node makes `wet` 1 the gun and less a gun
//   over the dry track.
// - **The fuzz holds its level**: its gain is divided back out by what it
//   does to a -10dB sine, so the fuzz knob changes the grit, not the volume.
// - **Every edge is faded** (1.2ms): a shot is a gate in the middle of a
//   waveform.
//
// Reasoned, not measured against any pedal or record. Runs as an AudioWorklet
// (a clocked gate and a swept filter, sample accurate), registered from a Blob
// URL like the other worklets.

export { FUZZGUN_KNOBS, FUZZGUN_KNOB_LABELS, FUZZGUN_PATTERN_NAMES } from "./soundDefaults.js";
import {
  FUZZGUN_KNOBS, FUZZGUN_PATTERN_NAMES, FUZZGUN_PATTERNS, FUZZGUN_RATE_LABELS, FUZZGUN_RATES, defaultFxConfig,
} from "./soundDefaults.js";

// The tables go into the processor as a prelude, so the panel's readouts and
// the processor read one list. A plain string: the source below is a template
// literal and must stay free of backticks and dollar-brace.
const FUZZGUN_TABLES =
  "const RATES = " + JSON.stringify(FUZZGUN_RATES) + ";\n" +
  "const PATTERNS = " + JSON.stringify(FUZZGUN_PATTERN_NAMES.map((n) => FUZZGUN_PATTERNS[n])) + ";\n" +
  "const KNOB_DEFAULTS = " + JSON.stringify(FUZZGUN_KNOBS.map((k) => [k, defaultFxConfig().fuzzgun[k]])) + ";\n";

const FUZZGUN_PROCESSOR_SOURCE = FUZZGUN_TABLES + `
const QN = 64;
const CB = 16;              // control block: the zap filter's coefficients
const FADE = 0.0012;        // a shot's edges
function clamp(x, lo, hi) { return x < lo ? lo : (x > hi ? hi : x); }
function pickIndex(list, v) { return Math.round(clamp(v, 0, 1) * (list.length - 1)); }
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

class FuzzGunProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return KNOB_DEFAULTS.map((e) => ({ name: e[0], defaultValue: e[1], minValue: 0, maxValue: 1, automationRate: "k-rate" }));
  }

  constructor(options) {
    super();
    const o = options && options.processorOptions ? options.processorOptions : {};
    this.alive = true;
    this.pattern = clamp(o.pattern | 0, 0, PATTERNS.length - 1);
    // The clock.
    this.running = false; this.pos = 0; this.lastSync = 0; this.frame = 0;
    this.sps = 8 / sampleRate;               // 120bpm: 8 steps a second
    this.qF = new Float64Array(QN); this.qS = new Float64Array(QN); this.qR = new Float64Array(QN);
    this.qHead = 0; this.qLen = 0;
    // The shot.
    this.shot = -1e9; this.fires = false; this.lf = 100; this.open = false; this.g = 0; this.jit = 0;
    this.ga = 1 - Math.exp(-1 / (FADE * sampleRate));
    // Per channel: the fuzz's last input (2x), the svf, the dc blocker.
    this.px = [0, 0]; this.s1 = [0, 0]; this.s2 = [0, 0]; this.dx = [0, 0]; this.dy = [0, 0];
    this.lph = 0;
    this.quiet = 0;
    this.k1 = 0; this.a1 = 0; this.a2 = 0; this.a3 = 0;
    this.port.onmessage = (e) => {
      const d = e.data;
      if (!d) return;
      if (d.type === "dispose") this.alive = false;
      else if (d.type === "clock") this.queueClock(d);
      else if (d.type === "stop") this.stop();
      else if (d.type === "pattern") this.pattern = clamp(d.pattern | 0, 0, PATTERNS.length - 1);
    };
  }

  queueClock(d) {
    const t = Number(d.time), step = Number(d.step), dur = Number(d.stepDur);
    if (!(t >= 0) || !Number.isFinite(step) || !(dur > 0)) return;
    if (this.qLen === QN) { this.qHead = (this.qHead + 1) % QN; this.qLen--; }
    const at = (this.qHead + this.qLen) % QN;
    this.qF[at] = Math.round(t * sampleRate);
    this.qS[at] = step;
    this.qR[at] = 1 / (dur * sampleRate);
    this.qLen++;
  }

  stop() { this.running = false; this.qLen = 0; }

  clockAt(fr) {
    while (this.qLen && this.qF[this.qHead] <= fr) {
      const h = this.qHead;
      this.pos = this.qS[h] + (fr - this.qF[h]) * this.qR[h];
      this.sps = this.qR[h];
      this.running = true;
      this.lastSync = fr;
      this.qHead = (h + 1) % QN; this.qLen--;
    }
    // Four steps without one: free-run at the tempo last heard.
    if (this.running && fr - this.lastSync > 4 / this.sps) this.running = false;
  }

  reset() {
    for (let c = 0; c < 2; c++) { this.px[c] = 0; this.s1[c] = 0; this.s2[c] = 0; this.dx[c] = 0; this.dy[c] = 0; }
  }

  // The zap filter's coefficients for a cutoff and a damping (TPT svf).
  coeffs(fc, k) {
    const g = Math.tan(Math.PI * clamp(fc, 20, sampleRate * 0.45) / sampleRate);
    this.k1 = k;
    this.a1 = 1 / (1 + g * (g + k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }

  process(inputs, outputs, parameters) {
    if (!this.alive) return false;
    const out = outputs[0];
    const oL = out[0], oR = out[1] || out[0];
    const n = oL.length;
    const inp = inputs[0];
    const iL = inp && inp[0], iR = inp && (inp[1] || inp[0]);
    const P = {};
    for (let j = 0; j < KNOB_DEFAULTS.length; j++) {
      const a = parameters[KNOB_DEFAULTS[j][0]];
      P[KNOB_DEFAULTS[j][0]] = a && a.length ? a[0] : KNOB_DEFAULTS[j][1];
    }
    // The context's own frame count: the clock's times are the context's.
    const f0 = typeof currentFrame === "number" ? currentFrame : this.frame;
    this.frame = f0 + n;

    // Silent input and a silent tail: nothing to fire. The clock still runs.
    let peak = 0;
    if (iL) for (let i = 0; i < n; i++) { const a = Math.abs(iL[i]) + Math.abs(iR[i]); if (a > peak) peak = a; }
    if (peak < 1e-6) this.quiet += n; else this.quiet = 0;
    if (this.quiet > sampleRate * 0.5) {
      if (this.quiet - n <= sampleRate * 0.5) this.reset();
      this.clockAt(f0);
      this.pos += this.sps * n;
      oL.fill(0); if (oR !== oL) oR.fill(0);
      return true;
    }

    const L = RATES[pickIndex(RATES, P.rate)];
    const pat = PATTERNS[this.pattern];
    const gate = 0.06 + 0.94 * clamp(P.gate, 0, 1);
    const drv = clamp(P.fuzz, 0, 1);
    const gain = Math.pow(10, 2.4 * drv);
    const bias = 0.12 * drv;
    const b0 = tanhA(bias);
    // Level: what the fuzz does to a -10dB sine, divided back out.
    const norm = 0.3 / Math.max(0.05, tanhA(0.3 * gain));
    const oct = clamp(P.octave, 0, 1);
    const zap = clamp(P.zap, 0, 1);
    const zapOct = 6 * zap;
    const k = 2 - 1.85 * zap;                     // damping: more zap, more ring
    const tau = 0.004 * Math.pow(100, clamp(P.sweep, 0, 1));
    const base = 250 * Math.pow(2, 5.5 * clamp(P.tone, 0, 1));
    const laser = clamp(P.laser, 0, 1);
    const spray = clamp(P.spray, 0, 1);
    const comp = Math.min(1, Math.sqrt(k));      // the svf's peak, partly taken back out

    let zenv = 1;
    for (let i = 0; i < n; i++) {
      if ((i & (CB - 1)) === 0) {
        this.clockAt(f0 + i);
        const sh = Math.floor(this.pos / L);
        if (sh !== this.shot) {
          this.shot = sh;
          const m = ((sh % pat.length) + pat.length) % pat.length;
          this.fires = pat[m] === 1 && hash(sh, 3) >= spray * 0.6;
          this.jit = (hash(sh, 7) * 2 - 1) * spray;
        }
        const ph = this.pos - sh * L;
        this.open = this.fires && ph < gate * L;
        const secs = ph / (this.sps * sampleRate);
        zenv = Math.exp(-secs / tau);
        this.coeffs(base * Math.pow(2, zapOct * (1 + 0.25 * this.jit) * zenv), k);
        this.lf = (90 + 40 * this.jit) * Math.pow(2, 5.5 * zenv);
      }
      this.g += ((this.open ? 1 : 0) - this.g) * this.ga;
      const ring = Math.sin(this.lph);
      this.lph += 6.283185307179586 * this.lf / sampleRate;
      if (this.lph > 6.283185307179586) this.lph -= 6.283185307179586;
      for (let c = 0; c < 2; c++) {
        const x = c === 0 ? (iL ? iL[i] : 0) : (iR ? iR[i] : 0);
        // 2x: the fuzz on the midpoint and on the sample, averaged.
        const xm = 0.5 * (x + this.px[c]);
        this.px[c] = x;
        const fa = tanhA(gain * xm + bias) - b0, fb = tanhA(gain * x + bias) - b0;
        const ra = tanhA(gain * 1.5 * Math.abs(xm)), rb = tanhA(gain * 1.5 * Math.abs(x));
        let y = 0.5 * ((1 - oct) * (fa + fb) + oct * (ra + rb)) * norm;
        // The zap: a resonant lowpass, falling.
        const v3 = y - this.s2[c];
        const v1 = this.a1 * this.s1[c] + this.a2 * v3;
        const v2 = this.s2[c] + this.a2 * this.s1[c] + this.a3 * v3;
        this.s1[c] = 2 * v1 - this.s1[c];
        this.s2[c] = 2 * v2 - this.s2[c];
        y = v2 * comp;
        // The laser: a ring modulator falling with it.
        y = y * (1 - laser) + y * ring * laser * 1.4;
        // DC: the bias and the octave are lopsided. Before the gate, so a
        // shut shot is silence and not a blocker settling.
        let d = y - this.dx[c] + 0.9985 * this.dy[c];
        this.dx[c] = y; this.dy[c] = d;
        d *= this.g;
        const o = d > 0.95 ? 0.95 + (d - 0.95) / (1 + (d - 0.95) * 8) : (d < -0.95 ? -0.95 + (d + 0.95) / (1 - (d + 0.95) * 8) : d);
        if (c === 0) oL[i] = o; else if (oR !== oL) oR[i] = o;
      }
      this.pos += this.sps;
    }
    return true;
  }
}
registerProcessor("sq-fuzzgun", FuzzGunProcessor);
`;

function clamp01(v) { return Math.min(1, Math.max(0, Number(v) || 0)); }
function pickIndex(list, v) { return Math.round(clamp01(v) * (list.length - 1)); }

/** What the rate knob picks: a note value, one shot each. */
export function fuzzgunRateLabel(v) { return FUZZGUN_RATE_LABELS[pickIndex(FUZZGUN_RATES, v)]; }
/** How long the zap takes to fall. */
export function fuzzgunSweepLabel(v) {
  const ms = 4 * Math.pow(100, clamp01(v));
  return ms < 100 ? `${ms.toFixed(ms < 10 ? 1 : 0)} ms` : `${(ms / 1000).toFixed(2)} s`;
}
/** Where the zap lands. */
export function fuzzgunToneLabel(v) {
  const hz = 250 * Math.pow(2, 5.5 * clamp01(v));
  return hz < 1000 ? `${Math.round(hz)} Hz` : `${(hz / 1000).toFixed(1)} kHz`;
}
export function fuzzgunPercentLabel(v) { return `${Math.round(clamp01(v) * 100)}%`; }

/** The pattern as the index the processor takes. */
export function fuzzgunPatternIndex(c) {
  const j = FUZZGUN_PATTERN_NAMES.indexOf(c?.pattern);
  return j >= 0 ? j : 0;
}

const _loads = new WeakMap();
const _ready = new WeakSet();

/** Register the processor on a context. Single-flight per context. */
export function loadFuzzGunWorklet(ctx) {
  if (!ctx?.audioWorklet) return Promise.reject(new Error("no AudioWorklet"));
  let p = _loads.get(ctx);
  if (!p) {
    const url = URL.createObjectURL(new Blob([FUZZGUN_PROCESSOR_SOURCE], { type: "text/javascript" }));
    p = ctx.audioWorklet.addModule(url)
      .then(() => { URL.revokeObjectURL(url); _ready.add(ctx); })
      .catch((e) => { URL.revokeObjectURL(url); _loads.delete(ctx); throw e; });
    _loads.set(ctx, p);
  }
  return p;
}

export function fuzzgunReady(ctx) { return !!ctx && _ready.has(ctx); }

/** The node, or null when the worklet isn't registered: the stage then passes its input. */
export function buildFuzzGunNode(ctx, config) {
  if (!fuzzgunReady(ctx)) { loadFuzzGunWorklet(ctx).catch(() => {}); return null; }
  try {
    return new AudioWorkletNode(ctx, "sq-fuzzgun", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      processorOptions: { pattern: fuzzgunPatternIndex(config) },
    });
  } catch (e) {
    console.warn("fuzz gun worklet node failed", e);
    return null;
  }
}

/** The processor source, for the tests. */
export function fuzzgunProcessorSource() { return FUZZGUN_PROCESSOR_SOURCE; }
