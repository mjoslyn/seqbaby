import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import {
  LADDER_DEFAULTS, LADDER_NUM_CTLS, LADDER_OSC_NUM_CTLS, LADDER_OSC_SEL_CTLS, LADDER_RANGES, LADDER_SEL_CTLS, LADDER_MODWAVES,
  LADDER_TONE_NAMES, LADDER_WAVES, ladderTone,
} from "../public/js/engineData.js";
import { ladderProcessorSource } from "../public/js/ladder.js";
import { migrateTrackNames } from "../public/js/sessionFormat.js";
import { defaultTrackParams } from "../public/js/soundDefaults.js";
import * as B from "../public/js/songBuilder.js";
import { readCode, realize, sessionToCode, writeTracks } from "../public/js/strudel.js";

// The ladder, rendered outside a browser, as siege.test.js renders the siege.
//
// What is pinned is what ladder.js claims: both oscillators land on the note
// and the ranges and tuning move them as they say; the four waves; hard sync
// keeps osc 1's period and does not alias; the envelope works the filter both
// ways and the VCA, or leaves the VCA to the gate; the modulation reaches the
// pitch, the cutoff and the width only through the wheel; the cutoff is a 24dB
// lowpass that follows the keyboard by the switch; the emphasis costs passband
// and whistles; the mixer overloads; the highpass; the spring rings and then
// stops; mono's three priorities and two triggers; and songs from both
// earlier ladders come in as the nearest thing.

const SR = 48000;
const Q = 128;

function processorClass() {
  const prelude = `
    globalThis.sampleRate = ${SR};
    globalThis.currentFrame = 0;
    globalThis.currentTime = 0;
    globalThis.registerProcessor = (n, c) => { globalThis.__P = c; };
    class AudioWorkletProcessor { constructor() { this.port = { onmessage: null, postMessage() {} }; } }
    globalThis.AudioWorkletProcessor = AudioWorkletProcessor;
  `;
  return new Function(`${prelude}${ladderProcessorSource()}\n return globalThis.__P;`)();
}
const Cls = processorClass();
const PARAM_DEFAULTS = Object.fromEntries(Cls.parameterDescriptors.map(d => [d.name, d.defaultValue]));
// One saw, the filter open, no emphasis, no contour, no drift: the bare oscillator.
const CLEAN = { osc2: 0, emphasis: 0, contour: 0, drift: 0, cutoff: 1, sus: 1 };
const W = Object.fromEntries(LADDER_WAVES.map((w, i) => [w, i]));
const M = Object.fromEntries(LADDER_MODWAVES.map((w, i) => [w, i]));

const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

/** Render on a fresh processor. `events` are [seconds, message] pairs. */
function render({ secs = 1, set = {}, params = {}, notes = [[0.01, 48, 0.5, 1]], events = [] } = {}) {
  const inst = new Cls();
  inst.onMessage({ type: "set", kbd: "off", ...set });
  let id = 0;
  for (const [when, midi, dur, vel, glide] of notes) {
    inst.onMessage({ type: "note", when, id: ++id, note: midi, freq: hz(midi), dur, vel: vel ?? 1, glide: glide ?? 0 });
  }
  const pending = events.slice().sort((a, b) => a[0] - b[0]);
  const P = {};
  for (const [k, v] of Object.entries({ ...PARAM_DEFAULTS, ...params })) P[k] = Float32Array.of(v);
  const n = Math.round(secs * SR);
  const L = new Float32Array(n);
  const outs = [[new Float32Array(Q)]];
  for (let b = 0; b * Q < n; b++) {
    while (pending.length && pending[0][0] * SR <= b * Q) inst.onMessage(pending.shift()[1]);
    globalThis.currentFrame = b * Q;
    inst.process([], outs, P);
    L.set(outs[0][0].subarray(0, Math.min(Q, n - b * Q)), b * Q);
  }
  return { L, inst };
}

const db = (x) => 20 * Math.log10(Math.max(1e-12, x));
function rms(a, t0, t1) {
  const i0 = Math.round(t0 * SR), i1 = Math.round(t1 * SR);
  let s = 0;
  for (let i = i0; i < i1; i++) s += a[i] * a[i];
  return Math.sqrt(s / (i1 - i0));
}
function peak(a, t0 = 0, t1 = a.length / SR) {
  let p = 0;
  for (let i = Math.round(t0 * SR); i < Math.round(t1 * SR); i++) p = Math.max(p, Math.abs(a[i]));
  return p;
}
/** Hann-windowed Goertzel magnitude at f over [t0, t1). */
function tone(a, f, t0, t1) {
  const i0 = Math.round(t0 * SR), n = Math.round(t1 * SR) - i0;
  const w = 2 * Math.PI * f / SR, c = 2 * Math.cos(w);
  let s1 = 0, s2 = 0;
  for (let i = 0; i < n; i++) {
    const win = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n);
    const s0 = a[i0 + i] * win + c * s1 - s2; s2 = s1; s1 = s0;
  }
  const re = s1 - s2 * Math.cos(w), im = s2 * Math.sin(w);
  return Math.sqrt(re * re + im * im) * 2 / n;
}
/** The pitch over [t0, t1), from the rising zero crossings. */
function pitchOf(a, t0, t1) {
  const i0 = Math.round(t0 * SR), i1 = Math.round(t1 * SR);
  let first = -1, last = -1, n = 0;
  for (let i = i0 + 1; i < i1; i++) {
    if (a[i - 1] <= 0 && a[i] > 0) { if (first < 0) first = i; last = i; n++; }
  }
  return n > 1 ? (n - 1) * SR / (last - first) : 0;
}
const cents = (f, ref) => 1200 * Math.log2(f / ref);
const fcOf = (cut) => 30 * Math.pow(2, cut * 9.4);

