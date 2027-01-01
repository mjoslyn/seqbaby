// Tests for the song builder: the module that writes a session without a
// browser (mcp/server.mjs runs on it). Run with `npm test`.
//
// Two kinds of claim are pinned here. The first is that the builder speaks the
// serialized format applySet reads: every pattern field, the cross-track
// indices, the fx stage shapes. The second is that it refuses what the studio
// would refuse -- an engine that does not exist, an LFO on a parameter the
// engine has no AudioParam for, a lane on a generator that is off -- using the
// engine's own tables rather than a copy of them.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as sb from "../public/js/songBuilder.js";
import { STATIC_ENGINES, ACOUSTIC_KITS, BUNDLED_SAMPLES, KIT_PARTS, bundledSampleUrl } from "../public/js/engineData.js";
import { LFO_KEYS, AUTOMATION_TARGETS } from "../public/js/constants.js";

const song = () => sb.newSong({ bpm: 120 });

test("a blank song validates and loads as a session", () => {
  const s = song();
  assert.equal(s._version, 3);
  assert.equal(sb.validate(s).ok, true);
  assert.deepEqual(sb.validate(s).warnings, ["the song has no tracks"]);
  assert.equal(JSON.parse(sb.toJSON(s)).bpm, 120);
});

test("emptyPatternBlob carries every per-step field emptyPattern does", () => {
  // emptyPattern (state.js) reads the live meter, so it cannot be imported
  // here; its field list is read out of the source instead.
  const src = fs.readFileSync(new URL("../public/js/state.js", import.meta.url), "utf8");
  const body = src.slice(src.indexOf("export function emptyPattern"), src.indexOf("export function clonePattern"));
  const fields = [...body.matchAll(/^\s+(\w+):\s+new Array\(len\)/gm)].map(m => m[1]);
  assert.ok(fields.length >= 19, "found the field list");
  const mine = Object.keys(sb.emptyPatternBlob(4)).filter(k => Array.isArray(sb.emptyPatternBlob(4)[k]));
  assert.deepEqual(mine.sort(), fields.sort());
  assert.ok("automation" in sb.emptyPatternBlob(4));
});

test("engines resolve by key, by label and by plaits model name", () => {
  assert.equal(sb.resolveEngine("dm:808-kick").key, "dm:808-kick");
  assert.equal(sb.resolveEngine("808 Kick").key, "dm:808-kick");
  assert.equal(sb.resolveEngine("silverbox").key, "dm:silverbox");
  assert.equal(sb.resolveEngine("plaits:fm").key, "plaits:2");
  assert.equal(sb.resolveEngine("fm").key, "plaits:2");
  assert.equal(sb.resolveEngine("fx bus").key, "bus");
  assert.throws(() => sb.resolveEngine("dm:tb303"), /unknown engine/);
  assert.throws(() => sb.resolveEngine("silver"), /did you mean dm:silverbox/);
});

test("every static engine can be described, with the slider labels the panel shows", () => {
  for (const e of STATIC_ENGINES) {
    const d = sb.describeEngine(e.key);
    assert.equal(d.key, e.key);
    assert.ok(Array.isArray(d.lfoTargets) && Array.isArray(d.automationTargets));
  }
  assert.equal(sb.describeEngine("dm:silverbox").sliders.harm.label, "cutoff");
  assert.equal(sb.describeEngine("dm:snarl").sliders.morph, undefined, "hidden slider is left out");
  assert.equal(sb.describeEngine("dm:sub").presets.length, 11);
  assert.ok(sb.describeEngine("dm:guitar").panel.numeric.some(c => c.key === "gtpick" && c.min === 0.02));
});

test("step strings: hits, accents, soft hits, digits, ties, tiling", () => {
  const p = sb.parseSteps("x X o 5 . - _");
  assert.deepEqual(p.steps, [1, 1, 1, 1, 0, 0, 0]);
  assert.deepEqual(p.velocities, [0.8, 1, 0.5, 0.5, 0.5, 0.5, 0.5]);
  assert.deepEqual(p.lengths, [1, 1, 1, 2, 0, 0, 0], "the trailing tie extends the digit hit");
  const t = sb.parseSteps("x_..");
  assert.deepEqual(t.lengths, [2, 0, 0, 0]);
  assert.throws(() => sb.parseSteps("_x"), /tie needs a hit/);
  assert.throws(() => sb.parseSteps("xq"), /unknown step character/);

  const s = song();
  const { index } = sb.addTrack(s, { engine: "808 kick" });
  const d = sb.setSteps(s, index, { steps: "x..." });
  assert.equal(d.steps, "x...x...x...x...", "a four-step string tiles a 16-step pattern");
  assert.equal(s.tracks[0].patterns[0].steps.filter(Boolean).length, 4);
  assert.throws(() => sb.setSteps(s, index, { steps: "x...." }), /does not divide/);
  assert.throws(() => sb.setSteps(s, index, { steps: "x".repeat(17) }), /set the track length first/);
});

test("notes go to the hits in order, or per step when one per step is given", () => {
  const s = song();
  const { index } = sb.addTrack(s, { engine: "silverbox" });
  sb.setSteps(s, index, { steps: "x.x.x.x.x.x.x.x.", notes: ["C2", "Eb2", "G2"] });
  const pat = s.tracks[0].patterns[0];
  assert.deepEqual(pat.notes.filter(n => n != null), [36, 39, 43, 36, 39, 43, 36, 39]);
  sb.setNotes(s, index, { notes: 48 });
  assert.ok(pat.notes.filter(n => n != null).every(n => n === 48));
  const perStep = Array(16).fill(null); perStep[0] = "A1";
  sb.setNotes(s, index, { notes: perStep });
  assert.equal(pat.notes[0], 33);
  assert.equal(pat.notes[2], null);
  assert.throws(() => sb.setNotes(s, index, { notes: ["H2"] }), /MIDI number or a note name/);
  const d = sb.describePattern(s.tracks[0], 0);
  assert.equal(d.steps, "x.x.x.x.x.x.x.x.");
  assert.equal(d.notes[0], "A1");
});

