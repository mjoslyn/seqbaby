// The planner (mcp/planner.mjs): a plan checked against the engine's tables,
// handed to the composing model, and the turn sent back for what it left out.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as sb from "../public/js/songBuilder.js";
import { checkPlan, extractPlan, makePlan, planGaps, plannedMessage, planText, scaffoldPlan, scaffoldedMessage } from "../mcp/planner.mjs";
import { PLAN_BUILDER, criticModelFor, plannerModelFor, plannerSetting } from "../lib/composeModels.js";
import { planById } from "../lib/plans.js";
import { turnSpend } from "../lib/data/composeTurns.js";
import { runComposeTurn } from "../mcp/composeTurn.mjs";
import { specificTitle } from "../mcp/planner.mjs";
import { criticBrief } from "../mcp/critic.mjs";

const PLAN = {
  title: "cold squelch", genre: "acid techno", bpm: 132, swing: 0,
  scale: { root: "A", mode: "Minor" }, groove: "pocket",
  hook: "the acid line's rising A2 C3 E3 in the drop", harmony: "Am for 8 bars",
  tracks: [
    { name: "kick", engine: "dm:808-kick", preset: null, role: "kick", sound: "decay short" },
    { name: "acid", engine: "dm:silverbox", preset: null, role: "bass", sound: "cutoff low, env mod high" },
  ],
  sections: [
    { name: "intro", pattern: 0, bars: 8, length: 16, parts: { kick: { steps: "x...x...x...x..." } }, change: "" },
    { name: "drop", pattern: 1, bars: 16, length: 16, parts: { kick: "same as intro", acid: { steps: "xxXxxxxxxxXxxxxx", notes: ["A1", "A1", "C2", "E2"], detail: "slide into step 9" } }, change: "the acid enters" },
  ],
};

test("a good plan checks out, its scale mode read in lower case", () => {
  const { plan, errors } = checkPlan(PLAN);
  assert.deepEqual(errors, []);
  assert.equal(plan.scale.mode, "minor");
  assert.equal(plan.tracks.length, 2);
  assert.match(planText(plan), /0\. kick: dm:808-kick/);
  assert.match(planText(plan), /drop: pattern 1, 16 steps, plays 16 bars/);
  assert.match(plannedMessage("make acid", plan), /<plan>[\s\S]*acid: set_steps track 1 pattern 1 steps "xxXxxxxxxxXxxxxx" notes \["A1","A1","C2","E2"\]\. Then: slide into step 9/);
});

test("an engine, a preset, a slot and a part that do not exist are errors", () => {
  const bad = structuredClone(PLAN);
  bad.tracks[0].engine = "dm:moog-taurus";
  bad.tracks[1].preset = "no such preset";
  bad.sections[1].pattern = 0;
  bad.sections[1].parts.ghost = "x";
  const { plan, errors } = checkPlan(bad);
  const all = errors.join("\n");
  assert.match(all, /unknown engine/);
  assert.match(all, /no preset "no such preset"/);
  assert.match(all, /pattern 0 is used by another section/);
  assert.match(all, /"ghost", which is not a track/);
  assert.equal(plan.tracks[1].preset, null);
});

test("a part in prose, a step string that does not fit, a bad note, a same-as that points nowhere", () => {
  const bad = structuredClone(PLAN);
  bad.sections[0].parts.kick = "kick on 1 5 9 13";
  bad.sections[1].parts.acid = { steps: "x.x.x.x.x.x", notes: ["A1"] };
  const errs = checkPlan(bad).errors.join("\n");
  assert.match(errs, /intro, kick: .*neither a part/);
  assert.match(errs, /drop, acid: steps is 11 long/);
  const bad2 = structuredClone(PLAN);
  bad2.sections[1].parts.acid = { steps: "x...", notes: ["H2"] };
  bad2.sections[1].parts.kick = "same as outro";
  const errs2 = checkPlan(bad2).errors.join("\n");
  assert.match(errs2, /note "H2"/);
  assert.match(errs2, /"same as outro", which is not an earlier section/);
  // a shorter string that divides the section repeats
  const ok = structuredClone(PLAN);
  ok.sections[1].parts.acid = { steps: "x.x.", notes: "A1 C2" };
  assert.deepEqual(checkPlan(ok).errors, []);
});

