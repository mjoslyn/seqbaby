import assert from "node:assert/strict";
import test from "node:test";
import { lastTrig, pushTrig, trigSeed } from "../public/js/lfoTrig.js";
import * as sb from "../public/js/songBuilder.js";
import { codeToSong, sessionToCode } from "../public/js/strudel.js";

test("now counts from the last note heard, what is scheduled from the newest", () => {
  const l = [];
  assert.equal(lastTrig(l, 5), null);
  assert.ok(pushTrig(l, 1, 0.9)); assert.ok(pushTrig(l, 1.5, 1.4)); assert.ok(pushTrig(l, 2, 1.9));
  assert.equal(lastTrig(l, 1.9), 1.5);
  assert.equal(lastTrig(l), 2);
  assert.ok(l.length <= 3);
});
test("a chord is one note, and an old list does not grow", () => {
  const l = []; pushTrig(l, 1, 1); assert.equal(pushTrig(l, 1, 1), false);
  for (let i = 2; i < 500; i++) pushTrig(l, i, i - 0.1);
  assert.ok(l.length <= 3, String(l.length));
});
test("a random shape draws anew for each note", () => {
  assert.equal(trigSeed(7, null), 7);
  assert.notEqual(trigSeed(7, 1), trigSeed(7, 1.5));
});
test("the builder and the code carry it, and write nothing when it is off", () => {
  const song = sb.newSong(); sb.addTrack(song, { engine: "dm:silverbox" });
  sb.setSteps(song, 0, { steps: "x...x..." });
  sb.addLfo(song, 0, { target: "cutoff", shape: "sawtooth", retrig: true }); sb.addLfo(song, 0, { target: "vol" });
  assert.equal(song.tracks[0].lfoConfig.cutoff.retrig, true);
  assert.ok(!("retrig" in song.tracks[0].lfoConfig.vol));
  const code = sessionToCode(song, { native: true }); const text = code.code ?? code;
  assert.match(text, /lfo\('cutoff', 'saw', 0\.5, [\d.]+, 0, 1, 1\)/);
  assert.match(text, /lfo\('vol', 'sine', 0\.5, [\d.]+\)/);
  const back = codeToSong(text).song.tracks[0].lfoConfig;
  assert.equal(back.cutoff.retrig, true);
  assert.ok(!back.vol.retrig);
});
