// ---- A filter inside each voice -------------------------------------------
// Drift and snarl are pools of Tone voices (voices.js), and the only filter
// they had was the track's: one filter for the whole pool, so a new note moved the filter
// on the notes already ringing. This is one small AudioWorklet node per
// voice, between its oscillators and its amp envelope, with an envelope of
// its own.
//
//   drift  a four-pole ladder: smooth, 24dB, with its level held up as the
//          resonance climbs.
//   snarl  a two-pole state variable, 12dB, lowpass / bandpass / highpass,
//          behind a drive that hits harder the more resonance there is. Run
//          at twice the sample rate, for what the drive makes.
//
// Two things to keep:
//
// * Wide open it is a wire. With the cutoff at the top, no resonance the envelope
//   not pulling down (and, on snarl, lowpass with no drive), the input is copied through untouched, which
//   is what every song made before the filter existed loads as.
// * A note is AudioParam events (`trig`, `gate`, `note`, `vel`), not a
//   message. The pool schedules ahead, and a param lands on its sample in the
//   studio and in an offline bounce alike.
//
// A filter whose note has been over for longer than any amp release sleeps,
// so a chord pool costs what it is playing and not six filters all the time.

import { VOICE_FILTERS } from "./engineData.js";

const VOICE_FILTER_PROCESSOR_SOURCE = `
const TICK = 8;                 // samples between envelope and coefficient steps
const SLEEP_S = 2.5;            // past every amp release in the pool
const FMIN = 30, FMAX = 20000;
const ENV_OCT = 7;              // the envelope's reach at full amount
const KEY = 0.5;                // half an octave of cutoff per octave played

const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const attackS = (v) => 0.001 * Math.pow(4000, v);     // 1ms .. 4s
const fallS = (v) => 0.01 * Math.pow(800, v);         // 10ms .. 8s

class VoiceFilterProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    const a = (name, defaultValue, minValue, maxValue) => ({ name, defaultValue, minValue, maxValue, automationRate: "a-rate" });
    const k = (name, defaultValue, minValue, maxValue) => ({ name, defaultValue, minValue, maxValue, automationRate: "k-rate" });
    return [
      a("trig", 0, 0, 16777216), a("gate", 0, 0, 1), a("note", 60, 0, 127), a("vel", 1, 0, 1),
      a("cut", 1, 0, 1), k("reso", 0, 0, 1), k("env", 0, -1, 1),
      k("drive", 0, 0, 1), k("mode", 0, 0, 2),
      k("atk", 0, 0, 1), k("dec", 0.4, 0, 1), k("sus", 0.5, 0, 1), k("rel", 0.4, 0, 1),
    ];
  }

  constructor(options) {
    super();
    this.svf = !!(options && options.processorOptions && options.processorOptions.svf);
    this.rate = this.svf ? 2 * sampleRate : sampleRate;
    this.drive = 0; this.lp = 1; this.bp = 0; this.hp = 0; this.x1 = 0;
    this.alive = true;
    this.lastTrig = 0;
    this.key = 0; this.vel = 1;
    this.env = 0; this.rising = false;
    this.idle = SLEEP_S;                    // seconds since the gate closed
    this.cut = -1; this.reso = 0;           // smoothed; -1 is "take the knob as it is"
    this.G = 0; this.dG = 0;
    this.mix = 0; this.want = 0;            // 0 the wire, 1 the filter
    this.s = new Float64Array(4);
    this.mixK = 1 - Math.exp(-1 / (0.003 * sampleRate));
    this.port.onmessage = (e) => { if (e.data && e.data.type === "dispose") this.alive = false; };
  }

  // The envelope, the cutoff it makes, and the ladder's coefficients.
  tick(p, i, n) {
    const at = (a) => a.length > 1 ? a[i] : a[0];
    const dt = TICK / sampleRate;
    const trig = at(p.trig);
    if (trig !== this.lastTrig) {
      this.lastTrig = trig;
      if (trig > 0) {
        if (this.idle >= SLEEP_S) this.env = 0;
        this.rising = true;
        this.key = (at(p.note) - 60) / 12;
        this.vel = 0.6 + 0.4 * at(p.vel);
      }
    }
    if (at(p.gate) > 0.5) {
      this.idle = 0;
      if (this.rising) {
        // aimed past the top, so it arrives instead of creeping up on it
        this.env += (1.25 - this.env) * (1 - Math.exp(-dt * 1.6 / attackS(p.atk[0])));
        if (this.env >= 1) { this.env = 1; this.rising = false; }
      } else {
        this.env += (p.sus[0] - this.env) * (1 - Math.exp(-dt * 4 / fallS(p.dec[0])));
      }
    } else {
      this.rising = false;
      this.idle += dt;
      this.env -= this.env * (1 - Math.exp(-dt * 4 / fallS(p.rel[0])));
    }

    const cut = clamp(at(p.cut), 0, 1), reso = clamp(p.reso[0], 0, 1), amt = p.env[0];
    const first = this.cut < 0;
    const k = first ? 1 : 1 - Math.exp(-dt / 0.004);
    this.cut += (cut - this.cut) * k;
    if (first) this.cut = cut;
    this.reso += (reso - this.reso) * k;
    // the drive and the three outputs move smoothly too, so a mode changes
    // under a held note without a click
    const mode = Math.round(p.mode[0]);
    this.drive += (p.drive[0] - this.drive) * k;
    this.lp += ((mode === 0 ? 1 : 0) - this.lp) * k;
    this.bp += ((mode === 1 ? 1 : 0) - this.bp) * k;
    this.hp += ((mode === 2 ? 1 : 0) - this.hp) * k;
    this.want = cut >= 1 && reso <= 0 && amt >= 0 && !(this.svf && (mode !== 0 || p.drive[0] > 0)) ? 0 : 1;
    if (first) this.mix = this.want;

    // Key tracking fades out over the top of the knob, so the last bit of
    // travel is the same opening on a low note as on a high one.
    const oct = this.cut * Math.log2(FMAX / FMIN)
      + amt * ENV_OCT * this.env * this.vel
      + this.key * KEY * Math.min(1, (1 - this.cut) * 4);
    const fc = clamp(FMIN * Math.pow(2, oct), 16, Math.min(FMAX, sampleRate * 0.45));
    const g = Math.tan(Math.PI * fc / this.rate);
    const G = g / (1 + g);
    this.dG = first ? 0 : (G - this.G) / n;
    if (first) this.G = G;
  }

  // Four one-pole stages, the feedback solved in the same sample (a sample of
  // delay in the loop pulls the resonance flat as the cutoff climbs).
  ladder(x) {
    const s = this.s, G = this.G, H = 1 - G;
    const k = 4.05 * this.reso;
    const G2 = G * G;
    const held = H * (G2 * G * s[0] + G2 * s[1] + G * s[2] + s[3]);
    let u = (x * (1 + 0.6 * k) - k * held) / (1 + k * G2 * G2);
    u = 2 * Math.tanh(u * 0.5);
    for (let j = 0; j < 4; j++) {
      const v = (u - s[j]) * G;
      u = v + s[j];
      s[j] = u + v;
    }
    return u;
  }

  // Snarl's: the drive, then the two poles, twice per sample. The band state is
  // clipped inside the loop, so the resonance growls instead of ringing pure.
  stateVar(x) {
    const s = this.s, g = this.G / (1 - this.G), r = this.reso;
    const q = 2 - 1.95 * r;
    const a1 = 1 / (1 + g * (g + q)), a2 = g * a1, a3 = g * a2;
    const push = 1 + this.drive * (3 + 9 * r);
    const back = 1 / Math.pow(push, 0.4), dirt = this.drive;
    const lean = 0.25 * dirt, rest = Math.tanh(lean);
    const lim = 1.6 - 0.8 * dirt;
    let y = 0;                              // (the 1.7: a band alone is quiet beside the rest)
    for (let j = 0; j < 2; j++) {
      let v0 = j ? x : 0.5 * (x + this.x1);
      // off centre, so it adds the even harmonics a clean clip has not got
      if (dirt > 1e-4) v0 += ((Math.tanh(v0 * push + lean) - rest) * back - v0) * Math.min(1, dirt * 8);
      const v3 = v0 - s[1];
      const v1 = a1 * s[0] + a2 * v3;
      const v2 = s[1] + a2 * s[0] + a3 * v3;
      s[0] = lim * Math.tanh((2 * v1 - s[0]) / lim);
      s[1] = 2 * v2 - s[1];
      y += this.lp * v2 + this.bp * v1 * 1.7 * Math.min(1, q + 0.35) + this.hp * (v0 - q * v1 - v2);
    }
    this.x1 = x;
    return 0.5 * y;
  }

  process(inputs, outputs, p) {
    if (!this.alive) return false;
    const x = inputs[0] && inputs[0][0], out = outputs[0][0];
    if (!out) return true;
    const n = out.length;
    for (let i = 0; i < n; i += TICK) {
      const m = Math.min(TICK, n - i);
      this.tick(p, i, m);
      if (this.want === 0 && this.mix < 1e-4) {
        this.mix = 0;
        this.s.fill(0);
        this.G += this.dG * m;
        for (let j = i; j < i + m; j++) out[j] = x ? x[j] : 0;
        continue;
      }
      if (this.idle >= SLEEP_S) {
        this.s.fill(0);
        this.mix = this.want;
        this.G += this.dG * m;
        for (let j = i; j < i + m; j++) out[j] = 0;
        continue;
      }
      for (let j = i; j < i + m; j++) {
        const dry = x ? x[j] : 0;
        this.G += this.dG;
        this.mix += (this.want - this.mix) * this.mixK;
        const y = this.svf ? this.stateVar(dry) : this.ladder(dry);
        out[j] = dry + (y - dry) * this.mix;
      }
    }
    return true;
  }
}

registerProcessor("sq-voice-filter", VoiceFilterProcessor);
`;

