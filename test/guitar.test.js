import assert from "node:assert/strict";
import test from "node:test";

import { guitarProcessorSource } from "../public/js/guitar.js";
import { GUITAR_TONE_NAMES, guitarTone } from "../public/js/engineData.js";

// The electric guitar, rendered outside a browser — reverb.js's trick: the
// processor is a source string evaluated against the globals a worklet scope
// provides, and guitar.js imports nothing that touches the DOM or Tone at load.
//
// What this pins is the set of things that were measured to be wrong when the
// instrument "sounded unnatural", so none of them can quietly come back:
// a decay that collapsed with pitch (E6 rang a twentieth of E2), an attack
// whose harmonic balance was a fresh random draw per note, velocity that made
// a note duller as it got louder, a pickup comb sitting at twice its position,
// and fold-back from the clippers 27dB under a hi-gain note. Plus the things
// a string model must simply get right: tuning, boundedness, and silence
// after the note is gone.

const SR = 48000;
const Q = 128;
const AMP = { clean: 0, tweed: 1, brit: 2, hi: 3, jazz: 4, di: 5, ac: 6, lead: 7 };
const CAB = { "4x12": 0, "2x12": 1, "1x12": 2, "1x8": 3, di: 4 };
const PK = { single: 0, hum: 1, p90: 2 };
const SLIDER = { harm: "drive", timb: "tone", morph: "bloom", decay: "sustain" };

function makeProcessor() {
  const prelude = `
    globalThis.sampleRate = ${SR};
    globalThis.currentFrame = 0;
    globalThis.currentTime = 0;
    globalThis.registerProcessor = (n, c) => { globalThis.__P = c; };
    class AudioWorkletProcessor { constructor() { this.port = { onmessage: null, postMessage() {} }; } }
    globalThis.AudioWorkletProcessor = AudioWorkletProcessor;
  `;
  const Cls = new Function(`${prelude}${guitarProcessorSource()}\n return globalThis.__P;`)();
  const inst = new Cls();
  const params = {};
  for (const d of Cls.parameterDescriptors) params[d.name] = Float32Array.of(d.defaultValue);
  return { inst, params, nid: 0 };
}

/** A rig: worklet params by name, plus amp / cab / pickup by their panel names. */
function rig(p = {}) {
  const g = makeProcessor();
  for (const [k, v] of Object.entries(p)) if (k in g.params) g.params[k][0] = v;
  g.inst.port.onmessage({ data: { type: "set", amp: AMP[p.amp ?? "clean"], cab: CAB[p.cab ?? "di"], pkupType: PK[p.pkupt ?? "hum"] } });
  return g;
}

/** A famous tone as a rig: every panel key and the four sliders. */
function tone(name, extra = {}) {
  const t = guitarTone(name);
  const p = { amp: t.gtamp, cab: t.gtcab, pkupt: t.gtpkupt };
  for (const [k, v] of Object.entries(t)) {
    const name = SLIDER[k] ?? (k.startsWith("gt") ? k.slice(2) : null);
    if (name && typeof v === "number") p[name] = v;
  }
  return rig({ ...p, ...extra });
}

function note(g, midi, when, dur, vel = 1) {
  g.inst.port.onmessage({ data: { type: "note", when, id: ++g.nid, note: midi, freq: 440 * Math.pow(2, (midi - 69) / 12), dur, vel, glide: 0 } });
}

function render(g, seconds) {
  const n = Math.ceil(seconds * SR / Q) * Q;
  const out = new Float32Array(n);
  const outs = [[new Float32Array(Q)]];
  for (let b = 0; b * Q < n; b++) {
    outs[0][0].fill(0);
    globalThis.currentFrame = b * Q;
    g.inst.process([], outs, g.params);
    out.set(outs[0][0], b * Q);
  }
  return out;
}

const rms = (a, from = 0, to = a.length) => {
  let s = 0; for (let i = from; i < to; i++) s += a[i] * a[i];
  return Math.sqrt(s / Math.max(1, to - from));
};
const peak = (a) => { let p = 0; for (const v of a) { const x = Math.abs(v); if (x > p) p = x; } return p; };
const db = (x) => 20 * Math.log10(Math.max(1e-12, x));
const sec = (t) => Math.round(t * SR);

