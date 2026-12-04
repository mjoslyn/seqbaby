import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

import {
  VOCODER_CARRIERS, VOCODER_KNOBS, VOCODER_NOTES, VOCODER_SELECTS, vocoderFormantLabel, vocoderNodeSet,
  vocoderPitchLabel, vocoderProcessorSource,
} from "../public/js/vocoder.js";
import { defaultFxConfig } from "../public/js/soundDefaults.js";
import { AUTOMATION_TARGETS, FX_STAGE_KEYS, LFO_KEYS } from "../public/js/constants.js";
import * as sb from "../public/js/songBuilder.js";

// The vocoder stage, rendered outside a browser the way repeat.test.js renders
// the repeat: the processor source run in Node, a voice fed in, notes posted
// the way FXRack.notes posts them.

const SR = 48000;
const Q = 128;
const D = defaultFxConfig().vocoder;

function make(o = {}) {
  const clock = { t: 0 };
  const Cls = new Function("clock", `
    globalThis.sampleRate = ${SR};
    globalThis.registerProcessor = (n, c) => { globalThis.__P = c; };
    Object.defineProperty(globalThis, "currentTime", { get: () => clock.t, configurable: true });
    class AudioWorkletProcessor { constructor() { this.port = { onmessage: null, postMessage() {} }; } }
    globalThis.AudioWorkletProcessor = AudioWorkletProcessor;
    ${vocoderProcessorSource()}\n return globalThis.__P;`)(clock);
  const p = new Cls({ processorOptions: { carrier: 0, follow: true, ...o } });
  p.clock = clock;
  return p;
}
const send = (p, data) => p.port.onmessage({ data });

function render(p, secs, feed, knobs = {}, from = 0, car = null) {
  const n = Math.floor(secs * SR / Q) * Q;
  const out = new Float32Array(n);
  const params = Object.fromEntries(VOCODER_KNOBS.map((k) => [k, Float32Array.of(knobs[k] ?? D[k])]));
  const ins = [[new Float32Array(Q), new Float32Array(Q)], car ? [new Float32Array(Q)] : []];
  const outs = [[new Float32Array(Q), new Float32Array(Q)]];
  for (let b = 0; b * Q < n; b++) {
    p.clock.t = from + b * Q / SR;
    for (let i = 0; i < Q; i++) { const v = feed(b * Q + i); ins[0][0][i] = v; ins[0][1][i] = v; if (car) ins[1][0][i] = car(b * Q + i); }
    p.process(ins, outs, params);
    out.set(outs[0][0], b * Q);
    assert.deepEqual(outs[0][0], outs[0][1]);
  }
  return out;
}

const rms = (a, from = 0, to = a.length) => { let s = 0; for (let i = from; i < to; i++) s += a[i] * a[i]; return Math.sqrt(s / (to - from)); };
const db = (x) => 20 * Math.log10(Math.max(1e-12, x));
const peak = (a) => { let m = 0; for (const v of a) m = Math.max(m, Math.abs(v)); return m; };
/** Amplitude at one frequency over the second half of a render. */
function at(a, hz) {
  let re = 0, im = 0; const from = a.length >> 1, n = a.length - from;
  for (let i = 0; i < n; i++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n); re += a[from + i] * w * Math.cos(2 * Math.PI * hz * i / SR); im += a[from + i] * w * Math.sin(2 * Math.PI * hz * i / SR); }
  return 4 * Math.hypot(re, im) / n;
}
/** Energy above and below a frequency, as a ratio in dB (a crude brightness). */
function above(a, hz) {
  let lp = 0, hi = 0, lo = 0; const k = 1 - Math.exp(-2 * Math.PI * hz / SR);
  for (let i = a.length >> 1; i < a.length; i++) { lp += (a[i] - lp) * k; hi += (a[i] - lp) ** 2; lo += lp * lp; }
  return db(Math.sqrt(hi / lo));
}

/** A voice: a 140Hz pulse train through three formants (an "ah"). */
function voice() {
  let ph = 0; const st = new Float64Array(6); const F = [[700, 90], [1200, 110], [2600, 160]];
  return () => {
    ph += 140 / SR; let x = 0; if (ph >= 1) { ph -= 1; x = 1; }
    let y = 0;
    F.forEach(([f, bw], k) => {
      const r = Math.exp(-Math.PI * bw / SR), c = 2 * r * Math.cos(2 * Math.PI * f / SR);
      const o = x + c * st[k * 2] - r * r * st[k * 2 + 1]; st[k * 2 + 1] = st[k * 2]; st[k * 2] = o; y += o;
    });
    return y * 0.05;
  };
}

