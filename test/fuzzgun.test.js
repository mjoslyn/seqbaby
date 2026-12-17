import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  FUZZGUN_KNOBS, FUZZGUN_PATTERN_NAMES, fuzzgunPatternIndex, fuzzgunProcessorSource, fuzzgunRateLabel,
} from "../public/js/fuzzgun.js";
import { FUZZGUN_PATTERNS, FUZZGUN_RATES, defaultFxConfig } from "../public/js/soundDefaults.js";
import {
  FX_STAGE_KEYS, FX_STAGE_LEVEL_KEY, LFO_KEYS, AUTOMATION_TARGETS, fxLanePath, canModulateKey,
} from "../public/js/constants.js";
import { newSong, addTrack, setFx, summarize } from "../public/js/songBuilder.js";

// The fuzz gun, rendered in Node with the transport's step clock posted to it
// the way transport.js does (repeat.test.js's harness).

const SR = 48000;
const Q = 128;
const STEP = 0.125;                 // 120bpm sixteenths
const SPS = Math.round(STEP * SR);  // 6000 samples a step

function make(pattern = 0) {
  const prelude = `
    globalThis.sampleRate = ${SR};
    globalThis.registerProcessor = (n, c) => { globalThis.__P = c; };
    class AudioWorkletProcessor { constructor() { this.port = { onmessage: null, postMessage() {} }; } }
    globalThis.AudioWorkletProcessor = AudioWorkletProcessor;
  `;
  const Cls = new Function(`${prelude}${fuzzgunProcessorSource()}\n return globalThis.__P;`)();
  return new Cls({ processorOptions: { pattern } });
}

const D = defaultFxConfig().fuzzgun;
const KNOBS = Object.fromEntries(FUZZGUN_KNOBS.map((k) => [k, D[k]]));
const rateKnob = (steps) => FUZZGUN_RATES.indexOf(steps) / (FUZZGUN_RATES.length - 1);
const send = (p, data) => p.port.onmessage({ data });

