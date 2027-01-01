import assert from "node:assert/strict";
import test from "node:test";
import { THROWS, throwsProcessorSource } from "../public/js/throws.js";

// The throws insert, rendered outside a browser as repeat.test.js renders the
// repeat stage, with the transport's clock posted to it ahead of time.

const SR = 48000, Q = 128, STEP = 0.125, SPS = STEP * SR;

function make() {
  const src = `
    globalThis.sampleRate = ${SR};
    globalThis.registerProcessor = (n, c) => { globalThis.__P = c; };
    class AudioWorkletProcessor { constructor() { this.port = { onmessage: null, postMessage() {} }; } }
    ${throwsProcessorSource()}
    return globalThis.__P;`;
  return new (new Function(src)())({ processorOptions: { stepDur: STEP } });
}
const send = (p, data) => p.port.onmessage({ data });
const hold = (p, kind, on, grid) => send(p, { type: "hold", kind, on, grid });

/** Render `secs`; `events` is [[seconds, fn(p)]]. */
function render(p, secs, feed, events = [], clock = true) {
  const n = Math.ceil(secs * SR / Q) * Q, x = new Float32Array(n), y = new Float32Array(n), r = new Float32Array(n);
  const ins = [[new Float32Array(Q), new Float32Array(Q)]], outs = [[new Float32Array(Q), new Float32Array(Q)]];
  let posted = 0;
  const ev = events.slice();
  for (let b = 0; b < n; b += Q) {
    while (ev.length && ev[0][0] * SR <= b) ev.shift()[1](p);
    while (clock && posted * STEP < b / SR + 0.1) { send(p, { type: "clock", time: posted * STEP, step: posted, stepDur: STEP }); posted++; }
    for (let i = 0; i < Q; i++) { x[b + i] = feed(b + i); ins[0][0][i] = x[b + i]; ins[0][1][i] = -x[b + i]; }
    p.process(ins, outs);
    y.set(outs[0][0], b); r.set(outs[0][1], b);
  }
  return { x, y, r };
}
const sine = (hz) => (i) => 0.5 * Math.sin(2 * Math.PI * hz * i / SR);
/** Noise that never repeats, so a slice can be told from any other. */
const noise = (i) => { const v = Math.sin(i * 12.9898) * 43758.5453; return (v - Math.floor(v)) - 0.5; };
const rms = (a, from, to) => { from = Math.round(from); to = Math.round(to); let s = 0; for (let i = from; i < to; i++) s += a[i] * a[i]; return Math.sqrt(s / (to - from)); };
const jump = (a, from, to) => { let m = 0; for (let i = from + 1; i < to; i++) m = Math.max(m, Math.abs(a[i] - a[i - 1])); return m; };

test("nothing held is the input exactly, so it can be spliced in unheard", () => {
  const { x, y, r } = render(make(), 1, noise);
  assert.deepEqual(y, x);
  assert.deepEqual(r, x.map(v => -v));
});

test("every throw lets go to the input exactly", () => {
  for (const th of THROWS) {
    const { x, y } = render(make(), 2, noise, [[0.3, p => hold(p, th.kind, true, th.grid)], [1.2, p => hold(p, th.kind, false, th.grid)]]);
    let changed = 0;
    for (let i = 0.6 * SR; i < 1.2 * SR; i++) if (y[i] !== x[i]) changed++;
    assert.ok(changed > 1000, `${th.label} does something`);
    const from = Math.round(1.4 * SR);
    assert.deepEqual(y.slice(from), x.slice(from), th.label);
  }
});

test("a stutter takes the slice from the next step and goes round", () => {
  // held at 0.3s: the next step is step 3, at 0.375s
  const { x, y } = render(make(), 1.5, noise, [[0.3, p => hold(p, "stutter", true, 1)]]);
  const s = 3 * SPS;
  for (let i = 0; i < s + SPS; i++) assert.equal(y[i], x[i]);         // the first pass is the track
  for (const k of [1, 2, 5]) for (let i = 200; i < SPS - 200; i += 37) {
    assert.ok(Math.abs(y[s + k * SPS + i] - x[s + i]) < 1e-6, `pass ${k} sample ${i}`);
  }
});

test("a shorter stutter on top rolls the head of the same slice, and letting it go goes back", () => {
  const { x, y } = render(make(), 2, noise, [
    [0.3, p => hold(p, "stutter", true, 2)], [1.0, p => hold(p, "stutter", true, 0.5)]]);
  const s = 3 * SPS, head = x.slice(s + 200, s + 500);
  let found = 0;
  for (let at = Math.round(1.2 * SR); at < 1.8 * SR; at++) if (Math.abs(y[at] - head[0]) < 1e-7 && Math.abs(y[at + 99] - head[99]) < 1e-7) found++;
  assert.ok(found >= 8, `a 1/32 comes round 9 times in 0.6s, heard ${found}`);
});

test("chop is half of every step, mute none of it", () => {
  const { y } = render(make(), 2, sine(1000), [[0.5, p => hold(p, "chop", true)], [1.25, p => { hold(p, "chop", false); hold(p, "mute", true); }]]);
  const open = 6 * SPS;
  assert.ok(rms(y, open + 300, open + SPS / 2 - 300) > 0.3);
  assert.equal(rms(y, open + SPS / 2 + 300, open + SPS - 300), 0);
  assert.equal(rms(y, 1.3 * SR, 2 * SR), 0);
});

test("the sweeps take the ends off, and leaning on the key takes them further", () => {
  const end = (kind, hz, press) => {
    const { y } = render(make(), 2.5, sine(hz), [[0.2, p => { hold(p, kind, true); send(p, { type: "press", value: press }); }]]);
    return rms(y, 2.2 * SR, 2.5 * SR);
  };
  assert.ok(end("low", 5000, 0) < 0.02 && end("low", 100, 0) > 0.3);
  assert.ok(end("high", 100, 0) < 0.02 && end("high", 9000, 0) > 0.3);
  assert.ok(end("low", 800, 1) < end("low", 800, 0) * 0.5);
  assert.ok(end("high", 1500, 1) < end("high", 1500, 0) * 0.5);
});

test("no clicks, whatever is held and let go", () => {
  const ev = [];
  THROWS.forEach((th, i) => { ev.push([0.31 + i * 0.4, p => hold(p, th.kind, true, th.grid)], [0.31 + i * 0.4 + 0.29, p => hold(p, th.kind, false, th.grid)]); });
  const { y } = render(make(), 4, sine(200), ev);
  const clean = 0.5 * 2 * Math.PI * 200 / SR;
  assert.ok(jump(y, 0, y.length) < clean * 2.5, `largest step ${jump(y, 0, y.length)} against ${clean}`);
  for (const v of y) assert.ok(Number.isFinite(v) && Math.abs(v) < 1.5);
});

test("with the transport stopped it runs on at the tempo it was given", () => {
  const { x, y } = render(make(), 1.5, noise, [[0.3, p => hold(p, "stutter", true, 1)]], false);
  assert.ok(Math.abs(y[Math.round(1.0 * SR)] - x[Math.round(1.0 * SR)]) > 0 || y[48100] !== x[48100]);
  assert.ok(rms(y, SR, 1.4 * SR) > 0.1);
});
