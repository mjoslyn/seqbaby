import test from "node:test";
import assert from "node:assert/strict";
import { BOUNCE_PER_HOUR, bounceFileName, bounceRequest, sameBounceToken, takeBounceSlot } from "../lib/bounceJobs.js";

test("a file name carries no path and no quotes", () => {
  assert.equal(bounceFileName('../a/"b".wav'), ".. a b .wav".replace(" .wav", ".wav"));
  assert.equal(bounceFileName(""), "seqbaby.wav");
  assert.equal(bounceFileName("cold squelch v4", "zip"), "cold squelch v4.zip");
  assert.equal(bounceFileName("x.zip", "exe"), "x.wav");
});

test("a request is cut down to what a render takes", () => {
  assert.throws(() => bounceRequest({}), /no song/);
  assert.throws(() => bounceRequest({ session: { tracks: "x" } }), /no song/);
  const r = bounceRequest({ session: { tracks: [] }, mode: "song", pattern: 99, stems: 1, name: "a/b", extra: true });
  assert.deepEqual({ ...r, session: null }, { session: null, mode: "song", pattern: 0, stems: true, tail: false, name: "a b" });
  assert.equal(bounceRequest({ session: { tracks: [] }, mode: "nope", pattern: 3 }).mode, "pattern");
  assert.equal(bounceRequest({ session: { tracks: [] }, pattern: 3 }).pattern, 3);
});

test("an hour's allowance fills and empties", () => {
  let times = [];
  const now = 1e12;
  for (let i = 0; i < BOUNCE_PER_HOUR; i++) { const r = takeBounceSlot(times, now + i); assert.ok(r.ok); times = r.times; }
  assert.equal(takeBounceSlot(times, now + 100).ok, false);
  assert.equal(takeBounceSlot(times, now + 61 * 60 * 1000).ok, true);
});

test("tokens compare whole", () => {
  assert.ok(sameBounceToken("abc", "abc"));
  assert.ok(!sameBounceToken("abc", "abd"));
  assert.ok(!sameBounceToken("", ""));
  assert.ok(!sameBounceToken("abc", "abcd"));
  assert.ok(!sameBounceToken(null, "abc"));
});