/** The processor source, for test/voiceFilter.test.js. */
export function voiceFilterProcessorSource() { return VOICE_FILTER_PROCESSOR_SOURCE; }

const _loads = new WeakMap();
const _ready = new WeakSet();

/** Register the processor on a context: single-flight, retried after a failure. */
export function loadVoiceFilterWorklet(ctx) {
  if (!ctx?.audioWorklet) return Promise.reject(new Error("no AudioWorklet"));
  let p = _loads.get(ctx);
  if (!p) {
    const url = URL.createObjectURL(new Blob([VOICE_FILTER_PROCESSOR_SOURCE], { type: "text/javascript" }));
    p = ctx.audioWorklet.addModule(url)
      .then(() => { URL.revokeObjectURL(url); _ready.add(ctx); })
      .catch((e) => { URL.revokeObjectURL(url); _loads.delete(ctx); throw e; });
    _loads.set(ctx, p);
  }
  return p;
}

/**
 * One voice's filter. `setParam` and `getAudioParam` take the track's param
 * keys (`drfcut` ...) and ignore the rest, so a voice can hand it everything.
 * With no worklet it is a plain lowpass on the cutoff and the resonance: no
 * envelope, never a silent track.
 * @param {BaseAudioContext} ctx @param {string} engineKey a key of VOICE_FILTERS
 */
