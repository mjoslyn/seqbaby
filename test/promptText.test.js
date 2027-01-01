import { test } from "node:test";
import assert from "node:assert/strict";
import { hasPrompt, togglePrompt } from "../app/prompts/promptText.js";

test("a saved prompt goes in beside what is typed, and comes out again", () => {
  const p = "intricate breakbeats";
  assert.equal(togglePrompt("", p), p);
  assert.equal(togglePrompt(p, p), "");
  const both = togglePrompt("a dub bass ", p);
  assert.equal(both, `a dub bass\n${p}`);
  assert.ok(hasPrompt(both, p));
  assert.ok(!hasPrompt("more intricate breakbeats please", p));
  assert.equal(togglePrompt(both, p), "a dub bass");
  assert.equal(togglePrompt("a\nb", "a\nb"), "", "one of several lines");
});

test("in a one-line box they stand between commas, a prompt's own commas included", () => {
  const a = "dub chords", b = "slow, dark", s = ", ";
  const all = [a, b, "x"].reduce((box, t) => togglePrompt(box, t, s), "");
  assert.equal(all, "dub chords, slow, dark, x");
  for (const t of [a, b, "x"]) assert.ok(hasPrompt(all, t, s), t);
  assert.equal(togglePrompt(all, b, s), "dub chords, x");
  assert.equal(togglePrompt(all, a, s), "slow, dark, x");
  assert.equal(togglePrompt(all, "x", s), "dub chords, slow, dark");
});
