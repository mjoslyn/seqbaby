import test from "node:test";
import assert from "node:assert/strict";
import { MAX_IN_FLIGHT, MAX_PER_HOUR, STALE_MS, canReadJob, releaseSlot, takeSlot, usageOf } from "../lib/composeJobs.js";

// The arithmetic the compose Durable Objects run (workers/composeJob.ts). A
// usage bucket is one object, so its requests are taken one after another;
// what is tested here is what each one decides.

test("only MAX_IN_FLIGHT jobs run at once", () => {
  let rec;
  const made = [];
  for (let i = 0; i < 10; i++) {
    const next = takeSlot(rec, `j${i}`);
    if (next.error) continue;
    rec = next;
    made.push(i);
  }
  assert.equal(made.length, MAX_IN_FLIGHT);
});

test("finishing a job frees its slot", () => {
  let rec;
  for (const id of ["a", "b", "c"]) rec = takeSlot(rec, id);
  assert.ok(takeSlot(rec, "d").error);
  rec = releaseSlot(rec, "a");
  assert.ok(!takeSlot(rec, "d").error);
});

test("a slot whose job never reported back goes stale on its own", () => {
  const t0 = 1_000_000;
  let rec;
  for (const id of ["a", "b", "c"]) rec = takeSlot(rec, id, t0);
  assert.ok(takeSlot(rec, "d", t0 + 1000).error);
  assert.ok(!takeSlot(rec, "d", t0 + STALE_MS + 1).error);
});

test("an hour holds MAX_PER_HOUR starts, finished or not", () => {
  const t0 = 5_000_000;
  let rec;
  for (let i = 0; i < MAX_PER_HOUR; i++) {
    rec = takeSlot(rec, `j${i}`, t0 + i);
    assert.ok(!rec.error, `start ${i}`);
    rec = releaseSlot(rec, `j${i}`, t0 + i);
  }
  assert.match(takeSlot(rec, "one-more", t0 + MAX_PER_HOUR).error, /hour/);
  assert.equal(usageOf(rec, t0 + 60 * 60 * 1000 + MAX_PER_HOUR + 1).started.length, 0);
});

test("a job is read with its view token or by its account, and by nobody else", () => {
  const p = { userId: "owner", viewToken: "tok" };
  assert.equal(canReadJob(p, { token: "tok" }), true);
  assert.equal(canReadJob(p, { userId: "owner" }), true);
  assert.equal(canReadJob(p, { token: "wrong" }), false);
  assert.equal(canReadJob(p, { userId: "someone-else" }), false);
  assert.equal(canReadJob(p, {}), false);
});

// The job's save and load: what the route hands `start` must come back out
// of storage and reach the turn. The planner setting was once left out of
// the write, so the route's choice never reached a turn.
test("a job's input survives its save and load, and reaches the turn", async () => {
  const { readFileSync } = await import("node:fs");
  const { storedJobInput, jobTurnArgs } = await import("../lib/composeJobs.js");
  const input = {
    id: "j1", userId: "u1", keyHash: null, viewToken: "t", bucket: "users/u1",
    message: "a house song", history: [{ role: "user", content: "hi" }], session: { bpm: 120, tracks: [] },
    model: "claude-sonnet-5-5", planner: "claude-opus-5-5", builder: "claude-sonnet-5-5", critic: "vendor/model",
    unnamed: true, canHear: true, hearOff: "phone", origin: "https://example.test",
  };
  const load = (i) => JSON.parse(JSON.stringify(storedJobInput(i)));
  const job = load(input);
  // nothing of the turn's is lost, and nothing of the job's secrets is kept
  for (const k of ["message", "history", "session", "model", "planner", "builder", "critic", "unnamed", "canHear", "hearOff", "origin"]) {
    assert.deepEqual(job[k], input[k], k);
  }
  for (const k of ["userId", "keyHash", "viewToken", "bucket"]) assert.ok(!(k in job), k);
  assert.deepEqual(jobTurnArgs(job, { deployPlanner: "off" }), {
    model: "claude-sonnet-5-5", message: input.message, history: input.history, session: input.session,
    unnamed: true, planner: "claude-opus-5-5", builder: "claude-sonnet-5-5", criticModel: "vendor/model",
  });

  // the planner: the route's choice wins, "off" included; the deploy's only when none was made
  assert.equal(jobTurnArgs(load({ ...input, planner: "off" }), { deployPlanner: "on" }).planner, "off");
  assert.equal(jobTurnArgs(load({ ...input, planner: "" }), { deployPlanner: "on" }).planner, "");
  assert.equal(jobTurnArgs(load({ ...input, planner: undefined }), { deployPlanner: "on" }).planner, "on");
  assert.equal(jobTurnArgs(load({ ...input, planner: undefined })).planner, "");

  // the critic: off, a model, or left to the turn; no builder or model named, none sent
  const bare = jobTurnArgs(load({ message: "m", history: [], session: {} }));
  assert.deepEqual(Object.keys(bare).sort(), ["history", "message", "planner", "session", "unnamed"]);
  assert.equal(jobTurnArgs(load({ ...input, critic: "off" })).critic, false);
  assert.ok(!("criticModel" in jobTurnArgs(load({ ...input, critic: "off" }))));

  // the job itself: it writes and reads through these two, and every field
  // it reads off the loaded input is one the write keeps
  const src = readFileSync(new URL("../workers/composeJob.ts", import.meta.url), "utf8");
  assert.match(src, /JSON\.stringify\(storedJobInput\(input\)\)/);
  assert.match(src, /\.\.\.jobTurnArgs\(job,/);
  const read = new Set([...src.matchAll(/\bjob\??\.(\w+)/g)].map((m) => m[1]));
  assert.ok(read.size > 0);
  for (const k of read) assert.ok(k in job, `the job reads "${k}", which its saved input does not keep`);
  // and every field of ComposeJobInput is either stored or the job's own record
  const decl = src.match(/export type ComposeJobInput = \{([\s\S]*?)\n\};/);
  assert.ok(decl, "ComposeJobInput");
  const fields = [...decl[1].matchAll(/^\s{2}(\w+)\??:/gm)].map((m) => m[1]);
  const own = new Set(["id", "userId", "keyHash", "viewToken", "bucket", "meta"]);
  for (const f of fields) assert.ok(f in job || own.has(f), `ComposeJobInput.${f} is neither stored nor the job's own`);
});
