import { test } from "node:test";
import assert from "node:assert/strict";
import * as app from "../app/songs/songPreview.js";
import * as eng from "../public/js/songThumb.js";

const session = {
  activePattern: 1,
  tracks: [
    { engineKey: "dm:808-kick", length: 16, patterns: [{}, { steps: [true, false, false, false, true], velocities: [0.9, 0, 0, 0, 0.5], lengths: [1, 1, 1, 1, 3] }] },
    { engineKey: "bus", length: 16, patterns: [] },
    { engineKey: "dm:808-hat", length: 8, euclid: { on: true, pulses: 3, steps: 8, rotate: 1 } },
    { engineKey: "dm:silverbox", length: 16, chance: { on: true, first: 2, last: 9, rseed: 7 } },
  ],
};

test("the engine's copy gives the app's answers", () => {
  const raw = app.previewFromSession(session);
  assert.deepEqual(eng.previewFromSession(session), raw);
  assert.deepEqual(eng.decodePreview(raw), app.decodePreview(raw));
  assert.deepEqual(eng.previewFromSession({}), app.previewFromSession({}));
});

test("thumbSvg draws a row a track and nothing for nothing", () => {
  const svg = eng.thumbSvg(eng.previewFromSession(session));
  assert.match(svg, /^<svg viewBox="0 0 64 12"/);
  assert.equal(eng.thumbSvg(null), "");
  assert.equal(eng.thumbSvg("junk"), "");
});