test("ladder: the tables agree with the processor and the markup", () => {
  const names = Cls.parameterDescriptors.map(d => d.name);
  for (const [k, , , def] of LADDER_NUM_CTLS) {
    assert.ok(names.includes(k), `${k} is not a processor parameter`);
    assert.equal(PARAM_DEFAULTS[k], def, `${k}: the panel default and the processor default differ`);
  }
  // The four track sliders' and the mixer's defaults are the track's own.
  const D = defaultTrackParams();
  assert.deepEqual([PARAM_DEFAULTS.cutoff, PARAM_DEFAULTS.emphasis, PARAM_DEFAULTS.contour, PARAM_DEFAULTS.decay], [D.harm, D.timb, D.morph, D.decay]);
  assert.deepEqual([PARAM_DEFAULTS.osc1, PARAM_DEFAULTS.osc2, PARAM_DEFAULTS.noise], [D.osc1, D.osc2, D.noise]);
  for (const k of Object.keys(LADDER_DEFAULTS)) assert.equal(D[k], LADDER_DEFAULTS[k], `${k}: the track default differs`);
  assert.equal(D.ldrv, 3, "a new track carries the format marker");
  for (const name of LADDER_TONE_NAMES) {
    const t = ladderTone(name);
    for (const k of Object.keys(LADDER_DEFAULTS)) assert.ok(k in t, `${name}: ${k} missing`);
    for (const [k] of [...LADDER_OSC_NUM_CTLS, ...LADDER_OSC_SEL_CTLS]) assert.ok(k in t, `${name}: ${k} missing`);
    for (const [k, , values] of LADDER_SEL_CTLS) assert.ok(values.includes(t[`ldr${k}`]), `${name}: ${k} is ${t[`ldr${k}`]}`);
    for (const [k, , values] of LADDER_OSC_SEL_CTLS) assert.ok(values.includes(t[k]), `${name}: ${k} is ${t[k]}`);
    for (const [k, lo, hi] of LADDER_OSC_NUM_CTLS) assert.ok(t[k] >= lo && t[k] <= hi, `${name}: ${k}`);
    for (const k of ["harm", "timb", "morph", "decay", "osc1", "osc2", "noise"]) assert.ok(t[k] >= 0 && t[k] <= 1, `${name}: ${k}`);
  }
  const src = fs.readFileSync(new URL("../app/studioMarkup.ts", import.meta.url), "utf8");
  const panel = src.match(/const LADDER_PANEL = `([\s\S]*?)`;/)[1];
  for (const [k, lo, hi, def] of [...LADDER_NUM_CTLS.map(c => [`ldr${c[0]}`, c[1], c[2], c[3]]), ...LADDER_OSC_NUM_CTLS.filter(c => /freq$/.test(c[0]))]) {
    const m = panel.match(new RegExp(`class="p-${k}" type="range" min="(-?[\\d.]+)" max="(-?[\\d.]+)" step="[\\d.]+" value="(-?[\\d.]+)"`));
    assert.ok(m, `no knob for ${k}`);
    assert.deepEqual(m.slice(1).map(Number), [lo, hi, def], `${k}: markup range or default differs`);
  }
  for (const [k, def, values] of [...LADDER_SEL_CTLS.map(c => [`ldr${c[0]}`, c[1], c[2]]), ...LADDER_OSC_SEL_CTLS]) {
    const m = panel.match(new RegExp(`<select class="p-${k}"[^>]*>([\\s\\S]*?)</select>`));
    assert.ok(m, `no select for ${k}`);
    const opts = [...m[1].matchAll(/value="([^"]*)"/g)].map(x => x[1]);
    assert.deepEqual(opts, values, `${k}: the options differ from the table`);
    const sel = m[1].match(/value="([^"]*)" selected/);
    assert.equal(sel?.[1], def, `${k}: the markup's default differs`);
  }
  for (const [k, , , def] of LADDER_OSC_NUM_CTLS.filter(c => /range$/.test(c[0]))) {
    const m = panel.match(new RegExp(`<select class="p-${k}"[^>]*>([\\s\\S]*?)</select>`));
    assert.ok(m, `no select for ${k}`);
    const opts = [...m[1].matchAll(/value="(-?\d+)"/g)].map(x => Number(x[1]));
    assert.deepEqual(opts, LADDER_RANGES, `${k}: the ranges differ from the table`);
    assert.equal(Number(m[1].match(/value="(-?\d+)" selected/)?.[1]), def, `${k}: the markup's default differs`);
  }
});

test("ladder: both oscillators land on the note, and the ranges and tuning move them as they say", () => {
  for (const midi of [36, 48, 60, 72]) {
    const { L } = render({ params: CLEAN, notes: [[0.01, midi, 0.5, 1]] });
    assert.ok(Math.abs(cents(pitchOf(L, 0.2, 0.5), hz(midi))) < 2, `${midi}: ${pitchOf(L, 0.2, 0.5)}`);
  }
  const f = hz(48);
  let r = render({ set: { ranges: [0, 1] }, params: { ...CLEAN, osc1: 0, osc2: 0.55, osc2freq: 7 } });
  assert.ok(Math.abs(cents(pitchOf(r.L, 0.2, 0.5), f * 2 * Math.pow(2, 7 / 12))) < 2, "osc 2 at 4' + 7 semitones");
  r = render({ set: { ranges: [-2, 0] }, params: CLEAN });
  assert.ok(Math.abs(cents(pitchOf(r.L, 0.1, 0.5), f / 4)) < 2, "osc 1 at 32'");
  r = render({ params: { ...CLEAN, osc1: 0, osc2: 0.55, osc2freq: 0.1 } });
  assert.ok(Math.abs(cents(pitchOf(r.L, 0.2, 0.5), f) - 10) < 2, "a tenth of a semitone is a detune");
  r = render({ params: { ...CLEAN, tune: 1 } });
  assert.ok(Math.abs(cents(pitchOf(r.L, 0.2, 0.5), f) - 100) < 2, "tune +1");
});

test("ladder: the four waves are what they are", () => {
  const f = hz(48);
  const h = (L, n) => db(tone(L, n * f, 0.2, 0.5));
  const play = (w) => render({ set: { waves: [W[w], 0] }, params: { ...CLEAN, osc1: 0.3 } }).L;
  for (const w of LADDER_WAVES) {
    const L = play(w);
    assert.ok(L.every(Number.isFinite), `${w}: not finite`);
    assert.ok(Math.abs(cents(pitchOf(L, 0.2, 0.5), f)) < 2, `${w}: pitch`);
    const lvl = db(rms(L, 0.2, 0.5));
    assert.ok(lvl > -25 && lvl < -8, `${w}: ${lvl.toFixed(1)}dBFS`);
  }
  let L = play("sawtooth");
  assert.ok(Math.abs((h(L, 1) - h(L, 2)) - 6) < 1.5, `a saw's 2nd harmonic is 6dB under: ${(h(L, 1) - h(L, 2)).toFixed(1)}`);
  L = play("square");
  assert.ok(h(L, 1) - h(L, 2) > 28 && Math.abs((h(L, 1) - h(L, 3)) - 9.5) < 1.5, "a square: odd harmonics, the 3rd 9.5dB under");
  L = play("triangle");
  assert.ok(h(L, 1) - h(L, 3) > 17 && h(L, 1) - h(L, 2) > 28, "a triangle: odd harmonics only, the 3rd 19dB under");
  // 17%: the 6th harmonic (nearest 1/0.17) is the hole in the comb.
  L = play("pulse");
  assert.ok(h(L, 1) - h(L, 2) < 4 && h(L, 6) < h(L, 4) - 8 && h(L, 6) < h(L, 8) - 6, `the narrow pulse: ${[1, 2, 4, 6, 8].map(n => h(L, n).toFixed(0))}`);
});

