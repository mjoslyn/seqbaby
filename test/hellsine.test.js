import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import {
  HELLSINE_DEFAULTS, HELLSINE_NUM_CTLS, HELLSINE_SEL_CTLS, HELLSINE_TONE_NAMES, hellsineTone,
} from "../public/js/engineData.js";
import { hellsineProcessorSource } from "../public/js/hellsine.js";
import { canModulateKey } from "../public/js/constants.js";
import { defaultTrackParams } from "../public/js/soundDefaults.js";
import * as B from "../public/js/songBuilder.js";
import { readCode, realize, sessionToCode, writeTracks } from "../public/js/strudel.js";

// The hellsine, rendered outside a browser, as oracle.test.js renders the
// oracle. What is pinned is what hellsine.js claims: the sines land on the
// note, an octave under and an octave over; clean, it is a sine; the drive
// adds harmonics and keeps the level within a few dB; the three stages differ
// (rectify doubles the note); the fold adds harmonics before the drive; the
// dive falls into the note; chaos is quiet once the input stops; the gate
// cuts a tail; mono glides and returns to the held note; the width is
// mono-safe; a stop is silence; every patch sits at a sane level; the
// markup, the builder and Strudel know it.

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
  return new Function(`${prelude}${hellsineProcessorSource()}\n return globalThis.__P;`)();
}
const Cls = processorClass();
const PARAM_DEFAULTS = Object.fromEntries(Cls.parameterDescriptors.map(d => [d.name, d.defaultValue]));
// The sine alone, clean: no sub, no octave, no noise, no fold, no drive, tone open, no width.
const CLEAN = { osc1: 0.6, osc2: 0, osc3: 0, osc4: 0, fold: 0, drive: 0, tone: 1, width: 0, bias: 0, atk: 0, sus: 1 };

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
/** Harmonics 2..8 against the fundamental, as a ratio of energy. */
function thd(a, f0, t0, t1) {
  const h1 = tone(a, f0, t0, t1);
  let s = 0;
  for (let k = 2; k <= 8; k++) s += tone(a, f0 * k, t0, t1) ** 2;
  return Math.sqrt(s) / h1;
}

test("hellsine: the tables agree with the processor and the markup", () => {
  const names = Cls.parameterDescriptors.map(d => d.name);
  for (const [k, , , def] of HELLSINE_NUM_CTLS) {
    assert.ok(names.includes(k), `${k} is not a processor parameter`);
    assert.equal(PARAM_DEFAULTS[k], def, `${k}: the panel default and the processor default differ`);
  }
  const D = defaultTrackParams();
  assert.deepEqual([PARAM_DEFAULTS.drive, PARAM_DEFAULTS.tone, PARAM_DEFAULTS.fold, PARAM_DEFAULTS.decay], [D.harm, D.timb, D.morph, D.decay]);
  assert.deepEqual([PARAM_DEFAULTS.osc1, PARAM_DEFAULTS.osc2, PARAM_DEFAULTS.osc3, PARAM_DEFAULTS.osc4], [D.osc1, D.osc2, D.osc3, D.osc4]);
  for (const k of Object.keys(HELLSINE_DEFAULTS)) assert.equal(D[k], HELLSINE_DEFAULTS[k], `${k}: the track default differs`);
  for (const name of HELLSINE_TONE_NAMES) {
    const t = hellsineTone(name);
    for (const k of Object.keys(HELLSINE_DEFAULTS)) assert.ok(k in t, `${name}: ${k} missing`);
    for (const k of ["harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4"]) assert.ok(t[k] >= 0 && t[k] <= 1, `${name}: ${k}`);
    for (const [k, lo, hi] of HELLSINE_NUM_CTLS) assert.ok(t[`hsn${k}`] >= lo && t[`hsn${k}`] <= hi, `${name}: ${k}`);
    for (const [k, , values] of HELLSINE_SEL_CTLS) assert.ok(values.includes(t[`hsn${k}`]), `${name}: ${k}`);
  }
  const src = fs.readFileSync(new URL("../app/studioMarkup.ts", import.meta.url), "utf8");
  const panel = src.match(/const HELLSINE_PANEL = `([\s\S]*?)`;/)[1];
  for (const [k, lo, hi, def] of HELLSINE_NUM_CTLS) {
    const m = panel.match(new RegExp(`class="p-hsn${k}" type="range" min="(-?[\\d.]+)" max="(-?[\\d.]+)" step="[\\d.]+" value="(-?[\\d.]+)"`));
    assert.ok(m, `no knob for ${k}`);
    assert.deepEqual(m.slice(1).map(Number), [lo, hi, def], `${k}: markup range or default differs`);
  }
  for (const [k, def, values] of HELLSINE_SEL_CTLS) {
    const m = panel.match(new RegExp(`<select class="p-hsn${k}"[^>]*>([\\s\\S]*?)</select>`));
    assert.ok(m, `no select for ${k}`);
    const opts = [...m[1].matchAll(/value="([^"]*)"/g)].map(x => x[1]);
    assert.deepEqual(opts, values, `${k}: the options differ from the table`);
    assert.ok(opts.includes(def));
  }
  assert.ok(panel.includes('class="sq-hellsine__tone"'), "the patch dropdown");
  assert.ok(src.includes("${HELLSINE_PANEL}"), "the panel is in the track template");
});