test("ties read back as they were written", () => {
  const s = song();
  const { index } = sb.addTrack(s, { engine: "subby" });
  sb.setSteps(s, index, { steps: "x_..X___o.5.x.x_" });
  assert.equal(sb.describePattern(s.tracks[0], 0).steps, "x_..X___o.o.x.x_");
});

test("a step in full", () => {
  const s = song();
  const { index } = sb.addTrack(s, { engine: "poly saw" });
  sb.setStep(s, index, { step: 0, on: true, note: "C3", chord: "min7", complexity: 1, ratchet: 2, arp: true, arpDir: "updown", extraNotes: ["G4"] });
  const pat = s.tracks[0].patterns[0];
  assert.equal(pat.steps[0], 1); assert.equal(pat.notes[0], 48); assert.equal(pat.chords[0], "min7");
  assert.equal(pat.lengths[0], 1, "switching a step on gives it a length");
  assert.deepEqual(pat.extraNotes[0], [67]);
  sb.setStep(s, index, { step: 1, on: true, chord: "7" });
  assert.equal(pat.chords[1], "dom7", "the legacy 7 spelling is canonicalised");
  assert.throws(() => sb.setStep(s, index, { step: 0, chord: "maj13" }), /unknown chord/);
  assert.throws(() => sb.setStep(s, index, { step: 64, on: true }), /step must be between 0 and 15.*64 steps at most.*step 0 with cond "5:8"/);
});

test("params are checked against the engine's own ranges, and another engine's keys are warned about", () => {
  const s = song();
  const g = sb.addTrack(s, { engine: "electric guitar" });
  const r = sb.setParams(s, g.index, { harm: 0.7, gtpick: 0.3, gtamp: "tweed" });
  assert.deepEqual(r.warnings, []);
  assert.equal(s.tracks[0].params.gtamp, "tweed");
  assert.throws(() => sb.setParams(s, g.index, { gtpick: 0.9 }), /gtpick must be between 0.02 and 0.5/);
  assert.throws(() => sb.setParams(s, g.index, { gtamp: "marshall" }), /gtamp must be one of/);
  assert.throws(() => sb.setParams(s, g.index, { nope: 1 }), /unknown param/);
  const w = sb.setParams(s, g.index, { bsgrind: 0.5 });
  assert.match(w.warnings[0], /belongs to dm:bass/);
  const k = sb.addTrack(s, { engine: "808 kick" });
  const w2 = sb.setParams(s, k.index, { osc1: 0.5 });
  assert.match(w2.warnings[0], /not a control on dm:808-kick/);
  const h = sb.addTrack(s, { engine: "hexop" });
  sb.setParams(s, h.index, { d3rat: 14, dalg: "5", d1fix: "fixed" });
  assert.throws(() => sb.setParams(s, h.index, { d3rat: 40 }), /d3rat must be between 0 and 31/);
});

test("a track left on a stock preset is a production note, and moving a knob clears it", () => {
  const s = song();
  const b = sb.addTrack(s, { engine: "electric bass" });
  sb.applyPreset(s, b.index, "dub");
  sb.setSteps(s, b.index, { steps: "x.x.x.x.x.x.x.x.", notes: ["C2"] });
  assert.equal(sb.stockPreset(s.tracks[0]), "dub");
  assert.match(sb.productionNotes(s).join("\n"), /stock "dub" preset/);
  sb.setParams(s, b.index, { harm: Math.min(1, s.tracks[0].params.harm + 0.1) });
  assert.equal(sb.stockPreset(s.tracks[0]), null);
  assert.doesNotMatch(sb.productionNotes(s).join("\n"), /stock/);
});

test("presets are complete and only offered where they exist", () => {
  const s = song();
  const b = sb.addTrack(s, { engine: "electric bass" });
  const r = sb.applyPreset(s, b.index, "Dub");
  assert.equal(r.preset, "dub");
  assert.ok(s.tracks[0].params.bsamp, "the panel came with it");
  assert.ok("harm" in s.tracks[0].params, "and the four sliders");
  assert.throws(() => sb.applyPreset(s, b.index, "shoegaze"), /unknown dm:bass preset/);
  const k = sb.addTrack(s, { engine: "808 kick" });
  assert.throws(() => sb.applyPreset(s, k.index, "dub"), /has no presets/);
});

test("fx stages are written whole, with aliases for wet/amount", () => {
  const s = song();
  const { index } = sb.addTrack(s, { engine: "pad" });
  const d = sb.setFx(s, index, "delay", { wet: 0.4 });
  assert.equal(d.time, 0.375, "the rest of the stage is the default");
  assert.equal(d.fbk, 0.35);
  sb.setFx(s, index, "vinyl", { wet: 0.5 });
  assert.equal(s.tracks[0].fxConfig.vinyl.amount, 0.5, "wet on an amount stage");
  assert.throws(() => sb.setFx(s, index, "crush", { bits: 20 }), /crush.bits must be between 1 and 16/);
  assert.throws(() => sb.setFx(s, index, "echo", {}), /unknown fx stage/);
  sb.setFx(s, index, "shaper", { mode: "fold", wet: 0.2 });
  assert.throws(() => sb.setFx(s, index, "shaper", { mode: "bend" }), /shaper.mode must be one of/);
});

