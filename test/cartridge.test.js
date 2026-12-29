import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import {
  CARTRIDGE_DEFAULTS, CARTRIDGE_NUM_CTLS, CARTRIDGE_SEL_CTLS, CARTRIDGE_TONE_NAMES, cartridgeTone,
} from "../public/js/engineData.js";
import { cartridgeProcessorSource } from "../public/js/cartridge.js";
import { canModulateKey } from "../public/js/constants.js";
import { defaultTrackParams } from "../public/js/soundDefaults.js";
import * as B from "../public/js/songBuilder.js";
import { readCode, realize, sessionToCode, writeTracks } from "../public/js/strudel.js";

// The cartridge, rendered outside a browser, as hellsine.test.js renders the
// hellsine. What is pinned is what cartridge.js claims: the pulses are in tune
// and as wide as shape says, with no aliasing to hear; the wave channel and
// the short noise loop are at the note; the chord arp plays every held note
// from one voice; the sweep lands; the vibrato waits; the volume moves in
// sixteen steps; the width is mono-safe; a stop is silence; every patch sits
// at a sane level; the markup, the builder and Strudel know it.

let seed = 0x5eed;
Math.random = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);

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
  return new Function(`${prelude}${cartridgeProcessorSource()}\n return globalThis.__P;`)();
}
const Cls = processorClass();
const PARAM_DEFAULTS = Object.fromEntries(Cls.parameterDescriptors.map(d => [d.name, d.defaultValue]));
// Pulse 1 alone: held, dry, centred, no vibrato, tone open.
const BARE = { osc1: 0.6, osc2: 0, osc3: 0, osc4: 0, vib: 0, tone: 1, width: 0, sus: 1, rel: 0 };

const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

function render({ secs = 1, set = {}, params = {}, notes = [[0.01, 45, 0.6, 1]], events = [] } = {}) {
  const inst = new Cls();
  inst.onMessage({ type: "set", ...set });
  let id = 0;
  for (const [when, midi, dur, vel, glide] of notes) {
    inst.onMessage({ type: "note", when, id: ++id, note: midi, freq: hz(midi), dur, vel: vel ?? 1, glide: glide ?? 0 });
  }
  const pending = events.slice().sort((a, b) => a[0] - b[0]);
  const P = {};
  for (const [k, v] of Object.entries({ ...PARAM_DEFAULTS, ...params })) P[k] = Float32Array.of(v);
  const n = Math.round(secs * SR);
  const L = new Float32Array(n), R = new Float32Array(n);
  const outs = [[new Float32Array(Q), new Float32Array(Q)]];
  for (let b = 0; b * Q < n; b++) {
    while (pending.length && pending[0][0] * SR <= b * Q) inst.onMessage(pending.shift()[1]);
    globalThis.currentFrame = b * Q;
    inst.process([], outs, P);
    const m = Math.min(Q, n - b * Q);
    L.set(outs[0][0].subarray(0, m), b * Q);
    R.set(outs[0][1].subarray(0, m), b * Q);
  }
  return { L, R };
}