test("hellsine: clean, it is a sine at the note; the sub and the octave are where they say", () => {
  for (const midi of [33, 45, 57, 69]) {
    const { L } = render({ params: CLEAN, notes: [[0.01, midi, 0.6, 1]] });
    assert.ok(Math.abs(cents(pitchOf(L, 0.1, 0.5), hz(midi))) < 3, `pitch at ${midi}`);
    assert.ok(thd(L, hz(midi), 0.1, 0.5) < 0.02, `a clean sine at ${midi}`);
  }
  const { L: sub } = render({ params: { ...CLEAN, osc1: 0, osc2: 0.6 } });
  assert.ok(tone(sub, hz(33), 0.1, 0.5) > 10 * tone(sub, hz(45), 0.1, 0.5), "the sub is an octave under");
  const { L: oct } = render({ params: { ...CLEAN, osc1: 0, osc3: 0.6 } });
  assert.ok(tone(oct, hz(57), 0.1, 0.5) > 10 * tone(oct, hz(45), 0.1, 0.5), "the octave is an octave over");
});

test("hellsine: the drive adds harmonics and keeps the level within a few dB", () => {
  const clean = render({ params: CLEAN }).L;
  const base = rms(clean, 0.2, 0.5);
  let lastThd = thd(clean, hz(45), 0.2, 0.5);
  for (const drive of [0.4, 0.7, 1]) {
    const { L } = render({ params: { ...CLEAN, drive } });
    const d = thd(L, hz(45), 0.2, 0.5);
    assert.ok(d > lastThd, `more drive, more harmonics (${drive})`);
    lastThd = d;
    const lvl = db(rms(L, 0.2, 0.5) / base);
    assert.ok(lvl > -3 && lvl < 6, `drive ${drive}: ${lvl.toFixed(1)}dB against clean`);
    assert.ok(peak(L) < 1);
  }
});

test("hellsine: the stages differ, and rectify doubles the note", () => {
  const p = { ...CLEAN, drive: 0.6 };
  const fuzz = render({ params: p, set: { stage: "fuzz" } }).L;
  const clip = render({ params: p, set: { stage: "clip" } }).L;
  const rect = render({ params: p, set: { stage: "rectify" } }).L;
  const f = hz(45);
  assert.ok(tone(rect, 2 * f, 0.2, 0.5) > tone(rect, f, 0.2, 0.5), "rectify: the octave over the note");
  assert.ok(tone(fuzz, f, 0.2, 0.5) > tone(fuzz, 2 * f, 0.2, 0.5), "fuzz keeps the fundamental on top");
  // Fuzz bends from the first dB; clip is a wire until it hits the rail.
  const gentle = { ...CLEAN, drive: 0.3 };
  const fz = thd(render({ params: gentle, set: { stage: "fuzz" } }).L, f, 0.2, 0.5);
  const cl = thd(render({ params: gentle, set: { stage: "clip" } }).L, f, 0.2, 0.5);
  assert.ok(fz > cl + 0.05, `fuzz and clip are not the same stage (${fz.toFixed(3)} / ${cl.toFixed(3)})`);
  for (const a of [fuzz, clip, rect]) assert.ok(db(rms(a, 0.2, 0.5)) > -30 && peak(a) < 1);
});

