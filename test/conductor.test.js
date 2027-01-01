import test from "node:test";
import assert from "node:assert/strict";
import { chordIndexAt, chordName, degreeChord, followNotes, harmonicScale, normalizeConductor, startingChords } from "../public/js/conductor.js";

const Am = { root: 9, mode: "minor" }, C = { root: 0, mode: "major" };

test("the key's own chords", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(d => chordName(degreeChord("major", d), 0)), ["C", "Dm", "Em", "F", "G", "Am", "Bdim"]);
  assert.equal(chordName(degreeChord("major", 4, true), 0), "G7");
  assert.deepEqual(startingChords("minor").map(c => chordName(c, 9)), ["Am", "F", "C", "G"]);
  for (const mode of ["pentatonic", "24-tet", "hüseyni", "whole tone", "nonsense"]) assert.equal(harmonicScale(mode).length, 7);
});

test("which chord a beat is in, and it goes round", () => {
  const ch = [{ root: 0, type: "maj", beats: 4 }, { root: 5, type: "maj", beats: 2 }];
  assert.deepEqual([0, 3, 4, 5, 6, 10].map(b => chordIndexAt(ch, b)), [0, 0, 1, 1, 0, 1]);
  assert.equal(chordIndexAt([], 3), -1);
});

test("move: a part keeps its shape in the key", () => {
  assert.deepEqual(followNotes([60, 64, 67], degreeChord("major", 0), "move", C), [60, 64, 67]);
  assert.deepEqual(followNotes([60, 64, 67], degreeChord("major", 3), "move", C), [65, 69, 72]);
  // five degrees up is two down: the short way
  assert.deepEqual(followNotes([60, 64, 67], degreeChord("major", 5), "move", C), [57, 60, 64]);
  // a note outside the scale stays as far from its neighbour
  assert.deepEqual(followNotes([61], degreeChord("major", 3), "move", C), [66]);
});

test("move: a borrowed chord's own notes win", () => {
  // E major in A minor: the G goes to G#
  assert.deepEqual(followNotes([57, 60, 64], { root: 7, type: "maj" }, "move", Am).map(n => n % 12), [4, 8, 11]);
});

test("chord and root: nearest, and a stack never folds", () => {
  assert.deepEqual(followNotes([62], { root: 0, type: "maj" }, "chord", C), [60 + 4 - 4]);
  const stack = followNotes([60, 61, 62], { root: 0, type: "maj" }, "chord", C);
  assert.equal(new Set(stack).size, 3);
  assert.deepEqual(followNotes([40], { root: 9, type: "min" }, "root", C), [45 - 12 + 12]);
  assert.equal(followNotes([60, 72], { root: 7, type: "maj" }, "root", C).length, 2);
});

test("off and no chord leave the notes alone", () => {
  const n = [60, 63];
  assert.equal(followNotes(n, null, "move", C), n);
  assert.equal(followNotes(n, { root: 5, type: "maj" }, "off", C), n);
});

test("what is stored", () => {
  assert.equal(normalizeConductor(null), null);
  assert.equal(normalizeConductor({ on: true, chords: [] }), null);
  assert.deepEqual(normalizeConductor({ on: 1, chords: [{ root: 14, type: "7", beats: 0 }, "x"] }), { on: true, chords: [{ root: 2, type: "dom7", beats: 4 }] });
  assert.equal(normalizeConductor({ chords: Array(40).fill({ root: 0, type: "maj", beats: 1 }) }).chords.length, 16);
});