const db = (x) => 20 * Math.log10(Math.max(1e-12, x));
function rms(a, t0, t1) {
  const i0 = Math.round(t0 * SR), i1 = Math.round(t1 * SR);
  let s = 0;
  for (let i = i0; i < i1; i++) s += a[i] * a[i];
  return Math.sqrt(s / (i1 - i0));
}
function peak(a) { let p = 0; for (const x of a) p = Math.max(p, Math.abs(x)); return p; }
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
function pitchOf(a, t0, t1) {
  const i0 = Math.round(t0 * SR), i1 = Math.round(t1 * SR);
  let first = -1, last = -1, n = 0;
  for (let i = i0 + 1; i < i1; i++) {
    if (a[i - 1] <= 0 && a[i] > 0) { if (first < 0) first = i; last = i; n++; }
  }
  return n > 1 ? (n - 1) * SR / (last - first) : 0;
}
const cents = (f, ref) => 1200 * Math.log2(f / ref);
test("cartridge: the tables agree with the processor and the markup", () => {
  const names = Cls.parameterDescriptors.map(d => d.name);
  for (const [k, , , def] of CARTRIDGE_NUM_CTLS) {
    assert.ok(names.includes(k), `${k} is not a processor parameter`);
    assert.equal(PARAM_DEFAULTS[k], def, `${k}: the panel default and the processor default differ`);
  }
  const D = defaultTrackParams();
  assert.deepEqual([PARAM_DEFAULTS.shape, PARAM_DEFAULTS.tone, PARAM_DEFAULTS.vib, PARAM_DEFAULTS.decay], [D.harm, D.timb, D.morph, D.decay]);
  assert.deepEqual([PARAM_DEFAULTS.osc1, PARAM_DEFAULTS.osc2, PARAM_DEFAULTS.osc3, PARAM_DEFAULTS.osc4], [D.osc1, D.osc2, D.osc3, D.osc4]);
  for (const k of Object.keys(CARTRIDGE_DEFAULTS)) assert.equal(D[k], CARTRIDGE_DEFAULTS[k], `${k}: the track default differs`);
  for (const name of CARTRIDGE_TONE_NAMES) {
    const t = cartridgeTone(name);
    for (const k of Object.keys(CARTRIDGE_DEFAULTS)) assert.ok(k in t, `${name}: ${k} missing`);
    for (const k of ["harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4"]) assert.ok(t[k] >= 0 && t[k] <= 1, `${name}: ${k}`);
    for (const [k, lo, hi] of CARTRIDGE_NUM_CTLS) assert.ok(t[`crt${k}`] >= lo && t[`crt${k}`] <= hi, `${name}: ${k}`);
    for (const [k, , values] of CARTRIDGE_SEL_CTLS) assert.ok(values.includes(t[`crt${k}`]), `${name}: ${k}`);
  }
  const src = fs.readFileSync(new URL("../app/studioMarkup.ts", import.meta.url), "utf8");
  const panel = src.match(/const CARTRIDGE_PANEL = `([\s\S]*?)`;/)[1];
  for (const [k, lo, hi, def] of CARTRIDGE_NUM_CTLS) {
    const m = panel.match(new RegExp(`class="p-crt${k}" type="range" min="(-?[\\d.]+)" max="(-?[\\d.]+)" step="[\\d.]+" value="(-?[\\d.]+)"`));
    assert.ok(m, `no knob for ${k}`);
    assert.deepEqual(m.slice(1).map(Number), [lo, hi, def], `${k}: markup range or default differs`);
  }
  for (const [k, def, values] of CARTRIDGE_SEL_CTLS) {
    const m = panel.match(new RegExp(`<select class="p-crt${k}"[^>]*>([\\s\\S]*?)</select>`));
    assert.ok(m, `no select for ${k}`);
    const opts = [...m[1].matchAll(/value="([^"]*)"/g)].map(x => x[1]);
    assert.deepEqual(opts, values, `${k}: the options differ from the table`);
    assert.ok(opts.includes(def));
  }
  assert.ok(panel.includes('class="sq-cartridge__tone"'), "the patch dropdown");
  assert.ok(src.includes("${CARTRIDGE_PANEL}"), "the panel is in the track template");
});

test("cartridge: every pitched channel is at the note", () => {
  const f = hz(57);
  const peakAt = (a, want) => {
    let best = 0, at = 0;
    for (let c = -100; c <= 100; c += 2) { const g = want * 2 ** (c / 1200), m = tone(a, g, 0.1, 0.55); if (m > best) { best = m; at = c; } }
    return at;
  };
  const at57 = (params, set) => render({ params: { ...BARE, ...params }, set, notes: [[0.01, 57, 0.6, 1]] }).L;
  assert.ok(Math.abs(peakAt(at57({}), f)) <= 2, "pulse 1");
  assert.ok(Math.abs(peakAt(at57({ osc1: 0, osc2: 0.6, det: 0 }, { int2: "octave" }), 2 * f)) <= 2, "pulse 2, an octave up");
  assert.ok(Math.abs(peakAt(at57({ osc1: 0, osc2: 0.6, det: 1 }), f) - 50) <= 2, "detune is up to half a semitone");
  assert.ok(Math.abs(peakAt(at57({ osc1: 0, osc3: 0.6 }, { oct3: "sub" }), f / 2)) <= 2, "the wave, an octave down");
  const noise = { osc1: 0, osc4: 1, nlen: 1 };
  const short = at57(noise, { noise: "short" }), long = at57(noise, { noise: "long" });
  // The loop repeats 93 steps at a time, so its lines are the note's harmonics.
  const lines = (a) => {
    let on = 0, off = 0;
    for (let k = 1; k <= 20; k++) { on += tone(a, k * f, 0.1, 0.55) ** 2; off += tone(a, (k + 0.5) * f, 0.1, 0.55) ** 2; }
    return on / off;
  };
  assert.ok(lines(short) > 100, `the short loop is a tone at the note (${lines(short).toFixed(1)})`);
  assert.ok(lines(long) < 10, `the long one is hiss (${lines(long).toFixed(1)})`);
});

