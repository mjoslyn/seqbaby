// ---- Vocoder ---------------------------------------------------------------
// A channel vocoder as one rack stage. The track it is on is the VOICE (the
// modulator: a vox, a drum loop, a sampled phrase); the stage makes the
// CARRIER itself, so it needs no second track:
//
//   track ─┬─▶ 16 band-passes ─▶ 16 envelope followers ─┐
//          │                                            ▼ (a gain per band)
//          │   CARRIER ─▶ 16 band-passes (formant) ─────×──▶ Σ ─▶ out
//          │   saw / pulse / noise, on the track's notes
//          └─▶ high-pass (the voice's own consonants) ─ hiss ─▶ ┘
//
// - **The carrier plays the track's own notes.** The transport and the
//   keyboard post every note they fire to the rack (FXRack.notes), ahead of
//   time as they fire notes, and the carrier takes that chord at the instant
//   it lands (up to six notes, two detuned oscillators each). So a vox line
//   comes out as a synth singing the same melody with the vox's words, and a
//   chord is a chord. `notes: fixed` holds one note instead (C3 moved by the
//   pitch knob), which is what a drum loop or a bus wants. Until a note has
//   arrived, follow is that same fixed note.
// - **Sixteen bands, 110Hz to 7.5kHz, a constant ratio apart**, each a pair
//   of cascaded band-passes (24dB/oct skirts) on both sides. `sharp` is their
//   Q: low is a smooth, wide vocoder where bands overlap, high rings on single
//   harmonics.
// - **The carrier's bands can sit elsewhere than the voice's** (`formant`,
//   an octave either way): the voice's envelope for a band is put on a
//   carrier band higher or lower, which is a bigger or smaller mouth.
// - **The carrier is tilted to equal energy a band.** A saw falls 6dB an
//   octave and constant-Q noise rises 3dB, so left alone the first is dull and
//   the second all hiss; each band's carrier is trimmed so what comes out
//   follows the voice's spectrum rather than the carrier's.
// - **Consonants are the voice's own.** An s has no pitch, and a pitched
//   carrier cannot say one. `hiss` passes the voice above 5kHz straight
//   through, which is what makes the words legible.
// - **Mono inside.** The voice is summed to mono for the analysis and the
//   result goes to both sides.
// - **Silence in is silence out**, and an idle stage costs nothing: after two
//   seconds without input, with every envelope run down, the block is skipped.
//
// The mix is the rack's linear crossfade around the node, like crush. Reasoned,
// not measured against any hardware. Runs as an AudioWorklet, registered from
// a Blob URL like the other rack worklets.

import { VOCODER_CARRIERS, VOCODER_NOTES } from "./soundDefaults.js";
export { VOCODER_CARRIERS, VOCODER_KNOBS, VOCODER_KNOB_LABELS, VOCODER_NOTES, VOCODER_SELECTS } from "./soundDefaults.js";