test("hellsine: the fold adds harmonics before the drive", () => {
  const plain = render({ params: CLEAN }).L;
  const folded = render({ params: { ...CLEAN, fold: 0.6 } }).L;
  assert.ok(thd(folded, hz(45), 0.2, 0.5) > 5 * thd(plain, hz(45), 0.2, 0.5) + 0.1);
});

test("hellsine: the dive starts high and lands on the note", () => {
  const { L } = render({ params: { ...CLEAN, dive: 1, divet: 0.6 }, notes: [[0.01, 45, 1.2, 1]], secs: 1.3 });
  const early = pitchOf(L, 0.02, 0.06), late = pitchOf(L, 0.9, 1.15);
  assert.ok(cents(early, hz(45)) > 600, `starts well above: ${cents(early, hz(45)).toFixed(0)} cents`);
  assert.ok(Math.abs(cents(late, hz(45))) < 15, `lands: ${cents(late, hz(45)).toFixed(0)} cents`);
});

test("hellsine: chaos screams while a note plays and stops when it does", () => {
  const p = { ...CLEAN, drive: 0.9, rel: 0.1 };
  const quiet = render({ params: p, secs: 2 }).L;
  const loud = render({ params: { ...p, chaos: 1 }, secs: 2 }).L;
  // Energy off the harmonic series of the note: the loop's own tone.
  assert.ok(tilt(loud) > tilt(quiet) + 2, "chaos puts something of its own in");
  assert.ok(rms(loud, 1.2, 2) < 1e-5, "and is silent after the note");
  assert.ok(peak(loud) < 1);
});
function tilt(a) {
  let off = 0, on = 0;
  for (let f = 100; f < 6000; f += 37) {
    const m = tone(a, f, 0.2, 0.5);
    const k = f / hz(45);
    if (Math.abs(k - Math.round(k)) < 0.1) on += m * m; else off += m * m;
  }
  return db(Math.sqrt(off) / Math.sqrt(on));
}

test("hellsine: the gate cuts a driven tail", () => {
  const p = { ...CLEAN, drive: 0.9, rel: 0.8 };
  const open = render({ params: p, notes: [[0.01, 45, 0.2, 1]] }).L;
  const gated = render({ params: { ...p, gate: 1 }, notes: [[0.01, 45, 0.2, 1]] }).L;
  assert.ok(rms(open, 0.6, 0.8) > 0.01, "the tail rings without the gate");
  assert.ok(rms(gated, 0.6, 0.8) < rms(open, 0.6, 0.8) / 30, "and is cut with it");
  assert.ok(Math.abs(db(rms(gated, 0.05, 0.15) / rms(open, 0.05, 0.15))) < 1, "the note itself passes");
});

test("hellsine: mono slides to a new note and back to the one still held", () => {
  const notes = [[0.01, 45, 1.0, 1], [0.35, 52, 0.3, 1]];
  const { L } = render({ params: CLEAN, set: { mode: "mono", glide: 0.03 }, notes, secs: 1.1 });
  assert.ok(Math.abs(cents(pitchOf(L, 0.15, 0.33), hz(45))) < 5, "the first note");
  assert.ok(Math.abs(cents(pitchOf(L, 0.48, 0.63), hz(52))) < 5, "slid to the second");
  assert.ok(Math.abs(cents(pitchOf(L, 0.8, 0.98), hz(45))) < 5, "and back to the one held");
  const poly = render({ params: CLEAN, notes: [[0.01, 45, 0.6, 1], [0.01, 52, 0.6, 1]] }).L;
  assert.ok(tone(poly, hz(45), 0.2, 0.5) > 0.02 && tone(poly, hz(52), 0.2, 0.5) > 0.02, "poly plays both");
});

test("hellsine: the width is mono-safe, a stop is silence", () => {
  const { L, R } = render({ params: { ...CLEAN, width: 1 } });
  let side = 0;
  for (let i = Math.round(0.2 * SR); i < Math.round(0.5 * SR); i++) side += (L[i] - R[i]) ** 2;
  assert.ok(side > 0, "wide");
  const mono = render({ params: CLEAN }).L;
  let err = 0;
  for (let i = Math.round(0.2 * SR); i < Math.round(0.5 * SR); i++) err = Math.max(err, Math.abs((L[i] + R[i]) / 2 - mono[i]));
  assert.ok(err < 1e-6, `the sum is the mono signal (${err})`);
  const { L: stopped } = render({ secs: 1.5, params: { ...CLEAN, rel: 0.2 }, notes: [[0.01, 45, 5, 1]], events: [[0.5, { type: "off", when: 0.5 }]] });
  assert.ok(rms(stopped, 0.3, 0.45) > 0.05, "sounding before the stop");
  let zeros = true;
  for (let i = Math.round(1.2 * SR); i < stopped.length; i++) if (stopped[i] !== 0) { zeros = false; break; }
  assert.ok(zeros, "digital silence after");
});