/** Magnitude of one frequency over a window (Goertzel). */
function tone_at(a, f, from, to) {
  const w = 2 * Math.PI * f / SR, c = 2 * Math.cos(w);
  let s1 = 0, s2 = 0;
  for (let i = from; i < to; i++) { const s0 = a[i] + c * s1 - s2; s2 = s1; s1 = s0; }
  return Math.hypot(s1 - s2 * Math.cos(w), s2 * Math.sin(w)) * 2 / (to - from);
}

/** Pitch in cents off f0, from the period that best autocorrelates. */
function centsOff(a, f0, from) {
  const P0 = SR / f0, W = Math.round(P0 * 4);
  const corr = (p) => { let s = 0; for (let i = from; i < from + W; i++) s += a[i] * a[i + p]; return s; };
  let best = -Infinity, bp = Math.round(P0);
  for (let p = Math.floor(P0 * 0.96); p <= Math.ceil(P0 * 1.04); p++) { const s = corr(p); if (s > best) { best = s; bp = p; } }
  const y1 = corr(bp - 1), y2 = corr(bp), y3 = corr(bp + 1);
  const d = 0.5 * (y1 - y3) / (y1 - 2 * y2 + y3);
  return 1200 * Math.log2(P0 / (bp + (Number.isFinite(d) ? d : 0)));
}

/** T60 in seconds: the slope of the rms envelope (20ms windows) from 5 to 35dB under its peak. */
function t60(a) {
  const W = sec(0.02), env = [];
  for (let i = 0; i + W <= a.length; i += W) env.push(db(rms(a, i, i + W)));
  const pk = Math.max(...env), ip = env.indexOf(pk);
  let i1 = -1, i2 = env.length - 1;
  for (let i = ip; i < env.length; i++) { if (i1 < 0 && env[i] <= pk - 5) i1 = i; if (env[i] <= pk - 35) { i2 = i; break; } }
  const slope = (env[i2] - env[i1]) / ((i2 - i1) * 0.02);
  return -60 / slope;
}

/** Hann-windowed power spectrum. */
function spectrum(a, from, N) {
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = (a[from + i] || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit;
    if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; }
  }
  for (let s = 2; s <= N; s <<= 1) {
    const h = s >> 1, th = -2 * Math.PI / s;
    for (let k = 0; k < N; k += s) for (let j = 0; j < h; j++) {
      const wr = Math.cos(th * j), wi = Math.sin(th * j);
      const tr = wr * re[k + j + h] - wi * im[k + j + h], ti = wr * im[k + j + h] + wi * re[k + j + h];
      re[k + j + h] = re[k + j] - tr; im[k + j + h] = im[k + j] - ti; re[k + j] += tr; im[k + j] += ti;
    }
  }
  const pw = new Float64Array(N / 2);
  for (let i = 0; i < N / 2; i++) pw[i] = re[i] * re[i] + im[i] * im[i];
  return pw;
}

/** Energy off the harmonic series of f0, in dB relative to the total. */
function offHarmonicDb(a, from, f0) {
  const N = 32768, pw = spectrum(a, from, N);
  let harm = 0, tot = 0;
  for (let i = 1; i < pw.length; i++) {
    const f = i * SR / N; if (f < 100) continue;
    tot += pw[i];
    const k = Math.round(f / f0);
    if (k >= 1 && Math.abs(f - k * f0) < 25) harm += pw[i];
  }
  return 10 * Math.log10((tot - harm) / tot);
}

/** Brightness: energy above 1kHz against the total, in dB. */
function brightness(a, from) {
  const N = 8192, pw = spectrum(a, from, N);
  let hi = 0, tot = 0;
  for (let i = 1; i < pw.length; i++) { tot += pw[i]; if (i * SR / N >= 1000) hi += pw[i]; }
  return 10 * Math.log10(hi / tot);
}

/** Where the partial nearest n*f0 actually sits, in cents off it. */
function partialOff(a, f0, n, from, to, span = 80) {
  let best = 0, bc = 0;
  for (let c = -span; c <= span; c += 0.5) { const m = tone_at(a, n * f0 * 2 ** (c / 1200), from, to); if (m > best) { best = m; bc = c; } }
  return bc;
}

test("tuning: the fundamental within a cent across four octaves, stiff or not", () => {
  // The fundamental's own frequency, not an autocorrelation pitch: a stiff
  // string's upper partials run sharp by design (below), and an
  // autocorrelation reads that stretch as the whole note being sharp.
  for (const stiff of [0, 0.25, 0.5]) {
    for (const midi of [40, 52, 64, 76, 88]) {
      const g = rig({ drive: 0, sustain: 0.8, stiff, vib: 0, symp: 0 });
      note(g, midi, 0, 3);
      const a = render(g, 1.2);
      const off = partialOff(a, 440 * 2 ** ((midi - 69) / 12), 1, sec(0.4), sec(1.0), 30);
      assert.ok(Math.abs(off) < 1.5, `midi ${midi} stiff ${stiff}: ${off.toFixed(2)} cents`);
    }
  }
});

