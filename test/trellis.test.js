import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import {
  TRELLIS_DEFAULTS, TRELLIS_ENGINE_TIPS, TRELLIS_NUM_CTLS, TRELLIS_PLAY_TIPS, TRELLIS_RATE_BEATS, TRELLIS_SEL_CTLS, TRELLIS_TONE_NAMES, trellisTone,
} from "../public/js/engineData.js";
import { trellisProcessorSource } from "../public/js/trellis.js";
import { canModulateKey } from "../public/js/constants.js";
import { defaultTrackParams } from "../public/js/soundDefaults.js";
import * as B from "../public/js/songBuilder.js";
import { readCode, realize, sessionToCode, writeTracks } from "../public/js/strudel.js";

// The trellis, rendered outside a browser, as oracle.test.js renders the
// oracle. What is pinned: which notes a lone note becomes, in key and out;
// the voicing dial; that a written chord is not given another; each way of
// playing it and that nothing hangs after any of them; the bass; the
// engines' pitch and level; the markup, the builder and Strudel.

let seed = 0x5eed;
Math.random = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);

const SR = 48000, Q = 128;
const W = new Function(`
  globalThis.sampleRate = ${SR};
  globalThis.currentFrame = 0;
  globalThis.registerProcessor = (n, c) => { globalThis.__P = c; };
  class AudioWorkletProcessor { constructor() { this.port = { onmessage: null, postMessage() {} }; } }
  globalThis.AudioWorkletProcessor = AudioWorkletProcessor;
  ${trellisProcessorSource()}
  return { Cls: globalThis.__P, chordOf, voiceChord, orderNotes, bassNote };`)();
const PARAM_DEFAULTS = Object.fromEntries(W.Cls.parameterDescriptors.map(d => [d.name, d.defaultValue]));
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** Renders notes [when, midi, dur, vel, stack] and logs every strike. */
function render({ secs = 1, set = {}, params = {}, notes = [[0.01, 60, 0.6]], events = [], gap = 0.125, mask = -1, at = null } = {}) {
  const inst = new W.Cls();
  const log = [], bass = [];
  let now = 0;
  const strike = inst.strike.bind(inst), strikeBass = inst.strikeBass.bind(inst);
  inst.strike = (n, id, vel, ...r) => { log.push({ t: now / SR, n, vel }); strike(n, id, vel, ...r); };
  inst.strikeBass = (n, ...r) => { bass.push({ t: now / SR, n: W.bassNote(n) }); strikeBass(n, ...r); };
  inst.onMessage({ type: "set", ...set });
  let id = 0;
  for (const [when, note, dur, vel, stack] of notes) {
    inst.onMessage({ type: "note", when, id: ++id, note, dur, vel: vel ?? 1, glide: 0, stack: stack ?? 1, gap, mask });
  }
  const P = {};
  for (const [k, v] of Object.entries({ ...PARAM_DEFAULTS, ...params })) P[k] = Float32Array.of(v);
  const n = Math.round(secs * SR / Q) * Q;
  const L = new Float32Array(n), R = new Float32Array(n);
  const pending = events.slice();
  for (let b = 0; b < n; b += Q) {
    now = b;
    while (pending.length && pending[0][0] * SR <= b) inst.onMessage(pending.shift()[1]);
    at?.(b / SR, P);
    globalThis.currentFrame = b;
    const o = [new Float32Array(Q), new Float32Array(Q)];
    inst.process([], [o], P);
    L.set(o[0], b); R.set(o[1], b);
  }
  return { L, R, log, bass, inst };
}
const rms = (a, t0, t1) => {
  let s = 0; const i0 = Math.round(t0 * SR), i1 = Math.min(a.length, Math.round(t1 * SR));
  for (let i = i0; i < i1; i++) s += a[i] * a[i];
  return Math.sqrt(s / (i1 - i0));
};
const peak = (a) => a.reduce((p, x) => Math.max(p, Math.abs(x)), 0);
const db = (x) => 20 * Math.log10(Math.max(1e-12, x));
function tone(a, f, t0, t1) {
  const i0 = Math.round(t0 * SR), n = Math.round(t1 * SR) - i0, w = 2 * Math.PI * f / SR;
  let re = 0, im = 0;
  for (let i = 0; i < n; i++) {
    const x = a[i0 + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n));
    re += x * Math.cos(w * i); im += x * Math.sin(w * i);
  }
  return Math.hypot(re, im) * 4 / n;
}
const pitches = (r) => r.log.map(x => x.n);