test("hellsine: every patch plays at a sane level", () => {
  for (const name of HELLSINE_TONE_NAMES) {
    const t = hellsineTone(name);
    const params = { drive: t.harm, tone: t.timb, fold: t.morph, decay: t.decay, osc1: t.osc1, osc2: t.osc2, osc3: t.osc3, osc4: t.osc4 };
    for (const [k] of HELLSINE_NUM_CTLS) params[k] = t[`hsn${k}`];
    const { L, R } = render({ secs: 1.2, params, set: { mode: t.hsnmode, stage: t.hsnstage }, notes: [[0.01, 40, 0.8, 1], [0.01, 47, 0.8, 1]] });
    assert.ok(peak(L) < 1 && peak(R) < 1, `${name}: over full scale`);
    assert.ok(Number.isFinite(rms(L, 0, 1.2)), `${name}: not finite`);
    const lvl = db(rms(L, 0.3, 0.7));
    assert.ok(lvl > -28 && lvl < -6, `${name}: ${lvl.toFixed(1)}dBFS`);
  }
});

test("hellsine: the song builder, the mod gates and Strudel know it", () => {
  const song = B.newSong({ bpm: 140 });
  const { index: i } = B.addTrack(song, { engine: "hellsine", name: "riff" });
  assert.equal(song.tracks[i].engineKey, "dm:hellsine");
  B.applyPreset(song, i, "power chug");
  assert.equal(song.tracks[i].params.hsngate, 0.7);
  assert.equal(song.tracks[i].params.hsnmode, "mono");
  B.setParams(song, i, { hsnchaos: 0.4, hsnstage: "rectify", osc3: 0.5 });
  assert.throws(() => B.setParams(song, i, { hsnchaos: 2 }), /hsnchaos/);
  assert.throws(() => B.setParams(song, i, { hsnstage: "wah" }), /hsnstage/);
  const d = B.describeEngine("dm:hellsine");
  assert.equal(d.sliders.harm.label, "drive");
  assert.equal(d.sliders.morph.label, "fold");
  assert.ok(d.presets.some(p => p.name === "ripsaw"));
  B.addLfo(song, i, { target: "hellsine_chaos", shape: "sine", amount: 0.3 });
  B.addLfo(song, i, { target: "timb", shape: "sine", amount: 0.2 });
  B.setAutomation(song, i, { target: "hellsine.crush", values: [0, 0.5, 1, 0.5] });
  B.setAutomation(song, i, { target: "harm", values: [0.2, 0.9] });
  assert.ok(canModulateKey("dm:hellsine", "hellsine_gate") && !canModulateKey("dm:oracle", "hellsine_gate"));
  assert.throws(() => B.addLfo(song, i, { target: "oracle_slop", shape: "sine", amount: 0.2 }));

  const read = readCode(`riff: s("hellsine*4").note("e1").knob("hsnchaos", 0.3).knob("hsnstage", "clip").knob("hsndive", 0.5).knob("osc3", 0.6)`);
  const out = B.newSong({ bpm: 140 });
  writeTracks(out, realize(read));
  const t = out.tracks.find(x => x.engineKey === "dm:hellsine");
  assert.ok(t, "no hellsine track from code");
  assert.equal(t.params.hsnchaos, 0.3);
  assert.equal(t.params.hsnstage, "clip");
  const code = sessionToCode(out, { native: true }).code;
  assert.match(code, /\.s\("hellsine"\)/);
  const back = B.newSong({ bpm: 140 });
  writeTracks(back, realize(readCode(code)));
  const again = back.tracks.find(x => x.engineKey === "dm:hellsine");
  assert.ok(again, "the written code lost the hellsine");
  for (const k of ["hsnchaos", "hsnstage", "hsndive", "osc3", "harm", "timb", "morph", "decay"]) {
    assert.equal(again.params[k], t.params[k], `${k} did not round-trip`);
  }
  assert.match(sessionToCode(out).code, /s\("sine"\)|sound\("sine"\)/, "the portable form is its sine");
});