test("the tables: defaults for every knob and select, a target of each kind, a stage", () => {
  for (const k of VOCODER_KNOBS) {
    assert.ok(D[k] >= 0 && D[k] <= 1, k);
    assert.ok(LFO_KEYS.includes(`vocoder_${k}`), k);
    assert.ok(AUTOMATION_TARGETS[`fx.vocoder.${k}`], k);
  }
  assert.ok(LFO_KEYS.includes("vocoder") && AUTOMATION_TARGETS["fx.vocoder"]);
  assert.ok(FX_STAGE_KEYS.includes("vocoder"));
  assert.equal(D.wet, 0);
  for (const k of Object.keys(VOCODER_SELECTS)) assert.ok(VOCODER_SELECTS[k].includes(D[k]), k);
  assert.deepEqual(vocoderNodeSet({ carrier: "noise", notes: "fixed" }), { carrier: 2, follow: false });
  assert.deepEqual(vocoderNodeSet({}), { carrier: 0, follow: true });
  assert.equal(vocoderPitchLabel(0.5), "0 st");
  assert.equal(vocoderPitchLabel(0.75), "+12 st");
  assert.equal(vocoderFormantLabel(0), "−12 st");
  // the processor's own defaults are the config's
  const src = vocoderProcessorSource();
  const d = new Function(`return (${/const d = (\{[^}]+\})/.exec(src)[1]})`)();
  for (const k of VOCODER_KNOBS) assert.equal(d[k], D[k], k);
});

test("the markup: a control per knob at its default, the selects' options the tables'", () => {
  const html = readFileSync(new URL("../app/studioMarkup.ts", import.meta.url), "utf8");
  const row = /<div class="sq-fx__row" data-fx="vocoder">([\s\S]*?)\n        <\/div>/.exec(html)[1];
  for (const k of ["wet", ...VOCODER_KNOBS]) {
    const m = new RegExp(`class="fx-vocoder-${k}" type="range" min="0" max="1" step="0.01" value="([0-9.]+)"`).exec(row);
    assert.ok(m, k);
    assert.equal(Number(m[1]), D[k], k);
  }
  for (const [k, list] of Object.entries(VOCODER_SELECTS)) {
    const sel = new RegExp(`<select class="fx-vocoder-${k}">([\\s\\S]*?)</select>`).exec(row)[1];
    assert.deepEqual([...sel.matchAll(/value="([a-z]+)"/g)].map((m) => m[1]), list, k);
    assert.ok(new RegExp(`value="${D[k]}" selected`).test(sel), k);
  }
  assert.deepEqual(VOCODER_CARRIERS, ["saw", "pulse", "noise", "track"]);
  assert.match(row, /<select class="sq-voc__source">/);
  assert.match(row, /class="sq-voc__hide" type="checkbox"/);
  assert.deepEqual(VOCODER_NOTES, ["follow", "fixed"]);
});

test("silence in is silence out, and it stays out after a voice stops", () => {
  const p = make();
  assert.equal(peak(render(p, 0.5, () => 0)), 0);
  const v = voice();
  render(p, 1, v);
  const tail = render(p, 4, () => 0, {}, 1);
  assert.equal(peak(tail.subarray(3 * SR)), 0);
});

test("the carrier plays the note posted, not the voice's pitch", () => {
  const p = make();
  send(p, { type: "notes", time: 0, midis: [57] });   // A3, 220Hz
  const out = render(p, 1.5, voice(), { detune: 0, hiss: 0 });
  const note = at(out, 220) + at(out, 440) + at(out, 660);
  const own = at(out, 140) + at(out, 280) + at(out, 420);
  assert.ok(db(note / own) > 25, `note ${db(note)} voice ${db(own)}`);
});

test("before any note, and with notes fixed, it is C3; pitch moves it", () => {
  const C3 = 130.8128;
  const a = render(make(), 1.5, voice(), { detune: 0, hiss: 0 });
  assert.ok(db(at(a, C3 * 5) / at(a, 220 * 3)) > 20);
  const p = make({ follow: false });
  send(p, { type: "notes", time: 0, midis: [57] });
  const b = render(p, 1.5, voice(), { detune: 0, hiss: 0 });
  assert.ok(db(at(b, C3 * 5) / at(b, 220 * 3)) > 20);
  // an octave up
  const c = render(make({ follow: false }), 1.5, voice(), { detune: 0, hiss: 0, pitch: 0.75 });
  assert.ok(db(at(c, C3 * 2 * 3) / at(c, C3 * 5)) > 20);
});

