// ---- Throws: effects held, not set ------------------------------------------
// A throw lasts as long as a key is down (the FM-1's THROWS keys, fm1.js):
// stutter the track, chop it, sweep a filter over it, mute it. Let go and the
// track is where it would have been, because nothing was stopped: the throw is
// an insert at the end of the track's rack, and the song plays on under it.
//
//   rack.switchGain ─▶ [stutter ─▶ low / high sweep ─▶ chop · mute] ─▶ rack.gate
//
// - **Never the song's.** No fxConfig, no control, no edit: nothing to save,
//   undo or send to a jam. The node is spliced in when the throws page opens
//   and out when it closes (FXRack.setThrows), so a track costs nothing else.
// - **The input exactly, sample for sample, while nothing is held**, so the
//   splice itself is silent.
// - **On the grid.** The transport's step clock is posted to it as to the
//   repeat stage (FXRack.clockStep). A stutter starts at the next step: the
//   first pass is the track itself, being recorded, and then that slice goes
//   round. A shorter one picked while it is held rolls the head of the same
//   slice, which is the speeding-up roll. With the transport stopped it runs on
//   at the last tempo, so a part played on the keys can be thrown too.
// - **Every edge is faded** (2ms).
// - **Pressure** (0..1, how hard the key is leaned on) takes a sweep further.
//
// One AudioWorklet, from a Blob URL as the others are. Registered when the
// throws page first opens, not at boot.

/** What a throw can be, in key order. `grid` is a stutter's length in steps. */
export const THROWS = [
  { kind: "stutter", grid: 4, label: "stutter 1/4" },
  { kind: "stutter", grid: 2, label: "stutter 1/8" },
  { kind: "stutter", grid: 1, label: "stutter 1/16" },
  { kind: "stutter", grid: 0.5, label: "stutter 1/32" },
  { kind: "chop", label: "chop" },
  { kind: "low", label: "sweep down" },
  { kind: "high", label: "sweep up" },
  { kind: "mute", label: "mute" },
];

