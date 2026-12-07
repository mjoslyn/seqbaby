// What a compose turn gets from code and from a second model once the
// composer stops: levels moved by what was heard, the spectrum read, a
// sidechain and a room added, the critic's model, the effort, settings taken
// key by key, and a second listen after a fix.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as sb from "../public/js/songBuilder.js";
import { DUCK, ROOM, polishSong } from "../mcp/polish.mjs";
import { ROLE_TARGET, balanceFromReport } from "../mcp/loudness.mjs";
import { BANDS, hearingNotes, hearingNudge, sanitizeReport } from "../mcp/hearing.mjs";
import { CRITIC_MODEL, criticModelFor, effortFor, wantsSong } from "../lib/composeModels.js";
import { newCtx, productionNudge, productionRecheck, runComposeTurn, runTool } from "../mcp/composeTurn.mjs";
import { lenient } from "../mcp/tools.mjs";
import { turnSpend, hearWhy } from "../lib/data/composeTurns.js";
import { turnCost } from "../lib/composePricing.js";

const blob = (x) => JSON.parse(JSON.stringify(x));

function band() {
  const s = sb.newSong({ bpm: 124 });
  sb.addTrack(s, { engine: "dm:909-kick", name: "kick" });
  sb.addTrack(s, { engine: "dm:bass", name: "bass" });
  sb.addTrack(s, { engine: "dm:oracle", name: "pad" });
  sb.addTrack(s, { engine: "dm:909-chat", name: "hats" });
  sb.setSteps(s, 0, { steps: "x...x...x...x..." });
  sb.setSteps(s, 1, { steps: "x...x...x...x...", notes: "E1" });
  sb.setSteps(s, 2, { steps: "x_______x_______", notes: "C4" });
  sb.setSteps(s, 3, { steps: "..x...x...x...x." });
  return s;
}

// A listen: per track [loud, peak, bands?], and the master's.
const FLAT = [-8, -8, -8, -8, -8, -8];
const heard = (tracks, master = {}) => ({
  sections: [{ pattern: 0, seconds: 3, samples: 60,
    master: { rmsDb: -14, peakDb: -3, loudDb: -12, bands: FLAT, ...master },
    tracks: tracks.map(([loudDb, peakDb, bands], index) => ({ index, rmsDb: loudDb - 2, peakDb, loudDb, ...(bands ? { bands } : {}) })) }],
});
const atTarget = (s) => s.tracks.map((t) => [ROLE_TARGET[sb.trackRole(t)], -6]);

// ---- polish: the sidechain and the room ---------------------------------------

test("a bass on the kick's steps is ducked under it, and only once", () => {
  const s = band();
  const did = polishSong(s, null).join("\n");
  assert.match(did, /a sidechain where the bass sat on the kick/);
  assert.equal(s.tracks[1].comp.enabled, true);
  assert.equal(s.tracks[1].compSourceIndex, 0);
  assert.equal(s.tracks[1].comp.threshold, DUCK.threshold);
  assert.doesNotMatch(sb.productionNotes(s).join("\n"), /no sidechain/);
  assert.deepEqual(polishSong(s, blob(s)), []);
});

test("a compressor the model set on the bass is left alone", () => {
  const s = band();
  sb.setComp(s, 1, { enabled: true, threshold: -12, ratio: 3 });
  polishSong(s, null);
  assert.equal(s.tracks[1].comp.threshold, -12);
  assert.ok(!(s.tracks[1].compSourceIndex >= 0));
});

test("a dry song gets one room and sends into it; a song with reverb does not", () => {
  const s = band();
  const did = polishSong(s, null).join("\n");
  assert.match(did, /one reverb bus \(room\)/);
  const bus = s.tracks.findIndex((t) => t.engineKey === "bus");
  assert.ok(bus >= 0 && s.tracks[bus].name === ROOM.name);
  assert.ok(s.tracks[bus].fxConfig.reverb.wet > 0.9, "the bus is all reverb");
  const sends = (i) => (s.tracks[i].sends || []).filter((x) => x.busIndex === bus);
  assert.equal(sends(2).length, 1, "the pad is sent");
  assert.equal(sends(0).length + sends(1).length, 0, "the kick and the bass stay dry");
  assert.deepEqual(sb.validate(s).errors, []);

  const wet = band();
  sb.setFx(wet, 2, "reverb", { wet: 0.3 });
  polishSong(wet, null);
  assert.ok(!wet.tracks.some((t) => t.engineKey === "bus"));

  const dry = band();
  polishSong(dry, null, { room: false });
  assert.ok(!dry.tracks.some((t) => t.engineKey === "bus"));
});