test("a chord is a chord, whether it comes whole or a note at a time; a later one replaces it", () => {
  const f = (m) => 440 * 2 ** ((m - 69) / 12);
  for (const whole of [true, false]) {
    const p = make();
    if (whole) send(p, { type: "notes", time: 0.01, midis: [57, 64] });
    else { send(p, { type: "notes", time: 0.01, midis: [57] }); send(p, { type: "notes", time: 0.01, midis: [64] }); }
    const out = render(p, 1.5, voice(), { detune: 0, hiss: 0 });
    assert.ok(at(out, f(57) * 3) > 0.002 && at(out, f(64) * 2) > 0.002, String(whole));
  }
  const p = make();
  send(p, { type: "notes", time: 0, midis: [57] });
  send(p, { type: "notes", time: 0.5, midis: [62] });
  const out = render(p, 2, voice(), { detune: 0, hiss: 0 });
  assert.ok(db(at(out, f(62) * 2) / at(out, f(57) * 3)) > 20);
});

test("a note takes over at its own time, not when it was posted", () => {
  const p = make();
  send(p, { type: "notes", time: 0, midis: [45] });
  send(p, { type: "notes", time: 1, midis: [70] });   // posted at once, due at 1s
  const out = render(p, 2, voice(), { detune: 0, hiss: 0 });
  const first = out.subarray(0, SR), second = out.subarray(SR);
  const hi = 440 * 2 ** (1 / 12) * 2;
  assert.ok(db(at(first, 110 * 6) / at(first, hi)) > 15);
  assert.ok(db(at(second, hi) / at(second, 110 * 7)) > 15);
});

test("it comes out near the level it went in at, on every carrier, and under full scale", () => {
  for (let car = 0; car < 3; car++) {
    const v = voice(); const inp = [];
    const out = render(make({ carrier: car }), 2, () => { const x = v(); inp.push(x); return x; });
    const d = db(rms(out, SR)) - db(rms(inp, SR));
    assert.ok(Math.abs(d) < 6, `carrier ${car}: ${d.toFixed(1)}dB`);
    assert.ok(peak(out) < 1.3);
  }
  // every knob at each end, a loud voice, a full chord: finite and bounded
  for (const v of [0, 1]) {
    const p = make({ carrier: 1 });
    send(p, { type: "notes", time: 0, midis: [36, 48, 52, 55, 59, 62, 65, 69] });
    const g = voice();
    const out = render(p, 0.6, () => g() * 6, Object.fromEntries(VOCODER_KNOBS.map((k) => [k, v])));
    assert.ok(out.every(Number.isFinite));
    assert.ok(peak(out) < 1.3, `knobs at ${v}: ${peak(out)}`);
  }
});

test("the bands follow the voice: it falls when the voice stops, slower with release up", () => {
  const fall = (release) => {
    const p = make(); const v = voice();
    render(p, 1, v, { release });
    const tail = render(p, 0.3, () => 0, { release }, 1);
    return [db(rms(tail, 0, 0.02 * SR)), db(rms(tail, 0.1 * SR, 0.15 * SR))];
  };
  const [a0, a1] = fall(0), [b0, b1] = fall(1);
  assert.ok(a0 - a1 > 50, `short: ${a0} -> ${a1}`);
  assert.ok(b0 - b1 < 12, `long: ${b0} -> ${b1}`);
});

test("the spectrum is the voice's: an ah and an ee through the same carrier differ as they should", () => {
  const vowel = (f1, f2) => { let ph = 0; const st = new Float64Array(4); return () => {
    ph += 140 / SR; let x = 0; if (ph >= 1) { ph -= 1; x = 1; } let y = 0;
    [[f1, 80], [f2, 100]].forEach(([f, bw], k) => { const r = Math.exp(-Math.PI * bw / SR), c = 2 * r * Math.cos(2 * Math.PI * f / SR);
      const o = x + c * st[k * 2] - r * r * st[k * 2 + 1]; st[k * 2 + 1] = st[k * 2]; st[k * 2] = o; y += o; });
    return y * 0.05; }; };
  const ah = render(make(), 1.5, vowel(750, 1150), { hiss: 0, detune: 0 });
  const ee = render(make(), 1.5, vowel(300, 2400), { hiss: 0, detune: 0 });
  // C3's 18th harmonic is by the ee's second formant, its 9th by the ah's
  const C3 = 130.8128, top = (a) => db(at(a, C3 * 18) / at(a, C3 * 9));
  assert.ok(top(ee) - top(ah) > 12, `ee ${top(ee)} ah ${top(ah)}`);
});

test("formant moves the carrier's bands, hiss lets the voice's top through", () => {
  const lo = render(make(), 1.5, voice(), { formant: 0, hiss: 0 });
  const hi = render(make(), 1.5, voice(), { formant: 1, hiss: 0 });
  assert.ok(above(hi, 1500) - above(lo, 1500) > 6);
  const s = (i) => 0.2 * Math.sin(2 * Math.PI * 9000 * i / SR);
  const off = render(make(), 1, s, { hiss: 0 });
  const on = render(make(), 1, s, { hiss: 1 });
  assert.ok(db(at(on, 9000) / Math.max(1e-9, at(off, 9000))) > 20, `on ${db(at(on, 9000))} off ${db(at(off, 9000))}`);
});

