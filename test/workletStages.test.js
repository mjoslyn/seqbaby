import assert from "node:assert/strict";
import test from "node:test";

import { STAGE_PRELUDE, STAGE_SOURCES } from "../public/js/stageSources.js";
import {
  HARMONIZER_SEMIS, MUTANT_STEPS, PUMP_RATES, TAPEECHO_STEPS, TAPESTOP_EVERY, TAPESTOP_LENGTH, WORKLET_STAGE_KEYS, WORKLET_STAGE_SPECS,
  workletStageDefaults, workletStageRowHtml,
} from "../public/js/fxStageSpecs.js";
import { defaultFxConfig } from "../public/js/soundDefaults.js";
import {
  AUTOMATION_TARGETS, FX_STAGE_KEYS, FX_STAGE_LEVEL_KEY, FX_STAGE_LABELS, LFO_KEYS, canModulateKey, fxLanePath,
} from "../public/js/constants.js";
import { addTrack, newSong, setFx } from "../public/js/songBuilder.js";

// The worklet stages, rendered in Node with the transport's step clock
// and the track's notes posted to them the way the rack posts them.

const SR = 48000;
const Q = 128;
const STEP = 0.125;
const SPS = Math.round(STEP * SR);

function make(key, set = {}) {
  const prelude = `
    globalThis.sampleRate = ${SR};
    globalThis.__P = {};
    globalThis.registerProcessor = (n, c) => { globalThis.__P[n] = c; };
    class AudioWorkletProcessor { constructor() { this.port = { onmessage: null, postMessage() {} }; } }
    globalThis.AudioWorkletProcessor = AudioWorkletProcessor;
  `;
  const P = new Function(`${prelude}${STAGE_PRELUDE}${STAGE_SOURCES[key]}\n return globalThis.__P;`)();
  const Cls = P[`sq-ws-${key}`];
  const sel = Object.fromEntries(Object.entries(WORKLET_STAGE_SPECS[key].selects).map(([k, v]) => [k, v[1]]));
  return new Cls({ processorOptions: { set: { ...sel, ...set } } });
}
const send = (p, data) => p.port.onmessage({ data });

function render(key, p, secs, feed, knobs = {}, { clock = true, at } = {}) {
  const D = workletStageDefaults()[key];
  const n = Math.round(secs * SR);
  const L = new Float32Array(n), R = new Float32Array(n);
  const ins = [[new Float32Array(Q), new Float32Array(Q)]];
  const outs = [[new Float32Array(Q), new Float32Array(Q)]];
  const params = {};
  for (const k of Object.keys(WORKLET_STAGE_SPECS[key].knobs)) params[k] = Float32Array.of(knobs[k] ?? D[k]);
  let posted = 0;
  for (let b = 0; b * Q < n; b++) {
    const now = b * Q / SR;
    if (at) at(now, p, params);
    if (clock) {
      for (;;) {
        const t = posted * STEP;
        if (t > now + 0.1) break;
        send(p, { type: "clock", time: t, step: posted, stepDur: STEP });
        posted++;
      }
    }
    for (let i = 0; i < Q; i++) { const v = feed(b * Q + i); ins[0][0][i] = v; ins[0][1][i] = v; }
    outs[0][0].fill(0); outs[0][1].fill(0);
    p.process(ins, outs, params);
    const take = Math.min(Q, n - b * Q);
    L.set(outs[0][0].subarray(0, take), b * Q);
    R.set(outs[0][1].subarray(0, take), b * Q);
  }
  return { L, R };
}

const rms = (a, from = 0, to = a.length) => { let s = 0; for (let i = from; i < to; i++) s += a[i] * a[i]; return Math.sqrt(s / Math.max(1, to - from)); };
const db = (x) => 20 * Math.log10(Math.max(1e-12, x));
const sine = (hz, amp = 0.3) => (i) => amp * Math.sin(2 * Math.PI * hz * i / SR);
let seed = 7;
const noise = (amp = 0.3) => () => { seed = (seed * 1103515245 + 12345) >>> 0; return (seed / 4294967296 - 0.5) * 2 * amp; };
function tone(a, hz, from, to) {
  const w = 2 * Math.PI * hz / SR, c = 2 * Math.cos(w);
  let s1 = 0, s2 = 0;
  for (let i = from; i < to; i++) { const s0 = a[i] + c * s1 - s2; s2 = s1; s1 = s0; }
  return 2 * Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - c * s1 * s2)) / (to - from);
}
// Energy in a band: Goertzel magnitudes summed at the window's resolution.
function band(a, lo, hi, from, to) {
  const step = SR / (to - from);
  let e = 0;
  for (let f = lo; f <= hi; f += step) e += tone(a, f, from, to) ** 2;
  return Math.sqrt(e);
}
const zc = (a, from, to) => { let z = 0; for (let i = from + 1; i < to; i++) if ((a[i - 1] < 0) !== (a[i] < 0)) z++; return z; };
const at = (list, v) => list.indexOf(v) / (list.length - 1);
const bounded = (...arrs) => { for (const a of arrs) for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i]) || Math.abs(a[i]) > 1.5) return false; return true; };

