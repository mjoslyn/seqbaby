import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { LiveKeys, keyTailSeconds, oneVoice } from "../public/js/keyTail.js";

// A key tapped on a synth with a decay: the processors themselves, driven by
// the same messages the voice sends, and how long the note is heard.

const SR = 48000;
const KINDS = ["cartridge", "contagion", "foundry", "gloss", "hellsine", "hexop", "ladder", "leviathan", "manifold", "oracle"];
// What makes each a pluck: a short attack, no sustain, a short release.
const PLUCK = {
  cartridge: { crtatk: 0, crtsus: 0, crtrel: 0 }, contagion: { vatk: 0, vsus: 0, vrel: 0 },
  foundry: { fdyatk: 0, fdyhold: 0, fdyrel: 0 }, gloss: { glsatk: 0, glssus: 0, glsrel: 0 },
  hellsine: { hsnatk: 0, hsnsus: 0, hsnrel: 0 }, hexop: { d1atk: 0, d1sus: 0, d1rel: 0, dalg: "1", d3lvl: 0 },
  ladder: { ldratk: 0, ldrsus: 0, ldrrel: 0 }, leviathan: { lvnatk: 0, lvnsus: 0, lvnrel: 0 },
  manifold: { mfdatk: 0, mfdsus: 0, mfdrel: 0 }, oracle: { orcatk: 0, orcsus: 0, orcrel: 0 },
};
const HOLDS = { cartridge: "crtsus", contagion: "vsus", gloss: "glssus", hellsine: "hsnsus", hexop: "d1sus", ladder: "ldrsus", leviathan: "lvnsus", manifold: "mfdsus", oracle: "orcsus" };

test("a pluck waits for its decay, a longer decay longer, a held sound or a swell not at all", () => {
  for (const k of KINDS) {
    const dec = (d) => (k === "hexop" ? { d1dec: d } : { decay: d });
    const a = keyTailSeconds(k, { ...PLUCK[k], ...dec(0.3) }), b = keyTailSeconds(k, { ...PLUCK[k], ...dec(0.6) });
    assert.ok(a > 0.01 && b > a, `${k}: ${a} then ${b}`);
    if (HOLDS[k]) assert.equal(keyTailSeconds(k, { ...PLUCK[k], [HOLDS[k]]: 1 }), 0, `${k} holds`);
    const atk = Object.keys(PLUCK[k]).find(x => x.endsWith("atk"));
    assert.equal(keyTailSeconds(k, { ...PLUCK[k], [atk]: 1 }), 0, `${k} swells`);
  }
  assert.equal(keyTailSeconds("guitar", {}), 0);
  assert.equal(keyTailSeconds("ladder", { ...PLUCK.ladder, ldrvca: "gate" }), 0);
});

test("the processors release one note on a noteoff, and only that one", () => {
  for (const k of KINDS) {
    const src = fs.readFileSync(new URL(`../public/js/${k}.js`, import.meta.url), "utf8").replace(/^import[^;]*;/gm, "");
    assert.match(src, /m\.type === "noteoff"/, k);
    assert.match(src, /releaseNote: \(id, time\) => post\(\{ type: "noteoff", id/, k);
  }
});

const keys = () => { let n = 0; const log = []; const k = new LiveKeys({ lastNoteId: () => n, releaseNote: (id, t) => log.push([id, +t.toFixed(3)]) });
  return { k, log, on: (m, t, mono) => { k.before(m, t, mono); n++; k.press(m, t, mono); } }; };

test("a tap is released at the end of the decay, a long hold when it is let go", () => {
  const { k, log, on } = keys();
  on(60, 1); k.release(60, 1.1, 0.5); assert.deepEqual(log, [[1, 1.5]]);
  on(64, 3); k.release(64, 4, 0.5); assert.deepEqual(log[1], [2, 4]);
});

test("the same key again cuts its own tail; on one voice any key does", () => {
  const a = keys(); a.on(60, 1); a.k.release(60, 1.05, 0.5); a.on(62, 1.1); assert.equal(a.log.length, 1);
  a.on(60, 1.2); assert.deepEqual(a.log[1], [1, 1.2]);
  const b = keys(); b.on(60, 1, true); b.k.release(60, 1.05, 0.5, true); b.on(62, 1.1, true); assert.deepEqual(b.log[1], [1, 1.1]);
});

test("on one voice a key let go gives the pitch back to the one still down at once", () => {
  const { k, log, on } = keys();
  on(60, 1, true); on(62, 1.2, true);
  k.release(62, 1.3, 2, true); assert.deepEqual(log[0], [2, 1.3]);
  k.release(60, 1.4, 2, true); assert.deepEqual(log[1], [1, 3]);
});

test("which patches are one voice", () => {
  assert.equal(oneVoice("cartridge", { crtmode: "mono" }), true);
  assert.equal(oneVoice("cartridge", { crtarp: "chord" }), true);
  assert.equal(oneVoice("cartridge", {}), false);
  assert.equal(oneVoice("contagion", {}), false);
});