// The processor source. Keep it free of backticks and dollar-brace.
const VOCODER_PROCESSOR_SOURCE = `
const NB = 16;            // bands
const F_LO = 110, F_HI = 7500;
const MAXN = 6;           // carrier notes at once
const QN = 16;            // pending chords
const BASE_HZ = 130.8128; // C3, the fixed note

class VocoderProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    const d = { pitch: 0.5, formant: 0.5, sharp: 0.4, release: 0.3, hiss: 0.3, detune: 0.25 };
    return Object.keys(d).map((name) => ({ name, defaultValue: d[name], minValue: 0, maxValue: 1, automationRate: "k-rate" }));
  }

  constructor(options) {
    super();
    const o = options && options.processorOptions ? options.processorOptions : {};
    this.carrier = o.carrier | 0;   // 0 saw, 1 pulse, 2 noise, 3 the second input (another track)
    this.follow = o.follow !== false;
    this.alive = true;
    this.fc = new Float64Array(NB);
    this.fs = new Float64Array(NB);
    const r = Math.pow(F_HI / F_LO, 1 / (NB - 1));
    this.ratio = r;
    for (let b = 0; b < NB; b++) this.fc[b] = F_LO * Math.pow(r, b);
    // biquad coefficients (b0, a1, a2; b1 = 0, b2 = -b0) per band, per side
    this.mc = new Float64Array(NB * 3);
    this.cc = new Float64Array(NB * 3);
    // two cascaded sections a band a side, two state values each (TDF2)
    this.ms = new Float64Array(NB * 4);
    this.cs = new Float64Array(NB * 4);
    this.env = new Float64Array(NB);
    this.tilt = new Float64Array(NB);
    this.lastSharp = -1; this.lastFormant = -1; this.lastCarrier = -1;
    this.qComp = 1;
    // carrier oscillators: MAXN notes, two copies each
    this.ph = new Float64Array(MAXN * 2);
    for (let i = 0; i < MAXN * 2; i++) this.ph[i] = (i * 0.6180339887) % 1;
    this.hz = new Float64Array(MAXN);
    this.nNotes = 0;
    // the chords on their way: a time and up to MAXN frequencies each
    this.qT = new Float64Array(QN);
    this.qN = new Int32Array(QN);
    this.qF = new Float64Array(QN * MAXN);
    this.qLen = 0;
    this.seed = 22222;
    // the voice's consonants: a 2-pole high-pass at 5kHz
    this.h1 = 0; this.h2 = 0;
    const g = Math.tan(Math.PI * 5000 / sampleRate), k = 1.4142;
    this.hg = g; this.hk = k; this.ha = 1 / (1 + g * (g + k));
    this.quiet = 0;       // seconds without input
    this.idle = true;
    this.port.onmessage = (e) => {
      const m = e.data;
      if (!m) return;
      if (m.type === "dispose") this.alive = false;
      else if (m.type === "set") {
        if (m.carrier !== undefined) this.carrier = m.carrier | 0;
        if (m.follow !== undefined) { this.follow = !!m.follow; }
      } else if (m.type === "notes") this.push(m.time, m.midis);
      else if (m.type === "clear") { this.qLen = 0; }
    };
  }

  push(time, midis) {
    if (!midis || !midis.length) return;
    // the same instant again (a chord fired a note at a time): add to it
    for (let i = 0; i < this.qLen; i++) {
      if (Math.abs(this.qT[i] - time) < 0.004) {
        for (let j = 0; j < midis.length && this.qN[i] < MAXN; j++) {
          this.qF[i * MAXN + this.qN[i]++] = 440 * Math.pow(2, (midis[j] - 69) / 12);
        }
        return;
      }
    }
    if (this.qLen >= QN) { // full: drop the oldest
      this.qT.copyWithin(0, 1); this.qN.copyWithin(0, 1); this.qF.copyWithin(0, MAXN);
      this.qLen--;
    }
    // kept in time order, inserting from the back
    let at = this.qLen;
    while (at > 0 && this.qT[at - 1] > time) at--;
    for (let i = this.qLen; i > at; i--) {
      this.qT[i] = this.qT[i - 1]; this.qN[i] = this.qN[i - 1];
      for (let j = 0; j < MAXN; j++) this.qF[i * MAXN + j] = this.qF[(i - 1) * MAXN + j];
    }
    this.qT[at] = time;
    const n = Math.min(MAXN, midis.length);
    this.qN[at] = n;
    for (let j = 0; j < n; j++) this.qF[at * MAXN + j] = 440 * Math.pow(2, (midis[j] - 69) / 12);
    this.qLen++;
  }

  // the chords due by now: the last one is the carrier's
  due(now) {
    let k = 0;
    while (k < this.qLen && this.qT[k] <= now) k++;
    if (!k) return;
    const last = k - 1;
    this.nNotes = this.qN[last];
    for (let j = 0; j < this.nNotes; j++) this.hz[j] = this.qF[last * MAXN + j];
    this.qT.copyWithin(0, k, this.qLen); this.qN.copyWithin(0, k, this.qLen);
    this.qF.copyWithin(0, k * MAXN, this.qLen * MAXN);
    this.qLen -= k;
  }

  coefs(dst, f, q) {
    for (let b = 0; b < NB; b++) {
      const w = 2 * Math.PI * Math.min(0.45 * sampleRate, f[b]) / sampleRate;
      const al = Math.sin(w) / (2 * q);
      const a0 = 1 + al;
      dst[b * 3] = al / a0;
      dst[b * 3 + 1] = -2 * Math.cos(w) / a0;
      dst[b * 3 + 2] = (1 - al) / a0;
    }
  }

  process(inputs, outputs, params) {
    if (!this.alive) return false;
    const out = outputs[0];
    const inp = inputs[0];
    const n = out[0] ? out[0].length : 0;
    const now = currentTime;
    this.due(now + n / sampleRate);
    const inL = inp && inp[0], inR = inp && (inp[1] || inp[0]);
    // another track as the carrier, on the second input; with nothing
    // connected there the stage falls back to its own saw
    const ext = inputs[1];
    const exL = ext && ext[0], exR = ext && (ext[1] || ext[0]);
    // is anything coming in
    let peak = 0;
    if (inL) for (let i = 0; i < n; i++) { const a = Math.abs(inL[i]) + Math.abs(inR[i]); if (a > peak) peak = a; }
    if (peak > 1e-5) { this.quiet = 0; this.idle = false; } else this.quiet += n / sampleRate;
    if (this.idle || this.quiet > 2) {
      if (!this.idle) { this.ms.fill(0); this.cs.fill(0); this.env.fill(0); this.h1 = this.h2 = 0; this.idle = true; }
      for (let c = 0; c < out.length; c++) out[c].fill(0);
      return true;
    }

    const sharp = params.sharp[0], formant = params.formant[0];
    if (sharp !== this.lastSharp || formant !== this.lastFormant) {
      this.lastSharp = sharp; this.lastFormant = formant;
      // touching bands are Q ~3.5 a section pair; from wide to ringing
      const q = 2.2 * Math.pow(7, Math.min(1, Math.max(0, sharp)));
      this.coefs(this.mc, this.fc, q);
      const shift = Math.pow(2, (Math.min(1, Math.max(0, formant)) - 0.5) * 2);
      for (let b = 0; b < NB; b++) this.fs[b] = this.fc[b] * shift;
      this.coefs(this.cc, this.fs, q);
      // a narrower band lets less through on both sides
      this.qComp = Math.pow(q / 4.8, 0.8);
      this.lastCarrier = -1;
    }
    const car = this.carrier === 3 ? (exL ? 3 : 0) : this.carrier;
    if (car !== this.lastCarrier) {
      this.lastCarrier = car;
      // a track is taken as it comes: its own spectrum is the point
      const ex = car === 3 ? 0 : car === 2 ? -0.45 : 0.45;
      for (let b = 0; b < NB; b++) this.tilt[b] = Math.pow(this.fc[b] / 800, ex);
    }

    const rel = Math.min(1, Math.max(0, params.release[0]));
    const relT = 0.008 * Math.pow(50, rel);                 // 8ms .. 400ms
    const kA = 1 - Math.exp(-1 / (0.002 * sampleRate));
    const kR = 1 - Math.exp(-1 / (relT * sampleRate));
    const hiss = params.hiss[0] * params.hiss[0] * 1.6;
    const semis = Math.round((Math.min(1, Math.max(0, params.pitch[0])) - 0.5) * 48 * 100) / 100;
    const tr = Math.pow(2, semis / 12);
    const det = Math.min(1, Math.max(0, params.detune[0]));
    const cents = det * 22;
    const copies = det > 0.001 ? 2 : 1;
    const up = Math.pow(2, cents / 1200), dn = 1 / up;
    const nN = this.follow && this.nNotes > 0 ? this.nNotes : 1;
    // the level a carrier comes out of its bands at, taken back (measured)
    const makeup = car === 3 ? 60 * this.qComp : (car === 2 ? 55 : car === 1 ? 14 : 18) * this.qComp / Math.sqrt(nN * copies);
    const mc = this.mc, cc = this.cc, ms = this.ms, cs = this.cs, env = this.env, tilt = this.tilt;
    const ph = this.ph;
    const o0 = out[0], o1 = out[1];
    const hg = this.hg, hk = this.hk, ha = this.ha;

    for (let i = 0; i < n; i++) {
      const x = inL ? (inL[i] + inR[i]) * 0.5 : 0;

      // the carrier
      let c = 0;
      if (car === 3) c = (exL[i] + exR[i]) * 0.5;
      else if (car === 2) {
        this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
        c = this.seed / 2147483648 - 1;
      } else {
        for (let k = 0; k < nN; k++) {
          const f0 = (this.follow && this.nNotes > 0 ? this.hz[k] : BASE_HZ) * tr;
          for (let u = 0; u < copies; u++) {
            const inc = Math.min(0.45, f0 * (copies === 1 ? 1 : u ? up : dn) / sampleRate);
            let p = ph[k * 2 + u] + inc;
            if (p >= 1) p -= 1;
            ph[k * 2 + u] = p;
            // polyBLEP at the wrap
            let v = 2 * p - 1;
            if (p < inc) { const t = p / inc; v -= t + t - t * t - 1; }
            else if (p > 1 - inc) { const t = (p - 1) / inc; v -= t * t + t + t + 1; }
            if (car === 1) {
              // a 30% pulse is two saws, one moved and taken away
              let p2 = p + 0.3; if (p2 >= 1) p2 -= 1;
              let v2 = 2 * p2 - 1;
              if (p2 < inc) { const t = p2 / inc; v2 -= t + t - t * t - 1; }
              else if (p2 > 1 - inc) { const t = (p2 - 1) / inc; v2 -= t * t + t + t + 1; }
              v = v - v2;
            }
            c += v;
          }
        }
      }

      let y = 0;
      for (let b = 0; b < NB; b++) {
        const j = b * 3, s = b * 4;
        // the voice through this band, twice
        const b0 = mc[j], a1 = mc[j + 1], a2 = mc[j + 2];
        let v = b0 * x + ms[s];
        ms[s] = ms[s + 1] - a1 * v;
        ms[s + 1] = -b0 * x - a2 * v;
        let w = b0 * v + ms[s + 2];
        ms[s + 2] = ms[s + 3] - a1 * w;
        ms[s + 3] = -b0 * v - a2 * w;
        const a = w < 0 ? -w : w;
        const e = env[b];
        env[b] = e + (a - e) * (a > e ? kA : kR);
        // the carrier through its band, twice
        const d0 = cc[j], e1 = cc[j + 1], e2 = cc[j + 2];
        v = d0 * c + cs[s];
        cs[s] = cs[s + 1] - e1 * v;
        cs[s + 1] = -d0 * c - e2 * v;
        w = d0 * v + cs[s + 2];
        cs[s + 2] = cs[s + 3] - e1 * w;
        cs[s + 3] = -d0 * v - e2 * w;
        y += w * env[b] * tilt[b];
      }
      y *= makeup;

      // the voice's own top, for the consonants
      if (hiss > 0) {
        const hp = ha * (x - (hg + hk) * this.h1 - this.h2);
        const bp = hg * hp + this.h1;
        this.h1 = hg * hp + bp;
        this.h2 = 2 * hg * bp + this.h2;
        y += hp * hiss;
      }
      // never past full scale by much: linear to 0.9, then a knee
      const ay = y < 0 ? -y : y;
      if (ay > 0.9) { const t = ay - 0.9; y = (y < 0 ? -1 : 1) * (0.9 + t / (1 + t * 2.5)); }
      o0[i] = y;
      if (o1) o1[i] = y;
    }
    // denormals, and a state that has run away is put down
    for (let b = 0; b < NB; b++) { if (env[b] < 1e-9) env[b] = 0; }
    if (!(o0[n - 1] === o0[n - 1])) { ms.fill(0); cs.fill(0); env.fill(0); this.h1 = this.h2 = 0; }
    return true;
  }
}
registerProcessor("sq-vocoder", VocoderProcessor);
`;