test("ladder: hard sync holds osc 2 to osc 1's period, moves its colour, and does not alias", () => {
  const f = 440 * Math.pow(2, (60 - 69) / 12);
  const play = (sync, freq, extra = {}, midi = 60) => render({ set: { sync, waves: [W.sawtooth, W.sawtooth], ...extra }, params: { ...CLEAN, osc1: 0, osc2: 0.4, osc2freq: freq }, notes: [[0.01, midi, 0.5, 1]] }).L;
  const free = play(false, 5), tied = play(true, 5), more = play(true, 7);
  assert.ok(db(tone(free, f, 0.2, 0.5)) < db(tone(tied, f, 0.2, 0.5)) - 25, "osc 1's pitch is only there with sync on");
  assert.ok(db(tone(tied, f * Math.pow(2, 5 / 12), 0.2, 0.5)) < db(tone(tied, f, 0.2, 0.5)) - 25, "and osc 2's own is gone");
  let moved = 0;
  for (let n = 2; n < 8; n++) moved = Math.max(moved, Math.abs(db(tone(tied, n * f, 0.2, 0.5)) - db(tone(more, n * f, 0.2, 0.5))));
  assert.ok(moved > 4, `the tuning is a tone colour: ${moved.toFixed(1)}dB`);
  // Between the harmonics of a high note there should be nothing much.
  for (const w of LADDER_WAVES) {
    const hi = play(true, 5, { waves: [W.sawtooth, W[w]] }, 84), F = hz(84);
    let junk = -200;
    for (let n = 0; n < 8; n++) for (const q of [0.3, 0.5, 0.7]) junk = Math.max(junk, db(tone(hi, (n + q) * F, 0.2, 0.5)));
    assert.ok(junk < db(tone(hi, F, 0.2, 0.5)) - 38, `${w}: aliases at ${(junk - db(tone(hi, F, 0.2, 0.5))).toFixed(1)}dB`);
  }
  // The knob reaches three times as far with sync on: at +4 osc 2 runs an octave
  // up, so one of its cycles fits osc 1's exactly twice and the fundamental goes.
  const twice = play(true, 4);
  assert.ok(db(tone(twice, 2 * f, 0.2, 0.5)) > db(tone(twice, f, 0.2, 0.5)) + 25, "sync widens the tuning knob");
  // The envelope's cable: the note starts bright and tears back.
  const env = render({ set: { sync: true }, params: { ...CLEAN, osc1: 0, osc2: 0.4, env2: 0.7, sus: 0, decay: 0.7, atk: 0 }, notes: [[0.01, 48, 0.9, 1]] }).L;
  const hi = (a, b) => db(tone(env, 6 * hz(48), a, b)) - db(tone(env, hz(48), a, b));
  assert.ok(Math.abs(hi(0.03, 0.1) - hi(0.4, 0.6)) > 6, "the sync sweep moves");
});

test("ladder: osc 1 into osc 2's linear fm makes sidebands and keeps the pitch", () => {
  const f = hz(60);
  const play = (fm) => render({ set: { waves: [W.triangle, W.triangle], ranges: [0, 0] }, params: { ...CLEAN, osc1: 0, osc2: 0.4, osc2freq: 7, fm } }).L;
  const g = hz(48) * Math.pow(2, 7 / 12), side = g + hz(48);
  assert.ok(db(tone(play(0.3), side, 0.2, 0.5)) > db(tone(play(0), side, 0.2, 0.5)) + 20, "a sideband at the sum");
  assert.ok(db(tone(play(0.3), g, 0.2, 0.5)) > db(tone(play(0), g, 0.2, 0.5)) - 12, "the carrier is still there");
  assert.ok(play(1).every(Number.isFinite) && f > 0);
});

test("ladder: the cutoff is a 24dB lowpass, and keyboard tracking follows the switch", () => {
  const f = hz(48);
  const h8 = (L) => db(tone(L, 8 * f, 0.2, 0.5)), h1 = (L) => db(tone(L, f, 0.2, 0.5));
  const open = render({ params: CLEAN }).L;
  const half = render({ params: { ...CLEAN, cutoff: 0.5 } }).L;      // fc 780Hz: the 8th harmonic (1046Hz) is above it
  const low = render({ params: { ...CLEAN, cutoff: 0.3 } }).L;       // fc 212Hz
  assert.ok(Math.abs(h1(open) - h1(half)) < 1, "the fundamental under the cutoff is untouched");
  assert.ok(h8(open) - h8(half) > 10, `the 8th harmonic above the cutoff falls: ${(h8(open) - h8(half)).toFixed(1)}dB`);
  // 24dB/oct: two octaves above a 212Hz corner, the 8th (1046Hz, 2.3 octaves up) is ~55dB down.
  assert.ok(h8(open) - h8(low) > 45, `24dB/oct: ${(h8(open) - h8(low)).toFixed(1)}dB`);
  // Tracking: at full, a note an octave up keeps the same spectrum relative to its own fundamental.
  const bright = (L, f0) => db(tone(L, 6 * f0, 0.2, 0.5)) - db(tone(L, f0, 0.2, 0.5));
  for (const [kbd, want] of [["off", 0], ["full", 1]]) {
    const lo = render({ set: { kbd }, params: { ...CLEAN, cutoff: 0.45 }, notes: [[0.01, 48, 0.5, 1]] }).L;
    const hi = render({ set: { kbd }, params: { ...CLEAN, cutoff: 0.45 }, notes: [[0.01, 60, 0.5, 1]] }).L;
    const diff = bright(hi, hz(60)) - bright(lo, hz(48));
    if (want) assert.ok(Math.abs(diff) < 3, `full tracking keeps the colour across an octave: ${diff.toFixed(1)}dB`);
    else assert.ok(diff < -8, `no tracking: the high note is duller by ${(-diff).toFixed(1)}dB`);
  }
  // Half sits between.
  const lo3 = render({ set: { kbd: "1/2" }, params: { ...CLEAN, cutoff: 0.45 }, notes: [[0.01, 48, 0.5, 1]] }).L;
  const hi3 = render({ set: { kbd: "1/2" }, params: { ...CLEAN, cutoff: 0.45 }, notes: [[0.01, 60, 0.5, 1]] }).L;
  const d3 = bright(hi3, hz(60)) - bright(lo3, hz(48));
  assert.ok(d3 < -3 && d3 > -14, `half of the keyboard: ${d3.toFixed(1)}dB`);
});