test("a real preset passes", () => {
  const presets = sb.describeEngine("dm:siege").presets.map((p) => p.name);
  const p = structuredClone(PLAN);
  p.tracks[0] = { name: "kick", engine: "dm:siege", preset: presets[0], role: "kick", sound: "" };
  assert.deepEqual(checkPlan(p).errors, []);
});

test("the JSON is found in a reply with words around it", () => {
  assert.deepEqual(extractPlan(`here:\n${JSON.stringify({ a: 1 })}\nthanks`), { a: 1 });
  assert.equal(extractPlan("no json"), null);
});

test("gaps: missing tracks, empty sections, not chaining, parts not as planned", () => {
  const { plan } = checkPlan(PLAN);
  const song = sb.newSong();
  sb.addTrack(song, { engine: "dm:808-kick", name: "kick" });
  sb.setSteps(song, 0, { pattern: 0, steps: "x...x...x...x..." });
  const gap = planGaps(song, plan);
  assert.match(gap, /acid/);
  assert.match(gap, /drop \(pattern 1\)/);
  assert.match(gap, /chain mode/);
  sb.addTrack(song, { engine: "dm:silverbox", name: "acid" });
  sb.setSteps(song, 1, { pattern: 1, steps: "x.x.x.x.x.x.x.x." });
  sb.setArrangement(song, { mode: "chain" });
  assert.match(planGaps(song, plan), /acid in drop \(the steps\)/);
  sb.setSteps(song, 1, { pattern: 1, steps: "xxXxxxxxxxXxxxxx", notes: ["A1", "A1", "C2", "E3"] });
  assert.match(planGaps(song, plan), /acid in drop \(the notes\)/);
  sb.setSteps(song, 1, { pattern: 1, steps: "xxXxxxxxxxXxxxxx", notes: ["A1", "A1", "C2", "E2"] });
  // the kick's drop is "same as intro": it is read back through the intro's part
  sb.setSteps(song, 0, { pattern: 1, steps: "x.x.x.x.x.x.x.x." });
  assert.match(planGaps(song, plan), /kick in drop \(the steps\)/);
  sb.setSteps(song, 0, { pattern: 1, steps: "x...x...x...x..." });
  assert.equal(planGaps(song, plan), null);
  assert.equal(planGaps(song, null), null);
});

test("which model plans, and which reviews a planned turn", () => {
  assert.equal(plannerModelFor("claude-haiku-5-5", ""), null);
  assert.equal(plannerModelFor("claude-haiku-5-5", "off"), null);
  assert.equal(plannerModelFor("claude-haiku-5-5", "on"), "claude-opus-5-5");
  assert.equal(plannerModelFor("claude-haiku-5-5", "claude-fable-5-2"), "claude-fable-5-2");
  // a turn already on the planner's model plans for itself
  assert.equal(plannerModelFor("claude-opus-5-5", "on"), null);
  assert.equal(criticModelFor("claude-haiku-5-5", "", { planned: true, plannedOverride: "claude-sonnet-5-5" }), "claude-sonnet-5-5");
  assert.equal(criticModelFor("claude-haiku-5-5", "", { planned: false, plannedOverride: "claude-sonnet-5-5" }), "claude-haiku-5-5");
});

test("without a menu sonnet plans; with one the pick plans, haiku builds", () => {
  assert.equal(plannerSetting("claude-fable-5-2", false, ""), "claude-sonnet-5-5");
  assert.equal(plannerSetting(null, false, "off"), "off");
  // off on the deploy is off for everyone; a model id there is only the menu-less default
  assert.equal(plannerSetting("claude-fable-5-2", true, "off"), "off");
  assert.equal(plannerSetting("claude-fable-5-2", true, "claude-sonnet-5-5"), "claude-fable-5-2");
  assert.equal(plannerSetting(null, true), "claude-opus-5-5");
  assert.equal(PLAN_BUILDER, "claude-haiku-5-5");
  assert.equal(plannerModelFor(PLAN_BUILDER, "claude-sonnet-5-5"), "claude-sonnet-5-5");
  // haiku picked: nothing to plan for, the turn just runs on haiku
  assert.equal(plannerModelFor(PLAN_BUILDER, "claude-haiku-5-5"), null);
  assert.deepEqual(planById("free").models, []);
});