test("a wound string's partials run sharp, a plain string's barely: inharmonicity by string", () => {
  // Partial n sits at n*f0*sqrt(1 + B*n*n). At the default stiffness the low
  // E is a wound string at B ~ 2.5e-4 (its 8th partial ~14 cents sharp) and
  // the high E a plain one at B ~ 2.5e-5 (under 2 cents on the 8th). The two
  // fixed allpasses this replaced left every partial dead harmonic.
  const want = (B, n) => 1200 * Math.log2(Math.sqrt(1 + B * n * n));
  const lowE = rig({ drive: 0, sustain: 1, stiff: 0.25, tone: 1 }); note(lowE, 40, 0, 3);
  const a = render(lowE, 1);
  for (const n of [4, 6, 8, 10]) {
    const got = partialOff(a, 82.41, n, sec(0.1), sec(0.6));
    assert.ok(Math.abs(got - want(2.5e-4, n)) < 5, `low E partial ${n}: ${got.toFixed(1)} cents sharp, law says ${want(2.5e-4, n).toFixed(1)}`);
  }
  const highE = rig({ drive: 0, sustain: 1, stiff: 0.25, tone: 1 }); note(highE, 64, 0, 3);
  const b = render(highE, 1);
  const h8 = partialOff(b, 329.63, 8, sec(0.1), sec(0.6));
  assert.ok(h8 > -1 && h8 < 4, `high E partial 8: ${h8.toFixed(1)} cents (plain string, nearly harmonic)`);
  const stiff0 = rig({ drive: 0, sustain: 1, stiff: 0, tone: 1 }); note(stiff0, 40, 0, 3);
  const c = render(stiff0, 1);
  assert.ok(Math.abs(partialOff(c, 82.41, 8, sec(0.1), sec(0.6))) < 3, "stiff 0 is a mathematical string");
});

test("a note decays in two stages: fast at first, then the long ring", () => {
  // Two polarizations: the plane the pickup senses is lost into the bridge
  // faster than the plane across it. One line gave one exponential — the
  // envelope fell in a dead straight line from the first 50ms to the last.
  for (const sustain of [0.4, 0.8]) {
    const g = rig({ drive: 0, sustain, bloom: 0, stiff: 0, symp: 0, vib: 0 });
    note(g, 45, 0, 8);
    const a = render(g, 4);
    const lvl = (t) => db(rms(a, sec(t), sec(t + 0.05)));
    const early = (lvl(0.05) - lvl(0.35)) / 0.3;      // dB/s over the first stage
    const late = (lvl(1.5) - lvl(2.5)) / 1.0;         // dB/s on the tail
    assert.ok(early > late * 1.4, `sustain ${sustain}: first stage ${early.toFixed(0)}dB/s, tail ${late.toFixed(0)}dB/s`);
    assert.ok(late > 2, `sustain ${sustain}: the tail still decays (${late.toFixed(1)}dB/s)`);
  }
});

test("decay is a time, not a count of periods: E6 rings at least half as long as E2", () => {
  // It was a per-lap gain: at the default sustain E2 rang 1.6s and E6 0.08s.
  for (const sustain of [0.4, 1]) {
    const T = {};
    for (const midi of [40, 64, 88]) {
      const g = rig({ drive: 0, sustain, bloom: 0, symp: 0, vib: 0 });
      note(g, midi, 0, 12);
      T[midi] = t60(render(g, 12));
    }
    assert.ok(T[88] > T[40] * 0.5, `sustain ${sustain}: E2 ${T[40].toFixed(2)}s, E6 ${T[88].toFixed(2)}s`);
    assert.ok(T[40] > T[88], `a high note still rings a little less: E2 ${T[40].toFixed(2)}s, E6 ${T[88].toFixed(2)}s`);
  }
});

test("the sustain slider is a T60 in seconds", () => {
  const at = (sustain) => { const g = rig({ drive: 0, sustain, bloom: 0, symp: 0, vib: 0 }); note(g, 52, 0, 12); return t60(render(g, 12)); };
  const s0 = at(0), s4 = at(0.4), s1 = at(1);
  assert.ok(s0 > 0.5 && s0 < 1.3, `sustain 0: ${s0.toFixed(2)}s`);
  assert.ok(s4 > 1.8 && s4 < 4, `sustain 0.4: ${s4.toFixed(2)}s`);
  assert.ok(s1 > 5, `sustain 1: ${s1.toFixed(2)}s`);
});