test("ladder: emphasis costs passband and whistles past three quarters of the knob, in tune at full tracking", () => {
  const f = hz(48);
  const h1 = (e) => db(tone(render({ params: { ...CLEAN, cutoff: 0.5, emphasis: e } }).L, f, 0.2, 0.5));
  const flat = h1(0), mid = h1(0.5), top = h1(1);
  assert.ok(flat - mid > 5 && flat - mid < 12, `half emphasis thins the passband: ${(flat - mid).toFixed(1)}dB`);
  assert.ok(flat - top > 10 && flat - top < 16, `full emphasis thins it more: ${(flat - top).toFixed(1)}dB`);
  // Every oscillator off: nothing below 0.7, a whistle at the cutoff from 0.75.
  const alone = (e, cut = 0.5, kbd = "off", midi = 60) =>
    render({ set: { kbd }, params: { ...CLEAN, osc1: 0, cutoff: cut, emphasis: e }, notes: [[0.01, midi, 1.4, 1]], secs: 1.5 }).L;
  assert.ok(db(rms(alone(0.7), 1, 1.4)) < -60, `no whistle at 0.7: ${db(rms(alone(0.7), 1, 1.4)).toFixed(1)}`);
  const w = alone(0.8);
  assert.ok(db(rms(w, 1, 1.4)) > -24, `a whistle at 0.8: ${db(rms(w, 1, 1.4)).toFixed(1)}`);
  assert.ok(Math.abs(cents(pitchOf(w, 1, 1.4), fcOf(0.5))) < 60, `at the cutoff: ${pitchOf(w, 1, 1.4).toFixed(0)} vs ${fcOf(0.5).toFixed(0)}`);
  assert.ok(peak(w) < 0.6, `bounded by the loop's own tanh: ${peak(w)}`);
  // At full tracking the whistle plays the keyboard: an octave up is an octave up.
  const a = pitchOf(alone(0.9, 0.5, "full", 48), 1, 1.4), b = pitchOf(alone(0.9, 0.5, "full", 60), 1, 1.4);
  assert.ok(Math.abs(cents(b, a) - 1200) < 25, `an octave of keyboard is an octave of whistle: ${cents(b, a).toFixed(0)} cents`);
});

test("ladder: the mixer overloads, and one side before the other", () => {
  const f = hz(48);
  const play = (a, b) => render({ set: { waves: [W.triangle, W.triangle] }, params: { ...CLEAN, cutoff: 0.45, osc1: a, osc2: b } }).L;
  const h = (L, n) => db(tone(L, n * f, 0.2, 0.5)) - db(tone(L, f, 0.2, 0.5));
  // A triangle has no 2nd harmonic: what turns up there is the CP3's lean.
  assert.ok(h(play(0.2, 0), 2) < -32, `quiet is clean: ${h(play(0.2, 0), 2).toFixed(1)}`);
  assert.ok(h(play(1, 1), 2) > h(play(0.2, 0), 2) + 8, `both up full lean over: ${h(play(1, 1), 2).toFixed(1)}`);
  assert.ok(db(rms(play(1, 1), 0.2, 0.5)) - db(rms(play(0.5, 0.5), 0.2, 0.5)) < 4.5, "and the level gives instead of doubling");
  assert.ok(peak(play(1, 1)) < 1);
});

test("ladder: one envelope, on the filter either way and on the VCA or not", () => {
  const f = hz(48);
  const top = (L, a, b) => db(tone(L, 8 * f, a, b)) - db(tone(L, f, a, b));
  const P = { ...CLEAN, cutoff: 0.25, contour: 1, decay: 0.4, sus: 0.1, atk: 0 };
  const up = render({ params: P }).L;
  assert.ok(top(up, 0.02, 0.07) - top(up, 0.4, 0.5) > 25, `opens and closes: ${(top(up, 0.02, 0.07) - top(up, 0.4, 0.5)).toFixed(1)}dB`);
  const down = render({ set: { envneg: true }, params: { ...P, cutoff: 0.8, contour: 0.8, decay: 0.55 } }).L;
  assert.ok(top(down, 0.4, 0.5) - top(down, 0.02, 0.05) > 20, "turned over it shuts and opens");
  const none = render({ params: { ...P, contour: 0 } }).L;
  assert.ok(Math.abs(top(none, 0.02, 0.07) - top(none, 0.4, 0.5)) < 3, "no amount, no sweep");
  // The VCA on the envelope, and on the gate.
  const lvl = (L, a, b) => db(rms(L, a, b));
  const bare = { ...CLEAN, decay: 0.4, sus: 0.2, atk: 0.5 };
  const e = render({ params: bare }).L, g = render({ set: { gate: true }, params: bare }).L;
  assert.ok(lvl(e, 0.02, 0.04) < lvl(e, 0.1, 0.13) - 6, "a 100ms attack is still climbing at 20ms");
  assert.ok(lvl(e, 0.42, 0.5) < lvl(e, 0.11, 0.14) - 6, "and falls to its sustain");
  assert.ok(Math.abs(lvl(g, 0.02, 0.04) - lvl(g, 0.4, 0.5)) < 1, "on the gate it is there at once and holds");
  // The release is its own knob, in both.
  for (const gate of [false, true]) {
    const rel = (r) => render({ set: { gate }, params: { ...CLEAN, rel: r }, notes: [[0.01, 48, 0.3, 1]] }).L;
    assert.ok(lvl(rel(0.04), 0.35, 0.4) < -55, "short: gone 50ms after the step");
    assert.ok(lvl(rel(0.8), 0.9, 1) > -30, "long: still falling a second later");
  }
});

test("ladder: the keyboard: three priorities, two triggers, and the chord", () => {
  const f48 = hz(48), f52 = hz(52);
  const two = (set, a, b) => render({ set: { mono: true, ...set }, params: CLEAN, notes: [[0.01, a, 0.6, 1], [0.2, b, 0.6, 1]] }).L;
  // Last: whatever came most recently, and back to the one still held.
  let L = render({ set: { mono: true }, params: CLEAN, notes: [[0.01, 48, 0.9, 1], [0.2, 52, 0.3, 1]] }).L;
  assert.ok(Math.abs(cents(pitchOf(L, 0.3, 0.48), f52)) < 2, "the last note plays");
  assert.ok(Math.abs(cents(pitchOf(L, 0.6, 0.85), f48)) < 2, "and gives it back");
  L = two({ prio: "low" }, 48, 52);
  assert.ok(Math.abs(cents(pitchOf(L, 0.3, 0.5), f48)) < 2 && Math.abs(cents(pitchOf(L, 0.65, 0.8), f52)) < 2, "low: the lower one holds until it lifts");
  L = two({ prio: "high" }, 52, 48);
  assert.ok(Math.abs(cents(pitchOf(L, 0.3, 0.5), f52)) < 2 && Math.abs(cents(pitchOf(L, 0.65, 0.8), f48)) < 2, "high: the higher one does");
  // Single trigger leaves the envelope where it was; multi starts it again.
  const trig = (multi) => { const L = render({ set: { mono: true, multi }, params: { ...CLEAN, atk: 0.05, decay: 0.4, sus: 0.1 }, notes: [[0.01, 48, 1, 1], [0.5, 52, 0.4, 1]] }).L; return db(rms(L, 0.52, 0.56)) - db(rms(L, 0.44, 0.49)); };
  assert.ok(Math.abs(trig(false)) < 2, `single: ${trig(false).toFixed(1)}dB`);
  assert.ok(trig(true) > 10, `multi: ${trig(true).toFixed(1)}dB`);
  // Glide.
  L = render({ set: { mono: true, glide: 0.2 }, params: CLEAN, notes: [[0.01, 60, 1, 1], [0.3, 48, 0.6, 1]] }).L;
  const mid = pitchOf(L, 0.35, 0.4);
  assert.ok(mid < hz(60) - 20 && mid > f48 + 20, `gliding at 50ms in: ${mid.toFixed(1)}`);
  assert.ok(Math.abs(cents(pitchOf(L, 0.8, 0.88), f48)) < 5, "and arrives");
  // Poly: three notes at once all sound, and a seventh voice steals one.
  L = render({ params: CLEAN, notes: [[0.01, 48, 0.5, 1], [0.01, 52, 0.5, 1], [0.01, 55, 0.5, 1]] }).L;
  for (const m of [48, 52, 55]) assert.ok(db(tone(L, hz(m), 0.2, 0.5)) > -30, `${m} sounds in the chord`);
  L = render({ params: CLEAN, notes: [48, 50, 52, 53, 55, 57, 59].map(m => [0.01, m, 0.5, 1]) }).L;
  assert.ok(L.every(Number.isFinite) && peak(L) < 1);
});