test("trellis: the tables agree with the processor and the markup", () => {
  const D = defaultTrackParams();
  for (const [k, , , def] of TRELLIS_NUM_CTLS) assert.equal(PARAM_DEFAULTS[k], def, k);
  assert.deepEqual([PARAM_DEFAULTS.voicing, PARAM_DEFAULTS.tone, PARAM_DEFAULTS.ensemble, PARAM_DEFAULTS.decay], [D.harm, D.timb, D.morph, D.decay]);
  const inst = new W.Cls();
  for (const [k, def] of TRELLIS_SEL_CTLS) assert.equal(inst.sel[k], def, k);
  for (const k of Object.keys(TRELLIS_DEFAULTS)) assert.equal(D[k], TRELLIS_DEFAULTS[k], k);
  const values = Object.fromEntries(TRELLIS_SEL_CTLS.map(c => [c[0], c[2]]));
  assert.deepEqual(Object.keys(TRELLIS_ENGINE_TIPS), values.engine);
  assert.deepEqual(Object.keys(TRELLIS_PLAY_TIPS), values.play);
  assert.deepEqual(Object.keys(TRELLIS_RATE_BEATS), values.rate);
  for (const name of TRELLIS_TONE_NAMES) {
    const t = trellisTone(name);
    for (const [k, lo, hi] of TRELLIS_NUM_CTLS) assert.ok(t[`trl${k}`] >= lo && t[`trl${k}`] <= hi, `${name}: ${k}`);
    for (const [k, , vs] of TRELLIS_SEL_CTLS) assert.ok(vs.includes(t[`trl${k}`]), `${name}: ${k}`);
    for (const k of ["harm", "timb", "morph", "decay"]) assert.ok(t[k] >= 0 && t[k] <= 1, `${name}: ${k}`);
    assert.equal(Object.keys(t).length, Object.keys(TRELLIS_DEFAULTS).length + 4, `${name}: a stray key`);
  }
  const src = fs.readFileSync(new URL("../app/studioMarkup.ts", import.meta.url), "utf8");
  const panel = src.match(/const TRELLIS_PANEL = `([\s\S]*?)`;/)[1];
  for (const [k, lo, hi, def] of TRELLIS_NUM_CTLS) {
    const m = panel.match(new RegExp(`class="p-trl${k}" type="range" min="([\\d.]+)" max="([\\d.]+)" step="[\\d.]+" value="([\\d.]+)"`));
    assert.deepEqual(m?.slice(1).map(Number), [lo, hi, def], k);
  }
  for (const [k, , vs] of TRELLIS_SEL_CTLS) {
    const m = panel.match(new RegExp(`<select class="p-trl${k}"[^>]*>([\\s\\S]*?)</select>`));
    assert.deepEqual([...m[1].matchAll(/value="([^"]*)"/g)].map(x => x[1]), vs, k);
  }
  assert.ok(src.includes("${TRELLIS_PANEL}"));
});

test("trellis: a lone note becomes the chord asked for", () => {
  const C = (n, type, ext = "none", mask = -1) => W.chordOf(n, type, ext, mask);
  assert.deepEqual(C(60, "major"), [0, 4, 7]);
  assert.deepEqual(C(60, "minor", "7+9"), [0, 3, 7, 10, 14]);
  assert.deepEqual(C(60, "sus", "maj7"), [0, 5, 7, 11]);
  assert.deepEqual(C(60, "dim", "6"), [0, 3, 6, 9]);
  assert.deepEqual(C(60, "off", "7"), [0]);
  // C major, the seven degrees with their sevenths.
  const want = { 60: [4, 7, 11], 62: [3, 7, 10], 64: [3, 7, 10], 65: [4, 7, 11], 67: [4, 7, 10], 69: [3, 7, 10], 71: [3, 6, 10] };
  for (const [n, iv] of Object.entries(want)) assert.deepEqual(C(Number(n), "key", "7"), [0, ...iv], `degree at ${n}`);
  // Every chord on a scale note of any seven-note mode stays in the scale.
  for (const deg of [[0, 2, 3, 5, 7, 8, 10], [0, 1, 3, 5, 7, 8, 10], [0, 2, 3, 5, 7, 8, 11]]) {
    const mask = deg.reduce((m, d) => m | (1 << ((d + 9) % 12)), 0);
    for (const d of deg) for (const iv of C(57 + d, "key", "7+9", mask)) {
      assert.ok(deg.includes((d + iv) % 12), `${deg}: ${d}+${iv}`);
    }
  }
  assert.deepEqual(pitches(render()), [60, 64, 67]);
});

test("trellis: the dial inverts, and stays in range", () => {
  const v = (dial, ns = [60, 64, 67]) => W.voiceChord(ns.map(n => ({ n, id: 1 })), dial).map(x => x.n);
  assert.deepEqual(v(0.5), [60, 64, 67]);
  assert.deepEqual(v(0.5 + 1 / 16), [64, 67, 72]);
  assert.deepEqual(v(0.5 - 1 / 16), [55, 60, 64]);
  assert.deepEqual(v(0.5 + 3 / 16), [72, 76, 79]);
  for (const root of [24, 60, 96]) for (let d = 0; d <= 1; d += 0.125) {
    const ns = v(d, [root, root + 4, root + 7, root + 14]);
    assert.equal(new Set(ns).size, 4);
    assert.ok(Math.min(...ns) >= 24 && Math.max(...ns) <= 110, `${root} at ${d}: ${ns}`);
  }
  // The dial is read as each note starts: an arp follows it mid-chord.
  const r = render({ set: { play: "arp" }, notes: [[0.01, 60, 0.9]], at: (t, P) => { P.voicing[0] = t < 0.45 ? 0.5 : 0.5 + 3 / 16; } });
  assert.deepEqual([r.log[0].n, Math.min(...r.log.slice(-3).map(x => x.n))], [60, 72]);
});

test("trellis: a written chord keeps its own notes", () => {
  const chord = [[0.01, 60, 0.5, 1, 3], [0.01, 63, 0.5, 1, 3], [0.01, 68, 0.5, 1, 3]];
  const together = render({ notes: chord });
  assert.deepEqual(pitches(together), [60, 63, 68]);
  assert.equal(together.bass.length, 1, "with one bass under it");
  const strummed = render({ notes: chord.map((n, i) => [0.01 + i * 0.03, ...n.slice(1)]) });
  assert.deepEqual(pitches(strummed), [60, 63, 68], "spread by the step, no chord grown on each");
});

test("trellis: each way of playing it", () => {
  const strum = render({ set: { play: "strum" }, params: { time: 0.5 } });
  assert.deepEqual(pitches(strum), [60, 64, 67]);
  assert.ok(Math.abs(strum.log[2].t - strum.log[0].t - 0.15) < 0.01, "spread by the time knob");
  assert.deepEqual(pitches(render({ set: { play: "strum", dir: "down" } })), [67, 64, 60]);
  const slop = render({ set: { play: "slop" }, params: { time: 1 } });
  assert.deepEqual(pitches(slop).sort(), [60, 64, 67]);
  assert.ok(new Set(slop.log.map(x => x.vel)).size === 3);
  assert.deepEqual(pitches(render({ set: { play: "harp" } })), [60, 64, 67, 72, 76, 79]);
  const arp = render({ set: { play: "arp", dir: "updown" }, notes: [[0.01, 60, 0.75]] });
  assert.deepEqual(pitches(arp), [60, 64, 67, 64, 60, 64]);
  assert.ok(Math.abs(arp.log[1].t - arp.log[0].t - 0.125) < 0.004, "at the rate");
  const stabs = render({ set: { play: "stabs" }, notes: [[0, 60, 1]], secs: 1.2 });
  const times = [...new Set(stabs.log.map(x => Math.round(x.t / 0.125)))];
  assert.deepEqual(times, [0, 3, 6], "3-3-2");
});

test("trellis: nothing hangs, whatever the playing and however short the note", () => {
  for (const play of TRELLIS_SEL_CTLS.find(c => c[0] === "play")[2]) {
    for (const dur of [0.02, 0.4]) for (const bmode of ["hold", "pulse"]) {
      const { L, inst } = render({ set: { play, bmode, range: "3" }, params: { time: 1, rel: 0.2 }, notes: [[0.01, 60, dur]], secs: dur + 0.8 });
      assert.ok(peak(L) > 0.01, `${play}: silent`);
      assert.ok(inst.voices.every(v => v.stage === 0) && !inst.b.on && !inst.perf, `${play} ${dur}: still sounding`);
      assert.equal(peak(L.subarray(L.length - 2000)), 0, `${play}: not digital silence`);
    }
  }
  // A stop in the middle: the arp and the strum's later notes never come.
  for (const play of ["arp", "harp"]) {
    const r = render({ set: { play }, params: { time: 1, rel: 0.1 }, notes: [[0.01, 60, 30]], events: [[0.3, { type: "off", when: 0.3 }]], secs: 1 });
    assert.ok(r.log.every(x => x.t <= 0.31), `${play}: played on after the stop`);
    assert.equal(peak(r.L.subarray(r.L.length - 2000)), 0);
  }
});

test("trellis: the bass follows the root", () => {
  assert.equal(W.bassNote(60), 36);
  assert.equal(W.bassNote(64), 28);
  assert.equal(W.bassNote(63), 39);
  const only = render({ set: { bmode: "only" } });
  assert.equal(only.log.length, 0);
  assert.ok(tone(only.L, hz(36), 0.2, 0.5) > 0.05);
  assert.equal(render({ set: { bmode: "off" } }).bass.length, 0);
  assert.equal(render({ set: { bmode: "pulse" }, notes: [[0.01, 60, 0.95]], secs: 1.1 }).bass.length, 4);
});

const ENGINES = TRELLIS_SEL_CTLS.find(c => c[0] === "engine")[2];
test("trellis: every engine holds its pitch from low to high, with no offset, and ends in silence", () => {
  for (const engine of ENGINES) for (const n of [36, 48, 60, 84, 100]) {
    const { L, inst } = render({ secs: 1.4, set: { engine, chord: "off", bmode: "off" }, params: { ensemble: 0, atk: 0, sus: 1, rel: 0.1, decay: 0.8, tone: 0.6 }, notes: [[0.01, n, 1]] });
    const f = hz(n);
    // The strongest place within a semitone is the note. The lowest one has
    // too few cycles here to tell a detuned pair apart from a wrong pitch.
    let best = 0, at = 0;
    for (let c = -100; c <= 100; c += 2) { const m = tone(L, f * 2 ** (c / 1200), 0.2, 0.95); if (m > best) { best = m; at = c; } }
    assert.ok(n === 36 || Math.abs(at) <= (engine === "super" ? 20 : 15), `${engine} at ${n}: ${at} cents`);
    let mean = 0; for (let i = 0.2 * SR; i < 0.95 * SR; i++) mean += L[i] / (0.75 * SR);
    assert.ok(Math.abs(mean) < 0.02 * peak(L), `${engine} at ${n}: offset ${mean}`);
    assert.ok(peak(L) > 0.02 && peak(L) < 1 && inst.voices.every(v => v.stage === 0) && peak(L.subarray(L.length - 2000)) === 0, `${engine} at ${n}`);
  }
});

test("trellis: what each newer engine is for", () => {
  const go = (engine, params, n = 60, dur = 0.9) => render({ secs: 1, set: { engine, chord: "off", bmode: "off" }, params: { ensemble: 0, atk: 0, sus: 1, ...params }, notes: [[0.01, n, dur]] }).L;
  const f = hz(60);
  const o = (tn) => { const a = go("organ", { tone: tn }); return [4, 8].map(k => tone(a, f * k, 0.4, 0.9) / tone(a, f, 0.4, 0.9)); };
  assert.ok(o(0.1)[0] < 0.01 && o(0.65)[0] > 0.2 && o(0.65)[1] < 0.01 && o(1)[1] > 0.1, "the drawbars come out one after another");
  const p = go("pluck", { decay: 0.2 }), q = go("pluck", { decay: 0.9 });
  assert.ok(db(rms(p, 0.7, 0.9) / rms(p, 0.02, 0.2)) < db(rms(q, 0.7, 0.9) / rms(q, 0.02, 0.2)) - 6, "a short string and a long one");
  const y = go("sync", { sus: 1, decay: 0.3, tone: 0.8 });
  const third = (t) => tone(y, f * 3, t, t + 0.1) / tone(y, f * 2, t, t + 0.1);
  assert.ok(third(0.02) > 1 && third(0.7) < 0.3, "the tear falls through the harmonics");
  // On a low note the vowel is there to see: ah has far more at 1.1k than oo.
  const at = (tn) => { const a = go("choir", { tone: tn }, 45); const g = hz(45); return tone(a, g * 10, 0.3, 0.9) / tone(a, g * 3, 0.3, 0.9); };
  assert.ok(at(0.667) > 3 * at(0), `${at(0)} ${at(0.667)}`);
});

test("trellis: the engines are in tune, brighten with tone, and are level with each other", () => {
  const solo = { set: { chord: "off", bmode: "off" }, params: { ensemble: 0, width: 0, atk: 0, sus: 1 } };
  const lvls = [];
  for (const engine of ENGINES) {
    const go = (tn) => render({ set: { ...solo.set, engine }, params: { ...solo.params, tone: tn } }).L;
    const a = go(0.5), f = hz(60);
    assert.ok(tone(a, f, 0.1, 0.5) > 8 * tone(a, f * 1.06, 0.1, 0.5), `${engine}: on pitch`);
    // The mean frequency: how steep the wave is for its level.
    const hi = (tn) => { const x = go(tn), d = x.map((v, i) => v - (x[i - 1] ?? 0)); return rms(d, 0.02, 0.4) / rms(x, 0.02, 0.4); };
    assert.ok(hi(0.9) > 1.2 * hi(0.2), `${engine}: tone brightens ${hi(0.2)} ${hi(0.9)}`);
    lvls.push(db(rms(render({ set: { engine }, params: { sus: 1 } }).L, 0.1, 0.5)));
  }
  assert.ok(Math.max(...lvls) - Math.min(...lvls) < 5, lvls.map(x => x.toFixed(1)).join(" "));
});

test("trellis: every patch sits at a sane level", () => {
  for (const name of TRELLIS_TONE_NAMES) {
    const t = trellisTone(name);
    const params = { voicing: t.harm, tone: t.timb, ensemble: t.morph, decay: t.decay }, set = {};
    for (const [k] of TRELLIS_NUM_CTLS) params[k] = t[`trl${k}`];
    for (const [k] of TRELLIS_SEL_CTLS) set[k] = t[`trl${k}`];
    const { L, R } = render({ secs: 2, params, set, notes: [[0.01, 60, 1.8]] });
    const lvl = db(rms(L, 0.1, 1.8));
    assert.ok(peak(L) < 1 && peak(R) < 1 && lvl > -32 && lvl < -8, `${name}: ${lvl.toFixed(1)}dB, peak ${peak(L).toFixed(2)}`);
  }
});

test("trellis: the song builder, the mod gates and Strudel know it", () => {
  const song = B.newSong({ bpm: 100 });
  const { index: i } = B.addTrack(song, { engine: "trellis", name: "chords" });
  assert.equal(song.tracks[i].engineKey, "dm:trellis");
  B.applyPreset(song, i, "climbing vine");
  assert.equal(song.tracks[i].params.trlplay, "arp");
  B.setParams(song, i, { trlext: "7+9", trlbass: 0.2 });
  assert.throws(() => B.setParams(song, i, { trlplay: "bow" }), /trlplay/);
  assert.equal(B.describeEngine("dm:trellis").sliders.harm.label, "voicing");
  B.addLfo(song, i, { target: "harm", shape: "sine", amount: 0.3 });
  B.addLfo(song, i, { target: "trellis_bass", shape: "sine", amount: 0.3 });
  B.setAutomation(song, i, { target: "trellis.time", values: [0, 1] });
  assert.ok(canModulateKey("dm:trellis", "trellis_width") && !canModulateKey("dm:oracle", "trellis_width"));

  const read = readCode(`chords: s("trellis").note("c4").knob("trlext", "7+9").knob("trlplay", "harp").knob("harm", 0.7)`);
  const out = B.newSong({ bpm: 100 });
  writeTracks(out, realize(read));
  const back = B.newSong({ bpm: 100 });
  writeTracks(back, realize(readCode(sessionToCode(out, { native: true }).code)));
  const t = back.tracks.find(x => x.engineKey === "dm:trellis");
  assert.deepEqual([t?.params.trlext, t?.params.trlplay, t?.params.harm], ["7+9", "harp", 0.7]);
});