test("the prism is a stage like any other: its characters by name, its knobs 0..1", () => {
  const s = song();
  const { index } = sb.addTrack(s, { engine: "pad" });
  const p = sb.setFx(s, index, "prism", { wet: 0.6, diffmode: "reels", diff: 0.7, texmode: "broken" });
  assert.deepEqual([p.wet, p.diffmode, p.diff, p.texmode], [0.6, "reels", 0.7, "broken"]);
  assert.equal(p.charmode, "drive", "the rest of the stage is the default");
  assert.throws(() => sb.setFx(s, index, "prism", { diffmode: "plate" }), /prism.diffmode must be one of/);
  assert.throws(() => sb.setFx(s, index, "prism", { tilt: 2 }), /prism.tilt must be between 0 and 1/);
  sb.addLfo(s, index, { target: "prism_rate", amount: 0.3 });
  sb.addLfo(s, index, { target: "prism", amount: 0.2 });
});

test("the repeat stage: its mode by name, its knobs 0..1, all of them modulatable", () => {
  const s = song();
  const { index } = sb.addTrack(s, { engine: "808 kick" });
  const r = sb.setFx(s, index, "repeat", { wet: 1, mode: "slice", grid: 0.5, chance: 0.3 });
  assert.deepEqual([r.wet, r.mode, r.grid, r.chance], [1, "slice", 0.5, 0.3]);
  assert.equal(r.offset, 0.75, "the rest of the stage is the default");
  assert.throws(() => sb.setFx(s, index, "repeat", { mode: "stutter" }), /repeat.mode must be one of/);
  assert.throws(() => sb.setFx(s, index, "repeat", { gate: 2 }), /repeat.gate must be between 0 and 1/);
  sb.addLfo(s, index, { target: "repeat_grid", amount: 0.3 });
  sb.addLfo(s, index, { target: "repeat", amount: 0.2 });
});

test("filter, eq and comp ranges; sidechain by index", () => {
  const s = song();
  const a = sb.addTrack(s, { engine: "808 kick" });
  const b = sb.addTrack(s, { engine: "pad" });
  sb.setFilter(s, b.index, { cutoff: 0.4, env: 0.5 });
  assert.throws(() => sb.setFilter(s, b.index, { cutoff: 2 }), /between 0 and 1/);
  assert.equal(sb.setFilter(s, b.index, { type: "highpass" }).type, "highpass");
  assert.equal(sb.setFilter(s, b.index, { type: "squelch" }).type, "squelch");
  assert.throws(() => sb.setFilter(s, b.index, { type: "bandstop" }), /filter.type must be one of/);
  sb.setEq(s, b.index, { low: -6 });
  assert.throws(() => sb.setEq(s, b.index, { low: 30 }), /between -18 and 18/);
  const c = sb.setComp(s, b.index, { source: a.index, threshold: -30 });
  assert.equal(c.enabled, true, "setting a threshold switches it on");
  assert.equal(s.tracks[1].compSourceIndex, 0);
  assert.throws(() => sb.setComp(s, b.index, { source: b.index }), /cannot sidechain from itself/);
});

test("LFOs: only the engine's real targets, generator keys only when the generator is on", () => {
  const s = song();
  const { index } = sb.addTrack(s, { engine: "silverbox" });
  const l = sb.addLfo(s, index, { target: "cutoff", length: "1 bar", amount: 0.3 });
  assert.equal(l.div, 4); assert.equal(l.cycle, "4 beats"); assert.equal(l.sync, true);
  const h = sb.addLfo(s, index, { target: "reson", rate: 2.5 });
  assert.equal(h.sync, false);
  assert.throws(() => sb.addLfo(s, index, { target: "gtr_pick" }), /cannot be modulated on dm:silverbox/);
  assert.throws(() => sb.addLfo(s, index, { target: "euclid_rotate" }), /turn the euclid generator on first/);
  sb.setEuclid(s, index, { pulses: 3, steps: 8 });
  const e = sb.addLfo(s, index, { target: "euclid_rotate", shape: "randsq", length: "4 steps" });
  assert.equal(e.type, "randsq");
  const eu = sb.addLfo(s, index, { target: "vol", shape: "euclid", euclid: { pulses: 5, steps: 8 } });
  assert.equal(eu.epulses, 5);
  assert.throws(() => sb.addLfo(s, index, { target: "nothing" }), /unknown LFO target/);
  for (const k of Object.keys(s.tracks[0].lfoConfig)) assert.ok(LFO_KEYS.includes(k));
});

test("automation lanes belong to the pattern and tile", () => {
  const s = song();
  const { index } = sb.addTrack(s, { engine: "808 snare" });
  const a = sb.setAutomation(s, index, { target: "fx.reverb", values: [0, 0.5, 1, 0.5] });
  assert.equal(a.values.length, 16);
  assert.ok("fx.reverb" in AUTOMATION_TARGETS);
  assert.throws(() => sb.setAutomation(s, index, { target: "gtr.pick", values: [0] }), /cannot be automated/);
  assert.throws(() => sb.setAutomation(s, index, { target: "cutoff", values: [2] }), /between 0 and 1/);
  assert.throws(() => sb.setAutomation(s, index, { target: "cutoff", values: Array(5).fill(0) }), /do not tile/);
  sb.setAutomation(s, index, { pattern: 1, target: "cutoff", values: [1] });
  assert.equal(s.tracks[0].patterns[1].automation.cutoff.values.length, 16);
  assert.equal(s.tracks[0].patterns[0].automation.cutoff, undefined);
});