export function buildVoiceFilter(ctx, engineKey) {
  const def = VOICE_FILTERS[engineKey];
  const short = (key) => (key.startsWith(def.prefix) ? key.slice(def.prefix.length) : null);
  let node = null;
  if (_ready.has(ctx)) {
    try {
      node = new AudioWorkletNode(ctx, "sq-voice-filter", {
        numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: "explicit",
        processorOptions: { svf: def.svf },
      });
    } catch (e) { console.warn("voice filter node failed", e); }
  } else loadVoiceFilterWorklet(ctx).catch(() => {});

  if (!node) {
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 20000;
    return {
      node: f,
      setParam: (key, val) => {
        const k = short(key), v = Math.max(0, Math.min(1, Number(val) || 0));
        if (k === "cut") f.frequency.value = 30 * Math.pow(20000 / 30, v);
        else if (k === "reso") f.Q.value = v * 18;
      },
      getAudioParam: () => null,
      trigger() {}, release() {},
      dispose() { try { f.disconnect(); } catch {} },
    };
  }

  const P = Object.fromEntries(["trig", "gate", "note", "vel", ...def.num.map(c => c[0])].map(k => [k, node.parameters.get(k)]));
  const mode = def.sel.find(c => c[0] === "mode");
  const knob = (key) => { const k = short(key); return def.num.some(c => c[0] === k) ? P[k] : null; };
  let hits = 0;
  const when = (time) => Math.max(Number(time) || 0, ctx.currentTime);
  return {
    node,
    setParam: (key, val) => {
      if (mode && short(key) === "mode") { node.parameters.get("mode").value = Math.max(0, mode[2].indexOf(val)); return; }
      const p = knob(key), v = Number(val);
      if (p && Number.isFinite(v)) p.value = Math.max(p.minValue, Math.min(p.maxValue, v));
    },
    getAudioParam: knob,
    trigger: (note, time, dur, vel) => {
      const at = when(time);
      // This note takes the voice: whatever an earlier one had scheduled past
      // here (its gate closing) must not land on it.
      for (const p of [P.trig, P.gate, P.note, P.vel]) p.cancelScheduledValues(at);
      P.note.setValueAtTime(note, at);
      P.vel.setValueAtTime(Math.max(0, Math.min(1, vel ?? 1)), at);
      P.trig.setValueAtTime(++hits, at);
      P.gate.setValueAtTime(1, at);
      P.gate.setValueAtTime(0, at + Math.max(0.02, dur));
    },
    release: (time) => { const at = when(time); P.gate.cancelScheduledValues(at); P.gate.setValueAtTime(0, at); },
    dispose() { try { node.port.postMessage({ type: "dispose" }); } catch {} try { node.disconnect(); } catch {} },
  };
}