test("cartridge: shape is the pulse's width in sixteenths", () => {
  const f = hz(45);
  for (let i = 0; i < 8; i++) {
    const d = (i + 1) / 16;
    const { L } = render({ params: { ...BARE, shape: (i + 0.5) / 8 } });
    // A pulse of width d has harmonics sin(pi k d) / k.
    const h1 = tone(L, f, 0.1, 0.55);
    for (const k of [2, 3, 5]) {
      const want = Math.abs(Math.sin(Math.PI * k * d) / k / Math.sin(Math.PI * d));
      const got = tone(L, k * f, 0.1, 0.55) / h1;
      assert.ok(Math.abs(got - want) < 0.03, `${i + 1}/16, harmonic ${k}: ${got.toFixed(3)} for ${want.toFixed(3)}`);
    }
  }
  const walked = render({ params: { ...BARE, shape: 0, pwm: 0.6 } }).L;
  const still = render({ params: { ...BARE, shape: 0 } }).L;
  assert.ok(rms(walked, 0.1, 0.5) > 1.2 * rms(still, 0.1, 0.5), "the walk opens a thin pulse");
});

test("cartridge: a high note does not alias", () => {
  const f = hz(96);                                        // C7, 2093Hz
  const { L } = render({ params: { ...BARE, shape: 0.4 }, notes: [[0.01, 96, 0.6, 1]] });
  const h1 = tone(L, f, 0.1, 0.55);
  let worst = 0;
  for (let g = 200; g < 12000; g += 23) {
    const k = g / f;
    if (Math.abs(k - Math.round(k)) * f < 30) continue;    // on a harmonic
    worst = Math.max(worst, tone(L, g, 0.1, 0.55));
  }
  assert.ok(db(worst / h1) < -38, `the loudest thing off the harmonics: ${db(worst / h1).toFixed(1)}dB`);
});

test("cartridge: the chord arp plays each held note in turn, from one voice", () => {
  const notes = [[0.01, 64, 0.6, 1], [0.01, 57, 0.6, 1], [0.01, 60, 0.6, 1]];
  // Four frames a note: 66.7ms each, low to high whatever order they came in.
  const { L } = render({ params: { ...BARE, arpr: 6 / 9 }, set: { arp: "chord" }, notes });
  const seen = [0, 1, 2, 3].map((i) => pitchOf(L, 0.01 + i / 15 + 0.012, 0.01 + (i + 1) / 15 - 0.008));
  [57, 60, 64, 57].forEach((m, i) => assert.ok(Math.abs(cents(seen[i], hz(m))) < 40, `turn ${i}: ${seen[i].toFixed(1)}Hz for ${hz(m).toFixed(1)}`));
  const one = render({ params: BARE, notes: [notes[0]] }).L;
  assert.ok(Math.abs(db(rms(L, 0.1, 0.5) / rms(one, 0.1, 0.5))) < 1, "three notes are as loud as one");
  // The next chord does not keep the last one's notes.
  const two = render({ params: { ...BARE, arpr: 6 / 9 }, set: { arp: "chord" }, notes: [[0.01, 57, 0.2, 1], [0.01, 60, 0.2, 1], [0.21, 69, 0.3, 1]] }).L;
  assert.ok(Math.abs(cents(pitchOf(two, 0.3, 0.45), hz(69))) < 10, "a new chord is its own notes");
  const lone = render({ params: { ...BARE, arpr: 6 / 9 }, set: { arp: "octave" }, notes: [[0.01, 57, 0.6, 1]] }).L;
  assert.ok(Math.abs(cents(pitchOf(lone, 0.09, 0.135), hz(69))) < 40, "octave: a lone note jumps an octave");
});