test("euclid is Bjorklund proper, and one generator at a time", () => {
  assert.equal(sb.euclidRing(5, 8), "x.xx.xx.");
  assert.equal(sb.euclidRing(3, 8), "x..x..x.");
  assert.equal(sb.euclidRing(4, 16), "x...x...x...x...");
  assert.equal(sb.euclidRing(0, 4), "....");
  assert.equal(sb.euclidRing(4, 4), "xxxx");
  assert.equal(sb.euclidRing(5, 8, 1), ".x.xx.xx");
  const s = song();
  const { index } = sb.addTrack(s, { engine: "909 closed hat" });
  sb.setChance(s, index, { scale: ["C", "G"] });
  assert.equal(s.tracks[0].chance.on, true);
  sb.setEuclid(s, index, { pulses: 7, steps: 16 });
  assert.equal(s.tracks[0].chance.on, false, "euclid switched chance off");
  assert.equal(s.tracks[0].euclid.on, true);
  sb.setChance(s, index, { note: "1/8", rest: 0.2 });
  assert.equal(s.tracks[0].euclid.on, false, "and chance switched euclid off");
  assert.equal(s.tracks[0].chance.note, 4);
  assert.deepEqual(s.tracks[0].chance.pcs, [1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0]);
  assert.throws(() => sb.setChance(s, index, { pitches: Array(12).fill(0) }), /every pitch weight is zero/);
  sb.setChance(s, index, { rhythmRepeat: 4, melodyFree: true });
  assert.equal(s.tracks[0].chance.rrep, 4);
  assert.equal(s.tracks[0].chance.mrep, 1, "the old flag is a hold of one pass");
  assert.throws(() => sb.setChance(s, index, { rhythmRepeat: 500 }), /rhythmRepeat/);
  assert.throws(() => sb.setEuclid(s, index, { pulses: 20, steps: 16 }), /pulses must be between 0 and 16/);
});

test("sends go to buses only, never in a loop; removing a track fixes the indices", () => {
  const s = song();
  const a = sb.addTrack(s, { engine: "silverbox" });
  const b = sb.addTrack(s, { engine: "bus", name: "verb" });
  const c = sb.addTrack(s, { engine: "bus", name: "dirt" });
  sb.setTrack(s, a.index, { out: b.index });
  sb.setTrack(s, b.index, { out: c.index });
  assert.throws(() => sb.setTrack(s, c.index, { out: b.index }), /feed back/);
  assert.throws(() => sb.setTrack(s, a.index, { out: a.index }), /cannot send to itself/);
  assert.throws(() => sb.setTrack(s, b.index, { out: a.index }), /is not an fx bus/);
  sb.setComp(s, c.index, { source: a.index });
  sb.removeTrack(s, b.index);
  assert.equal(s.tracks.length, 2);
  assert.equal(s.tracks[0].outIndex, -1, "the send to the removed bus went back to master");
  assert.equal(s.tracks[1].compSourceIndex, 0, "a sidechain past the gap moved down");
  assert.equal(sb.validate(s).ok, true);
});

test("track length resizes every pattern, keeping what fits", () => {
  const s = song();
  const { index } = sb.addTrack(s, { engine: "808 clap" });
  sb.setSteps(s, index, { steps: "....x.......x..." });
  sb.setAutomation(s, index, { target: "vol", values: [1] });
  sb.setTrack(s, index, { length: 8 });
  const p = s.tracks[0].patterns[0];
  assert.equal(p.steps.length, 8); assert.equal(p.steps[4], 1);
  assert.equal(p.automation.vol.values.length, 8);
  sb.setTrack(s, index, { length: 12 });
  assert.equal(p.steps.length, 12); assert.equal(p.ratchets[11], 1);
  assert.equal(p.automation.vol.values[11], 0.5);
});

test("sampler and granular tracks need a source; the drum-kit guess follows the name", () => {
  const s = song();
  assert.throws(() => sb.addTrack(s, { engine: "sampler" }), /needs `sample`/);
  const k = sb.addTrack(s, { engine: "sampler", sample: "techno kick" });
  assert.deepEqual(s.tracks[k.index].sampleSource, { kind: "bundled", id: "Techno/kick", name: "techno kick" });
  assert.equal(s.tracks[k.index].isDrumKit, true);
  assert.throws(() => sb.addTrack(s, { engine: "granular sampler" }), /needs `texture`/);
  const g = sb.addTrack(s, { engine: "granular sampler", texture: "choir" });
  assert.equal(s.tracks[g.index].granularSample.id, "Reface/Reface_Choir");
  assert.throws(() => sb.addTrack(s, { engine: "pad", sample: "techno kick" }), /only applies to the sampler/);
  const p = sb.addTrack(s, { engine: "pad", name: "lead" });
  assert.equal(s.tracks[p.index].isDrumKit, false);
});

test("scale, tempo, arrangement and meters", () => {
  const s = sb.newSong({ bpm: 90, swing: 0.2, scale: { root: "Eb", mode: "dorian" } });
  assert.deepEqual(s.scale, { active: true, root: 3, mode: "dorian" });
  sb.setScale(s, null);
  assert.equal(s.scale.active, false);
  assert.throws(() => sb.setScale(s, { root: "C", mode: "klingon" }), /unknown scale mode/);
  assert.throws(() => sb.setTempo(s, { bpm: 1000 }), /bpm must be between/);
  sb.setArrangement(s, { mode: "chain", repeats: [2, 4] });
  assert.equal(s.patternMode, "chain"); assert.equal(s.patternRepeats[1], 4); assert.equal(s.patternRepeats[2], 1);
  assert.equal(sb.setMeter(s, 1, "7/8").steps, 14);
  assert.match(sb.summarize(s).arrangement.meters[0], /^1: 7\/8$/);
  assert.throws(() => sb.setMeter(s, 0, "4/3"), /denominator/);
});