test("the plan is priced at its own model", () => {
  const s = turnSpend("claude-haiku-5-5", { in: 1e6, out: 0, cacheRead: 0, cacheWrite: 0, planner: { model: "claude-fable-5-2", in: 1e6, out: 0, cacheRead: 0, cacheWrite: 0 } });
  assert.equal(s.plannerUsd, 8);
  assert.equal(s.usd, 8.1);
  assert.equal(s.in, 2e6);
});

test("the critic reads a planned song against its plan", () => {
  const { plan } = checkPlan(PLAN);
  assert.match(criticBrief(sb.newSong(), "make acid", null, plan), /<plan>[\s\S]*read the song against the plan/);
  assert.doesNotMatch(criticBrief(sb.newSong(), "make acid", null), /<plan>/);
});

// ---- the turn, on a scripted client ----------------------------------------

const scripted = (replies) => {
  const seen = [];
  return {
    seen,
    messages: {
      stream: (params) => {
        seen.push({ model: params.model, messages: JSON.parse(JSON.stringify(params.messages)) });
        const r = replies[Math.min(seen.length - 1, replies.length - 1)];
        return { finalMessage: async () => ({ stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 }, ...r }) };
      },
    },
  };
};
const text = (t) => ({ content: [{ type: "text", text: t }] });
const call = (id, name, input) => ({ type: "tool_use", id, name, input });
const SONG = "write me a whole song: acid techno with an intro and a drop";

test("a bad plan goes back once, with what was wrong", async () => {
  const bad = { ...PLAN, bpm: 900 };
  const client = scripted([text(JSON.stringify(bad)), text(JSON.stringify(PLAN))]);
  const out = await makePlan({ anthropic: client, model: "claude-fable-5-2", message: SONG, guide: "g" });
  assert.equal(out.plan.bpm, 132);
  assert.match(client.seen[1].messages.at(-1).content, /bpm 900/);
  assert.equal(out.usage.in, 20);
});

test("a planned turn: planned on one model, built on another, sent back for a gap", async () => {
  const client = scripted([
    text(JSON.stringify(PLAN)),
    { stop_reason: "tool_use", content: [
      call("a", "new_song", { bpm: 132 }),
      call("b", "add_track", { engine: "dm:808-kick", name: "kick" }),
      call("c", "set_steps", { track: 0, pattern: 0, steps: "x...x...x...x..." }),
    ] },
    text("Done."),
    { stop_reason: "tool_use", content: [
      call("d", "add_track", { engine: "dm:silverbox", name: "acid" }),
      call("e", "set_steps", { track: 1, pattern: 1, steps: "xxXxxxxxxxXxxxxx", notes: ["A1", "A1", "C2", "E2"] }),
      call("f", "set_steps", { track: 0, pattern: 1, steps: "x...x...x...x..." }),
      call("g", "set_arrangement", { mode: "chain" }),
    ] },
    text("Built it."),
  ]);
  // opus picked: it plans, haiku builds
  const out = await runComposeTurn({ client, model: "claude-opus-5-5", planner: "claude-opus-5-5", message: SONG, critic: false, scaffold: false });
  assert.equal(client.seen[0].model, "claude-opus-5-5");
  assert.ok(client.seen.slice(1).every((r) => r.model === "claude-haiku-5-5"));
  assert.equal(out.model, "claude-haiku-5-5");
  assert.equal(client.seen[1].model, "claude-haiku-5-5");
  assert.match(client.seen[1].messages.at(-1).content, /<plan>/);
  assert.match(client.seen[3].messages.at(-1).content, /does not follow the plan/);
  assert.equal(out.stats.planned, true);
  assert.equal(out.stats.plannerModel, "claude-opus-5-5");
  assert.equal(out.stats.planChecks, 1);
  assert.equal(out.usage.planner.model, "claude-opus-5-5");
  assert.deepEqual(out.session.tracks.filter((t) => t.engineKey !== "bus").map((t) => t.name), ["kick", "acid"]);
  assert.equal(out.title, null);
});