test("the attack is the same note twice, not a fresh roll of the dice", () => {
  // The noise burst made identical notes differ by 3dB in their first 100ms.
  // What is left is deliberate: a few percent of pick position and hardness
  // per note, under a decibel, so a run of equal notes is not one sample
  // eight times.
  const levels = [];
  for (let k = 0; k < 5; k++) { const g = rig({ drive: 0 }); note(g, 64, 0, 1); levels.push(db(rms(render(g, 0.3), 0, sec(0.1)))); }
  assert.ok(Math.max(...levels) - Math.min(...levels) < 0.8, `attack levels: ${levels.map(l => l.toFixed(2)).join(" ")}`);
});

test("harder is louder AND brighter", () => {
  // It came out duller as it got louder: the clean amp and the output safety
  // were clipping the burst.
  // Bloom off: the feedback is gated by the string's own level, so a loud
  // note takes more of the speaker's (lowpassed) air than a quiet one, which
  // is the one way a harder hit is legitimately rounder.
  const at = (vel) => { const g = rig({ drive: 0, tone: 1, sag: 0, amp: "jazz", bloom: 0 }); note(g, 52, 0, 2, vel); const a = render(g, 0.5); return { lvl: db(rms(a, 0, sec(0.3))), b: brightness(a, sec(0.01)) }; };
  const soft = at(0.3), hard = at(1);
  assert.ok(hard.lvl > soft.lvl + 8, `level: soft ${soft.lvl.toFixed(1)} hard ${hard.lvl.toFixed(1)}`);
  assert.ok(hard.b > soft.b + 2, `brightness: soft ${soft.b.toFixed(1)} hard ${hard.b.toFixed(1)}dB above 1kHz`);
});

test("drive 0 is clean: a single note stays under the first stage's knee on every amp", () => {
  // Measured as the crest the clipper would have flattened: a note's peak
  // against its own rms stays what the string produced (DI cab, clipping
  // would pull the peak down toward the rms).
  const ref = (() => { const g = rig({ drive: 0, amp: "jazz", sag: 0, mast: 0.2 }); note(g, 52, 0, 1); const a = render(g, 0.5); return db(peak(a)) - db(rms(a, 0, sec(0.3))); })();
  for (const amp of ["clean", "tweed", "brit", "hi", "jazz"]) {
    const g = rig({ drive: 0, amp, sag: 0, mast: 0.2 }); note(g, 52, 0, 1); const a = render(g, 0.5);
    const crest = db(peak(a)) - db(rms(a, 0, sec(0.3)));
    assert.ok(crest > ref - 2.5, `${amp}: crest ${crest.toFixed(1)}dB vs ${ref.toFixed(1)} unclipped`);
  }
});

test("a hard pluck starts sharp and settles", () => {
  const g = rig({ drive: 0, pnoise: 1, sustain: 0.8, stiff: 0 });
  note(g, 45, 0, 3, 1);
  const a = render(g, 1);
  const early = centsOff(a, 110, sec(0.005)), late = centsOff(a, 110, sec(0.4));
  assert.ok(early > 5 && early < 25, `early: ${early.toFixed(1)} cents`);
  assert.ok(Math.abs(late) < 1, `settled: ${late.toFixed(1)} cents`);
  const soft = rig({ drive: 0, pnoise: 0.2, sustain: 0.8, stiff: 0 });
  note(soft, 45, 0, 3, 0.4);
  assert.ok(centsOff(render(soft, 1), 110, sec(0.005)) < 2, "a soft touch barely bends");
});