test("copy_section, the sections chain mode plays, and arrangement warnings", () => {
  const s = song();
  const kick = sb.addTrack(s, { engine: "808 kick", name: "kick" }).index;
  const pad = sb.addTrack(s, { engine: "pad", name: "pad", length: 32 }).index;
  sb.setSteps(s, kick, { steps: "x..." });
  sb.setSteps(s, pad, { steps: "x_______________", notes: ["C3"] });
  assert.deepEqual(sb.summarize(s).arrangement.sections, [{ pattern: 0, bars: "loop" }]);
  assert.deepEqual(sb.copySection(s, { from: 0, to: 1 }), { from: 0, to: 1, tracks: 2 });
  sb.copySection(s, { from: 0, to: 2, tracks: [pad] });
  assert.equal(!!s.tracks[kick].patterns[2]?.steps?.some(Boolean), false);
  assert.equal(s.tracks[pad].patterns[2].steps.length, 32);
  assert.throws(() => sb.copySection(s, { from: 1, to: 1 }), /same pattern/);
  // repeat mode with several sections written plays only one of them
  assert.ok(sb.validate(s).warnings.some(w => /arrangement is "repeat"/.test(w)));
  sb.setArrangement(s, { mode: "chain", repeats: [2, 1, 2] });
  // empty slots are skipped; pattern 1 is two bars long (the pad) but plays for one
  assert.deepEqual(sb.summarize(s).arrangement.sections, [{ pattern: 0, bars: 2 }, { pattern: 1, bars: 1 }, { pattern: 2, bars: 2 }]);
  const w = sb.validate(s).warnings;
  assert.ok(w.some(x => /pattern 1 is 2 bars long but plays for 1/.test(x)), w.join("; "));
  assert.ok(!w.some(x => /pattern 0 is/.test(x)));
  sb.setArrangement(s, { repeats: [2, 2, 2] });
  assert.ok(!sb.validate(s).warnings.some(x => /bars long/.test(x)));
  // a half-speed track takes twice as long to get through its steps
  sb.setTrack(s, kick, { speed: 0.5 });
  sb.setTrack(s, kick, { length: 32, pattern: 0 });
  assert.ok(sb.validate(s).warnings.some(x => /pattern 0 is 4 bars long but plays for 2/.test(x)));
  // chain with one section is a loop
  const one = song();
  sb.setSteps(one, sb.addTrack(one, { engine: "808 kick" }).index, { steps: "x..." });
  sb.setArrangement(one, { mode: "chain" });
  assert.ok(sb.validate(one).warnings.some(x => /only one pattern/.test(x)));
});

test("set_blocks: a timeline per track, arrange mode, and its warnings", () => {
  const s = song();
  const kick = sb.addTrack(s, { engine: "808 kick", name: "kick" }).index;
  const pad = sb.addTrack(s, { engine: "pad", name: "pad" }).index;
  assert.deepEqual(s.tracks[kick].arrangement, []);
  sb.setSteps(s, kick, { steps: "x..." });
  sb.setSteps(s, pad, { steps: "x_______________", notes: ["C3"], pattern: 1 });
  // blocks are sorted and the later of two overlapping ones wins, as in the studio
  const r = sb.setBlocks(s, kick, [{ slot: 0, start: 4, bars: 8 }, { slot: 0, start: 0, bars: 2 }, { slot: 1, start: 8, bars: 2 }]);
  assert.deepEqual(r.blocks, [{ slot: 0, start: 0, bars: 2 }, { slot: 0, start: 4, bars: 4 }, { slot: 1, start: 8, bars: 2 }, { slot: 0, start: 10, bars: 2 }]);
  assert.equal(r.bars, 12);
  assert.equal(r.plays, "1-2 p1, 3-4 rest, 5-8 p1, 9-10 p2, 11-12 p1");
  assert.throws(() => sb.setBlocks(s, kick, [{ slot: 32, start: 0, bars: 1 }]), /blocks\[0\]: slot/);
  assert.throws(() => sb.setBlocks(s, kick, [{ slot: 0, start: 0, bars: 0 }]), /bars must be at least 1/);
  assert.throws(() => sb.setBlocks(s, kick, "x"), /array/);
  // arrange mode: the summary carries every track's blocks and the song's length
  sb.setArrangement(s, { mode: "arrange" });
  assert.equal(s.patternMode, "arrange");
  const sum = sb.summarize(s).arrangement;
  assert.equal(sum.bars, 12);
  assert.equal(sum.blocks[kick].plays, r.plays);
  assert.deepEqual(sum.sections, r.blocks.map(b => ({ pattern: b.slot, bars: b.bars, start: b.start })));
  // the kick plays pattern 1 from bar 9, which has nothing on it for the kick
  let w = sb.validate(s).warnings;
  assert.ok(w.some(x => /track 0 \(kick\) plays pattern 1 from bar 9/.test(x)), w.join("; "));
  assert.ok(!w.some(x => /arrangement is "repeat"/.test(x)));
  sb.setBlocks(s, pad, [{ slot: 1, start: 8, bars: 4 }]);
  sb.setBlocks(s, kick, [{ slot: 0, start: 0, bars: 8 }]);
  w = sb.validate(s).warnings;
  assert.ok(!w.some(x => /plays pattern/.test(x)), w.join("; "));
  // no blocks anywhere: nothing plays
  sb.setBlocks(s, pad, []); sb.setBlocks(s, kick, []);
  assert.ok(sb.validate(s).warnings.some(x => /no blocks on any track/.test(x)));
  // the format round-trips, and a junk arrangement is dropped on the way in
  const blob = JSON.parse(sb.toJSON(s));
  assert.equal(blob.patternMode, "arrange");
  blob.tracks[kick].arrangement = [{ slot: 1, start: 2, bars: 2 }, { slot: 99, start: 0, bars: 1 }, "junk"];
  blob.tracks[pad].arrangement = "nope";
  const back = sb.fromBlob(blob);
  assert.deepEqual(back.tracks[kick].arrangement, [{ slot: 1, start: 2, bars: 2 }]);
  assert.deepEqual(back.tracks[pad].arrangement, []);
  assert.equal(back.patternMode, "arrange");
  blob.patternMode = "sideways";
  assert.equal(sb.fromBlob(blob).patternMode, "repeat");
});