test("an unnamed song takes the plan's name, and the builder is not asked for one", async () => {
  const client = scripted([
    text(JSON.stringify(PLAN)),
    { stop_reason: "tool_use", content: [call("a", "new_song", { bpm: 132 })] },
    text("Done."),
  ]);
  const out = await runComposeTurn({ client, model: "claude-opus-5-5", planner: "claude-opus-5-5", message: SONG, critic: false, unnamed: true });
  assert.equal(out.title, PLAN.title);
  assert.doesNotMatch(client.seen[1].messages.at(-1).content, /no name yet/);
});

test("an edit is not planned, nor is a turn with the planner off", async () => {
  // an edit or a question runs on the model picked
  const client = scripted([text("Nothing to do.")]);
  const out = await runComposeTurn({ client, model: "claude-opus-5-5", planner: "claude-opus-5-5", message: "what key is this in?", critic: false });
  assert.equal(client.seen[0].model, "claude-opus-5-5");
  assert.equal(client.seen.length, 1);
  assert.equal(out.stats.planned, null);
  const off = scripted([text("ok")]);
  await runComposeTurn({ client: off, model: "claude-haiku-5-5", planner: "", message: SONG, critic: false });
  assert.equal(off.seen[0].model, "claude-haiku-5-5");
});

test("a generic title is dropped, a specific one kept in lower case", () => {
  assert.equal(specificTitle("Acid Techno Track", "acid techno"), "");
  assert.equal(specificTitle("New Song", ""), "");
  assert.equal(specificTitle("Untitled Groove", "house"), "");
  assert.equal(specificTitle("Cold Squelch", "acid techno"), "cold squelch");
  assert.equal(specificTitle("acid rain", "acid techno"), "acid rain");
});

test("a builder named by the caller builds the plan, and may be the planner's own model", async () => {
  const replies = () => [
    text(JSON.stringify(PLAN)),
    { stop_reason: "tool_use", content: [
      call("a", "new_song", { bpm: 132 }),
      call("b", "add_track", { engine: "dm:808-kick", name: "kick" }),
      call("c", "set_steps", { track: 0, pattern: 0, steps: "x...x...x...x..." }),
    ] },
    text("Done."),
  ];
  let client = scripted(replies());
  let out = await runComposeTurn({ client, model: "claude-sonnet-5-5", planner: "claude-opus-5-5", builder: "claude-sonnet-5-5", message: SONG, critic: false });
  assert.equal(client.seen[0].model, "claude-opus-5-5");
  assert.ok(client.seen.slice(1).every((r) => r.model === "claude-sonnet-5-5"));
  assert.equal(out.model, "claude-sonnet-5-5");
  assert.equal(out.stats.planned, true);
  // the same model for both steps still plans
  client = scripted(replies());
  out = await runComposeTurn({ client, model: "claude-opus-5-5", planner: "claude-opus-5-5", builder: "claude-opus-5-5", message: SONG, critic: false });
  assert.equal(out.stats.planned, true);
  assert.ok(client.seen.every((r) => r.model === "claude-opus-5-5"));
  // planner off: the builder does it alone
  client = scripted(replies().slice(1));
  out = await runComposeTurn({ client, model: "claude-sonnet-5-5", planner: "off", builder: "claude-sonnet-5-5", message: SONG, critic: false });
  assert.ok(!out.stats.planned);
  assert.equal(client.seen[0].model, "claude-sonnet-5-5");
});