test("ladder: the modulation reaches the pitch, the cutoff and the width, through the wheel", () => {
  const f = hz(60), notes = [[0.01, 60, 1.9, 1]];
  const span = (L) => { let mn = Infinity, mx = 0; for (let t = 0.3; t < 1.8; t += 0.03) { const p = pitchOf(L, t, t + 0.03); mn = Math.min(mn, p); mx = Math.max(mx, p); } return [cents(mn, f), cents(mx, f)]; };
  const slow = 0.3;   // 1.3Hz
  let [lo, hi] = span(render({ params: { ...CLEAN, mod: 1, pitchamt: 0.25, rate: slow }, secs: 2, notes }).L);
  assert.ok(lo < -260 && lo > -320 && hi > 260 && hi < 320, `a quarter of an octave: ${lo.toFixed(0)}..${hi.toFixed(0)}`);
  [lo, hi] = span(render({ params: { ...CLEAN, mod: 0, pitchamt: 1, cutamt: 1, pwamt: 1, rate: slow }, secs: 2, notes }).L);
  assert.ok(hi - lo < 5, "the wheel down, nothing moves");
  [lo, hi] = span(render({ set: { osc2only: true }, params: { ...CLEAN, mod: 1, pitchamt: 0.25, rate: slow }, secs: 2, notes }).L);
  assert.ok(hi - lo < 5, "to osc 2 alone, osc 1 stands still");
  // The rate knob's ends.
  const cycles = (rate, secs) => { const { L } = render({ set: { modwave: M.square }, params: { ...CLEAN, mod: 1, pitchamt: 1, rate }, secs, notes: [[0.01, 72, secs, 1]] }); let n = 0, was = null; for (let t = 0.05; t < secs - 0.02; t += 0.01) { const up = pitchOf(L, t, t + 0.01) > hz(72); if (was === false && up) n++; was = up; } return n / (secs - 0.07); };
  assert.ok(Math.abs(cycles(0.44, 3) - 0.07 * Math.pow(18571, 0.44)) < 0.7, `the default is ${cycles(0.44, 3).toFixed(1)}Hz`);
  // Cutoff.
  const breathe = (L) => { let a = 0, b = Infinity; for (let t = 0.3; t < 1.8; t += 0.03) { const v = rms(L, t, t + 0.03); a = Math.max(a, v); b = Math.min(b, v); } return db(a) - db(b); };
  assert.ok(breathe(render({ params: { ...CLEAN, cutoff: 0.2, mod: 1, cutamt: 0.8, rate: slow }, secs: 2, notes }).L) > 10, "the filter breathes");
  // Audio rate on the cutoff is sidebands.
  const am = (cutamt) => { const { L } = render({ params: { ...CLEAN, cutoff: 0.45, mod: 1, cutamt, pitchamt: 0, rate: Math.log(700 / 0.07) / Math.log(18571) }, notes: [[0.01, 60, 0.5, 1]] }); return db(tone(L, 700 - f, 0.2, 0.5)); };
  assert.ok(am(0.5) > am(0) + 25, `filter fm: ${am(0).toFixed(0)} to ${am(0.5).toFixed(0)}dB`);
  // Width: a square's missing 2nd harmonic turns up.
  const pw = (a) => db(tone(render({ set: { waves: [W.square, 0] }, params: { ...CLEAN, osc1: 0.3, mod: 1, pwamt: a, pitchamt: 0, rate: 0.2 }, secs: 2, notes }).L, 2 * f, 0.4, 1.2));
  assert.ok(pw(0.8) > pw(0) + 15, "pulse width modulation");
  // Sample and hold steps.
  const sh = render({ set: { modwave: M["s/h"] }, params: { ...CLEAN, mod: 1, pitchamt: 0.5, rate: 0.44 }, secs: 2, notes }).L;
  [lo, hi] = span(sh);
  assert.ok(hi - lo > 150 && sh.every(Number.isFinite), `sample and hold: ${lo.toFixed(0)}..${hi.toFixed(0)}`);
});

test("ladder: the highpass takes the bottom off, and the spring rings on and then stops", () => {
  const f = hz(36);
  const play = (p) => render({ params: { ...CLEAN, osc1: 0.3, ...p }, notes: [[0.01, 36, 0.5, 1]] }).L;
  const cut = db(tone(play({}), f, 0.2, 0.5)) - db(tone(play({ hpf: 0.7 }), f, 0.2, 0.5));   // fc 970Hz over 65Hz: 23dB
  assert.ok(cut > 18 && cut < 28, `6dB an octave: ${cut.toFixed(1)}dB`);
  const wet = render({ params: { ...CLEAN, rel: 0.04, spring: 0.5 }, notes: [[0.01, 60, 0.2, 1]], secs: 8 }).L;
  const lvl = (a, b) => db(rms(wet, a, b));
  assert.ok(lvl(0.4, 0.6) > -50, `it rings after the note: ${lvl(0.4, 0.6).toFixed(1)}`);
  assert.ok(lvl(1.4, 1.6) < lvl(0.4, 0.6) - 12 && lvl(1.4, 1.6) > -90, `and dies away: ${lvl(1.4, 1.6).toFixed(1)}`);
  for (let i = Math.round(7.8 * SR); i < wet.length; i++) assert.equal(wet[i], 0, "until it is digital silence");
  assert.ok(peak(render({ params: { ...CLEAN, osc1: 1, osc2: 1, spring: 1 }, notes: [[0.01, 48, 3, 1]], secs: 3 }).L) < 1);
});