const THROWS_PROCESSOR_SOURCE = `
const LOOP_SECONDS = 2;      // a quarter note at 30 bpm
const FADE_SECONDS = 0.002;
const SWEEP_STEPS = 8;       // how long a held sweep takes to get there
const QN = 64;
function clamp(x, lo, hi) { return x < lo ? lo : (x > hi ? hi : x); }

class ThrowsProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = options && options.processorOptions ? options.processorOptions : {};
    this.alive = true;
    this.N = Math.round(LOOP_SECONDS * sampleRate);
    this.bufL = null; this.bufR = null;
    this.F = Math.max(1, Math.round(FADE_SECONDS * sampleRate));
    this.frame = 0;

    // The clock, as the repeat stage keeps it.
    this.pos = 0; this.sps = 1 / (Math.max(0.01, Number(o.stepDur) || 0.125) * sampleRate);
    this.qF = new Float64Array(QN); this.qS = new Float64Array(QN); this.qR = new Float64Array(QN);
    this.qHead = 0; this.qLen = 0;

    // What is held.
    this.stutters = [];            // the grids held, the last one on top
    this.chop = false; this.mute = false;
    this.low = false; this.high = false;
    this.press = 0;

    // The stutter: 0 off, 1 waiting for the step, 2 recording the first pass, 3 round.
    this.st = 0; this.len = 0; this.got = 0; this.at = 0; this.m = 0;
    // The sweeps: how far, and how much of the filter is heard.
    this.lp = { t: 0, m: 0, s: new Float64Array(4) };
    this.hp = { t: 0, m: 0, s: new Float64Array(4) };
    this.sp = 0;                   // the pressure, smoothed
    this.g = 1;

    this.port.onmessage = (e) => {
      const d = e.data;
      if (!d) return;
      if (d.type === "dispose") this.alive = false;
      else if (d.type === "clock") this.queueClock(d);
      else if (d.type === "stop") this.qLen = 0;
      else if (d.type === "press") this.press = clamp(Number(d.value) || 0, 0, 1);
      else if (d.type === "release") { this.stutters = []; this.retune(); this.chop = this.mute = this.low = this.high = false; }
      else if (d.type === "hold") this.hold(d);
    };
  }

  hold(d) {
    const on = !!d.on;
    if (d.kind === "stutter") {
      const g = clamp(Number(d.grid) || 1, 0.125, 16);
      this.stutters = this.stutters.filter((x) => x !== g);
      if (on) this.stutters.push(g);
      this.retune();
    } else if (d.kind === "chop") this.chop = on;
    else if (d.kind === "mute") this.mute = on;
    else if (d.kind === "low") this.low = on;
    else if (d.kind === "high") this.high = on;
  }

  // The stutter's length is the last one held. Shorter: the head of the slice
  // there is. Longer than what was recorded: a new slice, from the next step.
  retune() {
    const g = this.stutters.length ? this.stutters[this.stutters.length - 1] : 0;
    if (!g) { this.st = 0; return; }
    const len = clamp(Math.round(g / this.sps), 4 * this.F, this.N);
    if (this.st === 0 || this.st === 1) { this.st = 1; this.len = len; return; }
    if (this.st === 2) { this.len = Math.max(len, this.got + 1); return; }
    if (len > this.got) { this.st = 1; this.len = len; return; }
    this.len = len;
    this.at = this.at % len;
  }

  queueClock(d) {
    const t = Number(d.time), step = Number(d.step), dur = Number(d.stepDur);
    if (!(t >= 0) || !Number.isFinite(step) || !(dur > 0)) return;
    if (this.qLen === QN) { this.qHead = (this.qHead + 1) % QN; this.qLen--; }
    const at = (this.qHead + this.qLen) % QN;
    this.qF[at] = Math.round(t * sampleRate); this.qS[at] = step; this.qR[at] = 1 / (dur * sampleRate);
    this.qLen++;
  }

  // One channel through a two-pole state variable filter, 12dB an octave.
  svf(x, s, o, g, k, high) {
    const a1 = 1 / (1 + g * (g + k)), a2 = g * a1;
    const v3 = x - s[o + 1];
    const v1 = a1 * s[o] + a2 * v3;
    const v2 = s[o + 1] + a2 * s[o] + g * a2 * v3;
    s[o] = 2 * v1 - s[o]; s[o + 1] = 2 * v2 - s[o + 1];
    return high ? x - k * v1 - v2 : v2;
  }

  process(inputs, outputs) {
    if (!this.alive) return false;
    const out = outputs[0], oL = out[0], oR = out[1] || out[0], n = oL.length;
    const f0 = typeof currentFrame === "number" ? currentFrame : this.frame;
    this.frame = f0 + n;
    const inp = inputs[0], iL = inp && inp[0], iR = (inp && inp[1]) || iL;
    if (!this.bufL && this.st) { this.bufL = new Float32Array(this.N); this.bufR = new Float32Array(this.N); }

    // The filters move a block at a time.
    const rate = n / (sampleRate * 0.06);
    const climb = n * this.sps / SWEEP_STEPS;
    this.sp += (this.press - this.sp) * Math.min(1, n / (sampleRate * 0.03));
    const L = this.lp, H = this.hp;
    L.t = this.low ? Math.min(1, L.t + climb) : Math.max(0, L.t - rate);
    H.t = this.high ? Math.min(1, H.t + climb) : Math.max(0, H.t - rate);
    const tan = (hz) => Math.tan(Math.PI * Math.min(0.45, hz / sampleRate));
    const gL = tan(16000 * Math.pow(0.02, L.t) * Math.pow(0.3, this.sp * L.t));
    const gH = tan(30 * Math.pow(90, H.t) * Math.pow(2.5, this.sp * H.t));
    const kQ = 1 / 1.6, dm = 1 / this.F;
    const wetL = this.low || L.t > 0 ? 1 : 0, wetH = this.high || H.t > 0 ? 1 : 0;

    for (let i = 0; i < n; i++) {
      const fr = f0 + i;
      const was = Math.floor(this.pos + 1e-6);
      this.pos += this.sps;
      while (this.qLen && this.qF[this.qHead] <= fr) {
        const h = this.qHead;
        this.pos = this.qS[h] + (fr - this.qF[h]) * this.qR[h];
        this.sps = this.qR[h];
        this.qHead = (h + 1) % QN; this.qLen--;
      }
      const step = Math.floor(this.pos + 1e-6);

      const xl = iL ? iL[i] : 0, xr = iR ? iR[i] : 0;
      let yl = xl, yr = xr;

      // The stutter.
      if (this.st === 1 && step !== was && this.bufL && this.m === 0) { this.st = 2; this.got = 0; }
      if (this.st === 2) {
        this.bufL[this.got] = xl; this.bufR[this.got] = xr;
        if (++this.got >= this.len) { this.st = 3; this.at = 0; }
      } else if (this.st === 3 || this.m > 0) {
        const tail = this.len - this.at;
        let e = this.at < this.F ? this.at * dm : 1;
        if (tail < this.F) e *= tail * dm;
        const on = this.st === 3;
        // In, it takes over at the loop point, where the slice is faded itself.
        this.m = on ? 1 : Math.max(0, this.m - dm);
        yl = xl + (this.bufL[this.at] * e - xl) * this.m;
        yr = xr + (this.bufR[this.at] * e - xr) * this.m;
        if (++this.at >= this.len) this.at = 0;
      }

      // The sweeps.
      if (wetL || L.m > 0) {
        const l = this.svf(yl, L.s, 0, gL, kQ, false), r = this.svf(yr, L.s, 2, gL, kQ, false);
        L.m = wetL ? Math.min(1, L.m + dm) : Math.max(0, L.m - dm);
        yl += (l - yl) * L.m; yr += (r - yr) * L.m;
        if (L.m === 0) L.s.fill(0);
      }
      if (wetH || H.m > 0) {
        const l = this.svf(yl, H.s, 0, gH, kQ, true), r = this.svf(yr, H.s, 2, gH, kQ, true);
        H.m = wetH ? Math.min(1, H.m + dm) : Math.max(0, H.m - dm);
        yl += (l - yl) * H.m; yr += (r - yr) * H.m;
        if (H.m === 0) H.s.fill(0);
      }

      // Chop: the first half of every step. Mute: none of it.
      const open = !this.mute && !(this.chop && this.pos - step >= 0.5) ? 1 : 0;
      if (this.g !== open) this.g = open > this.g ? Math.min(1, this.g + dm) : Math.max(0, this.g - dm);
      oL[i] = this.g === 1 ? yl : yl * this.g;
      if (oR !== oL) oR[i] = this.g === 1 ? yr : yr * this.g;
    }
    return true;
  }
}
registerProcessor("sq-throws", ThrowsProcessor);
`;

const _loads = new WeakMap();
const _ready = new WeakSet();

/** Register the processor on a context. Single-flight per context. */
export function loadThrowsWorklet(ctx) {
  if (!ctx?.audioWorklet) return Promise.reject(new Error("no AudioWorklet"));
  let p = _loads.get(ctx);
  if (!p) {
    const url = URL.createObjectURL(new Blob([THROWS_PROCESSOR_SOURCE], { type: "text/javascript" }));
    p = ctx.audioWorklet.addModule(url)
      .then(() => { URL.revokeObjectURL(url); _ready.add(ctx); })
      .catch((e) => { URL.revokeObjectURL(url); _loads.delete(ctx); throw e; });
    _loads.set(ctx, p);
  }
  return p;
}

/** The node, or null while the processor is not registered. */
export function buildThrowsNode(ctx, stepDur) {
  if (!ctx || !_ready.has(ctx)) return null;
  try {
    return new AudioWorkletNode(ctx, "sq-throws", {
      numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { stepDur },
    });
  } catch (e) {
    console.warn("throws worklet node failed", e);
    return null;
  }
}

/** The processor source, for the tests. */
export function throwsProcessorSource() { return THROWS_PROCESSOR_SOURCE; }
