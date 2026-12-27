// The patches of the five engines whose sound is plain track params: the
// silverbox, the contagion, snarl, drift and tines.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { ANALOG_PATCHES } from "../public/js/engineData.js";
import * as sb from "../public/js/songBuilder.js";

const track = (engine) => { const s = sb.newSong(); sb.addTrack(s, { engine }); return s; };
const css = fs.readFileSync(new URL("../public/style.css", import.meta.url), "utf8");
const markup = fs.readFileSync(new URL("../app/studioMarkup.ts", import.meta.url), "utf8");

for (const [engine, patches] of Object.entries(ANALOG_PATCHES)) {
  const name = engine.slice(3);

  test(`${name}: every patch is in range, complete and on the engine's own controls`, () => {
    assert.ok(patches.names.length >= 8);
    const keysOf = (n) => Object.keys(patches.tone(n)).sort();
    const seen = new Set();
    for (const n of patches.names) {
      const s = track(engine);
      // setParams checks each value against its control's range, and warns
      // about a key that does nothing on this engine
      assert.deepEqual(sb.setParams(s, 0, patches.tone(n)).warnings, [], n);
      assert.deepEqual(keysOf(n), keysOf(patches.names[0]), `${n}: sets the same controls as the others`);
      assert.ok(patches.describe(n), `${n}: a description`);
      seen.add(JSON.stringify(patches.tone(n)));
    }
    assert.equal(seen.size, patches.names.length, "no two alike");
    const d = sb.describeEngine(engine);
    for (const k of [...Object.entries(d.sliders).map(([k]) => k), ...Object.keys(d.oscMix || {}), ...Object.keys(d.oscMod || {})]) {
      assert.ok(keysOf(patches.names[0]).includes(k), `leaves ${k} behind`);
    }
  });

  test(`${name}: a loaded patch is recognised, an untouched track is not on one`, () => {
    assert.equal(sb.presetOf(track(engine).tracks[0]), null);
    for (const n of patches.names) {
      const s = track(engine);
      sb.applyPreset(s, 0, n);
      assert.equal(sb.presetOf(s.tracks[0]), n);
    }
  });

  test(`${name}: the studio has its patch menu`, () => {
    // a group is display: flex, so [hidden] needs its own rule to win
    if (["snarl", "drift", "tines"].includes(name)) assert.match(css, new RegExp(`\\.sq-param-group--${name}[^{]*\\[hidden\\] \\{ display: none !important`));
    if (["snarl", "drift", "tines"].includes(name)) assert.ok(markup.includes(`\${PATCH_PANEL("${name}")}`));
    else assert.ok(markup.includes(`class="sq-${name}__tone"`));
  });
}

test("no silverbox patch whistles", () => {
  for (const n of ANALOG_PATCHES["dm:silverbox"].names) {
    const s = track("dm:silverbox");
    sb.applyPreset(s, 0, n);
    assert.equal(sb.silverboxWhistle(s.tracks[0]).harsh, false, n);
  }
});