test("the pickup's comb sits at its position: a pickup at 1/8 notches the 8th harmonic", () => {
  // It was at 2p, which put this notch on the 4th.
  // The pick at 0.4 combs the 5th and 10th and nothing else this reads (at
  // 0.3 it sat on the 7th, next door to the 8th being looked for).
  const g = rig({ drive: 0, pkup: 0.125, pick: 0.4, sustain: 1, tone: 1, stiff: 0 });
  note(g, 45, 0, 3);
  const a = render(g, 1);
  // A short window: the two polarizations beat at n times their split on
  // partial n, so a half-second read of the 7th can land on a null of its own.
  const h = (n) => db(tone_at(a, 110 * n, sec(0.05), sec(0.25)));
  // The tap is an integer sample, so the notch lands near the 8th rather than
  // on it; what is asserted is a dip there and none at the 4th.
  const dip = (n) => (h(n - 1) + h(n + 1)) / 2 - h(n);
  assert.ok(dip(8) > 2, `a dip at the 8th: h7 ${h(7).toFixed(0)} h8 ${h(8).toFixed(0)} h9 ${h(9).toFixed(0)}`);
  assert.ok(dip(4) < 2, `none at the 4th: h3 ${h(3).toFixed(0)} h4 ${h(4).toFixed(0)} h5 ${h(5).toFixed(0)}`);
});

test("the oversampled amp keeps fold-back far under a hi-gain note", () => {
  // Without it this was -27dB: a fizz off the harmonic series. Measured -49.
  const g = rig({ amp: "hi", cab: "4x12", drive: 0.9, sustain: 1, bloom: 0, stiff: 0, symp: 0, vib: 0 });
  note(g, 69, 0, 3);
  const off = offHarmonicDb(render(g, 1.2), sec(0.3), 440);
  assert.ok(off < -45, `off-harmonic energy ${off.toFixed(1)}dB`);
});

test("a chord is a strum: six notes at one instant land one after another", () => {
  const g = rig({ drive: 0, sustain: 0.6 });
  for (const n of [40, 47, 52, 56, 59, 64]) note(g, n, 0, 1);
  const a = render(g, 0.2);
  const one = rig({ drive: 0, sustain: 0.6 });
  note(one, 40, 0, 1);
  const b = render(one, 0.2);
  // First sound within a millisecond; for its first 4ms the chord is the
  // low string alone (a downstroke); and the chord's full level only after
  // the pick has crossed all six.
  let first = -1; for (let i = 0; i < a.length; i++) if (Math.abs(a[i]) > 1e-4) { first = i; break; }
  assert.ok(first >= 0 && first < sec(0.001), `first sound at ${first}`);
  const early = rms(a, 0, sec(0.004)), earlyOne = rms(b, 0, sec(0.004));
  assert.ok(Math.abs(db(early) - db(earlyOne)) < 0.5, `the first 4ms is one string: ${early.toFixed(3)} vs ${earlyOne.toFixed(3)} alone`);
  const full = rms(a, sec(0.04), sec(0.05)), fullOne = rms(b, sec(0.04), sec(0.05));
  assert.ok(full > fullOne * 1.5, `full ${full.toFixed(3)} vs one string ${fullOne.toFixed(3)}`);
});

test("a chord is laid on the strings as a hand would: an open E is 0 2 2 1 0 0", () => {
  const g = rig({ drive: 0 });
  for (const n of [40, 47, 52, 56, 59, 64]) note(g, n, 0, 1);
  render(g, 0.1);
  const frets = g.inst.voices.map((v) => Math.round(v.fret));
  assert.deepEqual(frets, [0, 2, 2, 1, 0, 0]);
  // A barre an octave up stays in one hand position, low to high.
  const h = rig({ drive: 0 });
  for (const n of [52, 59, 64, 68, 71, 76]) note(h, n, 0, 1);
  render(h, 0.1);
  const f2 = h.inst.voices.map((v) => Math.round(v.fret));
  assert.ok(Math.max(...f2) - Math.min(...f2) <= 3, `one hand: ${f2}`);
  assert.ok(Math.min(...f2) >= 10, `up the neck: ${f2}`);
});

test("strums alternate: a chord close after a downstroke is an upstroke, high string first", () => {
  const g = rig({ drive: 0 });
  const chord = [40, 47, 52, 56, 59, 64];
  for (const n of chord) note(g, n, 0, 0.2);
  for (const n of chord) note(g, n, 0.25, 0.2);
  render(g, 0.4);
  const v = g.inst.voices;
  assert.ok(v[5].struckAt < v[0].struckAt, "second chord up");
  assert.ok(v[0].struckAt < sec(0.3), "and it is the second chord");
  // After a pause, down again.
  const h = rig({ drive: 0 });
  for (const n of chord) note(h, n, 0, 0.2);
  for (const n of chord) note(h, n, 1.0, 0.2);
  render(h, 1.2);
  const w = h.inst.voices;
  assert.ok(w[0].struckAt > sec(0.9) && w[0].struckAt < w[5].struckAt, "after a pause, down");
});