test("cartridge: the sweep lands on the note, from above and from below", () => {
  for (const [sweep, dir] of [[0.5, 1], [-0.5, -1]]) {
    const { L } = render({ params: { ...BARE, sweep, swt: 0.7 }, notes: [[0.01, 57, 0.8, 1]] });
    assert.ok(dir * cents(pitchOf(L, 0.02, 0.1), hz(57)) > 1200, `sweep ${sweep} starts away from it`);
    assert.ok(Math.abs(cents(pitchOf(L, 0.45, 0.75), hz(57))) < 3, `sweep ${sweep} lands`);
  }
});

test("cartridge: the vibrato waits, then stays inside a semitone", () => {
  const { L } = render({ params: { ...BARE, vib: 1, vibw: 0.4, vibr: 0 }, notes: [[0.01, 69, 1.4, 1]], secs: 1.5 });
  assert.ok(Math.abs(cents(pitchOf(L, 0.05, 0.38), hz(69))) < 3, "still until its wait is over");
  let hi = 0;
  for (let t = 0.7; t < 1.3; t += 0.02) hi = Math.max(hi, Math.abs(cents(pitchOf(L, t, t + 0.03), hz(69))));
  assert.ok(hi > 60 && hi < 130, `then up to a semitone (${hi.toFixed(0)} cents)`);
});

test("cartridge: the volume moves in sixteen steps", () => {
  // The highest note the test can count peaks of, decaying slowly to nothing.
  const { L } = render({ params: { ...BARE, shape: 1, sus: 0, decay: 1 }, notes: [[0.01, 69, 1.9, 1]], secs: 2 });
  const w = Math.round(SR / 440), levels = new Map();
  for (let i = Math.round(0.03 * SR); i + w < L.length; i += w) {
    let p = 0;
    for (let j = 0; j < w; j++) p += Math.abs(L[i + j]) / w;
    const key = Math.round(p * 500);
    levels.set(key, (levels.get(key) || 0) + 1);
  }
  const held = [...levels.entries()].filter(([, n]) => n >= 8).length;
  assert.ok(held >= 8 && held <= 17, `${held} levels are held`);
});

test("cartridge: mono slides and returns; the width is mono-safe; a stop is silence", () => {
  const notes = [[0.01, 45, 1.0, 1], [0.35, 52, 0.3, 1]];
  const { L: m } = render({ params: BARE, set: { mode: "mono", glide: 0.03 }, notes, secs: 1.1 });
  assert.ok(Math.abs(cents(pitchOf(m, 0.15, 0.33), hz(45))) < 5, "the first note");
  assert.ok(Math.abs(cents(pitchOf(m, 0.48, 0.63), hz(52))) < 5, "slid to the second");
  assert.ok(Math.abs(cents(pitchOf(m, 0.8, 0.98), hz(45))) < 5, "and back to the one held");
  const pair = { ...BARE, osc2: 0.4, det: 0.5 };
  const wide = render({ params: { ...pair, width: 1 } }), mono = render({ params: pair }).L;
  let side = 0, err = 0;
  for (let i = Math.round(0.2 * SR); i < Math.round(0.5 * SR); i++) {
    side = Math.max(side, Math.abs(wide.L[i] - wide.R[i]));
    err = Math.max(err, Math.abs((wide.L[i] + wide.R[i]) / 2 - mono[i]));
  }
  assert.ok(side > 0.01 && err < 1e-6, `wide, and its sum is the mono signal (${err})`);
  const alone = render({ params: { ...BARE, width: 1 } });
  assert.ok(Math.abs(rms(alone.L, 0.2, 0.5) - rms(alone.R, 0.2, 0.5)) < 1e-9, "one pulse alone sits in the middle");
  const { L } = render({ secs: 1.5, params: { ...BARE, rel: 0.2 }, notes: [[0.01, 45, 5, 1]], events: [[0.5, { type: "off", when: 0.5 }]] });
  assert.ok(rms(L, 0.3, 0.45) > 0.05, "sounding before the stop");
  assert.ok(L.subarray(Math.round(1.2 * SR)).every((x) => x === 0), "digital silence after");
});

test("cartridge: the echo repeats, quieter, and dies away", () => {
  const p = { ...BARE, echo: 0.8, echot: 0.5 };             // 270ms
  const { L } = render({ params: p, notes: [[0.01, 69, 0.1, 1]], secs: 5 });
  const at = (k) => rms(L, 0.03 + 0.27 * k, 0.09 + 0.27 * k);
  assert.ok(rms(L, 0.17, 0.26) < at(0) / 30, "a gap before it");
  assert.ok(at(1) < at(0) * 0.6 && at(1) > at(0) * 0.3 && at(2) < at(1) * 0.6, "each repeat under the last");
  assert.ok(rms(L, 4, 5) < 1e-4, "gone");
});

