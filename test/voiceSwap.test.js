import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// A track's filter with nothing connected to it, even for a moment, can be
// left switched off by Chrome: a silent track. So wherever a voice is
// replaced, the new one is routed before the old one goes. The fault itself
// needs a browser; what is held here is the order.
test("a replaced voice is disposed only after the new one is routed", () => {
  let swaps = 0;
  for (const f of ["session.js", "params.js"]) {
    const s = readFileSync(`public/js/${f}`, "utf8");
    assert.doesNotMatch(s, /\bt\.voice\??\.dispose\(\)/, `${f} disposes the voice in place`);
    for (const m of s.matchAll(/const oldVoice = t\.voice;/g)) {
      const rest = s.slice(m.index);
      const built = rest.indexOf("t.voice = buildVoiceForEngine("), routed = rest.indexOf("routeVoiceToRack(t);"), gone = rest.search(/oldVoice\??\.dispose\(\)/);
      assert.ok(built > 0 && routed > built && gone > routed && gone - routed < 200, `${f}: build, route, dispose`);
      swaps++;
    }
  }
  assert.equal(swaps, 3);
});