function render(p, secs, feed, knobs = {}, { clock = true } = {}) {
  const n = Math.round(secs * SR);
  const L = new Float32Array(n), R = new Float32Array(n);
  const ins = [[new Float32Array(Q), new Float32Array(Q)]];
  const outs = [[new Float32Array(Q), new Float32Array(Q)]];
  const params = Object.fromEntries(Object.entries({ ...KNOBS, ...knobs }).map(([k, v]) => [k, Float32Array.of(v)]));
  let posted = 0;
  for (let b = 0; b * Q < n; b++) {
    const now = b * Q / SR;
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
const db = (x) => 20 * Math.log10(Math.max(1e-9, x));
const sine = (hz, amp = 0.3) => (i) => amp * Math.sin(2 * Math.PI * hz * i / SR);
function tone(a, hz, from, to) {
  const w = 2 * Math.PI * hz / SR, c = 2 * Math.cos(w);
  let s1 = 0, s2 = 0;
  for (let i = from; i < to; i++) { const s0 = a[i] + c * s1 - s2; s2 = s1; s1 = s0; }
  return 2 * Math.sqrt(s1 * s1 + s2 * s2 - c * s1 * s2) / (to - from);
}
// The level in each step-long window, gate open or shut.
function perStep(a, steps, sub = 1) {
  const w = SPS / sub, out = [];
  for (let s = 0; s < steps * sub; s++) out.push(rms(a, s * w, (s + 1) * w));
  return out;
}

test("the tables: defaults, patterns, knobs, rates", () => {
  assert.equal(FX_STAGE_LEVEL_KEY.fuzzgun, "wet");
  assert.ok(FX_STAGE_KEYS.includes("fuzzgun"));
  assert.equal(D.wet, 0, "off until it is turned up");
  for (const k of FUZZGUN_KNOBS) assert.ok(D[k] >= 0 && D[k] <= 1, k);
  assert.deepEqual(FUZZGUN_PATTERN_NAMES, Object.keys(FUZZGUN_PATTERNS));
  assert.equal(fuzzgunPatternIndex({ pattern: "gallop" }), FUZZGUN_PATTERN_NAMES.indexOf("gallop"));
  assert.equal(fuzzgunPatternIndex({ pattern: "nope" }), 0);
  assert.equal(fuzzgunRateLabel(D.rate), "1/32");
  assert.equal(fuzzgunRateLabel(rateKnob(1)), "1/16");
  assert.ok(src().includes("registerProcessor"));
  assert.ok(!/`|\$\{/.test(fuzzgunProcessorSource().split("\n").slice(3).join("\n")), "no backtick or dollar-brace in the processor");
});
function src() { return fuzzgunProcessorSource(); }

test("the shots land on the grid: open for the gate, shut between", () => {
  const p = make();
  const { L } = render(p, 1, sine(220), { rate: rateKnob(1), gate: 0.5 });
  // A 1/16 shot open for its first half (0.06 + 0.94 * 0.5 = 53%).
  const halves = perStep(L, 8, 4);
  for (let s = 1; s < 8; s++) {
    const on = halves[s * 4], off = halves[s * 4 + 3];
    assert.ok(on > 0.05, `step ${s} fires (${on})`);
    assert.ok(off < on * 0.01, `step ${s} is shut at its end (${off} vs ${on})`);
  }
});

test("the rate picks the shot length", () => {
  for (const steps of [0.5, 2]) {
    const p = make();
    const { L } = render(p, 1.5, sine(220), { rate: rateKnob(steps), gate: 0.4, zap: 0, laser: 0, spray: 0 });
    // Count shots: rising edges of the windowed level.
    const w = 120, lv = [];
    for (let i = SR * 0.25; i + w < L.length; i += w) lv.push(rms(L, i, i + w));
    let shots = 0;
    for (let i = 1; i < lv.length; i++) if (lv[i] > 0.03 && lv[i - 1] <= 0.03) shots++;
    const want = (1.25 / STEP) / steps;
    assert.ok(Math.abs(shots - want) <= 2, `${steps} steps a shot: ${shots} shots, wanted ${want}`);
  }
});

test("the patterns rest the shots they say", () => {
  const p = make(FUZZGUN_PATTERN_NAMES.indexOf("gallop"));
  const { L } = render(p, 1.5, sine(220), { rate: rateKnob(1), gate: 0.5, spray: 0 });
  const steps = perStep(L, 12);
  for (let s = 0; s < 12; s++) {
    const fires = FUZZGUN_PATTERNS.gallop[s % 4] === 1;
    if (fires) assert.ok(steps[s] > 0.03, `step ${s} fires`);
    else assert.ok(steps[s] < 0.003, `step ${s} rests (${steps[s]})`);
  }
  // A pattern change is a message, taken at once.
  send(p, { type: "pattern", pattern: FUZZGUN_PATTERN_NAMES.indexOf("steady") });
  const { L: L2 } = render(p, 0.5, sine(220), { rate: rateKnob(1), gate: 0.5, spray: 0 }, { clock: false });
  const s2 = perStep(L2, 3);
  assert.ok(s2.every((v) => v > 0.03), "steady fires every shot");
});

test("the fuzz adds harmonics and holds the level", () => {
  const lv = {};
  for (const fuzz of [0, 0.5, 1]) {
    const p = make();
    const { L } = render(p, 1, sine(110, 0.3), { fuzz, gate: 1, zap: 0, laser: 0, octave: 0, tone: 1 });
    const from = SR * 0.3, to = SR;
    const f1 = tone(L, 110, from, to), h3 = tone(L, 330, from, to);
    lv[fuzz] = { level: rms(L, from, to), thd3: h3 / f1 };
  }
  assert.ok(lv[0].thd3 < 0.05, `clean at fuzz 0 (${lv[0].thd3})`);
  assert.ok(lv[1].thd3 > 0.2, `fuzzed at 1 (${lv[1].thd3})`);
  for (const f of [0.5, 1]) {
    const d = db(lv[f].level / lv[0].level);
    assert.ok(d > -4 && d < 6, `fuzz ${f} level ${d.toFixed(1)}dB`);
  }
});

test("the octave knob adds the octave up", () => {
  const f2 = {};
  for (const octave of [0, 1]) {
    const p = make();
    const { L } = render(p, 1, sine(110, 0.3), { fuzz: 0.4, octave, gate: 1, zap: 0, laser: 0, tone: 1 });
    f2[octave] = tone(L, 220, SR * 0.3, SR) / tone(L, 110, SR * 0.3, SR);
  }
  assert.ok(f2[1] > f2[0] * 4 && f2[1] > 0.5, `octave ${f2[0]} -> ${f2[1]}`);
});

test("the zap falls: each shot starts bright and ends dark", () => {
  const p = make();
  // White noise in, a long shot, a long fall.
  let seed = 1;
  const noise = () => { seed = (seed * 1103515245 + 12345) >>> 0; return (seed / 4294967296 - 0.5) * 0.6; };
  const { L } = render(p, 1, noise, { rate: rateKnob(4), gate: 1, zap: 1, sweep: 0.5, tone: 0.1, laser: 0, fuzz: 0 });
  const shot = SPS * 4;
  const hi = (from, to) => { let e = 0, x0 = 0; for (let i = from; i < to; i++) { const d = L[i] - x0; x0 = L[i]; e += d * d; } return Math.sqrt(e / (to - from)) / rms(L, from, to); };
  const early = hi(shot + 100, shot + 1300), late = hi(shot * 2 - 3000, shot * 2 - 1000);
  assert.ok(early > late * 2, `bright then dark: ${early.toFixed(3)} -> ${late.toFixed(3)}`);
});

test("the laser rings, and is gone at zero", () => {
  const p = make();
  const { L } = render(p, 1, sine(1000, 0.2), { laser: 1, zap: 0, fuzz: 0, gate: 1, tone: 1, rate: rateKnob(4) });
  const p0 = make();
  const { L: L0 } = render(p0, 1, sine(1000, 0.2), { laser: 0, zap: 0, fuzz: 0, gate: 1, tone: 1, rate: rateKnob(4) });
  const from = SR * 0.25, to = SR * 0.75;
  assert.ok(tone(L, 1000, from, to) < tone(L0, 1000, from, to) * 0.7, "ring mod takes the carrier's tone down");
});

test("spray skips shots, the same ones every time", () => {
  const shotsOf = () => {
    const p = make();
    const { L } = render(p, 2, sine(220), { rate: rateKnob(1), gate: 0.5, spray: 1 });
    return perStep(L, 16).map((v) => v > 0.03);
  };
  const a = shotsOf(), b = shotsOf();
  assert.deepEqual(a, b, "deterministic");
  const fired = a.filter(Boolean).length;
  assert.ok(fired > 4 && fired < 15, `some skipped (${fired} of 16)`);
});

test("stopped, it free-runs; silent in, silent out; bounded", () => {
  const p = make();
  const { L } = render(p, 0.6, sine(220), { rate: rateKnob(1), gate: 0.3 }, { clock: false });
  const st = perStep(L, 4, 2);
  assert.ok(st[2] > 0.03 && st[3] < 0.003, "fires and rests at 120 with no clock");
  const q = make();
  const { L: S } = render(q, 1, () => 0, { fuzz: 1, zap: 1, laser: 1 });
  assert.equal(Math.max(...S.map(Math.abs)), 0, "silence");
  const r = make();
  const { L: B, R: BR } = render(r, 1, sine(60, 1), { fuzz: 1, zap: 1, octave: 1, laser: 1, gate: 1 });
  for (const a of [B, BR]) for (let i = 0; i < a.length; i++) assert.ok(Number.isFinite(a[i]) && Math.abs(a[i]) <= 1, "bounded");
});

test("wired: LFO, lanes, markup, builder", () => {
  assert.ok(LFO_KEYS.includes("fuzzgun"));
  for (const k of FUZZGUN_KNOBS) {
    assert.ok(LFO_KEYS.includes(`fuzzgun_${k}`), k);
    assert.ok(AUTOMATION_TARGETS[`fx.fuzzgun.${k}`], k);
    assert.ok(canModulateKey("dm:silverbox", `fuzzgun_${k}`), k);
  }
  assert.deepEqual(fxLanePath("fx.fuzzgun"), ["fxConfig", "fuzzgun", "wet"]);
  const markup = readFileSync(new URL("../app/studioMarkup.ts", import.meta.url), "utf8");
  for (const k of ["wet", "pattern", ...FUZZGUN_KNOBS]) assert.ok(markup.includes(`fx-fuzzgun-${k}`), k);
  for (const n of FUZZGUN_PATTERN_NAMES) assert.ok(markup.includes(`<option value="${n}"`), n);
  const song = newSong();
  addTrack(song, { engine: "dm:hellsine" });
  setFx(song, 0, "fuzzgun", { wet: 1, pattern: "gallop", zap: 0.8 });
  const t = song.tracks[0];
  assert.equal(t.fxConfig.fuzzgun.pattern, "gallop");
  assert.equal(t.fxConfig.fuzzgun.zap, 0.8);
  assert.throws(() => setFx(song, 0, "fuzzgun", { pattern: "spray" }));
  assert.ok(summarize(song));
});