test("ladder: drift is a few cents at the top and none at zero", () => {
  const f = hz(60);
  const walk = (d) => { const { L } = render({ params: { ...CLEAN, drift: d }, secs: 4, notes: [[0.01, 60, 3.9, 1]] }); let mn = Infinity, mx = 0; for (let t = 0.3; t < 3.8; t += 0.1) { const p = pitchOf(L, t, t + 0.1); mn = Math.min(mn, p); mx = Math.max(mx, p); } return [cents(mn, f), cents(mx, f)]; };
  const [lo0, hi0] = walk(0);
  assert.ok(Math.abs(lo0) < 0.5 && Math.abs(hi0) < 0.5, `drift 0 is dead on: ${lo0.toFixed(2)}..${hi0.toFixed(2)}`);
  const [lo1, hi1] = walk(1);
  assert.ok(hi1 - lo1 > 1.5 && Math.abs(lo1) < 12 && Math.abs(hi1) < 12, `drift 1 wanders a few cents: ${lo1.toFixed(1)}..${hi1.toFixed(1)}`);
});

test("ladder: a stop lets go, and a finished note is digital silence", () => {
  const { L: stopped } = render({ params: CLEAN, notes: [[0.01, 48, 2, 1]], events: [[0.5, { type: "off", when: 0.5 }]] });
  assert.ok(db(rms(stopped, 0.7, 0.9)) < -60, `still ringing after the stop: ${db(rms(stopped, 0.7, 0.9)).toFixed(1)}dB`);
  const { L } = render({ params: { ...CLEAN, rel: 0.2 }, notes: [[0.01, 48, 0.3, 1]], secs: 2 });
  for (let i = Math.round(1.5 * SR); i < L.length; i++) assert.equal(L[i], 0);
  // Velocity is a level.
  const soft = render({ params: CLEAN, notes: [[0.01, 48, 0.5, 0.2]] }).L;
  const hard = render({ params: CLEAN, notes: [[0.01, 48, 0.5, 1]] }).L;
  assert.ok(db(rms(hard, 0.2, 0.5)) - db(rms(soft, 0.2, 0.5)) > 4);
});

test("ladder: drone holds past the step, moves with the next note, and is let go", () => {
  const D = { ...CLEAN, rel: 0.2 };
  const lvl = (L, a, b) => db(rms(L, a, b));
  const step = (L, a, b) => { let m = 0; for (let i = Math.round(a * SR); i < b * SR; i++) m = Math.max(m, Math.abs(L[i] - L[i - 1])); return m; };
  const drone = { drone: true };
  // One short step, and it is still there at the same level seconds later.
  let L = render({ secs: 4, set: drone, params: D, notes: [[0.01, 48, 0.1, 1]] }).L;
  assert.ok(Math.abs(lvl(L, 3.5, 4) - lvl(L, 0.3, 0.8)) < 0.5, "holds");
  // The envelope still lets go of the filter when the step ends.
  const F = { ...D, cutoff: 0.25, contour: 0.8 };
  L = render({ secs: 2, set: drone, params: F, notes: [[0.01, 48, 0.4, 1]] }).L;
  assert.ok(db(tone(L, 8 * hz(48), 0.2, 0.4)) - db(tone(L, 8 * hz(48), 1.2, 2)) > 25, "the filter closes");
  // Poly is ignored: a new note moves the one voice, with no click, soft or hard.
  const soft = { ...D, cutoff: 0.35 };
  const r = render({ secs: 2, set: { ...drone, mono: false }, params: soft, notes: [[0.01, 48, 0.1, 1], [0.8, 52, 0.1, 0.2]] });
  assert.equal(r.inst.voices.filter(v => v.on).length, 1);
  assert.ok(Math.abs(cents(pitchOf(r.L, 1.2, 1.9), hz(52))) < 3, "on the new pitch");
  assert.ok(step(r.L, 0.79, 0.85) < step(r.L, 0.4, 0.7) * 1.3, "no step where the note changes");
  // A chord ends together and leaves the drone where the priority had it.
  for (const [prio, want] of [["last", 55], ["low", 48], ["high", 55]]) {
    L = render({ secs: 2, set: { ...drone, prio }, params: D, notes: [[0.01, 48, 0.3, 1], [0.01, 52, 0.3, 1], [0.01, 55, 0.3, 1]] }).L;
    assert.ok(Math.abs(cents(pitchOf(L, 1, 1.9), hz(want))) < 3, `${prio}: ${pitchOf(L, 1, 1.9).toFixed(1)}`);
  }
  // Every way out ends in silence, without a click: a stop, a mute, another mode.
  for (const m of [{ type: "off", when: 1 }, { type: "letgo", when: 1 }, { type: "set", drone: false }, { type: "set", drone: false, gate: true }]) {
    L = render({ secs: 3, set: drone, params: soft, notes: [[0.01, 48, 0.1, 1]], events: [[1, m]] }).L;
    assert.ok(lvl(L, 0.7, 0.95) > -30, "sounding until then");
    assert.ok(step(L, 0.99, 1.1) < step(L, 0.5, 0.9) * 1.3, `${JSON.stringify(m)} clicks`);
    assert.ok(L.subarray(Math.round(2.5 * SR)).every(x => x === 0), `${JSON.stringify(m)} leaves something`);
  }
  // Let go ahead of time: a note due before it plays, one due after does not.
  L = render({ secs: 3, set: drone, params: D, notes: [[0.3, 48, 0.1, 1], [1.2, 60, 0.1, 1]], events: [[0, { type: "letgo", when: 1 }]] }).L;
  assert.ok(lvl(L, 0.5, 0.9) > -30 && L.subarray(Math.round(2.5 * SR)).every(x => x === 0));
  // A note over a drone still fading into the envelope mode has no step in it.
  L = render({ secs: 2, set: drone, params: { ...soft, rel: 0.6, atk: 0.5 }, notes: [[0.01, 48, 0.1, 1], [1.05, 48, 0.5, 1]], events: [[1, { type: "set", drone: false }]] }).L;
  assert.ok(step(L, 1.04, 1.08) < step(L, 0.5, 0.9) * 1.3, "taken over without a click");
});

test("ladder: every patch plays at a sane level and under full scale", () => {
  const w = (name) => W[name] ?? W.sawtooth;
  for (const name of LADDER_TONE_NAMES) {
    const t = ladderTone(name);
    const set = {
      waves: [w(t.osc1wave), w(t.osc2wave)], ranges: [t.osc1range, t.osc2range],
      kbd: t.ldrkbd, sync: t.ldrsync === "on", envneg: t.ldrenvpol === "-", gate: t.ldrvca === "gate", drone: t.ldrvca === "drone", modwave: M[t.ldrmodwave],
      osc2only: t.ldrmoddest === "osc2", prio: t.ldrprio, multi: t.ldrtrig === "multi", mono: t.ldrmode === "mono",
    };
    const params = { cutoff: t.harm, emphasis: t.timb, contour: t.morph, decay: t.decay, osc1: t.osc1, osc2: t.osc2, noise: t.noise, osc2freq: t.osc2freq };
    for (const [k] of LADDER_NUM_CTLS) params[k] = t[`ldr${k}`];
    const { L } = render({ secs: 1.5, set, params, notes: [[0.01, 48, 1, 1]] });
    assert.ok(L.every(Number.isFinite), `${name}: not finite`);
    assert.ok(peak(L) < 1, `${name}: peak ${peak(L)}`);
    // Over the first third of the note: a percussive patch has rightly gone by the end of it.
    const lvl = db(rms(L, 0.05, 0.35));
    assert.ok(lvl > -30 && lvl < -6, `${name}: ${lvl.toFixed(1)}dBFS`);
  }
});

