import test from "node:test";
import assert from "node:assert/strict";
import { normalizeWeave, weavePattern } from "../public/js/weave.js";

const pat = (s, notes = [], lens = []) => {
  const steps = [...s].map(c => (c === "x" ? 1 : 0));
  let k = 0;
  return { steps, notes: steps.map(v => (v ? notes[k++ % notes.length] ?? null : null)), lengths: steps.map((v, i) => (v ? lens[i] || 1 : 0)), velocities: steps.map(() => 0.7) };
};
const on = (p) => p.steps.map(v => (v ? "x" : ".")).join("");
const played = (p) => p.notes.filter((_, i) => p.steps[i]);

const mine = pat("x...x...x...x...", [60, 62, 64, 65]);
const theirs = pat("x.x.x.x.", [40, 41, 42, 43]);

test("rhythm: their hits, my notes in order, tiled and going round", () => {
  const w = weavePattern(mine, theirs, "rhythm");
  assert.equal(on(w), "x.x.x.x.x.x.x.x.");
  assert.deepEqual(played(w), [60, 62, 64, 65, 60, 62, 64, 65]);
});
test("notes: my hits, their notes", () => {
  const w = weavePattern(mine, theirs, "notes");
  assert.equal(on(w), on(mine));
  assert.deepEqual(played(w), [40, 41, 42, 43]);
});
test("beats and passes take turns", () => {
  assert.equal(on(weavePattern(mine, theirs, "beats")), "x...x.x.x...x.x.");
  assert.equal(on(weavePattern(mine, theirs, "passes", { pass: 0 })), on(mine));
  assert.deepEqual(played(weavePattern(mine, theirs, "passes", { pass: 1 })).slice(0, 2), [40, 41]);
});
test("beats: a long note stops where the other's beat starts", () => {
  assert.equal(weavePattern(pat("x...............", [60], [16]), theirs, "beats").lengths[0], 4);
});
test("with drums on a side no pitch crosses", () => {
  assert.deepEqual(played(weavePattern(mine, theirs, "notes", { pitched: false })), [60, 62, 64, 65]);
  for (const rule of ["beats", "passes"]) assert.ok(played(weavePattern(mine, theirs, rule, { pass: 1, pitched: false })).every(n => n >= 60));
});
test("an empty other leaves mine; an empty mine still takes a rhythm", () => {
  assert.equal(weavePattern(mine, pat("........"), "rhythm"), mine);
  const w = weavePattern(pat("................"), theirs, "rhythm");
  assert.equal(on(w), "x.x.x.x.x.x.x.x.");
  assert.ok(played(w).every(n => n === null));
});
test("neither side is written to", () => {
  const before = JSON.stringify([mine, theirs]);
  for (const r of ["rhythm", "notes", "beats", "passes"]) weavePattern(mine, theirs, r, { pass: 1 });
  assert.equal(JSON.stringify([mine, theirs]), before);
});
test("what is stored", () => {
  assert.equal(normalizeWeave(null), null);
  assert.deepEqual(normalizeWeave({ on: 1, rule: "zip", slot: 99 }), { on: true, rule: "rhythm", slot: -1 });
});