test("one string, one note: a new fret on a ringing string stops the old note", () => {
  // E2 can only be on the low E, and F2 lands there too: it cuts E2 off.
  const g = rig({ drive: 0, sustain: 0.8 });
  note(g, 40, 0, 0.3);
  note(g, 41, 0.3, 1);
  const a = render(g, 1.0);
  const alone = rig({ drive: 0, sustain: 0.8 });
  note(alone, 40, 0, 1);
  const b = render(alone, 1.0);
  const e2cut = tone_at(a, 82.41, sec(0.5), sec(0.9)), e2ring = tone_at(b, 82.41, sec(0.5), sec(0.9));
  // F2 alone leaks into a read at 82Hz, so that is the floor E2 should sit on.
  const f2 = rig({ drive: 0, sustain: 0.8 });
  note(f2, 41, 0.3, 1);
  const floor = tone_at(render(f2, 1.0), 82.41, sec(0.5), sec(0.9));
  assert.ok(db(e2cut) < db(e2ring) - 12, `E2 under F2 ${db(e2cut).toFixed(1)}dB vs ringing ${db(e2ring).toFixed(1)}dB`);
  assert.ok(db(e2cut) < db(floor) + 3, `E2 under F2 ${db(e2cut).toFixed(1)}dB vs F2's own leak ${db(floor).toFixed(1)}dB`);
  // Two notes on different strings ring together: E2 and B2.
  const h = rig({ drive: 0, sustain: 0.8 });
  note(h, 40, 0, 1);
  note(h, 47, 0.3, 1);
  const c = render(h, 1.0);
  const e2both = tone_at(c, 82.41, sec(0.5), sec(0.9));
  assert.ok(db(e2both) > db(e2ring) - 6, `E2 under B2 rings on: ${db(e2both).toFixed(1)} vs ${db(e2ring).toFixed(1)}`);
});

test("bloom holds a note up without running away, and release still ends it", () => {
  const g = tone("singing lead");
  note(g, 52, 0, 4);
  const a = render(g, 7);
  const held = db(rms(a, sec(3), sec(4))), early = db(rms(a, sec(0.5), sec(1)));
  assert.ok(held > early - 6, `held note is sustained by the feedback: ${early.toFixed(1)} -> ${held.toFixed(1)}dB`);
  assert.ok(peak(a) <= 1, "bounded");
  assert.ok(db(rms(a, sec(6), sec(7))) < held - 20, `and it goes once released: ${db(rms(a, sec(6), sec(7))).toFixed(1)}dB`);
});

test("bloom holds a chord up without turning it into a howl", () => {
  // It fed the cab's sound back into every string: on a cranked plexi a held
  // chord lost its lows by 20dB and the 1kHz band took over.
  const low = (bloom) => {
    const g = tone("brit stack", { bloom });
    for (const n of [40, 47, 52, 56, 59, 64]) note(g, n, 0, 1.8);
    const a = render(g, 1.6), pw = spectrum(a, sec(0.8), 32768);
    let lo = 0, hi = 0;
    for (let i = 1; i < pw.length; i++) { const f = i * SR / 32768; if (f < 350) lo += pw[i]; else if (f > 800 && f < 3000) hi += pw[i]; }
    return 10 * Math.log10(lo / hi);
  };
  const off = low(0), on = low(0.9);
  assert.ok(on > -3, `lows over the 1-3kHz band: ${off.toFixed(1)}dB with bloom off, ${on.toFixed(1)}dB on`);
});

test("a released note keeps its pitch: no chirp at the open string", () => {
  const g = rig({ drive: 0.6, amp: "brit", cab: "4x12", symp: 0, fnoise: 1, sustain: 1 });
  note(g, 57, 0, 0.5);                       // A3, fretted on the G or D string
  const a = render(g, 0.8), at = (f) => db(tone_at(a, f, sec(0.52), sec(0.7)));
  assert.ok(at(220) > Math.max(at(196), at(146.83)) + 12, `A3 ${at(220).toFixed(0)}dB, open G ${at(196).toFixed(0)}, open D ${at(146.83).toFixed(0)}`);
});

test("palm mute shortens and darkens", () => {
  const open = tone("brit stack"); note(open, 40, 0, 2);
  const muted = tone("brit stack", { mute: 0.8 }); note(muted, 40, 0, 2);
  const ao = render(open, 1), am = render(muted, 1);
  assert.ok(db(rms(am, sec(0.4), sec(0.6))) < db(rms(ao, sec(0.4), sec(0.6))) - 15, "muted note is gone where the open one still rings");
  assert.ok(brightness(am, sec(0.02)) < brightness(ao, sec(0.02)) - 2, "and it is darker");
});