test("ladder: the song builder, the MCP description and Strudel know it", () => {
  const song = B.newSong({ bpm: 120 });
  const { index: i } = B.addTrack(song, { engine: "ladder", name: "bass" });
  assert.equal(song.tracks[i].engineKey, "dm:ladder");
  assert.equal(song.tracks[i].params.ldrv, 3, "the builder stamps the format marker");
  B.applyPreset(song, i, "grand bass");
  assert.equal(song.tracks[i].params.ldrmode, "mono");
  assert.equal(song.tracks[i].params.osc1range, -2);
  B.setParams(song, i, { ldrrel: 0.6, ldrkbd: "full", osc2freq: 0.12, osc2range: -2, osc1wave: "pulse", ldrsync: "on" });
  assert.throws(() => B.setParams(song, i, { ldrkbd: "2/3" }), /ldrkbd/);
  assert.throws(() => B.setParams(song, i, { ldrtune: 2 }), /ldrtune/);
  assert.throws(() => B.setParams(song, i, { osc1wave: "warm" }), /osc1wave/);
  const d = B.describeEngine("dm:ladder");
  assert.equal(d.sliders.harm.label, "cutoff");
  assert.equal(d.sliders.timb.label, "reso");
  assert.ok(d.presets.some(p => p.name === "whistle"));
  assert.ok(d.panel.numeric.some(c => c.key === "ldrrate") && d.panel.select.some(c => c.key === "osc1wave"));
  B.addLfo(song, i, { target: "ladder_rate", shape: "sine", amount: 0.2 });
  B.addLfo(song, i, { target: "timb", shape: "sine", amount: 0.2 });
  B.setAutomation(song, i, { target: "ladder.mod", values: [0, 0.5, 1, 0.5] });
  B.setAutomation(song, i, { target: "morph", values: [0, 0.5, 1, 0.5] });
  assert.throws(() => B.addLfo(song, i, { target: "siege_tune", shape: "sine", amount: 0.2 }));

  // Strudel: by name in, by name out, and every control round-trips.
  const read = readCode(`bass: s("ladder*4").knob("ldrmode", "mono").knob("ldrkbd", "full").knob("osc2freq", 0.1).knob("osc1wave", "pulse").knob("osc2range", -2).knob("ldrrel", 0.6).knob("ldrsync", "on")`);
  const out = B.newSong({ bpm: 120 });
  writeTracks(out, realize(read));
  const t = out.tracks.find(x => x.engineKey === "dm:ladder");
  assert.ok(t, "no ladder track from code");
  assert.equal(t.params.ldrmode, "mono");
  assert.equal(t.params.osc1wave, "pulse");
  assert.equal(t.params.osc2range, -2);
  assert.equal(t.params.ldrv, 3);
  const code = sessionToCode(out, { native: true }).code;
  assert.match(code, /\.s\("ladder"\)/);
  assert.doesNotMatch(code, /ldrv/, "the format marker is not a knob");
  const back = B.newSong({ bpm: 120 });
  writeTracks(back, realize(readCode(code)));
  const again = back.tracks.find(x => x.engineKey === "dm:ladder");
  assert.ok(again, "the written code lost the ladder");
  for (const k of ["ldrmode", "ldrkbd", "ldrrel", "ldrsync", "osc2freq", "osc1wave", "osc2range", "harm", "timb", "morph", "decay"]) {
    assert.equal(again.params[k], t.params[k], `${k} did not round-trip`);
  }
});

test("ladder: a song from before the model comes in with the filter open", () => {
  // The four sliders meant detune / warmth then: the filter opens, there is no
  // emphasis and no envelope on it, and the old detune is osc 2's own knob.
  const old = { harm: 0.6, timb: 0.5, morph: 0.5, decay: 0.4, osc1range: -1, osc3: 0 };
  const td = migrateTrackNames({ engineKey: "dm:moog", params: { ...old }, baseSound: { params: { ...old, harm: 0 } } });
  assert.equal(td.engineKey, "dm:ladder");
  const { harm, timb, morph, decay, ldrdrift, ldrv, osc2freq } = td.params;
  assert.deepEqual({ harm, timb, morph, decay, ldrdrift, ldrv }, { harm: 1, timb: 0, morph: 0, decay: 0.4, ldrdrift: 0, ldrv: 3 });
  assert.ok(Math.abs(osc2freq - 0.2) < 1e-9);
  assert.ok(Math.abs(td.baseSound.params.osc2freq - 0.05) < 1e-9, "the shared sound, from its own harm");
});

