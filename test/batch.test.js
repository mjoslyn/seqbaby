// batch.js: the refreshes a whole-session load holds until it is done.
import test from "node:test";
import assert from "node:assert/strict";
import { batch, deferred } from "../public/js/batch.js";

test("batch: outside a batch nothing is taken", () => {
  let ran = 0;
  assert.equal(deferred("x", null, () => { ran++; }), false);
  assert.equal(ran, 0, "the caller runs it itself");
});

test("batch: a refresh asked for many times runs once, at the end", () => {
  const log = [];
  const refresh = () => { if (deferred("all", null, refresh)) return; log.push("all"); };
  batch(() => { refresh(); refresh(); refresh(); assert.deepEqual(log, []); });
  assert.deepEqual(log, ["all"]);
});

test("batch: one per subject, and it returns what the body does", () => {
  const log = [];
  const a = { n: "a" }, b = { n: "b" };
  const paint = (t) => { if (deferred("paint", t, () => paint(t))) return; log.push(t.n); };
  const out = batch(() => { paint(a); paint(b); paint(a); return 7; });
  assert.equal(out, 7);
  assert.deepEqual(log, ["a", "b"]);
});

test("batch: nested batches flush with the outermost", () => {
  const log = [];
  const r = () => { if (deferred("r", null, r)) return; log.push("r"); };
  batch(() => { batch(() => r()); assert.deepEqual(log, []); r(); });
  assert.deepEqual(log, ["r"]);
});

test("batch: a throw in the body still flushes, and a failing job does not stop the rest", () => {
  const log = [];
  const bad = () => { if (deferred("bad", null, bad)) return; throw new Error("no"); };
  const ok = () => { if (deferred("ok", null, ok)) return; log.push("ok"); };
  const warn = console.warn; console.warn = () => {};
  try {
    assert.throws(() => batch(() => { bad(); ok(); throw new Error("body"); }), /body/);
  } finally { console.warn = warn; }
  assert.deepEqual(log, ["ok"]);
  assert.equal(deferred("x", null, () => {}), false, "and the batch is over");
});

test("batch: a job that asks for a refresh runs it at once", () => {
  const log = [];
  const inner = () => { if (deferred("inner", null, inner)) return; log.push("inner"); };
  const outer = () => { if (deferred("outer", null, outer)) return; log.push("outer"); inner(); };
  batch(() => outer());
  assert.deepEqual(log, ["outer", "inner"]);
});