test("every famous tone renders finite and bounded at every register", () => {
  for (const name of GUITAR_TONE_NAMES) {
    const g = tone(name);
    for (const n of [28, 40, 52, 64, 76, 88, 96]) note(g, n, 0, 1);
    const a = render(g, 1.5);
    for (const v of a) assert.ok(Number.isFinite(v), `${name}: non-finite sample`);
    assert.ok(peak(a) <= 1, `${name}: peak ${peak(a)}`);
  }
});

test("the famous tones land at comparable levels: no preset is 10dB off the pack", () => {
  // Over the chord's first 150ms: some tones are short by design (funk,
  // palm-muted chug) and a longer window would only measure that.
  const lv = GUITAR_TONE_NAMES.map((name) => { const g = tone(name); for (const n of [40, 47, 52, 56, 59, 64]) note(g, n, 0, 1.5); return db(rms(render(g, 0.3), 0, sec(0.15))); });
  const mid = lv.slice().sort((x, y) => x - y)[lv.length >> 1];
  for (let i = 0; i < lv.length; i++) assert.ok(Math.abs(lv[i] - mid) < 10, `${GUITAR_TONE_NAMES[i]}: ${lv[i].toFixed(1)}dB vs median ${mid.toFixed(1)}`);
});

test("a stopped note is silent: the string switches itself off", () => {
  const g = rig({ drive: 0, sustain: 0.2, bloom: 0 });
  note(g, 64, 0, 0.2);
  const a = render(g, 4);
  assert.ok(rms(a, sec(3), sec(4)) < 1e-5, `tail rms ${rms(a, sec(3), sec(4))}`);
  assert.ok(g.inst.voices.every(v => !v.active), "every string retired");
});

// ---- the hands ------------------------------------------------------------
// The processor's randomness (pick jitter, the scrape, the squeak's noise) is
// Math.random, so two renders compared sample for sample run on one seed.
function seeded(fn) {
  const R = Math.random;
  let s = 12345;
  Math.random = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  try { return fn(); } finally { Math.random = R; }
}
function diffRms(a, b, from, to) { let s = 0; for (let i = from; i < to; i++) s += (a[i] - b[i]) ** 2; return Math.sqrt(s / (to - from)); }
function noteLeg(g, midi, when, dur, vel = 1) {
  g.inst.port.onmessage({ data: { type: "note", when, id: ++g.nid, note: midi, freq: 440 * Math.pow(2, (midi - 69) / 12), dur, vel, glide: 0, legato: true } });
}

test("a velocity at or under 0.1 is a dead note: a chk as loud as a pick, gone at once", () => {
  const g = rig({ drive: 0.3 }); note(g, 52, 0, 0.5, 0.08); const a = render(g, 0.5);
  const h = rig({ drive: 0.3 }); note(h, 52, 0, 0.5, 0.8); const b = render(h, 0.5);
  const pa = peak(a.subarray(0, sec(0.03))), pb = peak(b.subarray(0, sec(0.03)));
  assert.ok(db(pa) > db(pb) - 6, `the chk ${db(pa).toFixed(1)}dB vs a played note ${db(pb).toFixed(1)}dB`);
  const ta = rms(a, sec(0.06), sec(0.1)), tb = rms(b, sec(0.06), sec(0.1));
  assert.ok(db(ta) < db(tb) - 40, `60ms in: dead ${db(ta).toFixed(1)}dB, played ${db(tb).toFixed(1)}dB`);
});

test("the open strings ring in sympathy, and the control sets how much", () => {
  const after = (symp) => {
    const g = rig({ drive: 0, symp, fnoise: 0, sustain: 0.6 });
    note(g, 57, 0, 1, 0.9);
    const a = render(g, 2.2);
    return [rms(a, sec(0.2), sec(0.8)), rms(a, sec(1.3), sec(1.8))];
  };
  const [, none] = after(0), [n3, s3] = after(0.3), [, s1] = after(1);
  assert.ok(db(none) < -85, `nothing rings on with sympathy off: ${db(none).toFixed(1)}dB`);
  assert.ok(db(s3) > db(n3) - 52 && db(s3) < db(n3) - 25, `default: ${(db(s3) - db(n3)).toFixed(1)}dB under the note`);
  assert.ok(db(s1) > db(s3) + 6, `more at the top: ${db(s1).toFixed(1)} vs ${db(s3).toFixed(1)}`);
});