test("a song the turn only edited gets neither", () => {
  const s = band();
  const before = blob(s);
  sb.setSteps(s, 3, { steps: "x.x.x.x.x.x.x.x." });
  polishSong(s, before);
  assert.ok(!s.tracks.some((t) => t.engineKey === "bus"));
  assert.ok(!s.tracks[1].comp?.enabled);
});

// ---- the rebalance ------------------------------------------------------------------

test("parts at their roles' levels are left where they are", () => {
  const s = band();
  const r = sanitizeReport(heard(atTarget(s)), s);
  assert.deepEqual(balanceFromReport(s, r), { moved: [], trimmed: 0 });
});

test("a part well off its place is moved by what was heard, others kept", () => {
  const s = band();
  const was = s.tracks.map((t) => t.params.vol ?? 0.8);
  const m = atTarget(s);
  m[2][0] += 9;   // the pad 9dB too loud
  const fix = balanceFromReport(s, sanitizeReport(heard(m), s));
  assert.deepEqual(fix.moved.map((x) => x.index), [2]);
  assert.ok(Math.abs(fix.moved[0].db + 9) < 0.6, "down by about what it was over");
  assert.ok(s.tracks[2].params.vol < was[2]);
  assert.equal(s.tracks[0].params.vol ?? 0.8, was[0]);
});

test("only the turn's own parts are moved", () => {
  const s = band();
  const m = atTarget(s);
  m[2][0] += 9;
  const fix = balanceFromReport(s, sanitizeReport(heard(m), s), (t, i) => i !== 2);
  assert.deepEqual(fix.moved, []);
});

test("a mix into the limiter comes down together", () => {
  const s = band();
  const was = s.tracks.map((t) => t.params.vol ?? 0.8);
  const fix = balanceFromReport(s, sanitizeReport(heard(atTarget(s), { peakDb: 7 }), s));
  assert.ok(fix.trimmed <= -5);
  const ratios = s.tracks.map((t, i) => t.params.vol / was[i]);
  assert.ok(ratios.every((r) => Math.abs(r - ratios[0]) < 0.02), "the balance is kept");
});

// ---- the spectrum ----------------------------------------------------------------------

test("a report keeps believable bands and drops the rest", () => {
  const s = band();
  assert.equal(BANDS.length, 6);
  const raw = heard(atTarget(s));
  raw.sections[0].tracks[0].bands = [-3, -6, -20, -30, -40, -50];
  raw.sections[0].tracks[1].bands = ["x", 1, 2];
  const r = sanitizeReport(raw, s);
  assert.deepEqual(r.sections[0].tracks[0].bands, [-3, -6, -20, -30, -40, -50]);
  assert.equal(r.sections[0].tracks[1].bands, undefined);
  assert.equal(r.sections[0].tracks[0].loudDb, ROLE_TARGET.kick);
});

test("mud, harshness, a dull song and a bass with no harmonics are each said", () => {
  const s = band();
  const say = (master, tracks = atTarget(s)) => hearingNotes(s, sanitizeReport(heard(tracks, master), s)).notes.join("\n");
  assert.equal(say({}), "");
  assert.match(say({ bands: [-12, -10, -1.5, -12, -20, -25] }), /between 200 and 500Hz[^]*boxy/);
  assert.match(say({ bands: [-12, -10, -10, -9, -4, -12] }), /harsh/);
  assert.match(say({ bands: [-3, -4, -9, -20, -35, -40] }), /dull and muffled/);
  assert.match(say({ bands: [-20, -18, -4, -5, -9, -14] }), /bottom is thin/);
  const t = atTarget(s);
  t[1][2] = [-1, -8, -25, -40, -60, -60];
  assert.match(say({}, t), /track 1 \(bass\) has almost nothing above 200Hz/);
});

