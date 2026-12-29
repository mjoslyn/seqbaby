import assert from "node:assert/strict";
import test from "node:test";

import { MELODY_HI, MELODY_LO, generateMelody } from "../public/js/melodyGen.js";
import { SCALES } from "../public/js/theoryData.js";

/** A repeatable random source (mulberry32). */
function seeded(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const roll = (seed, over = {}) => generateMelody({
  len: 16, stepsPerBeat: 4, stepsPerBar: 16, density: 0.5,
  intervals: SCALES.minor, root: 0, near: 60, rng: seeded(seed), ...over,
});
const SEEDS = Array.from({ length: 200 }, (_, i) => i + 1);

test("every scale, length and meter gives notes in key, in range and not overlapping", () => {
  const meters = [[4, 16], [4, 12], [2, 12], [2, 14], [2, 10], [16, 16], [1, 5]];
  for (const [mode, intervals] of Object.entries(SCALES)) {
    if (!intervals) continue;
    for (const len of [1, 3, 7, 16, 23, 64, 128]) {
      for (const [stepsPerBeat, stepsPerBar] of meters) {
        for (const density of [0.05, 0.5, 1]) {
          const root = len % 12;
          const near = [12, 36, 60, 100][len % 4];
          const { notes } = roll(len, { intervals, len, stepsPerBeat, stepsPerBar, density, root, near });
          assert.ok(notes.length, `${mode} ${len}`);
          let free = 0;
          for (const n of notes) {
            assert.ok(n.step >= free && n.len >= 1 && n.step + n.len <= len, `${mode} ${len}`);
            free = n.step + n.len;
            assert.ok(n.pitch >= MELODY_LO && n.pitch <= MELODY_HI);
            assert.ok(intervals.includes((((n.pitch - root) % 12) + 12) % 12), `${mode} ${n.pitch}`);
            assert.ok(n.vel > 0 && n.vel <= 1);
          }
        }
      }
    }
  }
});

test("density runs from empty to every step", () => {
  const count = (density) => SEEDS.reduce((n, s) => n + roll(s, { density }).notes.length, 0) / SEEDS.length;
  assert.equal(count(0), 0);
  assert.equal(count(1), 16);
  assert.ok(count(0.25) < count(0.5) && count(0.5) < count(0.75));
});

test("it moves mostly by step and third", () => {
  let small = 0, all = 0;
  for (const s of SEEDS) {
    const { notes } = roll(s, { len: 64 });
    for (let i = 1; i < notes.length; i++) {
      all++;
      if (Math.abs(notes[i].pitch - notes[i - 1].pitch) <= 4) small++;
    }
  }
  assert.ok(small / all > 0.8, `${small / all}`);
});

test("a rhythm comes back within the phrase", () => {
  for (const s of SEEDS) {
    const { notes } = roll(s, { len: 64 });
    const bars = [0, 1, 2, 3].map((b) => notes.filter((n) => n.step >> 4 === b).map((n) => n.step % 16).join());
    assert.ok(new Set(bars).size < 4, bars.join(" | "));
  }
});

test("it ends on a settled note, mostly home", () => {
  let home = 0;
  for (const s of SEEDS) {
    const pc = roll(s).notes.at(-1).pitch % 12;
    assert.ok([0, 3, 7].includes(pc));
    if (pc === 0) home++;
  }
  assert.ok(home > SEEDS.length / 2);
});

test("rolling again and again stays in the register", () => {
  for (const near of [36, 48, 60, 72]) {
    let from = near;
    for (const s of SEEDS) from = roll(s, { near: from }).tonic;
    assert.equal(from, near);
  }
});

test("length runs from single steps to long tied notes", () => {
  const all = (length) => SEEDS.flatMap((s) => roll(s, { length, len: 32 }).notes.map((n) => n.len));
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  assert.ok(all(0).every((l) => l === 1));
  const m = [0, 0.25, 0.5, 0.75, 1].map((l) => mean(all(l)));
  for (let i = 1; i < m.length; i++) assert.ok(m[i] > m[i - 1], m.join());
  assert.ok(m[4] > 4, m.join());
});

test("rolls mix held notes with short ones", () => {
  let held = 0;
  for (const s of SEEDS) {
    const { notes } = roll(s, { len: 32 });
    if (notes.some((n) => n.len >= 4) && notes.some((n) => n.len <= 2)) held++;
  }
  assert.ok(held / SEEDS.length > 0.6, `${held / SEEDS.length}`);
});