test("fromBlob adopts a saved song and summarize reads it back", () => {
  const s = song();
  const { index } = sb.addTrack(s, { engine: "tines", name: "keys" });
  sb.setSteps(s, index, { steps: "x...x...", notes: ["C4", "E4"] });
  sb.setFx(s, index, "reverb", { wet: 0.3 });
  const back = sb.fromBlob(JSON.parse(sb.toJSON(s)));
  const sum = sb.summarize(back);
  assert.equal(sum.tracks[0].engine, "dm:tines");
  assert.deepEqual(sum.tracks[0].fx, ["reverb=0.3"]);
  assert.equal(sum.tracks[0].patterns[0].steps, "x...x...x...x...");
  assert.throws(() => sb.fromBlob({ tracks: "no" }), /not a seqbaby session/);
  // A blob with none of the optional fields is still editable.
  const bare = sb.fromBlob({ tracks: [{ engineKey: "plaits:0" }] });
  sb.setSteps(bare, 0, { steps: "x..." });
  assert.equal(sb.validate(bare).ok, true);
});

test("validate names a silent track and a bus with nothing on it", () => {
  const s = song();
  sb.addTrack(s, { engine: "pad" });
  sb.addTrack(s, { engine: "bus" });
  const v = sb.validate(s);
  assert.equal(v.ok, true);
  assert.match(v.warnings[0], /will be silent/);
  assert.match(v.warnings[1], /nothing sent to it/);
});

