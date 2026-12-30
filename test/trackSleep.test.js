// When a silent track is taken out of the audio graph (public/js/trackSleep.js).
// What is held here is the deciding; the graph itself needs a browser.
import test from "node:test";
import assert from "node:assert/strict";
import { HOLD_FX_S, HOLD_S, maySleep, setSleepDeps, sleepTick, wakeOnPlay, wakeTrack } from "../public/js/trackSleep.js";

const W = 0.7, STEP = 0.5;
function studio(tracks, fed = () => []) {
  const s = { now: 0, loud: new Set(), tracks };
  for (const t of tracks) t.fxRack._sleep.silent = () => !s.loud.has(t.name);
  setSleepDeps({ tracks: () => s.tracks, now: () => s.now, fedBy: fed });
  s.run = (sec, step = STEP) => { for (let e = s.now + sec; s.now < e;) { s.now += step; sleepTick(W); } };
  return s;
}
function track(name, over = {}) {
  const t = {
    name,
    voice: { type: "drum-synth", hits: [], hit(...a) { this.hits.push(a); }, noteOn(...a) { this.hits.push(a); } },
    fxRack: { _sleep: { on: false, listen(w) { const was = this.on; this.on = w; return was; } }, _asleep: false, fx: false, fxEngaged() { return this.fx; }, setAsleep(on) { this._asleep = on; }, noiseBedOpen: () => false },
    ...over,
  };
  wakeOnPlay(t, t.voice);
  return t;
}

test("a silent track sleeps after the hold, a sounding one never", () => {
  const a = track("a"), b = track("b"), s = studio([a, b]);
  s.loud.add("b");
  s.run(HOLD_S - 1);
  assert.equal(a.fxRack._asleep, false);
  s.run(3);
  assert.equal(a.fxRack._asleep, true);
  assert.equal(b.fxRack._asleep, false);
  assert.equal(a.fxRack._sleep.on, false);   // asleep, nothing to listen to
});

test("playing a note wakes it before the voice hears of it, arguments intact", () => {
  const a = track("a"), s = studio([a]);
  s.run(4);
  let asleepAtHit = null;
  a.voice.hits.push = function (x) { asleepAtHit = a.fxRack._asleep; return Array.prototype.push.call(this, x); };
  a.voice.hit(60, s.now + 0.1, 6, 0.8, { span: 2 });
  assert.equal(asleepAtHit, false);
  assert.deepEqual(a.voice.hits[0].slice(2), [6, 0.8, { span: 2 }]);
  s.run(5.9);   // the note is still on, silent or not (a volume lane at zero)
  assert.equal(a.fxRack._asleep, false);
  s.run(HOLD_S + 2);
  assert.equal(a.fxRack._asleep, true);
});

test("an engaged fx stage is waited out for longer", () => {
  const a = track("a"), s = studio([a]);
  a.fxRack.fx = true;
  s.run(HOLD_FX_S - 1);
  assert.equal(a.fxRack._asleep, false);
  s.run(2);
  assert.equal(a.fxRack._asleep, true);
});

test("a look that came late starts the count over", () => {
  const a = track("a"), s = studio([a]);
  s.run(30, 1.5);   // each look misses 0.8s of what was played
  assert.equal(a.fxRack._asleep, false);
});

test("what keeps a silent track up", () => {
  const no = (over) => maySleep(track("x", over), 10, () => [], []);
  assert.equal(no({}), true);
  assert.equal(no({ _soundUntil: 11 }), false);
  assert.equal(no({ voice: { active: new Set([1]) } }), false);
  assert.equal(no({ voice: { built: { latches: () => true } } }), false);
  assert.equal(no({ voice: null }), false);
});

test("a bus sleeps after its feeders and wakes with any of them", () => {
  const a = track("a"), bus = track("bus", { voice: { type: "bus", hit() {} } });
  const s = studio([a, bus], (t) => (t === a ? [bus] : []));
  s.loud.add("a");
  s.run(6);
  assert.equal(bus.fxRack._asleep, false);
  s.loud.clear();
  s.run(8);
  assert.equal(a.fxRack._asleep && bus.fxRack._asleep, true);
  wakeTrack(a);
  assert.equal(a.fxRack._asleep || bus.fxRack._asleep, false);
});