test("sharp narrows the bands: a voice in one band reaches its neighbours less", () => {
  // the voice is one sine on a band's centre; C3's 8th harmonic is in that
  // band and its 12th is a band and a half up
  const C3 = 130.8128;
  const s = (i) => 0.3 * Math.sin(2 * Math.PI * C3 * 8 * i / SR);
  const leak = (sharp) => { const a = render(make({ follow: false }), 1.5, s, { sharp, hiss: 0, detune: 0 }); return db(at(a, C3 * 12) / at(a, C3 * 8)); };
  assert.ok(leak(0) - leak(1) > 15, `wide ${leak(0)} narrow ${leak(1)}`);
});

test("another track as the carrier: its pitch and its level, and the stage's own saw with nothing connected", () => {
  // the carrier track: a 196Hz saw (G3) at a synth's level
  const saw = (i) => 0.3 * (2 * ((i * 196 / SR) % 1) - 1);
  const v = voice(); const inp = [];
  const out = render(make({ carrier: 3 }), 2, () => { const x = v(); inp.push(x); return x; }, { hiss: 0 }, 0, saw);
  const own = at(out, 196 * 4) + at(out, 196 * 6);
  const C3 = 130.8128;
  assert.ok(db(own / (at(out, C3 * 5) + at(out, 140 * 5))) > 20, "the carrier track's harmonics, not C3's or the voice's");
  const d = db(rms(out, SR)) - db(rms(inp, SR));
  assert.ok(Math.abs(d) < 8, `level ${d.toFixed(1)}dB`);
  assert.ok(peak(out) < 1.3);
  // posted notes do not move it
  const p = make({ carrier: 3 });
  send(p, { type: "notes", time: 0, midis: [57] });
  const b = render(p, 1.5, voice(), { hiss: 0 }, 0, saw);
  assert.ok(db(at(b, 196 * 4) / at(b, 220 * 3)) > 20);
  // a silent carrier track is silence
  assert.ok(peak(render(make({ carrier: 3 }), 1, voice(), { hiss: 0 }, 0, () => 0)) < 1e-4);
  // no track connected: its own saw, on C3
  const c = render(make({ carrier: 3 }), 1.5, voice(), { hiss: 0, detune: 0 });
  assert.ok(at(c, C3 * 5) > 0.002);
  assert.deepEqual(vocoderNodeSet({ carrier: "track" }), { carrier: 3, follow: true });
});

test("the song builder: the carrier track by index, on the track and not the stage", () => {
  const s = sb.newSong();
  const a = sb.addTrack(s, { engine: "dm:vox" }).index;
  const b = sb.addTrack(s, { engine: "poly saw" }).index;
  const c = sb.addTrack(s, { engine: "808 kick" }).index;
  const r = sb.setFx(s, a, "vocoder", { wet: 1, carrier: "track", source: c, hide: true });
  assert.deepEqual([r.carrier, r.source, r.hide], ["track", c, true]);
  assert.equal(s.tracks[a].vocSourceIndex, c);
  assert.equal(s.tracks[a].fxConfig.vocoder.source, undefined);
  assert.throws(() => sb.setFx(s, a, "vocoder", { source: a }), /its own track/);
  sb.removeTrack(s, b);                       // the index follows the track
  assert.equal(s.tracks[a].vocSourceIndex, c - 1);
  sb.removeTrack(s, c - 1);                   // and goes with it
  assert.equal(s.tracks[a].vocSourceIndex, undefined);
  assert.equal(s.tracks[a].vocHide, undefined);
});

test("the song builder: carriers by name, knobs 0..1, every one a target", () => {
  const s = sb.newSong();
  const { index } = sb.addTrack(s, { engine: "dm:vox" });
  const r = sb.setFx(s, index, "vocoder", { wet: 1, carrier: "pulse", notes: "fixed", pitch: 0.25 });
  assert.equal(r.carrier, "pulse");
  assert.equal(r.release, D.release);
  assert.throws(() => sb.setFx(s, index, "vocoder", { carrier: "square" }), /vocoder.carrier must be one of/);
  assert.throws(() => sb.setFx(s, index, "vocoder", { sharp: 2 }), /vocoder.sharp must be between 0 and 1/);
  sb.addLfo(s, index, { target: "vocoder_formant", amount: 0.3 });
  sb.setAutomation(s, index, { target: "fx.vocoder.pitch", values: [0.5, 0.75] });
  assert.deepEqual(sb.validate(s).errors ?? [], []);
});