test("ladder: a song from the three-oscillator model comes in as the nearest two", () => {
  const mig = (params, extra = {}) => migrateTrackNames({ engineKey: "dm:ladder", params: { ldrv: 2, ...params }, ...extra });
  // Two saws in unison over a square an octave down: the suboctave wins.
  let p = mig({ osc1wave: "shark", osc1range: -1, osc2wave: "sawtooth", osc2range: -1, osc3wave: "narrow", osc3range: -2, osc3: 0.45,
    harm: 0.44, morph: 0.38, ldrfsus: 0.25, ldrsus: 0.6, ldrmode: "mono", decay: 0.42 }).params;
  assert.deepEqual([p.osc1wave, p.osc1range, p.osc2wave, p.osc2range, p.osc2], ["sawtooth", -1, "pulse", -2, 0.45]);
  assert.deepEqual([p.ldrmode, p.ldrprio, p.ldrkbd, p.ldrv, p.ldrrel], ["mono", "low", "1/2", 3, 0.42]);
  // The filter peaks and settles where it did, in octaves over 30Hz.
  assert.ok(Math.abs((p.harm * 9.4 + 5 * p.morph) - (0.44 * 9.4 + 5 * 0.38)) < 1e-9, "the peak");
  assert.ok(Math.abs((p.harm * 9.4 + 5 * p.morph * 0.6) - (0.44 * 9.4 + 5 * 0.38 * 0.25)) < 1e-9, "the sustain");
  for (const k of ["osc3", "osc3wave", "osc3range", "ldrfsus", "ldrdecsw", "noisetype"]) assert.ok(!(k in p), `${k} is gone`);
  // Osc 3 in LO was the vibrato: its rate, its depth, its wheel.
  p = mig({ osc3: 0, osc3range: -7, osc3freq: 5, ldrosc3kbd: "off", ldroscmod: "on", ldrmod: 0.07 }).params;
  assert.ok(Math.abs(0.07 * Math.pow(18571, p.ldrrate) - 440 / 128 * Math.pow(2, 5 / 12)) < 0.01, "the same rate");
  assert.ok(Math.abs(p.ldrpitchamt - 5 / 12) < 1e-9 && p.ldrmod === 0.07 && p.ldrcutamt === 0 && p.ldrmodwave === "sine");
  assert.equal(p.osc2wave, "sawtooth", "and osc 2 keeps its place");
  // Every value it writes is one the panel has, and nothing is out of range.
  const S = Object.fromEntries(LADDER_SEL_CTLS.map(c => [`ldr${c[0]}`, c[2]]));
  for (let i = 0; i < 300; i++) {
    const r = Math.random, pick = (a) => a[Math.floor(r() * a.length)];
    p = mig({ harm: r(), timb: r(), morph: r(), decay: r(), osc1: r(), osc2: r(), osc3: r(), noise: r(), noisetype: pick(["white", "pink"]),
      osc1wave: pick(["sine", "shark", "narrow"]), osc2wave: pick(["pulse", "triangle"]), osc3wave: pick(["sine", "narrow", "sawtooth"]),
      osc1range: pick([-7, 2, 0]), osc2range: pick([-7, -2, 0]), osc3range: pick([-7, 1, 2]), osc3freq: r() * 14 - 7, ldrsus: r(), ldrfsus: r(),
      ldrmodmix: r(), ldrkbd: pick(["off", "1/3", "2/3", "full"]), ldrdecsw: pick(["on", "off"]), ldroscmod: "on", ldrfiltmod: "on" }).params;
    for (const [k, v] of Object.entries(p)) {
      if (S[k]) assert.ok(S[k].includes(v), `${k}: ${v}`);
      else if (/wave$/.test(k)) assert.ok(LADDER_WAVES.includes(v), `${k}: ${v}`);
      else if (/range$/.test(k)) assert.ok(LADDER_RANGES.includes(v), `${k}: ${v}`);
      else if (k !== "ldrv" && k !== "osc2freq") assert.ok(v >= 0 && v <= 1, `${k}: ${v}`);
    }
  }
  // LFOs and lanes on what is gone go; the others stay. Every pattern's own sound is moved too.
  const td = mig({}, { lfoConfig: { ladder_fdec: {}, ladder_mod: {}, osc3: {}, osc2: {} },
    patterns: [{ automation: { "ladder.osc3freq": {}, "ladder.mod": {} }, sound: { params: { ldrv: 2, osc1wave: "sine" } } }] });
  assert.deepEqual(Object.keys(td.lfoConfig), ["ladder_mod", "osc2"]);
  assert.deepEqual(Object.keys(td.patterns[0].automation), ["ladder.mod"]);
  assert.equal(td.patterns[0].sound.params.osc1wave, "triangle");
  // Once is enough, and a sound written today is left alone.
  assert.deepEqual(migrateTrackNames(JSON.parse(JSON.stringify(td))), td);
  const now = { harm: 0.3, timb: 0.6, osc2freq: 0.1, ldrv: 3 };
  assert.deepEqual(migrateTrackNames({ engineKey: "dm:ladder", params: { ...now } }).params, now);
  // Another engine's track carries the panel along: only the old keys go, and
  // the marker, so that switching it to a ladder later is not a migration.
  const other = migrateTrackNames({ engineKey: "dm:snarl", params: { harm: 0.6, osc3: 0.2, ldrv: 2, ldrfsus: 0.6, ldrkbd: "1/3", osc3wave: "sine", osc1wave: "shark" } });
  assert.deepEqual(other.params, { harm: 0.6, osc3: 0.2, ldrv: 3, osc1wave: "sawtooth" });
  assert.deepEqual(migrateTrackNames({ engineKey: "dm:snarl", params: { harm: 0.6 } }).params, { harm: 0.6 });
  const song = B.newSong({ bpm: 120 });
  const { index: i } = B.addTrack(song, { engine: "ladder", name: "bass" });
  B.setParams(song, i, { harm: 0.3 });
  assert.equal(migrateTrackNames(JSON.parse(JSON.stringify(song.tracks[i]))).params.harm, 0.3);
});

test("ladder: a range is one of the five footages, and osc 2's detune takes an LFO and a lane", async () => {
  const { LFO_KEYS, LFO_AMP_SCALE, AUTOMATION_TARGETS, canModulateKey, canAutomateKey } = await import("../public/js/constants.js");
  const song = B.newSong({ bpm: 120 });
  const { index: i } = B.addTrack(song, { engine: "ladder", name: "bass" });
  // between two footages is a fraction of an octave off: refused, with the choices
  assert.throws(() => B.setParams(song, i, { osc1range: -1.5 }), /osc1range must be one of -2, -1, 0, 1, 2/);
  B.setParams(song, i, { osc1range: -2 });
  assert.equal(song.tracks[i].params.osc1range, -2);
  const d = B.describeEngine("dm:ladder");
  assert.deepEqual(d.panel.numeric.find(c => c.key === "osc2range").values, LADDER_RANGES);
  // and from code it is a warning, not a failed run
  const bad = writeTracks(B.newSong({ bpm: 120 }), realize(readCode(`bass: s("ladder*4").knob("osc2range", -1.5)`)));
  assert.ok(bad.warnings.some(w => /osc2range/.test(w)), "the off-footage range was not reported");

  for (const k of ["osc2freq"]) {
    assert.ok(LFO_KEYS.includes(`ladder_${k}`), `no LFO target for ${k}`);
    assert.equal(LFO_AMP_SCALE[`ladder_${k}`], 14, `${k}: depth 100% is the whole ±7 knob`);
    assert.ok(AUTOMATION_TARGETS[`ladder.${k}`], `no lane for ${k}`);
    assert.equal(canModulateKey("dm:ladder", `ladder_${k}`), true);
    assert.equal(canModulateKey("dm:oracle", `ladder_${k}`), false);
    assert.equal(canAutomateKey?.("dm:ladder", `ladder.${k}`) ?? true, true);
  }
  B.addLfo(song, i, { target: "ladder_osc2freq", shape: "sine", amount: 0.1 });
  B.setAutomation(song, i, { target: "ladder.osc2freq", values: [0, 0.5, 1, 0.5] });
  // the voice reaches the detune params under the ldr-prefixed key the dispatchers build
  const src = fs.readFileSync("public/js/ladder.js", "utf8");
  assert.match(src, /for \(const k of LADDER_TARGET_KEYS\) PARAM_OF\[`ldr\$\{k\}`\] = k;/);
  assert.match(src, /osc2freq: "osc2freq"/);
});