test("the acoustic kits are bundled samples, served from the site and present on disk", () => {
  for (const kit of ACOUSTIC_KITS) {
    for (const [part] of KIT_PARTS) {
      const id = `${kit.id}/${part}`;
      assert.ok(BUNDLED_SAMPLES.some(s => s.id === id && s.kit === kit.id), id);
      assert.equal(bundledSampleUrl(id), `/samples/${id}.mp3`);
      assert.ok(fs.existsSync(new URL(`../public/samples/${id}.mp3`, import.meta.url)), `${id}.mp3`);
    }
    assert.ok(kit.author && kit.license && kit.licenseUrl && kit.url, `${kit.id} credit`);
  }
  assert.equal(bundledSampleUrl("CR78/kick"), "https://tonejs.github.io/audio/drum-samples/CR78/kick.mp3");
  const song = sb.newSong();
  sb.addTrack(song, { engine: "sampler", sample: "salamander ride" });
  assert.equal(song.tracks[0].sampleSource.id, "salamander/ride");
  assert.equal(song.tracks[0].isDrumKit, true, "a ride is a drum, so it sits at C2");
});
test("an fx stage more than once: a copy is made by naming it, ordered, modulated, and taken off with its mods", () => {
  const s = sb.newSong();
  sb.addTrack(s, { engine: "dm:silverbox", name: "acid" });
  sb.setFx(s, 0, "delay", { wet: 0.3 });
  sb.setFx(s, 0, "delay#2", { wet: 0.5, time: 0.2 });
  assert.equal(s.tracks[0].fxConfig["delay#2"].wet, 0.5);
  assert.equal(s.tracks[0].fxConfig["delay#2"].fbk, 0.35);   // filled from the defaults
  assert.throws(() => sb.setFx(s, 0, "delay#1", { wet: 1 }), /unknown fx stage/);
  assert.throws(() => sb.setFxChain(s, 0, ["delay#3"]), /not a stage/);
  assert.throws(() => sb.setFxChain(s, 0, ["delay", "delay"]), /twice/);
  const chain = sb.setFxChain(s, 0, "delay#2 gain delay");
  assert.deepEqual(chain.slice(0, 3), ["delay#2", "gain", "delay"]);
  sb.addLfo(s, 0, { target: "delay_time#2", amount: 0.4 });
  sb.setAutomation(s, 0, { target: "fx.delay#2", values: [0, 1] });
  assert.throws(() => sb.addLfo(s, 0, { target: "verb#2" }), /no reverb#2/);
  assert.match(JSON.stringify(sb.summarizeTrack(s, 0).fx), /delay#2=0.5/);
  sb.validate(s);
  sb.setFx(s, 0, "delay#2", null);
  assert.equal(s.tracks[0].fxConfig["delay#2"], undefined);
  assert.equal(s.tracks[0].lfoConfig["delay_time#2"], undefined);
  assert.equal(s.tracks[0].patterns[0].automation["fx.delay#2"], undefined);
  assert.deepEqual(s.tracks[0].fxConfig.order, ["gain", "delay"]);
  assert.throws(() => sb.setFx(s, 0, "delay", null), /only a copy/);
});

// ---- trig conditions, sends, the master chain, mute scenes -------------------

test("a step takes a probability and a trig condition, and refuses a bad one", () => {
  const s = song();
  sb.addTrack(s, { engine: "dm:808-kick" });
  sb.setSteps(s, 0, { steps: "x...x...x...x..." });
  sb.setStep(s, 0, { step: 4, prob: 0.5, cond: "1:2" });
  sb.setStep(s, 0, { step: 12, cond: "fill" });
  const p = s.tracks[0].patterns[0];
  assert.equal(p.probs[4], 0.5); assert.equal(p.conds[4], "1:2");
  assert.equal(p.conds[12], "fill"); assert.equal(p.probs[12], 1);
  assert.equal(p.probs[0], 1); assert.equal(p.conds[0], "");
  const d = sb.describePattern(s.tracks[0], 0);
  assert.ok(JSON.stringify(d).includes('"cond":"1:2"'));
  assert.throws(() => sb.setStep(s, 0, { step: 0, cond: "3:2" }), /unknown cond/);
  assert.throws(() => sb.setStep(s, 0, { step: 0, prob: 1.5 }), /prob/);
  sb.setStep(s, 0, { step: 4, cond: "" });
  assert.equal(p.conds[4], "");
  assert.equal(sb.validate(s).ok, true);
});

test("a send copies a track into a bus, by index, and refuses what would loop", () => {
  const s = song();
  sb.addTrack(s, { engine: "dm:808-kick" });
  sb.addTrack(s, { engine: "dm:poly-saw" });
  sb.addTrack(s, { engine: "bus", name: "room" });
  sb.addTrack(s, { engine: "bus", name: "echo" });
  sb.setSend(s, 0, 2, 0.3);
  sb.setSend(s, 1, 2, 0.6);
  sb.setSend(s, 1, 3, 0.4);
  assert.deepEqual(s.tracks[0].sends, [{ busIndex: 2, amt: 0.3 }]);
  assert.deepEqual(s.tracks[1].sends, [{ busIndex: 2, amt: 0.6 }, { busIndex: 3, amt: 0.4 }]);
  assert.equal(s.tracks[0].outIndex, -1);                    // the dry signal stays on the master
  assert.deepEqual(sb.summarizeTrack(s, 1).sends, [{ bus: 2, amount: 0.6 }, { bus: 3, amount: 0.4 }]);
  assert.deepEqual(sb.validate(s).warnings.filter(w => /nothing sent/.test(w)), []);
  // replaced, not doubled; 0 removes
  sb.setSend(s, 1, 2, 0.2);
  assert.equal(s.tracks[1].sends.find(x => x.busIndex === 2).amt, 0.2);
  sb.setSend(s, 0, 2, 0);
  assert.equal(s.tracks[0].sends, undefined);
  assert.throws(() => sb.setSend(s, 0, 1, 0.5), /not an fx bus/);
  assert.throws(() => sb.setSend(s, 2, 2, 0.5), /itself/);
  // a bus sending into a bus that already reaches it is a loop, by send or by output
  sb.setSend(s, 2, 3, 0.5);
  assert.throws(() => sb.setSend(s, 3, 2, 0.5), /feed back/);
  assert.throws(() => sb.setTrack(s, 3, { out: 2 }), /feed back/);
  // a track whose whole output is on the bus has nothing to add with a send
  sb.setTrack(s, 0, { out: 3 });
  assert.throws(() => sb.setSend(s, 0, 3, 0.5), /whole output/);
  assert.equal(sb.validate(s).ok, true);
});

test("removing a track renumbers the sends and the mute scenes", () => {
  const s = song();
  sb.addTrack(s, { engine: "dm:808-kick" });
  sb.addTrack(s, { engine: "dm:808-snare" });
  sb.addTrack(s, { engine: "bus", name: "room" });
  sb.setSend(s, 1, 2, 0.5);
  sb.setMuteScene(s, 0, [0, 1]);
  sb.setMuteScene(s, 2, [1]);
  sb.removeTrack(s, 0);
  assert.deepEqual(s.tracks[0].sends, [{ busIndex: 1, amt: 0.5 }]);
  assert.deepEqual(s.muteScenes, [[0], null, [0], null]);
  sb.removeTrack(s, 1);                                       // the bus goes, and the send with it
  assert.equal(s.tracks[0].sends, undefined);
});

test("the master chain is written only when something is on, inside its ranges", () => {
  const s = song();
  assert.equal(s.master, undefined);
  sb.setMaster(s, { glue: 0.4, low: 2 });
  assert.deepEqual(s.master, { low: 2, mid: 0, high: 0, glue: 0.4, drive: 0 });
  assert.deepEqual(sb.summarize(s).master, s.master);
  sb.setMaster(s, { drive: 0.2 });
  assert.equal(s.master.glue, 0.4);                           // the rest stays
  assert.throws(() => sb.setMaster(s, { low: 20 }), /low/);
  assert.throws(() => sb.setMaster(s, { width: 1 }), /unknown master setting/);
  sb.setMaster(s, { glue: 0, low: 0, drive: 0 });
  assert.equal(s.master, undefined);
  assert.equal(sb.summarize(s).master, undefined);
});

test("a mute scene is a list of track indices, and an empty set of scenes is not written", () => {
  const s = song();
  sb.addTrack(s, { engine: "dm:808-kick" });
  sb.addTrack(s, { engine: "dm:808-snare" });
  sb.setMuteScene(s, 1, [1, 1, 0]);
  assert.deepEqual(s.muteScenes, [null, [1, 0], null, null]);
  assert.throws(() => sb.setMuteScene(s, 4, [0]), /scene/);
  assert.throws(() => sb.setMuteScene(s, 0, [7]), /track/);
  sb.setMuteScene(s, 1, null);
  assert.equal(s.muteScenes, undefined);
});

test("a step past the end writes the pattern out longer, repeated, and changes only that step", () => {
  const s = sb.newSong();
  const { index } = sb.addTrack(s, { engine: "dm:halo", length: 32 });
  sb.setSteps(s, index, { steps: "x.x.x.x.x.x.x.x.X.x.x.x.x.x.x.xx" });
  sb.setAutomation(s, index, { target: "cutoff", values: [0.2, 0.8] });
  const before = structuredClone(s.tracks[index].patterns[0]);
  const d = sb.setStep(s, index, { step: 60, on: true, ratchet: 3 });
  assert.match(d.extended, /was 32 steps and is now 64/);
  const p = s.tracks[index].patterns[0];
  assert.equal(p.steps.length, 64);
  assert.equal(s.tracks[index].length, 64);
  for (let i = 0; i < 64; i++) {
    assert.equal(p.steps[i], before.steps[i % 32], `step ${i}`);
    assert.equal(p.velocities[i], before.velocities[i % 32]);
    assert.equal(p.ratchets[i], i === 60 ? 3 : 1);
  }
  assert.deepEqual(p.automation.cutoff.values, Array.from({ length: 64 }, (_, i) => i % 2 ? 0.8 : 0.2));
  // inside the pattern now, nothing more to extend
  assert.equal(sb.setStep(s, index, { step: 44, on: false }).extended, undefined);
});

test("a repeated pattern's trig conditions play when they did", async () => {
  const { stepFires } = await import("../public/js/trigCond.js");
  for (const f of [2, 4]) for (const cond of ["", "fill", "!fill", "first", "!first", "1:2", "2:2", "1:3", "3:3", "2:4", "4:4", "5:8", "3:5", "4:6"]) {
    const s = sb.newSong();
    const { index } = sb.addTrack(s, { engine: "dm:808-kick" });
    sb.setSteps(s, index, { steps: "x..............." });
    sb.setStep(s, index, { step: 0, cond });
    sb.setStep(s, index, { step: 16 * f - 1, on: true });
    const p = s.tracks[index].patterns[0];
    assert.equal(p.steps.length, 16 * f);
    for (let pass = 0; pass < 120; pass++) for (const fill of [false, true]) {
      const j = (pass % f) * 16;
      assert.equal(!!p.steps[j] && stepFires({ cond: p.conds[j], pass: Math.floor(pass / f), fill }), stepFires({ cond, pass, fill }), `${cond} x${f} pass ${pass}`);
    }
  }
});

test("a step the section never reaches is refused, and a refused edit extends nothing", () => {
  const s = sb.newSong();
  const { index } = sb.addTrack(s, { engine: "dm:808-kick" });
  sb.setSteps(s, index, { steps: "x...x...x...x..." });
  assert.throws(() => sb.setStep(s, index, { step: 20, chord: "nope" }), /unknown chord/);
  assert.equal(s.tracks[index].patterns[0].steps.length, 16);
  sb.setArrangement(s, { mode: "chain", repeats: [2] });
  assert.throws(() => sb.setStep(s, index, { step: 38, on: true }), /the section moves on after 32/);
  sb.setStep(s, index, { step: 20, on: true });
  assert.equal(s.tracks[index].patterns[0].steps.length, 32);
  // three bars: written out to the section's end, not past it
  const t = sb.newSong();
  sb.addTrack(t, { engine: "dm:808-kick" });
  sb.setArrangement(t, { mode: "chain", repeats: [3] });
  sb.setStep(t, 0, { step: 40, on: true });
  assert.equal(t.tracks[0].patterns[0].steps.length, 48);
});

test("the chords and the weave: set by name, and a removed track's index goes", () => {
  const song = sb.newSong({ bpm: 120 });
  sb.setScale(song, { root: "A", mode: "minor" });
  for (const engine of ["808 kick", "subby", "poly saw"]) { try { sb.addTrack(song, { engine, name: engine }); } catch { sb.addTrack(song, { engine: "dm:subby", name: engine }); } }
  assert.equal(sb.setConductor(song, { chords: ["Am", "F", { name: "E7", beats: 8 }] }).chords, "Am x4 | F x4 | E7 x8");
  assert.deepEqual(song.conductor.chords.map(c => c.root), [0, 8, 7]);
  assert.throws(() => sb.setConductor(song, { chords: ["H"] }), /not a chord/);
  sb.setEuclid(song, 1, { pulses: 3, steps: 8 });
  sb.setWeave(song, 1, { with: 0, rule: "rhythm" });
  sb.setWeave(song, 2, { with: 1, rule: "notes" });
  assert.equal(song.tracks[1].euclid.on, false);
  assert.throws(() => sb.setWeave(song, 0, { with: 0 }), /needs/);
  sb.setFollow(song, 1, "root");
  sb.removeTrack(song, 0);
  assert.equal(song.tracks[0].weave, undefined);
  assert.equal(song.tracks[1].weave.withIndex, 0);
  assert.ok(sb.validate(song).ok);
  assert.equal(sb.setConductor(song, null), null);
  assert.equal(song.conductor, undefined);
});
