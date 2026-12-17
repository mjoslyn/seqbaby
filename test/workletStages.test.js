import assert from "node:assert/strict";
import test from "node:test";

import { STAGE_PRELUDE, STAGE_SOURCES } from "../public/js/stageSources.js";
import {
  HARMONIZER_SEMIS, PUMP_RATES, TAPESTOP_EVERY, TAPESTOP_LENGTH, WORKLET_STAGE_KEYS, WORKLET_STAGE_SPECS,
  workletStageDefaults, workletStageRowHtml,
} from "../public/js/fxStageSpecs.js";
import { defaultFxConfig } from "../public/js/soundDefaults.js";
import {
  AUTOMATION_TARGETS, FX_STAGE_KEYS, FX_STAGE_LEVEL_KEY, FX_STAGE_LABELS, LFO_KEYS, canModulateKey, fxLanePath,
} from "../public/js/constants.js";
import { addTrack, newSong, setFx } from "../public/js/songBuilder.js";

// The eight worklet stages, rendered in Node with the transport's step clock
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