test("the specs: every stage wired the same way", () => {
  const D = defaultFxConfig();
  for (const key of WORKLET_STAGE_KEYS) {
    const s = WORKLET_STAGE_SPECS[key];
    assert.equal(FX_STAGE_LEVEL_KEY[key], "wet", key);
    assert.ok(FX_STAGE_KEYS.includes(key), key);
    assert.equal(FX_STAGE_LABELS[key], s.label);
    assert.equal(D[key].wet, 0, `${key} off at rest`);
    assert.ok(LFO_KEYS.includes(key) && AUTOMATION_TARGETS[`fx.${key}`], key);
    assert.deepEqual(fxLanePath(`fx.${key}`), ["fxConfig", key, "wet"]);
    for (const k of Object.keys(s.knobs)) {
      assert.match(k, /^[a-z]+$/, `${key}.${k}`);
      assert.ok(D[key][k] >= 0 && D[key][k] <= 1, `${key}.${k}`);
      assert.ok(LFO_KEYS.includes(`${key}_${k}`), `${key}_${k}`);
      assert.ok(AUTOMATION_TARGETS[`fx.${key}.${k}`], `fx.${key}.${k}`);
      assert.ok(canModulateKey("dm:silverbox", `${key}_${k}`), `${key}_${k}`);
      assert.deepEqual(fxLanePath(`fx.${key}.${k}`), ["fxConfig", key, k]);
    }
    const html = workletStageRowHtml(key);
    for (const k of ["wet", ...Object.keys(s.knobs), ...Object.keys(s.selects)]) assert.ok(html.includes(`fx-${key}-${k}"`), `${key} ${k}`);
    assert.ok(!/`|\$\{/.test(STAGE_SOURCES[key]), `${key}: no backtick or dollar-brace in its source`);
  }
});

test("every stage: silent in, silent out; loud in, bounded out", () => {
  for (const key of WORKLET_STAGE_KEYS) {
    const p = make(key);
    const { L, R } = render(key, p, 0.5, () => 0);
    assert.ok(rms(L) < 1e-6 && rms(R) < 1e-6, `${key} silent`);
    const q = make(key);
    const hot = {};
    for (const k of Object.keys(WORKLET_STAGE_SPECS[key].knobs)) hot[k] = 1;
    const o = render(key, q, 1.5, sine(55, 0.95), hot);
    assert.ok(bounded(o.L, o.R), `${key} bounded at every knob up`);
  }
});

test("tape stop: slows to silence on the bar line, and back", () => {
  const p = make("tapestop");
  // Every bar, a four-step stop, no spin.
  const { L } = render("tapestop", p, 2.6, sine(440), { every: at(TAPESTOP_EVERY, 1), length: at(TAPESTOP_LENGTH, 4), spin: 0, chance: 1 });
  const bar = 16 * SPS;
  const live = zc(L, SPS * 2, SPS * 6) / 4;
  const slowing = zc(L, bar - 4 * SPS + SPS, bar - 2 * SPS) / 2;
  assert.ok(slowing < live * 0.8 && slowing > live * 0.2, `the pitch falls: ${live} -> ${slowing} crossings a step`);
  assert.ok(rms(L, bar - SPS / 8, bar) < rms(L, SPS, 3 * SPS) * 0.1, "silent at the bar line");
  assert.ok(Math.abs(db(rms(L, bar + SPS, bar + 3 * SPS) / rms(L, SPS, 3 * SPS))) < 1, "live again after it");
  // The brake: pulled is a stop, let go is back.
  const b = make("tapestop");
  const { L: B } = render("tapestop", b, 1.6, sine(440), { every: 0, length: at(TAPESTOP_LENGTH, 2), spin: 0.2 }, {
    clock: false, at: (now, _p, prm) => { prm.brake[0] = now > 0.3 && now < 0.9 ? 1 : 0; },
  });
  const ref = rms(B, 0, 0.25 * SR);
  assert.ok(rms(B, 0.7 * SR, 0.88 * SR) < ref * 0.05, "braked to a halt");
  assert.ok(rms(B, 1.4 * SR, 1.6 * SR) > ref * 0.7, "spun back up");
});

test("pump: the level ducks on each beat and recovers", () => {
  const p = make("pump");
  const { L } = render("pump", p, 2, sine(220), { rate: at(PUMP_RATES, 4), depth: 1, release: 0.3 });
  const beat = 4 * SPS;
  const early = rms(L, 2 * beat + 200, 2 * beat + 1200), late = rms(L, 3 * beat - 1500, 3 * beat - 200);
  assert.ok(early < late * 0.4, `ducked on the beat: ${early.toFixed(3)} vs ${late.toFixed(3)}`);
  const g = make("pump", { shape: "gate" });
  const { L: G } = render("pump", g, 2, sine(220), { rate: at(PUMP_RATES, 4), depth: 1 });
  assert.ok(rms(G, 2 * beat + beat * 0.6, 2 * beat + beat * 0.95) < rms(G, 2 * beat + 300, 2 * beat + beat * 0.45) * 0.05, "the gate shuts the second half");
});

test("resonator: rings at its notes", () => {
  const p = make("resonator", { tune: "fixed", chord: "unison" });
  const { L } = render("resonator", p, 1.5, noise(0.2), { decay: 0.7, bright: 0.7, pitch: 0.5 });
  const c3 = 130.81;
  assert.ok(tone(L, c3, SR * 0.5, SR * 1.5) > 4 * tone(L, c3 * 1.25, SR * 0.5, SR * 1.5), "fixed: C3");
  const q = make("resonator", { chord: "unison" });
  send(q, { type: "notes", time: 0, midis: [57] });
  const { L: N } = render("resonator", q, 1.5, noise(0.2), { decay: 0.7, bright: 0.7 });
  assert.ok(tone(N, 220, SR * 0.5, SR * 1.5) > 4 * tone(N, 261.6, SR * 0.5, SR * 1.5), "notes: A3");
  const lv = db(rms(N, SR * 0.5) / rms(Float32Array.from({ length: SR }, noise(0.2))));
  assert.ok(lv > -18 && lv < 6, `level ${lv.toFixed(1)}dB`);
});

test("harmonizer: a fixed fifth, and a third in key", () => {
  const p = make("harmonizer", { mode: "fixed" });
  send(p, { type: "notes", time: 0, midis: [57] });
  const { L } = render("harmonizer", p, 1, sine(220, 0.2), { first: at(HARMONIZER_SEMIS, 7), second: at(HARMONIZER_SEMIS, 0), detune: 0 });
  const fifth = 220 * Math.pow(2, 7 / 12);
  assert.ok(tone(L, fifth, SR * 0.3, SR) > 0.05, `the fifth is there (${tone(L, fifth, SR * 0.3, SR)})`);
  assert.ok(tone(L, 220, SR * 0.3, SR) > 0.15, "the track is too");
  // In key: C major, the track on A3 (57): a third up in the scale is C4, 3 semitones.
  const q = make("harmonizer");
  send(q, { type: "notes", time: 0, midis: [57], scale: 2741 });
  const { L: K } = render("harmonizer", q, 1, sine(220, 0.2), { first: 0.625, second: 0.5, detune: 0 });
  const c4 = 220 * Math.pow(2, 3 / 12), cs4 = 220 * Math.pow(2, 4 / 12);
  assert.ok(tone(K, c4, SR * 0.3, SR) > 3 * tone(K, cs4, SR * 0.3, SR), "a minor third: the scale's, not a fixed major third");
});

test("ott: quiet up, loud held, flat at zero depth", () => {
  const run = (amp, knobs) => { const p = make("ott"); const { L } = render("ott", p, 1, sine(1000, amp), knobs); return rms(L, SR * 0.5) / (amp / Math.SQRT2); };
  assert.ok(Math.abs(db(run(0.2, { depth: 0 }))) < 0.5, `flat at depth 0: ${db(run(0.2, { depth: 0 })).toFixed(2)}dB`);
  assert.ok(db(run(0.01, { depth: 1, up: 1 })) > 8, `quiet pulled up: ${db(run(0.01, { depth: 1, up: 1 })).toFixed(1)}dB`);
  assert.ok(db(run(0.7, { depth: 1, down: 1 })) < 0, `loud pushed down: ${db(run(0.7, { depth: 1, down: 1 })).toFixed(1)}dB`);
});

test("rotary: fast is a tremolo, stopped is still", () => {
  const depthOf = (speed) => {
    const p = make("rotary");
    const { L } = render("rotary", p, 4, sine(3000, 0.3), { speed, accel: 0, balance: 1 });
    const w = 240, lv = [];
    for (let i = SR * 2; i + w < L.length; i += w) lv.push(rms(L, i, i + w));
    return (Math.max(...lv) - Math.min(...lv)) / Math.max(...lv);
  };
  assert.ok(depthOf(1) > 0.3, `fast moves: ${depthOf(1).toFixed(2)}`);
  assert.ok(depthOf(0) < 0.05, `stopped is still: ${depthOf(0).toFixed(3)}`);
});

test("shimmer: the tail climbs an octave and dies", () => {
  const p = make("shimmer");
  const burst = (i) => (i < SR * 0.3 ? 0.4 * Math.sin(2 * Math.PI * 440 * i / SR) : 0);
  const { L, R } = render("shimmer", p, 8, burst, { decay: 0.5, amount: 1, interval: 0.5, tone: 0.8, predelay: 0 });
  const ratio = (t0, t1) => band(L, 820, 940, t0 * SR, t1 * SR) / band(L, 400, 480, t0 * SR, t1 * SR);
  const early = ratio(0, 0.25), later = ratio(0.75, 1.25);
  assert.ok(later > early * 1.5 && later > 0.7, `the octave grows: ${early.toFixed(2)} -> ${later.toFixed(2)}`);
  assert.ok(band(L, 1660, 1860, 0.75 * SR, 1.25 * SR) > 3 * band(L, 1660, 1860, 0, 0.25 * SR), "and then the next");
  assert.ok(rms(L, SR * 0.35, SR * 0.6) > 0.01, "a tail");
  assert.ok(rms(L, SR * 7, SR * 8) < rms(L, SR * 0.35, SR * 0.6) * 0.01, "and it dies");
  assert.ok(bounded(L, R));
});

test("talk box: the vowel moves the formants, seq moves the vowel", () => {
  const f1 = (vowel) => { const p = make("talkbox"); const { L } = render("talkbox", p, 1, noise(0.2), { vowel, seq: 0, q: 0.8 }); return [tone(L, 730, SR * 0.3, SR), tone(L, 2290, SR * 0.3, SR)]; };
  const a = f1(0.5), i = f1(1);
  assert.ok(a[0] > i[0] * 2, "a has its F1 near 730");
  assert.ok(i[1] > a[1] * 2, "i has its F2 near 2290");
  const seqd = () => { const p = make("talkbox"); const { L } = render("talkbox", p, 1, noise(0.2), { seq: 1, glide: 0 }); return [0, 1, 2, 3].map((s) => tone(L, 730, (2 + s) * SPS, (3 + s) * SPS)); };
  const s1 = seqd();
  assert.ok(Math.max(...s1) > 2 * Math.min(...s1), "a different vowel each step");
  seed = 7; const x = seqd(); seed = 7; const y = seqd();
  assert.deepEqual(x, y, "the same song says the same thing");
});

test("the builder takes them, selects checked", () => {
  const song = newSong();
  addTrack(song, { engine: "hellsine" });
  setFx(song, 0, "pump", { wet: 1, shape: "trance", depth: 0.9 });
  assert.equal(song.tracks[0].fxConfig.pump.shape, "trance");
  setFx(song, 0, "harmonizer", { wet: 0.5, mode: "fixed" });
  assert.throws(() => setFx(song, 0, "resonator", { chord: "ninth" }));
  assert.throws(() => setFx(song, 0, "ott", { depth: 2 }));
});

// ---- the flanger ----
// Its response with the rack's half and half mix, by sines.
const mixAt = (set, hz) => {
  const dry = sine(hz, 0.2), { L } = render("flanger", make("flanger", set), 0.5, dry, { ...parked, manual: 0.5 });
  return db(rms(L.map((v, i) => 0.5 * (v + dry(i))), SR * 0.25) / (0.2 / Math.SQRT2));
};
const parked = { depth: 0, fbk: 0, width: 0, follow: 0 };
const flangeMs = (m) => 0.35 * Math.pow(12 / 0.35, m);

test("flanger: notches at the delay's odd half harmonics, and minus moves them to the harmonics", () => {
  const f0 = 1000 / flangeMs(0.5), plus = {}, minus = { phase: "minus" }, at = mixAt;
  assert.ok(at(plus, 1.5 * f0) < -12, `plus, notch ${at(plus, 1.5 * f0).toFixed(1)}`);
  assert.ok(at(plus, 2 * f0) > -1.5, `plus, peak ${at(plus, 2 * f0).toFixed(1)}`);
  assert.ok(at(minus, 2 * f0) < -12, `minus, notch ${at(minus, 2 * f0).toFixed(1)}`);
  assert.ok(at(minus, 1.5 * f0) > -1.5, `minus, peak ${at(minus, 1.5 * f0).toFixed(1)}`);
});

test("flanger: the effect path stops at 12.5kHz", () => {
  const lvl = (hz) => db(rms(render("flanger", make("flanger"), 0.5, sine(hz, 0.1), { ...parked, manual: 0.2 }).L, SR * 0.2, SR * 0.5) / (0.1 / Math.SQRT2));
  assert.ok(Math.abs(lvl(1000)) < 0.6, `1k ${lvl(1000).toFixed(1)}dB`);
  assert.ok(lvl(12500) < -4 && lvl(12500) > -9, `12.5k ${lvl(12500).toFixed(1)}dB`);
  assert.ok(lvl(18000) < -18, `18k ${lvl(18000).toFixed(1)}dB`);
});

// The delay itself, read off the pitch: a swept delay bends a sine.
const freqs = (a, win) => { const o = []; for (let i = win; i + win <= a.length; i += win) o.push(zc(a, i, i + win) / 2 / (win / SR)); return o; };

test("flanger: the sweep is depth's, at the rate knob's speed, and width takes the sides apart", () => {
  const still = freqs(render("flanger", make("flanger"), 1, sine(2000), { ...parked }).L, 4800);
  assert.ok(Math.max(...still.slice(1)) - Math.min(...still.slice(1)) <= 21, "depth 0 is parked");
  // rate 0.24 is 1Hz: pitch above for half the cycle, below for the other
  const rate = 0.95 / 3.95;
  const { L, R } = render("flanger", make("flanger"), 2.2, sine(2000), { ...parked, depth: 0.6, manual: 0.5, rate, width: 1 });
  const l = freqs(L, 2400), r = freqs(R, 2400);
  const signs = l.map((f) => Math.sign(f - 2000));
  let turns = 0; for (let i = 1; i < signs.length; i++) if (signs[i] !== signs[i - 1]) turns++;
  assert.ok(turns >= 3 && turns <= 6, `about two turns a second (${turns})`);
  const opp = l.filter((f, i) => Math.sign(f - 2000) !== Math.sign(r[i] - 2000)).length / l.length;
  assert.ok(opp > 0.75, `the sides go opposite ways (${opp.toFixed(2)})`);
  const m = render("flanger", make("flanger"), 0.5, sine(2000), { depth: 0.6, width: 0 });
  for (let i = 0; i < m.L.length; i += 7) assert.equal(m.L[i], m.R[i]);
});

test("flanger: regeneration rings, howls at the top, and always dies", () => {
  const burst = (i) => (i < 2400 ? noise(0.4)() : 0);
  const tail = (fbk, set) => {
    const { L } = render("flanger", make("flanger", set), 8, burst, { ...parked, manual: 0.7, fbk });
    assert.ok(bounded(L));
    return (t) => db(rms(L, SR * t, SR * (t + 0.05)));
  };
  assert.ok(tail(0)(0.3) < -100);
  const howl = tail(1);
  assert.ok(howl(0.5) > -50, `still going (${howl(0.5).toFixed(0)}dB)`);
  assert.ok(howl(7.5) < -70, `and gone (${howl(7.5).toFixed(0)}dB)`);
  // the level holds as it is turned up
  const lvl = (fbk) => db(rms(render("flanger", make("flanger"), 2, noise(0.2), { fbk }).L, SR * 0.5));
  for (const f of [0.3, 0.6, 0.9, 1]) assert.ok(Math.abs(lvl(f) - lvl(0)) < 4, `fbk ${f}: ${(lvl(f) - lvl(0)).toFixed(1)}dB`);
});

test("flanger: double is the long delay, and changing over does not click", () => {
  const first = (set) => { const { L } = render("flanger", make("flanger", set), 0.2, (i) => (i === 0 ? 0.8 : 0), { ...parked, manual: 0.5 }); let k = 0; for (let i = 0; i < L.length; i++) if (Math.abs(L[i]) > Math.abs(L[k])) k = i; return k / SR * 1000; };
  assert.ok(Math.abs(first({}) - flangeMs(0.5)) < 0.15, `flange ${first({}).toFixed(2)}ms`);
  assert.ok(Math.abs(first({ mode: "double" }) - 12 * Math.sqrt(50 / 12)) < 0.3, `double ${first({ mode: "double" }).toFixed(2)}ms`);
  const p = make("flanger");
  let a = 0;
  const { L } = render("flanger", p, 1, sine(220), { manual: 0.4 }, { at: (t) => {
    if (t >= 0.4 && a === 0) { a = 1; send(p, { type: "set", set: { mode: "double" } }); }
    if (t >= 0.7 && a === 1) { a = 2; send(p, { type: "set", set: { phase: "minus" } }); }
  } });
  let worst = 0; for (let i = SR * 0.1; i < L.length; i++) worst = Math.max(worst, Math.abs(L[i] - L[i - 1]));
  assert.ok(worst < 0.05, `largest step ${worst.toFixed(3)}`);
});

test("flanger: follow lets a louder track push the delay shorter", () => {
  // The envelope moves the delay by itself (depth 0): the peak of a click ridden
  // on a loud low tone comes out sooner than on a quiet one.
  const lag = (amp) => {
    const p = make("flanger"), at0 = Math.round(0.5 * SR);
    const go = (click) => render("flanger", make("flanger"), 0.55, (i) => amp * Math.sin(2 * Math.PI * 60 * i / SR) + (click && i === at0 ? 0.05 : 0), { ...parked, manual: 0.8, follow: 1 }).L;
    const a = go(true), b = go(false);
    let k = at0; for (let i = at0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > Math.abs(a[k] - b[k])) k = i;
    return (k - at0) / SR * 1000;
  };
  const quiet = lag(0.01), loud = lag(0.35);
  assert.ok(loud < quiet * 0.6, `quiet ${quiet.toFixed(2)}ms, loud ${loud.toFixed(2)}ms`);
});

// One steady cloud with nothing random in it.
const still = { size: 0.6, density: 0.65, position: 0, spray: 0, pitch: 0.5, scatter: 0, reverse: 0, width: 0, fbk: 0, freeze: 0 };
const worstStep = (a, from) => { let w = 0; for (let i = from; i < a.length; i++) w = Math.max(w, Math.abs(a[i] - a[i - 1])); return w; };

test("granulator: still, it is the track at its own level; the level holds across size and density", () => {
  const { L } = render("granulator", make("granulator"), 2, sine(220, 0.2), still);
  assert.ok(Math.abs(db(rms(L, SR) / (0.2 / Math.SQRT2))) < 2, `${db(rms(L, SR) / (0.2 / Math.SQRT2)).toFixed(1)}dB`);
  for (const shape of ["smooth", "pluck", "swell", "flat"]) for (const size of [0.6, 0.8, 1]) for (const density of [0.7, 1]) {
    const o = render("granulator", make("granulator", { shape }), 3, noise(0.2), { ...still, size, density, spray: 0.6, width: 0.6 });
    const lvl = db(Math.hypot(rms(o.L, SR), rms(o.R, SR)) / Math.SQRT2 / (0.2 / Math.sqrt(3)));
    assert.ok(Math.abs(lvl) < 4, `${shape} size ${size} density ${density}: ${lvl.toFixed(1)}dB`);
  }
});

test("granulator: pitch moves the grains, and the width spreads them", () => {
  const { L } = render("granulator", make("granulator"), 2, sine(300, 0.2), { ...still, pitch: 0.75 });
  assert.ok(band(L, 580, 620, SR, 2 * SR) > 8 * band(L, 280, 320, SR, 2 * SR), "an octave up");
  const diff = (width) => { const { L: a, R: b } = render("granulator", make("granulator"), 2, noise(0.2), { ...still, spray: 0.5, width }); return rms(a.map((x, i) => x - b[i]), SR) / rms(a, SR); };
  assert.ok(diff(0) < 1e-6 && diff(1) > 0.3, `width ${diff(1).toFixed(2)}`);
});

test("granulator: on sync a grain starts on each note value, reading whole steps back", () => {
  // A click on every fourth step, read back two steps later by a grain a step.
  const click = (i) => (i % (4 * SPS) >= 200 && i % (4 * SPS) < 260 ? 0.8 : 0);
  const { L } = render("granulator", make("granulator", { sync: "sync", shape: "flat" }), 3, click, { ...still, size: 0.4, density: 4 / 7, position: 2 / 16 });
  for (const s of [2, 6, 10, 14]) assert.ok(rms(L, s * SPS + 150, s * SPS + 350) > 0.1, `step ${s}`);
  for (const s of [4, 5, 7, 8, 9, 11]) assert.ok(rms(L, s * SPS, (s + 1) * SPS) < 0.005, `step ${s} is quiet`);
  const go = () => render("granulator", make("granulator", { sync: "sync" }), 2, sine(200), { spray: 1, reverse: 0.5, scatter: 0.5 }).L;
  assert.deepEqual(go(), go(), "the same song shuffles the same way");
});

test("granulator: freeze holds the sound, without a click, until the transport stops", () => {
  const feed = (i) => (i < 1.5 * SR ? 0.3 * Math.sin(2 * Math.PI * 220 * i / SR) : 0);
  let stopped = false;
  const { L } = render("granulator", make("granulator"), 7, feed, { ...still, spray: 0.3 }, { clock: false, at: (t, p, prm) => {
    prm.freeze[0] = t > 1.3 ? 1 : 0;
    if (t > 5 && !stopped) { stopped = true; send(p, { type: "stop" }); }
  } });
  assert.ok(rms(L, 4 * SR, 5 * SR) > 0.1, "still sounding 3s after the track went quiet");
  assert.ok(rms(L, 6 * SR) < 1e-6, "and quiet once stopped");
  assert.ok(worstStep(L, 100) < 0.05, `largest step ${worstStep(L, 100).toFixed(3)}`);
  // let go and pulled again over a running track
  const { L: M } = render("granulator", make("granulator"), 5, sine(220), { ...still, spray: 0.3, reverse: 0.4 }, { at: (t, _p, prm) => { prm.freeze[0] = Math.floor(t / 0.7) % 2; } });
  assert.ok(worstStep(M, 100) < 0.06, `largest step ${worstStep(M, 100).toFixed(3)}`);
  // on from the start it still finds something to hold
  const { L: S } = render("granulator", make("granulator"), 4, feed, { ...still, freeze: 1 });
  assert.ok(rms(S, 3 * SR) > 0.05);
});

test("granulator: the feedback always dies", () => {
  for (const sync of ["free", "sync"]) for (const size of [0, 0.5, 1]) for (const density of [0.2, 0.6, 1]) for (const spray of [0, 0.05, 0.2, 0.5]) {
    const { L, R } = render("granulator", make("granulator", { sync }), 9, (i) => (i < SR * 0.5 ? 0.6 * Math.sin(2 * Math.PI * 110 * i / SR) : 0), { ...still, sync, size, density, spray, position: 0.2, fbk: 1 });
    assert.ok(bounded(L, R));
    // Grains too short to overlap make a slow echo, so what is held is that it
    // keeps falling, not how far it has got.
    const at = (t) => db(rms(L, t * SR, (t + 1) * SR) / rms(L, 0, SR));
    assert.ok(at(8) < -15 && at(8) < Math.max(-80, at(4) - 5), `${sync} size ${size} density ${density} spray ${spray}: ${at(4).toFixed(0)} then ${at(8).toFixed(0)}dB`);
  }
});

// The tape echo with nothing worn and the tone open, for reading its timing.
const CLEAN_TAPE = { wow: 0, age: 0, drive: 0, tone: 1, lowcut: 0 };
const blip = (len = 480, amp = 0.5) => (i) => (i < len ? amp * Math.sin(2 * Math.PI * 800 * i / SR) : 0);
const onStep = (L, s) => rms(L, Math.round(s * SPS), Math.round(s * SPS) + 600);

test("tape echo: each head lands on its own multiple of the time", () => {
  for (const [heads, want] of Object.entries({ 1: [2], 2: [4], 3: [6], "1+3": [2, 6], all: [2, 4, 6] })) {
    const p = make("tapeecho", { heads });
    const { L } = render("tapeecho", p, 1.2, blip(), { ...CLEAN_TAPE, repeats: 0, time: at(TAPEECHO_STEPS, 2) });
    for (const s of [1, 2, 3, 4, 5, 6, 7]) {
      const v = onStep(L, s);
      assert.ok(want.includes(s) ? v > 0.05 : v < 0.002, `heads ${heads}, step ${s}: ${v.toFixed(4)}`);
    }
  }
  // Free, in milliseconds, whatever the clock says.
  const { L } = render("tapeecho", make("tapeecho", { sync: "free" }), 1, blip(), { ...CLEAN_TAPE, repeats: 0, time: 0 });
  assert.ok(rms(L, 0.04 * SR, 0.05 * SR) > 0.1 && rms(L, 0.02 * SR, 0.039 * SR) < 0.001, "40ms");
});

test("tape echo: every repeat is quieter, darker and thinner than the last", () => {
  const burst = (i) => (i < 2400 ? 0.4 * (Math.sin(2 * Math.PI * 120 * i / SR) + Math.sin(2 * Math.PI * 900 * i / SR) + Math.sin(2 * Math.PI * 4500 * i / SR)) / 3 : 0);
  const { L } = render("tapeecho", make("tapeecho"), 2.5, burst, { ...CLEAN_TAPE, tone: 0.5, lowcut: 0.5, repeats: 0.7, time: 1 });
  const rep = (k) => [120, 900, 4500].map((f) => tone(L, f, k * 4 * SPS, k * 4 * SPS + 2400));
  const a = rep(1), c = rep(3);
  assert.ok(c[1] < a[1] && c[1] > a[1] * 0.1, "it carries on, quieter");
  assert.ok(c[2] / c[1] < a[2] / a[1] * 0.4, "darker");
  assert.ok(c[0] / c[1] < a[0] / a[1] * 0.7, "thinner");
});

test("tape echo: moving the time bends the pitch, then it is back on it", () => {
  const { L } = render("tapeecho", make("tapeecho", { sync: "free" }), 3, sine(440), { ...CLEAN_TAPE, repeats: 0, time: 0.9 }, {
    at: (now, _p, prm) => { prm.time[0] = now > 1.5 ? 0.6 : 0.9; },
  });
  const hz = (t0, t1) => zc(L, Math.round(t0 * SR), Math.round(t1 * SR)) / 2 / (t1 - t0);
  assert.ok(Math.abs(hz(1.2, 1.45) - 440) < 6, `still: ${hz(1.2, 1.45)}`);
  assert.ok(hz(1.52, 1.6) > 600 && hz(1.52, 1.6) < 900, `shorter is a speeding tape: ${hz(1.52, 1.6)}`);
  assert.ok(Math.abs(hz(2.6, 2.95) - 440) < 6, `settled: ${hz(2.6, 2.95)}`);
  let jump = 0;
  for (let i = SR; i < L.length; i++) jump = Math.max(jump, Math.abs(L[i] - L[i - 1]));
  assert.ok(jump < 0.3 * 2 * Math.PI * 900 / SR * 1.5, `no click: ${jump.toFixed(4)}`);
  // Wow moves a held note; without it the note is still.
  const wob = (wow) => { const { L: x } = render("tapeecho", make("tapeecho"), 4, sine(1000), { ...CLEAN_TAPE, repeats: 0, wow }); const v = []; for (let t = 1; t < 3.8; t += 0.2) v.push(zc(x, Math.round(t * SR), Math.round((t + 0.2) * SR))); return Math.max(...v) - Math.min(...v); };
  assert.ok(wob(0) <= 1 && wob(1) >= 6, `wow: ${wob(0)} ${wob(1)}`);
});

test("tape echo: it runs away while it is fed, and always dies once the track is quiet", () => {
  for (const [heads, age] of [["1", 0.2], ["all", 1]]) {
    const feed = (i) => (i < 4 * SR && i % (4 * SPS) < 2400 ? 0.3 * Math.sin(2 * Math.PI * 500 * i / SR) : 0);
    const { L, R } = render("tapeecho", make("tapeecho", { heads }), 30, feed, { repeats: 1, time: 0.625, age });
    assert.ok(bounded(L, R));
    if (heads === "1") {
      const early = rms(L, 4.5 * SR, 5.5 * SR), late = rms(L, 6.5 * SR, 7.5 * SR);
      assert.ok(late > 0.08 && Math.abs(db(late / early)) < 3, `howling on its own: ${early.toFixed(3)} ${late.toFixed(3)}`);
    }
    assert.ok(rms(L, 29 * SR, 30 * SR) < 1e-4, `heads ${heads}, gone: ${db(rms(L, 29 * SR, 30 * SR)).toFixed(0)}dB`);
  }
  // The same trail however hard it is driven.
  const fall = (drive) => { const { L } = render("tapeecho", make("tapeecho"), 2.6, blip(2400, 0.02), { ...CLEAN_TAPE, drive, repeats: 0.6, time: 1 }); return db(onStep(L, 12) / onStep(L, 8)); };
  assert.ok(Math.abs(fall(0) - fall(1)) < 1.5, `${fall(0).toFixed(1)} ${fall(1).toFixed(1)}`);
});

test("tape echo: feed throws one note, ping crosses the sides, hiss needs something on the tape", () => {
  const notes = (i) => (i % (4 * SPS) < 1200 ? 0.4 * Math.sin(2 * Math.PI * 800 * i / SR) : 0);
  const { L } = render("tapeecho", make("tapeecho"), 2.4, notes, { ...CLEAN_TAPE, repeats: 0, time: at(TAPEECHO_STEPS, 2) }, {
    at: (now, _p, prm) => { const s = now / STEP; prm.feed[0] = s >= 3.5 && s < 5.5 ? 1 : 0; },
  });
  assert.ok(onStep(L, 6) > 0.1 && onStep(L, 2) < 0.01 && onStep(L, 10) < 0.002, "only the note at step 4");
  const pp = render("tapeecho", make("tapeecho"), 1.4, blip(), { ...CLEAN_TAPE, repeats: 0.8, ping: 1, time: at(TAPEECHO_STEPS, 2) });
  assert.ok(onStep(pp.L, 2) > 10 * onStep(pp.R, 2) && onStep(pp.R, 4) > 10 * onStep(pp.L, 4), "left, then right");
  const age = render("tapeecho", make("tapeecho"), 20, blip(4800), { repeats: 0.3, age: 1 }).L;
  assert.ok(rms(age, 1 * SR, 1.5 * SR) > 1e-4, "hiss behind the echoes");
  assert.ok(rms(age, 19 * SR, 20 * SR) < 1e-5, "and none after them");
});

const OD_STYLES = WORKLET_STAGE_SPECS.overdrive.selects.style[0];
const od = (sel, knobs, secs = 0.6, feed = sine(440, 0.16)) => render("overdrive", make("overdrive", { speaker: "off", ...sel }), secs, feed, knobs);
const H = (a, n) => tone(a, 440 * n, SR * 0.3, SR * 0.6) / tone(a, 440, SR * 0.3, SR * 0.6);

test("overdrive: six different styles near one level, drive and input", () => {
  const ref = 0.16 * Math.SQRT1_2, prints = [];
  for (const style of OD_STYLES) {
    for (const drive of [0, 0.3, 0.6, 1]) {
      const d = db(rms(od({ style }, { drive }).L, SR * 0.3) / ref);
      assert.ok(Math.abs(d) < 5, `${style} drive ${drive}: ${d.toFixed(1)}dB`);
    }
    prints.push([0.2, 0.5].flatMap((drive) => { const a = od({ style }, { drive }).L; return [2, 3, 4, 5].map((n) => H(a, n)); }));
    assert.ok(H(od({ style: "smooth" }, { drive: 0.8 }).L, 3) > 2 * H(od({ style: "smooth" }, { drive: 0 }).L, 3), "drive");
  }
  for (let i = 0; i < OD_STYLES.length; i++) for (let j = 0; j < i; j++) {
    const far = Math.max(...prints[i].map((v, k) => Math.abs(v - prints[j][k])));
    assert.ok(far > 0.03, `${OD_STYLES[i]} is not ${OD_STYLES[j]}: ${far}`);
  }
  assert.ok(H(od({ style: "smooth" }, { drive: 0.5, input: 0 }).L, 3) < 0.5 * H(od({ style: "smooth" }, { drive: 0.5 }).L, 3), "input down cleans up");
});

test("overdrive: bass, mid, hi, output and the speaker", () => {
  const lvl = (hz, k, sel) => db(rms(od({ style: "smooth", ...sel }, { drive: 0, ...k }, 0.6, sine(hz, 0.02)).L, SR * 0.3));
  for (const [k, hz, other] of [["bass", 50, 3000], ["mid", 750, 60], ["hi", 9000, 200]]) {
    const up = lvl(hz, { [k]: 0.9 }) - lvl(hz, {}), down = lvl(hz, { [k]: 0.1 }) - lvl(hz, {});
    assert.ok(Math.abs(up - 12) < 1.5 && Math.abs(down + 12) < 1.5, `${k} ${up} ${down}`);
    assert.ok(Math.abs(lvl(other, { [k]: 0.9 }) - lvl(other, {})) < 2, `${k} leaves ${other} alone`);
  }
  assert.ok(Math.abs(lvl(440, { output: 0.25 }) - lvl(440, {}) + 7.5) < 0.2, "output");
  const cab = (hz) => lvl(hz, {}, { speaker: "on" }) - lvl(hz, {});
  assert.ok(cab(10000) < -18 && cab(30) < -8 && Math.abs(cab(440)) < 2, `${cab(10000)} ${cab(30)} ${cab(440)}`);
});

test("overdrive: no latency to comb the dry, little aliasing, dies, and swaps style without a click", () => {
  const { L } = od({ style: "bite" }, { drive: 0 }, 0.1, (i) => (i === 1000 ? 0.05 : 0));
  let top = 0; for (let i = 0; i < L.length; i++) if (Math.abs(L[i]) > Math.abs(L[top])) top = i;
  assert.ok(top >= 1000 && top <= 1003, `peak at ${top}`);
  // 5kHz clipped flat: its ninth harmonic folds to 3000 at 48k
  const a = od({ style: "bite" }, { drive: 0.6 }, 0.6, sine(5000, 0.16)).L;
  const alias = db(tone(a, 3000, SR * 0.3, SR * 0.6) / tone(a, 5000, SR * 0.3, SR * 0.6));
  assert.ok(alias < -40, `alias ${alias.toFixed(1)}dB`);
  for (const style of OD_STYLES) {
    const t = od({ style, speaker: "on" }, { drive: 1, bass: 1, mid: 1, hi: 1, input: 1 }, 2, (i) => (i < SR / 2 ? sine(110, 0.9)(i) : 0));
    assert.ok(bounded(t.L, t.R), style);
    assert.equal(rms(t.L, 1.5 * SR), 0, `${style} silent after the note`);
  }
  const jump = (x) => { let m = 0; for (let i = SR * 0.2 | 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i] - x[i - 1])); return m; };
  const still = Math.max(...["smooth", "crunch"].map((style) => jump(od({ style }, { drive: 0.3 }).L)));
  let sent = false;
  const moved = render("overdrive", make("overdrive", { style: "smooth", speaker: "off" }), 0.6, sine(440, 0.16), { drive: 0.3 }, {
    at: (now, p) => { if (!sent && now > 0.3) { sent = true; send(p, { type: "set", set: { style: "crunch", speaker: "on" } }); } },
  }).L;
  assert.ok(jump(moved) < still * 1.6, `swap ${jump(moved)} against ${still}`);
});

const DIST_MODELS = WORKLET_STAGE_SPECS.distortion.selects.model[0];
const distort = (sel, knobs, secs = 0.6, feed = sine(220, 0.16)) => render("distortion", make("distortion", sel), secs, feed, { input: 1, output: 1, contour: 0, ...knobs });
const HD = (a, n) => tone(a, 220 * n, SR * 0.3, SR * 0.6) / tone(a, 220, SR * 0.3, SR * 0.6);

test("distortion: five different models, all near one level", () => {
  const ref = 0.16 * Math.SQRT1_2, prints = [];
  for (const model of DIST_MODELS) {
    for (const drive of [0, 0.3, 0.6, 1]) for (const shape of ["linear", "non-linear 2"]) {
      const d = db(rms(distort({ model, shape }, { drive }).L, SR * 0.3) / ref);
      assert.ok(Math.abs(d) < 5, `${model} ${shape} drive ${drive}: ${d.toFixed(1)}dB`);
    }
    const a = distort({ model }, { drive: 0.5 }).L;
    prints.push([2, 3, 4, 5].map((n) => HD(a, n)));
  }
  for (let i = 0; i < 5; i++) for (let j = 0; j < i; j++) {
    const far = Math.max(...prints[i].map((v, k) => Math.abs(v - prints[j][k])));
    assert.ok(far > 0.03, `${DIST_MODELS[i]} is not ${DIST_MODELS[j]}: ${far}`);
  }
  assert.ok(HD(distort({ model: "soft", shape: "linear" }, { drive: 0 }).L, 3) < 0.08, "soft with no drive is nearly clean");
});

test("distortion: drive, shape, input, contour and output do what they say", () => {
  const soft = (k, shape = "linear") => distort({ model: "soft", shape }, k).L;
  assert.ok(HD(soft({ drive: 0.5 }), 3) > 2 * HD(soft({ drive: 0 }), 3), "drive");
  const sh = ["linear", "non-linear 1", "non-linear 2"].map((s) => HD(soft({ drive: 0 }, s), 3));
  assert.ok(sh[0] < sh[1] && sh[1] < sh[2], `shape ${sh}`);
  assert.ok(HD(soft({ drive: 0.2, input: 0.3 }), 3) < 0.5 * HD(soft({ drive: 0.2 }), 3), "input");
  assert.ok(HD(soft({ drive: 0.8, contour: 0.9 }), 9) < 0.3 * HD(soft({ drive: 0.8 }), 9), "contour");
  const o = db(rms(soft({ output: 0.5 }), SR * 0.3) / rms(soft({ output: 1 }), SR * 0.3));
  assert.ok(Math.abs(o + 12) < 0.2, `output ${o}`);
});

test("distortion: no latency to comb the dry, little aliasing, dies, and swaps model without a click", () => {
  const { L } = distort({ model: "soft" }, { drive: 0 }, 0.1, (i) => (i === 1000 ? 0.05 : 0));
  let top = 0; for (let i = 0; i < L.length; i++) if (Math.abs(L[i]) > Math.abs(L[top])) top = i;
  assert.ok(top >= 1000 && top <= 1003, `peak at ${top}`);
  // 5kHz clipped flat: its ninth harmonic folds to 3000 at 48k
  const a = distort({ model: "dirty" }, { drive: 0.6 }, 0.6, sine(5000, 0.16)).L;
  const alias = db(tone(a, 3000, SR * 0.3, SR * 0.6) / tone(a, 5000, SR * 0.3, SR * 0.6));
  assert.ok(alias < -40, `alias ${alias.toFixed(1)}dB`);
  for (const model of DIST_MODELS) {
    const t = distort({ model, shape: "non-linear 2" }, { drive: 1 }, 2, (i) => (i < SR / 2 ? sine(110, 0.9)(i) : 0));
    assert.ok(bounded(t.L, t.R), model);
    assert.equal(rms(t.L, 1.5 * SR), 0, `${model} silent after the note`);
  }
  const jump = (x) => { let m = 0; for (let i = SR * 0.2 | 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i] - x[i - 1])); return m; };
  const still = Math.max(...["soft", "crunchy"].map((model) => jump(distort({ model }, { drive: 0.3 }).L)));
  let sent = false;
  const moved = render("distortion", make("distortion", { model: "soft" }), 0.6, sine(220, 0.16), { drive: 0.3, input: 1, output: 1, contour: 0 }, {
    at: (now, p) => { if (!sent && now > 0.3) { sent = true; send(p, { type: "set", set: { model: "crunchy" } }); } },
  }).L;
  assert.ok(jump(moved) < still * 1.5, `swap ${jump(moved)} against ${still}`);
});

test("distortion and overdrive: evil and blown keep their octave however hard they are pushed", () => {
  for (const drive of [0.25, 0.5, 1]) {
    for (const shape of ["linear", "non-linear 2"]) {
      assert.ok(HD(distort({ model: "evil", shape }, { drive }).L, 2) > 0.25, `evil ${shape} ${drive}`);
      assert.ok(HD(distort({ model: "dirty", shape }, { drive }).L, 2) < 0.05, `dirty ${shape} ${drive}`);
    }
    assert.ok(H(od({ style: "blown" }, { drive }).L, 2) > 0.25, `blown ${drive}`);
  }
});

test("distortion: at rest it is plainly dirty, on a quiet track too", () => {
  for (const model of DIST_MODELS) {
    const a = render("distortion", make("distortion", { model }), 0.6, sine(440, 0.05)).L;
    const dirt = Math.hypot(...[2, 3, 4, 5].map((n) => HD(a, n)));
    assert.ok(dirt > 0.18, `${model} ${dirt}`);
  }
});

test("distortion and overdrive: a synth bass comes out with more edge, not only louder", () => {
  // A resonant-ish falling saw: highs against the whole, wet and dry.
  let ph = 0, lp = 0, lp2 = 0;
  const x = new Float32Array(SR);
  for (let i = 0; i < SR; i++) {
    const t = (i % 12000) / SR, a = 1 - Math.exp(-2 * Math.PI * (300 + 2200 * Math.exp(-t * 14)) / SR);
    ph = (ph + 65 / SR) % 1; lp += (2 * ph - 1 - lp) * a; lp2 += (lp - lp2) * a; x[i] = 0.1 * lp2 * Math.exp(-t * 5);
  }
  const top = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  for (let i = 0; i < SR; i++) x[i] *= 0.1 / top;
  const edge = (a) => { let h = 0, e = 0, p = 0; const c = 1 - Math.exp(-2 * Math.PI * 2000 / SR); for (let i = 0; i < SR; i++) { p += (a[i] - p) * c; h += (a[i] - p) ** 2; e += a[i] ** 2; } return db(Math.sqrt(h / e)); };
  const dry = edge(x);
  for (const [key, sel] of [["distortion", "model"], ["overdrive", "style"]]) for (const v of WORKLET_STAGE_SPECS[key].selects[sel][0]) {
    const more = edge(render(key, make(key, { [sel]: v }), 1, (i) => x[i] ?? 0).L) - dry;
    assert.ok(more > 1, `${key} ${v}: ${more.toFixed(1)}dB`);
  }
});

test("distortion and overdrive: as loud out as in, a quiet track or a hot one", () => {
  for (const [key, sel] of [["distortion", "model"], ["overdrive", "style"]]) for (const v of WORKLET_STAGE_SPECS[key].selects[sel][0]) for (const amp of [0.04, 0.15, 0.5]) {
    const a = render(key, make(key, { [sel]: v }), 0.6, sine(440, amp)).L;
    const d = db(rms(a, SR * 0.3) / (amp * Math.SQRT1_2));
    assert.ok(Math.abs(d) < 6, `${key} ${v} at ${amp}: ${d.toFixed(1)}dB`);
  }
});

// ---- the mutant ----
const MUT = { cutoff: 0.5, reso: 0, drive: 0, env: 0.5, lfo: 0, gate: 0, trem: 0, width: 0 };   // ~735Hz, nothing moving
const mut = (set, knobs, secs, feed, o) => render("mutant", make("mutant", set), secs, feed, { ...MUT, ...knobs }, o);

test("mutant: a four-pole lowpass with a peak, at the level it was given", () => {
  const lvl = (hz, k) => db(rms(mut({}, k, 0.6, sine(hz, 0.05)).L, SR * 0.3) / (0.05 * Math.SQRT1_2));
  assert.ok(Math.abs(lvl(80)) < 1, `pass ${lvl(80)}`);
  const slope = lvl(3000) - lvl(6000);
  assert.ok(slope > 20 && slope < 28, `slope ${slope}`);
  assert.ok(lvl(735, { reso: 0.7 }) > lvl(735) + 12, "peak");
  for (const drive of [0, 0.5, 1]) { const d = db(rms(mut({}, { cutoff: 0.8, drive }, 0.6, sine(220, 0.15)).L, SR * 0.3) / (0.15 * Math.SQRT1_2)); assert.ok(Math.abs(d) < 8, `drive ${drive}: ${d}`); }
});

test("mutant: the envelope opens the filter on a loud hit, and below the middle shuts it", () => {
  const top = (env, amp) => tone(mut({}, { cutoff: env > 0.5 ? 0.3 : 0.8, env, attack: 0 }, 0.5, sine(2000, amp)).L, 2000, SR * 0.3, SR * 0.5) / amp;
  assert.ok(db(top(0.8, 0.1) / top(0.8, 0.005)) > 20);
  assert.ok(db(top(0.2, 0.1) / top(0.2, 0.005)) < -20);
});

test("mutant: gate opens the same for any hit over the threshold, and shuts the level after it", () => {
  const go = (amp) => mut({ follow: "gate" }, { cutoff: 1, gate: 1, attack: 0.2, release: 0.2 }, 1, (i) => (i < SR / 2 ? sine(300, amp)(i) : sine(300, 0.004)(i))).L;
  const a = go(0.08), b = go(0.3);
  assert.ok(Math.abs(db(rms(b, SR * 0.2, SR * 0.4) / rms(a, SR * 0.2, SR * 0.4) * 0.08 / 0.3)) < 1.5);
  assert.ok(rms(a, SR * 0.8) < 1e-4, "shut");
});

test("mutant: the synced square chops on the grid, and width swaps the sides", () => {
  const k = { cutoff: 1, trem: 1, rate: at(MUTANT_STEPS, 2) };
  const { L, R } = mut({ shape: "square" }, { ...k, width: 1 }, 1.2, sine(440, 0.2));
  const step = (a, s) => rms(a, s * SPS + 1500, (s + 1) * SPS - 500);
  for (let s = 2; s < 8; s++) {
    const [open, shut] = s % 2 ? [R, L] : [L, R];
    assert.ok(step(open, s) > 0.1 && step(shut, s) < 0.005, `step ${s}: ${step(open, s)} ${step(shut, s)}`);
  }
});

test("mutant: linked moves both sides, dual each its own", () => {
  const p = (link) => {
    const q = make("mutant", { link }), prm = Object.fromEntries(Object.entries({ ...workletStageDefaults().mutant, ...MUT, cutoff: 1, gate: 1, attack: 0 }).filter(([, v]) => typeof v === "number").map(([k, v]) => [k, Float32Array.of(v)]));
    let e = 0;
    for (let b = 0; b < 200; b++) {
      const ins = [[new Float32Array(Q), new Float32Array(Q)]], outs = [[new Float32Array(Q), new Float32Array(Q)]];
      for (let i = 0; i < Q; i++) { ins[0][0][i] = sine(300, 0.3)(b * Q + i); ins[0][1][i] = ins[0][0][i] * 0.02; }
      q.process(ins, outs, prm);
      if (b > 150) e = Math.max(e, rms(outs[0][1]));
    }
    return e;
  };
  assert.ok(p("linked") > 5 * p("dual"));
});

test("mutant: whistles at the top of reso in tune, and dies when the track stops", () => {
  const { L } = mut({}, { reso: 1 }, 6, (i) => (i < SR ? noise(0.01)() : i < 1.4 * SR ? 1e-5 : 0));
  const f = zc(L, 52800, 67200) / 0.6;
  assert.ok(Math.abs(12 * Math.log2(f / 734.8)) < 1, `${f}Hz`);
  assert.ok(rms(L, 52800, 67200) > 0.02, "whistles");
  assert.equal(rms(L, 5 * SR), 0);
});
