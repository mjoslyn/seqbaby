// A swipe that starts on a step scrolls the page on a phone, and must leave
// the pattern as it was (stepGrid.js, snapshotSteps / restoreSteps).
import assert from "node:assert/strict";
import { test } from "node:test";

import { restoreSteps, snapshotSteps } from "../public/js/rollNotes.js";

const track = () => {
  const p = { steps: [1, 0, 0, 0], notes: [60, null, null, null], lengths: [2, 0, 0, 0], extraNotes: [[64], null, null, null], automation: { cutoff: { values: [1] } } };
  return { patterns: [p], _patternIdx: 0, lastEditedNote: 60, steps: p.steps, notes: p.notes, lengths: p.lengths };
};

test("a cancelled touch puts the steps back in the arrays the track holds", () => {
  const t = track(), steps = t.steps, snap = snapshotSteps(t);
  t.steps[1] = 1; t.notes[1] = 61; t.lengths[0] = 1; t.notes[0] = 62; t.patterns[0].extraNotes[0] = null; t.lastEditedNote = 62;
  assert.equal(restoreSteps(t, snap), true);
  assert.deepEqual(t.patterns[0], track().patterns[0]);
  assert.equal(t.steps, steps);
  assert.equal(t.patterns[0].steps, steps);
  assert.equal(t.lastEditedNote, 60);
});

test("a pattern switched or resized under the finger is left alone", () => {
  const t = track(), snap = snapshotSteps(t);
  t.patterns.push({ steps: [0, 0, 0, 0] }); t._patternIdx = 1;
  assert.equal(restoreSteps(t, snap), false);
  t._patternIdx = 0; t.steps.push(1);
  assert.equal(restoreSteps(t, snap), false);
  assert.equal(t.steps.length, 5);
});