function clamp01(v) { return Math.min(1, Math.max(0, Number(v) || 0)); }

/** Semitones the carrier is moved, -24..+24 with the middle of the knob 0. */
export function vocoderPitchSemis(v) { return Math.round((clamp01(v) - 0.5) * 48); }
export function vocoderPitchLabel(v) {
  const s = vocoderPitchSemis(v);
  return s === 0 ? "0 st" : `${s > 0 ? "+" : "−"}${Math.abs(s)} st`;
}
/** Semitones the carrier's bands sit from the voice's, -12..+12. */
export function vocoderFormantLabel(v) {
  const s = Math.round((clamp01(v) - 0.5) * 24);
  return s === 0 ? "0 st" : `${s > 0 ? "+" : "−"}${Math.abs(s)} st`;
}
export function vocoderReleaseLabel(v) { return `${Math.round(8 * Math.pow(50, clamp01(v)))}ms`; }

/** The two selects as what the processor takes. */
export function vocoderNodeSet(c) {
  const j = VOCODER_CARRIERS.indexOf(c?.carrier);
  return { carrier: j >= 0 ? j : 0, follow: c?.notes !== VOCODER_NOTES[1] };
}

const _loads = new WeakMap();
const _ready = new WeakSet();

/** Register the processor on a context. Single-flight per context. */
export function loadVocoderWorklet(ctx) {
  if (!ctx?.audioWorklet) return Promise.reject(new Error("no AudioWorklet"));
  let p = _loads.get(ctx);
  if (!p) {
    const url = URL.createObjectURL(new Blob([VOCODER_PROCESSOR_SOURCE], { type: "text/javascript" }));
    p = ctx.audioWorklet.addModule(url)
      .then(() => { URL.revokeObjectURL(url); _ready.add(ctx); })
      .catch((e) => { URL.revokeObjectURL(url); _loads.delete(ctx); throw e; });
    _loads.set(ctx, p);
  }
  return p;
}

export function vocoderReady(ctx) { return !!ctx && _ready.has(ctx); }

/** The vocoder node, or null when the worklet isn't registered: the caller
 *  passes the signal through rather than leaving the stage silent. */
export function buildVocoderNode(ctx, config) {
  if (!vocoderReady(ctx)) { loadVocoderWorklet(ctx).catch(() => {}); return null; }
  try {
    return new AudioWorkletNode(ctx, "sq-vocoder", {
      numberOfInputs: 2,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      processorOptions: vocoderNodeSet(config),
    });
  } catch (e) {
    console.warn("vocoder worklet node failed", e);
    return null;
  }
}

/** The processor source, for the tests. */
export function vocoderProcessorSource() { return VOCODER_PROCESSOR_SOURCE; }