test("the plan's parts are written by code: tracks, steps, notes, the chain", () => {
  const { plan } = checkPlan(PLAN);
  const built = scaffoldPlan(plan, { message: SONG });
  assert.deepEqual(built.made, [0, 1]);
  assert.deepEqual(built.left, []);
  const song = built.song;
  assert.equal(song.bpm, 132);
  assert.equal(song.scale.active, true);
  assert.deepEqual(song.tracks.map((t) => [t.name, t.engineKey]), [["kick", "dm:808-kick"], ["acid", "dm:silverbox"]]);
  assert.equal(song.patternMode, "chain");
  assert.deepEqual(song.patternRepeats.slice(0, 2), [8, 16]);
  // "same as intro" is written out, and the acid is silent in the intro
  assert.equal(song.tracks[0].patterns[1].steps.join(""), "1000100010001000");
  assert.ok(!song.tracks[1].patterns[0]?.steps?.some(Boolean));
  assert.deepEqual(song.tracks[1].patterns[1].notes.slice(0, 5), ["A1", "A1", "C2", "E2", "A1"].map((n) => sb.toMidi(n)));
  // which is exactly what the plan check wants
  assert.equal(planGaps(song, plan), null);
  // the builder is told what is left: sounds and details, not parts
  const msg = scaffoldedMessage(SONG, plan, built);
  assert.match(msg, /ALREADY written/);
  assert.match(msg, /1\. acid: dm:silverbox \(bass\)\. Sound: cutoff low, env mod high/);
  assert.match(msg, /drop \(pattern 1\), track 1 acid: slide into step 9/);
  assert.doesNotMatch(msg, /set_steps/);
});

test("a longer section, a track code cannot make, and a plan that builds on the open song", () => {
  const p = structuredClone(PLAN);
  p.tracks.push({ name: "snare", engine: "sampler", preset: null, role: "snare", sound: "an acoustic snare" });
  p.sections[1].length = 32;
  p.sections[1].parts.snare = { steps: "....x.......x..." };
  const { plan, errors } = checkPlan(p);
  assert.deepEqual(errors, []);
  const built = scaffoldPlan(plan, { message: SONG });
  assert.deepEqual(built.left, [2]);
  assert.equal(built.song.tracks.length, 2);
  assert.equal(built.song.tracks[1].patterns[1].steps.length, 32);
  assert.equal(built.song.tracks[0].patterns[0].steps.length, 16);
  const msg = scaffoldedMessage(SONG, plan, built);
  assert.match(msg, /NOT in the song yet[\s\S]*2\. snare: sampler/);
  assert.match(msg, /set_steps track 2 pattern 1 steps "\.\.\.\.x\.\.\.\.\.\.\.x\.\.\."/);
  // a song with music open, and a request that does not replace it: the model's
  const open = sb.newSong();
  sb.addTrack(open, { engine: "dm:808-kick", name: "kick" });
  sb.setSteps(open, 0, { steps: "x...x...x...x..." });
  assert.equal(scaffoldPlan(plan, { message: "write a song around this", session: open }), null);
  assert.ok(scaffoldPlan(plan, { message: "Build a complete techno song from scratch, replacing the tracks that are here.", session: open }));
});

test("a planned turn with the parts written: the model only sets sounds, and cannot start over", async () => {
  const client = scripted([
    text(JSON.stringify(PLAN)),
    { stop_reason: "tool_use", content: [
      call("a", "new_song", { bpm: 100 }),
      call("b", "set_filter", { track: 1, cutoff: 0.3 }),
    ] },
    text("Sounds set."),
  ]);
  const out = await runComposeTurn({ client, model: "claude-opus-5-5", planner: "claude-opus-5-5", message: SONG, critic: false });
  assert.match(client.seen[1].messages.at(-1).content, /ALREADY written/);
  assert.equal(out.stats.scaffolded, true);
  assert.equal(out.stats.planChecks, 0);
  assert.equal(out.session.bpm, 132);
  const names = out.session.tracks.filter((t) => t.engineKey !== "bus").map((t) => t.name);
  assert.deepEqual(names, ["kick", "acid"]);
  assert.equal(out.session.patternMode, "chain");
  assert.ok(client.seen.every((r) => !/does not follow the plan/.test(String(r.messages.at(-1).content))));
});