test("what code already moved is not also asked of the model", () => {
  const s = band();
  const m = atTarget(s).map(([l, p]) => [l, p]);
  m[2] = [6, 0];
  const r = sanitizeReport(heard(m, { peakDb: 6 }), s);
  assert.match(hearingNotes(s, r).notes.join("\n"), /louder than the middle[^]*into the limiter/);
  assert.deepEqual(hearingNotes(s, r, { moved: new Set([2]), trimmed: true }).notes, []);
  assert.equal(hearingNudge(s, r, { moved: new Set([2]), trimmed: true }), null);
  const mud = sanitizeReport(heard(atTarget(s), { bands: [-12, -10, -1.5, -12, -20, -25] }), s);
  assert.match(hearingNudge(s, mud, { again: true, did: "Levels were put right in code." }), /Levels were put right in code\.[^]*played back once more/);
});

// ---- the critic's model, the effort ------------------------------------------------

test("the critic is Opus, and Fable only on a Fable turn", () => {
  assert.equal(CRITIC_MODEL, "claude-opus-5-5");
  for (const m of ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5", null]) assert.equal(criticModelFor(m), "claude-opus-5-5");
  assert.equal(criticModelFor("claude-fable-5-2"), "claude-fable-5-2");
  assert.equal(criticModelFor("claude-haiku-5-5", "same"), "claude-haiku-5-5");
  assert.equal(criticModelFor("claude-haiku-5-5", "claude-sonnet-5-5"), "claude-sonnet-5-5");
});

test("every turn runs at medium effort, a whole song at the deploy's level when it sets one", () => {
  for (const m of ["Build a complete acid song from scratch.", "write me a whole song: dark techno", "make a song with an intro, a drop and an outro", "compose a sad piano song"]) {
    assert.ok(wantsSong(m), m);
    assert.equal(effortFor(m), "medium");
    assert.equal(effortFor(m, { songEffort: "high" }), "high");
  }
  for (const m of ["open the filter on the bass", "a slow warm house loop", "add a hi-hat", "what key is this song in?"]) assert.equal(effortFor(m), "medium", m);
  assert.equal(effortFor("add a hat", { effort: "low" }), "low");
  assert.equal(effortFor("build a complete song", { songEffort: "medium" }), "medium");
});

// ---- the production check, twice -------------------------------------------------------

test("the second check lists only what the revision introduced", () => {
  const ctx = newCtx(blob(sb.newSong()));
  const before = JSON.stringify(ctx.song);
  sb.addTrack(ctx.song, { engine: "dm:909-kick", name: "kick" });
  sb.addTrack(ctx.song, { engine: "dm:909-chat", name: "hats" });
  sb.setSteps(ctx.song, 0, { steps: "x...x...x...x..." });
  sb.setSteps(ctx.song, 1, { steps: "xxxxxxxxxxxxxxxx" });
  const first = productionNudge(ctx, before);
  assert.ok(first, "the first check has something to say");
  assert.equal(productionNudge(ctx, before), null, "once");
  // the revision adds a bass on the kick with no sidechain
  sb.addTrack(ctx.song, { engine: "dm:bass", name: "bass" });
  sb.setSteps(ctx.song, 2, { steps: "X..ox.X_x..oX.x.", notes: "E1" });
  const again = productionRecheck(ctx);
  if (again) for (const line of first.split("\n").filter((l) => l.startsWith("- "))) assert.ok(!again.includes(line), "nothing is said twice");
  assert.equal(productionRecheck(ctx), null, "once");
});

// ---- settings, key by key ------------------------------------------------------------------

test("a settings call salvages what it can and says what it could not", () => {
  const ctx = newCtx(blob(sb.newSong()));
  runTool(ctx, "add_track", { engine: "dm:guitar", name: "g" });
  const r = runTool(ctx, "set_params", { track: 0, params: { harm: 1.4, gtpick: 0.3, bogus: 1 } });
  assert.equal(r.ok, true);
  assert.equal(ctx.song.tracks[0].params.harm, 1);
  assert.equal(ctx.song.tracks[0].params.gtpick, 0.3);
  assert.match(r.result.adjusted.join(), /harm: 1\.4 is outside 0\.\.1, set to 1/);
  assert.match(r.result.skipped.join(), /bogus: unknown param/);
  // fx, eq and the filter the same way
  const fx = runTool(ctx, "set_fx", { track: 0, stage: "delay", settings: { wet: 0.3, time: 4 } });
  assert.equal(fx.ok, true);
  assert.equal(ctx.song.tracks[0].fxConfig.delay.time, 1);
  assert.equal(runTool(ctx, "set_eq", { track: 0, low: -30, mid: 2 }).result.low, -18);
  assert.equal(runTool(ctx, "set_filter", { track: 0, cutoff: 2 }).result.cutoff, 1);
  // nothing settable is still an error, and so is a wrong track
  assert.equal(runTool(ctx, "set_params", { track: 0, params: { bogus: 1 } }).ok, false);
  const far = runTool(ctx, "set_params", { track: 7, params: { harm: 0.2 } });
  assert.equal(far.ok, false);
  assert.match(far.error, /track/);
  // a call with nothing wrong in it is untouched
  assert.equal(lenient({ a: 1 }, (x) => x).adjusted, undefined);
  // and a made-up tool is pointed at real ones
  assert.match(runTool(ctx, "set_volume", {}).error, /did you mean/);
});

// ---- the turn: a second listen, the critic's own model -----------------------------------

const scripted = (replies) => {
  const seen = [], models = [], efforts = [];
  return {
    seen, models, efforts,
    messages: {
      stream: (params) => {
        seen.push(blob(params.messages));
        models.push(params.model);
        efforts.push(params.output_config?.effort);
        const r = replies[Math.min(seen.length - 1, replies.length - 1)];
        const reply = typeof r === "function" ? r(params) : r;
        return { finalMessage: async () => ({ stop_reason: "end_turn", usage: { input_tokens: 100, output_tokens: 10 }, ...reply }) };
      },
    },
  };
};
const call = (id, name, input) => ({ type: "tool_use", id, name, input });
const SONG = [
  { stop_reason: "tool_use", content: [
    call("a", "add_track", { engine: "dm:909-kick", name: "kick" }),
    call("b", "add_track", { engine: "dm:bass", name: "bass" }),
    call("c", "add_track", { engine: "dm:oracle", name: "pad" }),
    call("d", "set_steps", { track: 0, pattern: 0, steps: "x...x...x...x..." }),
    call("e", "set_steps", { track: 1, pattern: 0, steps: "X..ox.X_..x.Xo..", notes: "E1" }),
    call("f", "set_steps", { track: 2, pattern: 0, steps: "X_______o_______", notes: "C4" }),
  ] },
  { content: [{ type: "text", text: "Done." }] },
];

test("levels heard wrong are moved in code, with no round spent on them, and checked", async () => {
  const sessions = [];
  const listen = async (session) => {
    sessions.push(blob(session));
    const s = sb.fromBlob(blob(session));
    const m = s.tracks.map((t) => (t.engineKey === "bus" ? [-30, -20] : [ROLE_TARGET[sb.trackRole(t)], -6]));
    if (sessions.length === 1) m[2][0] += 10;   // the pad is 10dB hot the first time
    return { ...heard(m), by: "server" };
  };
  const client = scripted(SONG);
  const out = await runComposeTurn({ client, message: "a house loop", session: blob(sb.newSong()), critic: false, listen });
  assert.equal(out.stats.listens, 2, "played back, and once more to check");
  assert.equal(out.stats.balanced, 1);
  assert.equal(out.stats.heardAs, "server");
  assert.equal(out.stats.hearWhy, "ok");
  assert.equal(out.stats.hearLeft, 0);
  const pad = (s) => s.tracks.find((t) => t.name === "pad").params.vol;
  assert.ok(pad(sessions[1]) < pad(sessions[0]), "the second listen is of the rebalanced song");
  // the model was never asked about a level
  assert.ok(!client.seen.some((ms) => ms.some((m) => m.role === "user" && typeof m.content === "string" && /played the song back/.test(m.content))));
});

test("what code cannot fix goes to the model once, and is not played back again", async () => {
  let n = 0;
  const listen = async (session) => {
    n++;
    const s = sb.fromBlob(blob(session));
    const m = s.tracks.map((t) => (t.engineKey === "bus" ? [-30, -20] : [ROLE_TARGET[sb.trackRole(t)], -6]));
    return heard(m, n === 1 ? { bands: [-12, -10, -1.5, -12, -20, -25] } : {});
  };
  const client = scripted([...SONG,
    { stop_reason: "tool_use", content: [call("g", "set_eq", { track: 2, lomid: -4 })] },
    { content: [{ type: "text", text: "Cut the low mids." }] },
  ]);
  const out = await runComposeTurn({ client, message: "a house loop", session: blob(sb.newSong()), critic: false, listen });
  assert.equal(n, 1, "no fader moved, so no second listen");
  assert.equal(out.stats.listens, 1);
  assert.equal(out.stats.hearNotes, 1);
  const nudge = client.seen.flat().find((m) => m.role === "user" && typeof m.content === "string" && /played the song back/.test(m.content));
  assert.match(nudge.content, /boxy[^]*not get another listen/);
  assert.equal(out.session.tracks[2].eq.lomid, -4);
});

test("the critic runs on its own model and is counted apart", async () => {
  const client = scripted([...SONG.slice(0, 1), { content: [{ type: "text", text: "Done." }] },
    (params) => (params.tools ? { content: [{ type: "text", text: "Done." }] } : { content: [{ type: "text", text: "VERDICT: pass" }] }),
  ]);
  const out = await runComposeTurn({ client, model: "claude-haiku-5-5", message: "a house loop", session: blob(sb.newSong()) });
  const critic = client.models.findIndex((m, i) => m === "claude-opus-5-5");
  assert.ok(critic >= 0, "one request went to Opus");
  assert.equal(client.models.filter((m) => m === "claude-opus-5-5").length, 1);
  assert.equal(out.stats.criticModel, "claude-opus-5-5");
  assert.equal(out.stats.critic, true);
  assert.equal(out.usage.critic.model, "claude-opus-5-5");
  assert.equal(out.usage.critic.in, 100);
  assert.equal(out.usage.in, 100 * (client.models.length - 1), "the composer's tokens do not include the critic's");
  assert.equal(out.stats.effort, "medium");
});

test("a whole song is asked for at medium effort", async () => {
  const client = scripted(SONG);
  const out = await runComposeTurn({ client, message: "Build a complete house song from scratch.", session: blob(sb.newSong()), critic: false });
  assert.equal(out.stats.effort, "medium");
  assert.ok(client.efforts.every((e) => e === "medium"));
});

// ---- the record --------------------------------------------------------------------------------

test("a turn's cost is the composer's at its price plus the critic's at its own", () => {
  const usage = { in: 1e6, out: 0, cacheRead: 0, cacheWrite: 0, critic: { model: "claude-opus-5-5", in: 1e6, out: 0, cacheRead: 0, cacheWrite: 0 } };
  const s = turnSpend("claude-haiku-5-5", usage);
  assert.equal(s.in, 2e6);
  assert.equal(s.criticUsd, turnCost("claude-opus-5-5", usage.critic));
  assert.equal(s.usd, Math.round((turnCost("claude-haiku-5-5", usage) + s.criticUsd) * 1e6) / 1e6);
  assert.equal(turnSpend("claude-haiku-5-5", null).usd, null);
  assert.equal(hearWhy("server:error+timeout"), "server:error+timeout");
  assert.equal(hearWhy("fetch:hidden"), "fetch:hidden");
  assert.equal(hearWhy("ok"), "ok");
  assert.equal(hearWhy("DROP TABLE"), null);
});
