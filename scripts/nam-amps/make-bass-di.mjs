// The bass amps' training signal: this engine's own bass strings, as a DI, over
// the range of playing and level they will meet, plus noise and sweeps.
//   node scripts/nam-amps/make-bass-di.mjs out.f32
import fs from "node:fs";
const SR = 48000, Q = 128;
let s = 11; const R = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
Math.random = R;
const pick = (a) => a[Math.floor(R() * a.length)];
globalThis.sampleRate = SR; globalThis.currentFrame = 0;
globalThis.AudioWorkletProcessor = class { constructor() { this.port = { onmessage: null, postMessage() {} }; } };
let P; globalThis.registerProcessor = (n, c) => { P = c; };
// The strings, pickup, dirt and compressor as they reach the amp, before it.
const { bassProcessorSource } = await import("../../public/js/bass.js");
new Function(bassProcessorSource())();
export function strings(sec, over = {}, seq = null) {
  const g = new P(), p = {};
  for (const d of P.parameterDescriptors) p[d.name] = Float32Array.of(d.defaultValue);
  const set = (k, v) => { p[k][0] = v; };
  set("sustain", 0.2 + 0.7 * R()); set("tone", 0.1 + 0.9 * R()); set("pick", 0.08 + 0.3 * R()); set("pkup", 0.05 + 0.3 * R());
  set("attack", R()); set("comp", R()); set("mute", R() < 0.3 ? 0.2 + 0.5 * R() : 0); set("fret", 0.6 * R());
  set("grind", R() < 0.3 ? 0.6 * R() : 0); set("sub", R() < 0.15 ? 0.8 * R() : 0);
  for (const k in over) set(k, over[k]);
  g.port.onmessage({ data: { type: "set", amp: 0, cab: 4, pkupType: Math.floor(R() * 3), flats: R() < 0.3 } });
  g.tapDi = new Float32Array(Q);
  const step = pick([0.12, 0.2, 0.3, 0.6, 1.2]); let id = 0;
  const note = (t, n, d, v) => g.port.onmessage({ data: { type: "note", when: t, id: ++id, note: n, freq: 440 * 2 ** ((n - 69) / 12), dur: d, vel: v, glide: 0 } });
  if (seq) for (const [t, n, d, v] of seq) note(t, n, d, v);
  else for (let t = 0; t < sec - 0.1; t += step) {
    const n = 28 + Math.floor(R() * R() * 34), v = 0.3 + 0.7 * R();
    note(t, n, step * (0.5 + 0.6 * R()), v); if (R() < 0.12) note(t, n + pick([7, 12, 10]), step, v);
  }
  const o = new Float32Array(Math.round(sec * SR / Q) * Q), b = [[new Float32Array(Q)]];
  for (let i = 0; i < o.length; i += Q) { b[0][0].fill(0); globalThis.currentFrame = i; g.process([], b, p); o.set(g.tapDi, i); }
  return o;
}
if (process.argv[2] && process.argv[1].endsWith("make-bass-di.mjs")) {
  const parts = [];
  for (let i = 0; i < 44; i++) { const x = strings(3), g = 0.06 * (6.5 / 0.06) ** R(); parts.push(x.map((v) => v * g)); }
  for (let k = 0; k < 4; k++) {                                   // log sweeps and noise at rising levels
    const n = SR * 2, a = 0.05 * 5 ** k, x = new Float32Array(n), y = new Float32Array(SR); let ph = 0;
    for (let i = 0; i < n; i++) { ph += 2 * Math.PI * 25 * 300 ** (i / n) / SR; x[i] = a * 0.6 * Math.sin(ph); }
    for (let i = 0; i < SR; i++) y[i] = a * (R() * 2 - 1) * Math.exp(-((i % 6000) / 2500));
    parts.push(x, y);
  }
  for (let i = 0; i < 4; i++) { const x = strings(3), g = [0.2, 0.6, 1.2, 3][i]; parts.push(x.map((v) => v * g)); }   // held out
  const n = parts.reduce((a, p) => a + p.length, 0), all = new Float32Array(n);
  let at = 0, pk = 0; for (const p of parts) { all.set(p, at); at += p.length; for (const v of p) pk = Math.max(pk, Math.abs(v)); }
  fs.writeFileSync(process.argv[2], Buffer.from(all.buffer));
  console.log(`${(n / SR).toFixed(0)}s, peak ${pk.toFixed(1)}`);
}