test("cartridge: every patch plays at a sane level", () => {
  for (const name of CARTRIDGE_TONE_NAMES) {
    const t = cartridgeTone(name);
    const params = { shape: t.harm, tone: t.timb, vib: t.morph, decay: t.decay, osc1: t.osc1, osc2: t.osc2, osc3: t.osc3, osc4: t.osc4 };
    for (const [k] of CARTRIDGE_NUM_CTLS) params[k] = t[`crt${k}`];
    const set = Object.fromEntries(CARTRIDGE_SEL_CTLS.map(([k]) => [k, t[`crt${k}`]]));
    const low = /kick|bass/.test(name) ? 36 : 60;
    const { L, R } = render({ secs: 1.2, params, set, notes: [[0.01, low, 0.8, 1], [0.01, low + 7, 0.8, 1]] });
    assert.ok(peak(L) < 1 && peak(R) < 1, `${name}: over full scale`);
    assert.ok(Number.isFinite(rms(L, 0, 1.2)), `${name}: not finite`);
    // The loudest 50ms: a coin or a kick is over long before a pad arrives.
    let lvl = -200;
    for (let s = 0; s < 1; s += 0.025) lvl = Math.max(lvl, db(rms(L, s, s + 0.05)));
    if (process.env.LEVELS) console.log(name, lvl.toFixed(1), db(peak(L)).toFixed(1));
    assert.ok(lvl > -24 && lvl < -6, `${name}: ${lvl.toFixed(1)}dBFS`);
  }
});

test("cartridge: the song builder, the mod gates and Strudel know it", () => {
  const song = B.newSong({ bpm: 140 });
  const { index: i } = B.addTrack(song, { engine: "cartridge", name: "lead" });
  assert.equal(song.tracks[i].engineKey, "dm:cartridge");
  B.applyPreset(song, i, "chord racer");
  assert.equal(song.tracks[i].params.crtarp, "chord");
  B.setParams(song, i, { crtsweep: -0.5, crtwave: "bell", osc3: 0.5 });
  assert.throws(() => B.setParams(song, i, { crtsweep: 2 }), /crtsweep/);
  assert.throws(() => B.setParams(song, i, { crtwave: "wah" }), /crtwave/);
  const d = B.describeEngine("dm:cartridge");
  assert.equal(d.sliders.harm.label, "shape");
  assert.ok(d.presets.some((p) => p.name === "chip kick"));
  B.addLfo(song, i, { target: "cartridge_duty2", shape: "sine", amount: 0.3 });
  B.setAutomation(song, i, { target: "cartridge.echo", values: [0, 0.5, 1, 0.5] });
  B.setAutomation(song, i, { target: "harm", values: [0.2, 0.9] });
  assert.ok(canModulateKey("dm:cartridge", "cartridge_sweep") && !canModulateKey("dm:oracle", "cartridge_sweep"));

  const read = readCode(`lead: s("cartridge*4").note("c5").knob("crtsweep", -0.3).knob("crtarp", "minor").knob("osc3", 0.6)`);
  const out = B.newSong({ bpm: 140 });
  writeTracks(out, realize(read));
  const t = out.tracks.find((x) => x.engineKey === "dm:cartridge");
  assert.ok(t, "no cartridge track from code");
  assert.equal(t.params.crtsweep, -0.3);
  assert.equal(t.params.crtarp, "minor");
  const code = sessionToCode(out, { native: true }).code;
  assert.match(code, /\.s\("cartridge"\)/);
  const back = B.newSong({ bpm: 140 });
  writeTracks(back, realize(readCode(code)));
  const again = back.tracks.find((x) => x.engineKey === "dm:cartridge");
  assert.ok(again, "the written code lost the cartridge");
  for (const k of ["crtsweep", "crtarp", "osc3", "harm", "timb", "morph", "decay"]) {
    assert.equal(again.params[k], t.params[k], `${k} did not round-trip`);
  }
  assert.match(sessionToCode(out).code, /s\("square"\)|sound\("square"\)/, "the portable form is a square");
});
