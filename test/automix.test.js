import { test } from "node:test";
import assert from "node:assert/strict";
import { AUTOMIX_FADES, AUTOMIX_LENGTHS, automixFadeAt, automixSongBars, playlistNext } from "../public/js/mixPlan.js";

test("a song's length: the setting wins, else the song says", () => {
  assert.equal(automixSongBars({ mode: "chain", passBars: 48 }, 64), 64);
  assert.equal(automixSongBars({ mode: "chain", passBars: 48 }, "song"), 48);
  assert.equal(automixSongBars({ mode: "chain", passBars: 8 }), 16, "a short chain goes round again");
  assert.equal(automixSongBars({ mode: "arrange", arrBars: 40, passBars: 8 }), 40);
  assert.equal(automixSongBars({ mode: "repeat", passBars: 4 }), 32, "a loop has no end of its own");
  assert.equal(automixSongBars(null), 32);
  for (const l of AUTOMIX_LENGTHS) assert.ok(automixSongBars({ mode: "repeat" }, l) > 0);
});

test("the fade ends where the song does, never before bar 4", () => {
  assert.equal(automixFadeAt(32, 8), 24);
  assert.equal(automixFadeAt(16, 16), 4);
  assert.equal(automixFadeAt(2, 8), 2, "a song shorter than 4 bars plays through first");
  for (const f of AUTOMIX_FADES.filter((x) => typeof x === "number")) assert.ok(automixFadeAt(64, f) + f === 64);
});

test("the next song wraps only when the playlist loops", () => {
  assert.equal(playlistNext(0, 3), 1);
  assert.equal(playlistNext(2, 3), -1);
  assert.equal(playlistNext(2, 3, true), 0);
  assert.equal(playlistNext(-1, 3), 0);
  assert.equal(playlistNext(0, 0, true), -1);
});

test("automixFadeBars: a number, the outro, the intro, and the fallback", async () => {
  const { automixFadeBars, normalizeFade, normalizeSpan } = await import("../public/js/mixPlan.js");
  assert.equal(automixFadeBars(16), 16);
  assert.equal(automixFadeBars("outro", { outroBars: 4, introBars: 2 }), 4);
  assert.equal(automixFadeBars("intro", { outroBars: 4, introBars: 2 }), 2);
  assert.equal(automixFadeBars("end", { outroBars: 4 }), 4, "the old spelling");
  assert.equal(automixFadeBars("intro", {}), 8);
  assert.equal(automixFadeBars("outro", { outroBars: 200 }), 64);
  assert.equal(normalizeFade("start"), "intro");
  assert.equal(normalizeFade(3), null);
  assert.equal(normalizeSpan(8), 8);
  assert.equal(normalizeSpan("8"), 8);
  assert.equal(normalizeSpan(5), "auto");
  assert.equal(normalizeSpan(undefined), "auto");
});
