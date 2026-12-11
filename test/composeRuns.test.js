// The compose runs kept for review: written by day, listed newest first,
// read back by id, and pruned past the retention.
import test from "node:test";
import assert from "node:assert/strict";
import { saveRun, listRuns, getRun, pruneRuns, runKey, recordingOn, RETENTION_DAYS } from "../lib/data/composeRuns.js";

function fakeBucket() {
  const m = new Map();
  return {
    m,
    async put(key, body, opts) { m.set(key, { body, meta: opts?.customMetadata, uploaded: new Date() }); },
    async get(key) { const o = m.get(key); return o ? { json: async () => JSON.parse(o.body) } : null; },
    async delete(keys) { for (const k of [].concat(keys)) m.delete(k); },
    async list({ prefix }) {
      const objects = [...m].filter(([k]) => k.startsWith(prefix)).map(([key, o]) => ({ key, size: o.body.length, uploaded: o.uploaded, customMetadata: o.meta }));
      return { objects, truncated: false };
    },
  };
}
const DAY = 86400000;

test("a run is kept by day and read back whole", async () => {
  const b = fakeBucket();
  const now = Date.parse("2026-12-11T12:00:00Z");
  await saveRun(b, "abcdef123", { model: "m", status: "done", title: "cold squelch", plan: { bpm: 130 } }, now);
  assert.ok(b.m.has("compose-runs/2026-12-11/abcdef123.json"));
  assert.deepEqual((await getRun(b, "abcdef123", { now })).plan, { bpm: 130 });
  const list = await listRuns(b, { now });
  assert.equal(list[0].id, "abcdef123");
  assert.equal(list[0].title, "cold squelch");
  assert.equal(await getRun(b, "../etc", { now }), null, "an id is checked before it makes a key");
});

test("runs past the retention are pruned, the rest kept", async () => {
  const b = fakeBucket();
  const now = Date.parse("2026-12-11T12:00:00Z");
  await b.put(runKey("old111", now - (RETENTION_DAYS + 3) * DAY), "{}");
  await b.put(runKey("keep11", now - (RETENTION_DAYS - 1) * DAY), "{}");
  await pruneRuns(b, now);
  assert.deepEqual([...b.m.keys()].map((k) => k.split("/")[2]), ["keep11.json"]);
});

test("recording is on unless the deploy says off", () => {
  assert.equal(recordingOn({}), true);
  assert.equal(recordingOn({ COMPOSE_RECORD: "off" }), false);
});