test("a hammer-on carries the string on: a tied note onto the same string is not picked", () => {
  const g = rig({ drive: 0 }); note(g, 57, 0, 0.5); noteLeg(g, 59, 0.5, 0.5); const a = render(g, 1);
  const h = rig({ drive: 0 }); note(h, 57, 0, 0.5); note(h, 59, 0.5, 0.5); const b = render(h, 1);
  const ha = rms(a, sec(0.5), sec(0.52)), pa = rms(b, sec(0.5), sec(0.52));
  assert.ok(db(ha) < db(pa) - 8, `hammered ${db(ha).toFixed(1)}dB vs picked ${db(pa).toFixed(1)}dB`);
  assert.ok(Math.abs(partialOff(a, 246.94, 1, sec(0.6), sec(0.95), 30)) < 3, "and it sounds the new note");
  assert.equal(g.inst.voices.filter((v) => v.active && !v.sym).length, 1, "both notes on one string");
});

test("vibrato starts after a moment, on a held fretted note only", () => {
  const offs = (vib, midi, f0) => {
    const g = rig({ drive: 0, vib, symp: 0 }); note(g, midi, 0, 3); const a = render(g, 2.2);
    const o = []; for (let t = 1.2; t < 2.0; t += 0.05) o.push(partialOff(a, f0, 1, sec(t), sec(t + 0.05), 50));
    return [partialOff(a, f0, 1, sec(0.1), sec(0.3), 50), Math.max(...o) - Math.min(...o)];
  };
  const [early, swing] = offs(1, 57, 220);
  assert.ok(Math.abs(early) < 3, `still at first: ${early}`);
  assert.ok(swing > 10, `then it moves: ${swing} cents`);
  assert.ok(offs(0, 57, 220)[1] < 4, "no vibrato at 0");
  assert.ok(offs(1, 45, 110)[1] <= offs(0, 45, 110)[1] + 1, "an open string has no finger on it");
});

test("finger noise: a squeak when the hand jumps on the wound strings, a thump at a release", () => {
  const shift = (fnoise) => seeded(() => {
    const g = rig({ drive: 0.3, fnoise, symp: 0 });
    for (const n of [43, 50, 55, 59, 62, 67]) note(g, n, 0, 0.4, 0.6);
    for (const n of [48, 55, 60, 64, 67, 72]) note(g, n, 0.4, 0.5, 0.6);
    return render(g, 1);
  });
  const quiet = shift(0), sq = shift(0.35);
  assert.equal(diffRms(sq, quiet, 0, sec(0.4)), 0, "nothing before the move");
  const d = diffRms(sq, quiet, sec(0.4), sec(0.5)), c = rms(quiet, sec(0.4), sec(0.5));
  assert.ok(db(d) > db(c) - 40 && db(d) < db(c) - 12, `squeak ${(db(d) - db(c)).toFixed(1)}dB under the chord`);
  const lift = (fnoise) => seeded(() => {
    const g = rig({ drive: 0.3, fnoise, symp: 0 }); note(g, 57, 0, 0.5, 0.9); return render(g, 1);
  });
  const l0 = lift(0), l1 = lift(0.35);
  assert.equal(diffRms(l1, l0, 0, sec(0.5)), 0, "nothing while the note is held");
  const r = diffRms(l1, l0, sec(0.5), sec(0.56)), n = rms(l0, sec(0.2), sec(0.45));
  assert.ok(db(r) > db(n) - 55 && db(r) < db(n) - 20, `release ${(db(r) - db(n)).toFixed(1)}dB under the note`);
});

test("the di amp is no amp: the pickup straight out, at an amp's level, and no drive", () => {
  const peakOf = (p) => { const g = rig({ ...p, cab: "di" }); note(g, 52, 0, 0.5, 1); return peak(render(g, 0.6)); };
  const di = peakOf({ amp: "di", drive: 0 });
  const clean = peakOf({ amp: "clean", drive: 0 });
  assert.ok(di > 0.3 && di < 0.85, `di peaks at ${di.toFixed(3)}`);
  assert.ok(Math.abs(db(di) - db(clean)) < 6, `di ${db(di).toFixed(1)}dB, clean ${db(clean).toFixed(1)}dB`);
  // the drive knob is the amp's; with no amp it does nothing
  assert.ok(Math.abs(db(peakOf({ amp: "di", drive: 1 })) - db(di)) < 2, "drive does nothing with no amp (the pick varies a little note to note)");
});
