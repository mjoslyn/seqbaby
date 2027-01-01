// When a compose turn may stop: unfinished() sends a turn back that stopped
// short of what it was asked for.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as sb from "../public/js/songBuilder.js";
import { newCtx, resultText, runTool, unfinished } from "../mcp/composeTurn.mjs";

const starter = () => {
  const song = sb.newSong({ bpm: 120 });
  sb.addTrack(song, { engine: "dm:808-kick", name: "kick" });
  sb.addTrack(song, { engine: "dm:silverbox", name: "bass" });
  return JSON.parse(JSON.stringify(song));
};

test("asked to build, changing nothing is sent back", () => {
  const ctx = newCtx(starter());
  const before = JSON.stringify(ctx.song);
  assert.match(unfinished(ctx, before, 0, "Build a complete bebop song"), /haven't changed/);
});

test("a question that changes nothing may stop", () => {
  const ctx = newCtx(starter());
  assert.equal(unfinished(ctx, JSON.stringify(ctx.song), 0, "what key is this in?"), null);
});

test("silent tracks after editing are sent back, a finished song is not", () => {
  const ctx = newCtx(starter());
  const before = JSON.stringify(ctx.song);
  sb.setTempo(ctx.song, { bpm: 200 });
  assert.match(unfinished(ctx, before, 1, "make it bebop"), /silent/);
  sb.setSteps(ctx.song, 0, { steps: "x...x...x...x..." });
  sb.setSteps(ctx.song, 1, { steps: "x.x.x.x.x.x.x.x." });
  // Once it plays, the production check sends it back once, and only once.
  assert.match(unfinished(ctx, before, 3, "make it bebop"), /production check/);
  assert.equal(unfinished(ctx, before, 4, "make it bebop"), null);
});

test("a song with nothing to fix passes the production check", () => {
  const ctx = newCtx(starter());
  const before = JSON.stringify(ctx.song);
  sb.setTempo(ctx.song, { bpm: 124, swing: 0.12 });
  sb.setSteps(ctx.song, 0, { steps: "x...x...x...x..." });
  sb.setSteps(ctx.song, 1, { steps: "X.x_o.X_..x.Xo.." });
  sb.setFx(ctx.song, 1, "delay", { wet: 0.2 });
  // a bass on the kick's steps wants ducking under it
  assert.match(sb.productionNotes(ctx.song).join("\n"), /no sidechain/);
  sb.setComp(ctx.song, 1, { source: 0, threshold: -24 });
  assert.deepEqual(sb.productionNotes(ctx.song), []);
  assert.equal(unfinished(ctx, before, 3, "make it acid"), null);
});

test("the big lookups are sent tighter than they are returned, with nothing dropped", () => {
  const ctx = newCtx(null);
  const full = runTool(ctx, "describe_engine", { engine: "dm:breath" }).result;
  const text = resultText("describe_engine", full);
  assert.ok(text.length < JSON.stringify(full).length * 0.75, "describe_engine is not smaller");
  const slim = JSON.parse(text);
  // every panel control, every preset, and this engine's own targets survive
  for (const c of full.panel.numeric) assert.ok(text.includes(c.key), c.key);
  for (const c of full.panel.select) assert.ok(text.includes(c.key), c.key);
  assert.deepEqual(slim.presets, full.presets);
  assert.deepEqual(slim.sliders, full.sliders);
  for (const k of ["harm", "breath_growl"]) assert.ok(slim.lfoTargets.split(" ").includes(k), k);
  assert.ok(slim.automationTargets.split(" ").includes("breath.fall"));
  assert.ok(!slim.lfoTargets.split(" ").includes("delay"), "a target every track has is said once, in the note");
  assert.match(slim.targetsNote, /every fx key/);
  // a sampler still lists its samples
  assert.ok(resultText("describe_engine", runTool(ctx, "describe_engine", { engine: "sampler" }).result).includes("salamander/snare"));
  // the lists keep every key
  const engines = runTool(ctx, "list_engines", {}).result;
  const lines = resultText("list_engines", engines).split("\n");
  assert.equal(lines.length, engines.length);
  assert.ok(lines.some(l => l.startsWith("dm:breath ") && l.includes("tuba")));
  // everything else is the result as it is
  assert.equal(resultText("add_track", { index: 0 }), '{"index":0}');
  assert.equal(resultText("x", "plain"), "plain");
});

// ---- replies that ran out of room, and songs left empty -------------------

import { leftEmpty, runComposeTurn } from "../mcp/composeTurn.mjs";

/** An API client that answers each request with the next scripted reply. */
const scripted = (replies) => {
  const seen = [];
  return {
    seen,
    messages: {
      stream: (params) => {
        seen.push(JSON.parse(JSON.stringify(params.messages)));
        const r = replies[Math.min(seen.length - 1, replies.length - 1)];
        return { finalMessage: async () => ({ stop_reason: "end_turn", usage: {}, ...r }) };
      },
    },
  };
};
const call = (id, name, input) => ({ type: "tool_use", id, name, input });
const BUILD = "Build a complete house song from scratch, replacing the tracks that are here.";

test("asked to build, an emptied song is sent back; asked to clear it, it is not", () => {
  const ctx = newCtx(starter());
  const before = JSON.stringify(ctx.song);
  runTool(ctx, "new_song", {});
  assert.equal(ctx.song.tracks.length, 0);
  assert.match(unfinished(ctx, before, 1, BUILD), /no tracks/);
  assert.equal(leftEmpty(ctx, "clear the song"), false);
  assert.equal(unfinished(ctx, before, 1, "clear the song"), null);
});

test("a reply cut off at the length limit is not the turn finishing", async () => {
  const client = scripted([
    { stop_reason: "tool_use", content: [call("a", "new_song", { bpm: 124 })] },
    // the whole reply spent before a single call was written
    { stop_reason: "max_tokens", content: [{ type: "thinking", thinking: "", signature: "" }] },
    { stop_reason: "tool_use", content: [
      call("b", "add_track", { engine: "dm:808-kick", name: "kick" }),
      call("c", "set_steps", { track: 0, pattern: 0, steps: "x---x---x---x---" }),
    ] },
    { content: [{ type: "text", text: "A four on the floor." }] },
  ]);
  const out = await runComposeTurn({ client, message: BUILD, session: starter() });
  assert.equal(out.session.tracks.length, 1);
  assert.equal(out.changed, true);
  assert.equal(out.stats.cutoffs, 1);
  // the cut reply is not replayed: the model is told, as a user message
  const third = client.seen[2];
  assert.equal(third.at(-1).role, "user");
  assert.match(third.at(-1).content, /cut off/);
  assert.ok(!third.some((m) => m.role === "assistant" && m.content.some?.((b) => b.type === "thinking")));
});

test("a tool call the limit cut in half is refused, not run on half its input", async () => {
  const client = scripted([
    { stop_reason: "max_tokens", content: [
      call("a", "add_track", { engine: "dm:808-kick", name: "kick" }),
      call("b", "add_track", { engine: "dm:silverbox" }),
    ] },
    { stop_reason: "tool_use", content: [call("c", "set_steps", { track: 2, pattern: 0, steps: "x---x---x---x---" })] },
    { content: [{ type: "text", text: "Added a kick." }] },
  ]);
  const out = await runComposeTurn({ client, message: "add a kick", session: starter() });
  assert.equal(out.session.tracks.length, 3);
  const results = client.seen[1].at(-1).content;
  assert.equal(results[0].is_error, false);
  assert.equal(results[1].is_error, true);
  assert.match(results[1].content, /cut off/);
});

test("a turn that never gets past an empty song hands back the one it was given", async () => {
  const client = scripted([
    { stop_reason: "tool_use", content: [call("a", "new_song", {})] },
    { stop_reason: "max_tokens", content: [{ type: "text", text: "First I will" }] },
  ]);
  const session = starter();
  const out = await runComposeTurn({ client, message: BUILD, session });
  assert.equal(out.changed, false);
  assert.equal(out.session.tracks.length, 2);
  assert.match(out.reply, /didn't manage/);
});

test("a turn's record says which tools failed and how the listen went", async () => {
  const replies = [
    { stop_reason: "tool_use", content: [
      call("a", "set_steps", { track: 99, pattern: 0, steps: "x---" }),
      call("b", "set_steps", { track: 98, pattern: 0, steps: "x---" }),
      call("c", "no_such_tool", {}),
      call("d", "set_steps", { track: 0, pattern: 0, steps: "x---x---x---x-x-" }),
    ] },
    { content: [{ type: "text", text: "Done." }] },
  ];
  // nobody to listen: no reason is the turn's to give
  let out = await runComposeTurn({ client: scripted(replies), message: "busier kick", session: starter() });
  assert.deepEqual(out.stats.toolFails, { set_steps: 2, unknown: 1 });
  assert.equal(out.stats.toolErrors, 3);
  assert.equal(out.stats.hearWhy, null);
  // a listener that brings nothing back, and one whose report does not fit
  out = await runComposeTurn({ client: scripted(replies), message: "busier kick", session: starter(), listen: async () => null });
  assert.equal(out.stats.hearWhy, "none");
  out = await runComposeTurn({ client: scripted(replies), message: "busier kick", session: starter(), listen: async () => ({ nonsense: true }) });
  assert.equal(out.stats.hearWhy, "bad");
  // and a turn that changes nothing never asks
  out = await runComposeTurn({ client: scripted([{ content: [{ type: "text", text: "It is fine." }] }]), message: "is it fine?", session: starter(), listen: async () => null });
  assert.equal(out.stats.hearWhy, "unreached");
});

test("a turn that adds keeps every track, whatever the words or the model say", async () => {
  const song = sb.fromBlob(starter());
  sb.setSteps(song, 0, { steps: "x..." });
  const session = JSON.parse(JSON.stringify(song));
  const before = session.tracks.map((t) => t.name);
  const replies = () => [
    { stop_reason: "tool_use", content: [call("a", "new_song", {}), call("b", "remove_track", { track: 0 }), call("c", "load_song", { json: "{}" }),
      call("d", "add_track", { engine: "dm:halo", name: "extra" })] },
    { content: [{ type: "text", text: "Added." }] },
  ];
  const client = scripted(replies());
  const out = await runComposeTurn({ client, message: "write me a whole new song from scratch: dub techno", session, add: true, planner: "claude-opus-5-6" });
  assert.deepEqual(out.session.tracks.map((t) => t.name), [...before, "extra"]);
  assert.equal(out.fresh, false);
  assert.match(JSON.stringify(client.seen[0].at(-1)), /Add this to the song that is open/);
  // with nothing written yet there is nothing to add to: it is the song
  const none = scripted([{ content: [{ type: "text", text: "ok" }] }]);
  await runComposeTurn({ client: none, message: "dub chords", session: starter(), add: true });
  assert.ok(!/Add this to the song/.test(JSON.stringify(none.seen[0])));
});
