// One compose turn: the agent loop that turns "make me a techno beat" into
// calls against the song-editing tools, and the song that comes out.
//
// Plain JS on purpose, like tools.mjs beside it, because it has callers that
// cannot share a build: the compose job's Durable Object (workers/composeJob.ts,
// bundled by wrangler into the Worker, outside Next entirely) and the MCP
// server under plain Node. A whole song takes minutes, which is far longer
// than a request is allowed to run, so the Durable Object runs it in an alarm
// and the route only starts it. Same loop either way; only who calls it
// differs.

import fs from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import * as sb from "../public/js/songBuilder.js";
import { TOOLS, TOOLS_BY_NAME, FORMAT_NOTES, GUIDE_RELATIVE, genreTag, guideText } from "./tools.mjs";
import { DEFAULT_COMPOSE_MODEL, PLAN_BUILDER, criticModelFor, effortFor, plannerModelFor, wantsSong } from "../lib/composeModels.js";
import { isOpenRouterModel, openRouterClient, routedClient } from "../lib/openRouter.js";
import { polishSong, wantsMechanical, wasLevelled } from "./polish.mjs";
import { hearingNotes, hearingNudge, sanitizeReport } from "./hearing.mjs";
import { balanceFromReport } from "./loudness.mjs";
import { criticNudge, criticWanted, critique } from "./critic.mjs";
import { normalizeGroove } from "./groove.mjs";
import { makePlan, planGaps, plannedMessage, scaffoldPlan, scaffoldedMessage } from "./planner.mjs";

// What a turn runs on when its caller doesn't say, which is every compose
// chat turn: the deploy's ANTHROPIC_MODEL, else the shared default.
export const DEFAULT_MODEL = process.env.ANTHROPIC_MODEL || DEFAULT_COMPOSE_MODEL;
// How hard the model works a turn, and so how many rounds it takes. Lower
// effort consolidates tool calls instead of trickling one out per round.
// Deliberately not "disable thinking": on this model that makes it write tool
// calls into visible text, where they never run. Medium for every turn by
// default (lib/composeModels.js's effortFor). ANTHROPIC_EFFORT sets the
// ordinary level, COMPOSE_SONG_EFFORT a whole song's.
export const DEFAULT_EFFORT = process.env.ANTHROPIC_EFFORT || "medium";
export const turnEffort = (message) => effortFor(message, { effort: process.env.ANTHROPIC_EFFORT, songEffort: process.env.COMPOSE_SONG_EFFORT });
// How many times a turn's song is played back: once, and once more only when
// code moved a fader on the first, to check it.
const MAX_LISTENS = 2;
// A dry song is asked for in so many words: no room is made for it.
const DRY_RE = /\b(dry|no reverb|without reverb|no fx|no effects)\b/i;
// A whole song is a lot of tracks, each needing steps, a sound and often
// modulation, so the ceiling is high. The worker has 15 minutes; this is what
// stops a loop that has lost the plot from spending all of them.
const MAX_TOOL_ROUNDS = Number(process.env.COMPOSE_MAX_ROUNDS || 60);
const MAX_HISTORY_TURNS = 16;
// How many times a turn that stopped short is sent back to finish.
const MAX_NUDGES = 3;
// A reply's ceiling, in tokens. A reply that reaches it is cut off wherever it
// was (stop_reason "max_tokens"), and a whole section written in one reply,
// with the thinking before it, is long: at 8192 a small model planning a whole
// song ran out before its first tool call.
const MAX_REPLY_TOKENS = Number(process.env.COMPOSE_MAX_REPLY_TOKENS || 32000);
// How many cut-off replies a turn is sent back from.
const MAX_CUTOFFS = 3;
// How many times a planned turn is sent back for what of the plan is missing.
const MAX_PLAN_CHECKS = 2;
const CUT_OFF = "Your last reply hit the length limit and was cut off before it finished, so nothing in it ran. Carry on from where the song stands, in shorter replies: plan briefly, and write a few tracks' worth of tool calls per reply.";
const CUT_OFF_CALL = "This call was cut off by the reply's length limit before it was complete, so it did not run. Send it again, and keep each reply shorter: a few tracks' worth of calls at a time.";
// A request to empty the song, the one make-request an empty song answers.
const EMPTY_RE = /\b(clear|empty|wipe|blank|delete|remove)\b/i;

/** Asked to make something, the song has no tracks at all. */
export function leftEmpty(ctx, message) {
  const m = String(message || "");
  return !(ctx.song.tracks?.length) && MAKE_RE.test(m) && !EMPTY_RE.test(m);
}
// The critic turn (mcp/critic.mjs) is on unless the deploy says otherwise.
const CRITIC_ON = !/^(off|0|false|no)$/i.test(process.env.COMPOSE_CRITIC || "");

// A request that asks for music to be made or changed, as opposed to a
// question about the song. Only these are sent back for changing nothing.
const MAKE_RE = /\b(build|make|write|create|compose|add|give|put|turn|change|replace|remix|generate|start|song|beat|track|groove|loop|bassline|melody|chords?)\b/i;

/**
 * Why a turn that has stopped calling tools has not done its job, as a message
 * to send it back with, or null. Asked to make something, it changed nothing
 * or left the song empty; or tracks it was building will be silent.
 */
export function incomplete(ctx, before, toolCalls, message) {
  const after = JSON.stringify(ctx.song);
  if (after === before && MAKE_RE.test(String(message || ""))) {
    return "You haven't changed the song yet. Make what was asked for with the tools now, then reply.";
  }
  // new_song (or removing every track) and then stopping: the song changed,
  // nothing in it is silent, and there is nothing to play.
  if (leftEmpty(ctx, message)) {
    return "The song has no tracks yet, so there is nothing to hear. Build what was asked for now with add_track and the rest of the tools, a few tracks per reply, then reply.";
  }
  if (toolCalls === 0) return null;
  const silent = (sb.validate(ctx.song).warnings || []).filter((w) => /silent/.test(w));
  if (silent.length) return `Not finished: validate_song says ${silent.join("; ")}. Give those tracks parts (or remove the ones the song doesn't need), then reply.`;
  return null;
}

// A production note's identity, whatever its counts say today: the same habit
// on the same track is one note before and after a rewrite.
const noteKey = (n) => String(n).replace(/\d+(\.\d+)?/g, "#");

/**
 * The production check (productionNotes): the habits that make a sequenced
 * song sound like a video game. The model cannot hear, so this is the closest
 * it gets to listening back. Once a turn, and only when it changed the song.
 * The caller runs the polish pass first, so what is listed is what only the
 * model can fix: code has already done the levels, the groove, the sidechain
 * and the room.
 */
export function productionNudge(ctx, before) {
  if (ctx.productionChecked || JSON.stringify(ctx.song) === before) return null;
  ctx.productionChecked = true;
  const notes = sb.productionNotes(ctx.song);
  ctx.productionSeen = new Set(notes.map(noteKey));
  if (!notes.length) return null;
  return `Before you reply, a production check on the song as it stands (it should sound like a produced record, not video game music, unless the request is chiptune or something deliberately mechanical):\n- ${notes.join("\n- ")}\nFix the ones that apply to what was asked, leave the rest, then reply.`;
}

/**
 * The check again, after a rewrite (the critic's notes acted on): only what
 * the rewrite INTRODUCED. What the first check listed and the model left was
 * left on purpose, and saying it twice buys a round and nothing else.
 */
export function productionRecheck(ctx) {
  if (ctx.productionRechecked || !ctx.productionSeen) return null;
  ctx.productionRechecked = true;
  const fresh = sb.productionNotes(ctx.song).filter((n) => !ctx.productionSeen.has(noteKey(n)));
  if (!fresh.length) return null;
  return `Your revision is in. The production check finds these that were not there before it:\n- ${fresh.join("\n- ")}\nFix the ones that apply, leave the rest, then reply.`;
}

/** Both, in the order a turn meets them: why it may not stop yet, or null. */
export function unfinished(ctx, before, toolCalls, message) {
  return incomplete(ctx, before, toolCalls, message) ?? productionNudge(ctx, before);
}

// Enough to work with if the guide file can't be found. Deliberately NOT a
// second copy of it -- a degraded mode that points at the tools that describe
// themselves, so a missing file costs taste, not the feature.
const GUIDE_FALLBACK = `The compose guide isn't available in this environment. Work from the tools themselves: list_engines and describe_engine say what every engine and its controls do, and each tool's refusal names the valid choices. Prefer a small number of tracks that play well together over a crowded arrangement.`;

let cachedGuide = null;

/** Hand the guide in from a caller that has it as text. The Worker imports
 *  the skill file as a string at build time (wrangler's Text rule), since a
 *  Worker has no files to read at runtime. */
export function setComposeGuide(text) {
  if (typeof text === "string" && text) cachedGuide = text.replace(/^---[\s\S]*?---\s*/, "");
}

/**
 * The compose guide, resolved the way a BUNDLED function has to resolve it.
 *
 * The Worker hands it in as text (setComposeGuide, above). Otherwise:
 * tools.mjs's guideText() derives its path from import.meta.url, which is
 * right for `node mcp/server.mjs` and useless in a bundle, so the file is
 * looked for from process.cwd() and up, then from the module's own path.
 */
export function composeGuide() {
  if (cachedGuide != null) return cachedGuide;
  let dir = process.cwd();
  for (let up = 0; up < 5; up++) {
    try {
      cachedGuide = fs.readFileSync(path.join(dir, GUIDE_RELATIVE), "utf8").replace(/^---[\s\S]*?---\s*/, "");
      return cachedGuide;
    } catch {
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  try {
    cachedGuide = guideText();
  } catch {
    cachedGuide = GUIDE_FALLBACK;
  }
  return cachedGuide;
}

// Built once and reused byte for byte: prompt caching is a PREFIX match, so a
// system prompt differing by a character between rounds would miss on every
// one of them.
let cachedSystem = null;
function systemPrompt() {
  if (cachedSystem == null) {
    cachedSystem = `You are the compose assistant inside seqbaby, a browser step sequencer. You write and edit the song the person has open by calling the tools -- never by describing changes in words instead of making them. Prefer editing what's there over starting over, unless they ask for something new.

${composeGuide()}

---

${FORMAT_NOTES}

The tools operate on the song currently open in the studio (already loaded for you -- call get_song if you need to see it before editing).

Call many tools in ONE reply, not one at a time: they run in the order you write them, and every reply re-reads this whole conversation, so a reply per call is the slow and costly way to work. A whole track is one reply (add_track, apply_preset, set_steps, set_params, set_fx: a new track's index is the number of tracks before it, so you can address it in the same reply), and so is a whole section, or every lookup you need (several describe_engine calls together). Look an engine up only when you need a control the guide does not already name. Asked for a whole song, work in the order the guide gives: plan its sections first (the guide's Song structure), write the fullest section track by track, then copy_section it into the other slots and carve each one, and chain them. Asked for a beat or a loop, one pattern is the answer.

Several things happen in code when you stop, so you need not do them by hand, and should not spend calls on them. Levels: every track you add is given its fader from how loud its engine and preset actually measure, so each part sits where a part of its kind belongs (kick on top, hats and pads well under). Do not set vol on a new track; if you do, it is read as a small trim around that level (0.8 is no trim), not as an absolute. A vol you set after being told what was heard is kept as you set it. The groove: one timing and accent map that every part shares (set_groove picks the feel; the default is a light pocket), put on any part you wrote at a single velocity or with nothing off the grid, so the tracks lean together instead of each having a feel of its own. Set a velocity or an offset yourself wherever you want something specific and it is left alone. The groove only makes parts sit together; whether they belong together is yours: write the bass against the kick, give the chords and the lead rhythms that answer each other, and leave holes. A sidechain: a bass or sub you wrote on most of the kick's hits, with no compressor of its own, is ducked under the kick. A room: if you build a song and give nothing a reverb or a delay, one reverb bus is added with a send from each part but the low end; build your own space (a bus, a delay) where the song wants a particular one, and say dry if it should be dry. And one thing is taken down: a silverbox whose resonance and filter sweep would squeal (resonance past 0.82, or 0.7 and up over a sweep that tops 4kHz), or whose line goes above C5, is pulled back into range, so write it in range to keep what you meant.

Then you are checked, and may be sent back. A production check lists habits that make a song sound programmed, once. When you have written a good deal of music, a second listener reads the finished song against the request and may send back a few notes, once: a producer's opinion on the music itself (harmony, the hook, the arrangement), to act on where you agree.

When you're done, stop calling tools and reply in plain, friendly, non-technical language: a sentence or two on what you made or changed, not a list of tool calls. If a tool call fails, read the error, fix the call and try again rather than giving up silently.`;
  }
  return cachedSystem;
}

const cachedTools = new Map();
/** The tool table as Anthropic tool definitions, from zod's own JSON Schema
 *  conversion so the schema an agent sees can't drift from what the handler
 *  accepts. Stable between calls, which is also what lets it be cached. */
export function anthropicTools({ sounds = false } = {}) {
  // A tool that needs something the deploy may not have (a freesound key) is
  // left out where it is missing, rather than offered and refused.
  if (!cachedTools.has(sounds)) {
    cachedTools.set(sounds, TOOLS.filter((t) => !t.needs || (t.needs === "sounds" && sounds)).map((t) => {
      const schema = z.toJSONSchema(z.object(t.inputSchema));
      delete schema.$schema;
      return { name: t.name, description: t.description, input_schema: schema };
    }));
  }
  return cachedTools.get(sounds);
}

/** A context holding the studio's current session, or a blank song. */
export function newCtx(session, { soundsKey = null } = {}) {
  return {
    song: session && typeof session === "object" ? sb.fromBlob(session) : sb.newSong(),
    songName: null,
    songGenre: null,
    // freesound (lib/freesound.js): the key, and what the turn has spent
    soundsKey: soundsKey || null,
    soundSearches: 0,
    soundsTaken: 0,
  };
}

/** The song as plain JSON for window.seqbaby.applySet -- deliberately not
 *  sb.toJSON, which throws on a song that doesn't fully validate yet, which
 *  mid-edit is normal. applySet does its own tolerant validate + migrate. */
export function serializeCtx(ctx) {
  return JSON.parse(JSON.stringify(ctx.song));
}

/** Run one tool call, the way run() in server.mjs does for the stdio side: a
 *  SongError becomes a message the model can act on, not a thrown error. */
export function runTool(ctx, name, args) {
  const t = TOOLS.find((t) => t.name === name);
  if (!t) {
    // A made-up name is usually near a real one (validate, set_volume, add_fx).
    const words = String(name || "").toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2);
    const near = TOOLS.filter((x) => words.some((w) => x.name.includes(w))).map((x) => x.name).slice(0, 5);
    return { ok: false, error: `unknown tool ${name}${near.length ? `; did you mean ${near.join(", ")}` : ""}. Use only the tools you were given.` };
  }
  const bad = (e) => ({ ok: false, error: e?.name === "SongError" ? e.message : `error: ${e?.message ?? e}` });
  try {
    const out = t.handler(ctx, args ?? {});
    // A handler that reaches the network (the freesound pair) answers with a
    // promise; every other one is synchronous, and so is its result.
    if (out && typeof out.then === "function") return out.then((result) => ({ ok: true, result }), bad);
    return { ok: true, result: out };
  } catch (e) {
    return bad(e);
  }
}

// ---- what a tool result costs ---------------------------------------------
// A result stays in the conversation for the rest of the turn and is read
// again on every round after it, so the big lookups are sent in a tighter
// form than the MCP server's (an outside agent reads them once; this loop
// reads them thirty times). Nothing the model acts on is dropped: the target
// lists are the ones every engine shares, said once in a sentence, plus this
// engine's own.
let commonLfo = null, commonAuto = null;
function commonTargets() {
  if (!commonLfo) {
    const bus = sb.describeEngine("bus");
    commonLfo = new Set(bus.lfoTargets); commonAuto = new Set(bus.automationTargets);
  }
  return { commonLfo, commonAuto };
}
const ctl = (c) => `${c.key} (${c.label}) ${c.min}..${c.max}, default ${c.default}`;

/** A tool's result as the text the model is sent. */
export function resultText(name, result) {
  if (typeof result === "string") return result;
  if (!result || typeof result !== "object") return JSON.stringify(result);
  if (name === "describe_engine" && result.key) {
    const { commonLfo, commonAuto } = commonTargets();
    const out = { key: result.key, label: result.label, poly: result.poly, melodic: result.melodic, defaultNote: result.defaultNote };
    for (const k of ["character", "sliders", "oscMix", "oscMod", "presets", "samples", "textures"]) if (result[k] != null) out[k] = result[k];
    if (result.panel) {
      out.panel = {};
      if (result.panel.numeric?.length) out.panel.numeric = result.panel.numeric.map(c => c.values ? { ...c } : ctl(c));
      if (result.panel.select?.length) out.panel.select = result.panel.select.map(c => `${c.key}: ${c.values.join(" | ")} (default ${c.default})`);
      if (result.panel.text?.length) out.panel.text = result.panel.text;
    }
    out.lfoTargets = (result.lfoTargets || []).filter(k => !commonLfo.has(k)).join(" ");
    out.automationTargets = (result.automationTargets || []).filter(k => !commonAuto.has(k)).join(" ");
    out.targetsNote = "plus the targets every track has: vol, cutoff, reson, the eq keys and every fx key (LFO keys use _, lanes use a dot: delay_time / fx.delay.time)";
    return JSON.stringify(out);
  }
  if (name === "list_engines" && Array.isArray(result)) {
    return result.map(e => `${e.key} [${e.kind ?? e.group}] ${e.sound ?? e.label}${e.presets?.length ? ` | presets: ${e.presets.join(", ")}` : ""}`).join("\n");
  }
  if (name === "set_steps" && result.detail) {
    const { detail, ...rest } = result;
    return JSON.stringify(rest);
  }
  return JSON.stringify(result);
}

/** A one-line status for the activity log, so someone watching can follow
 *  along without reading raw tool JSON. */
export function summarize(name, result) {
  if (name === "add_track" && result && typeof result === "object") {
    return `added ${result.name ?? result.engine}`;
  }
  if (name === "add_sound_track" && result && typeof result === "object") {
    return `added ${result.name}, a freesound sample (${result.sound})`;
  }
  if (name === "search_sounds") return Array.isArray(result) ? `searched freesound: ${result.length} sounds` : "searched freesound: nothing";
  if (name === "set_steps" && result && typeof result === "object") {
    return `wrote pattern ${result.pattern}: ${result.hits} hits`;
  }
  return name.replace(/_/g, " ");
}

/**
 * Run a turn to completion.
 *
 * `onEvent` is called as work happens -- {type:"tool"} per call, {type:"round"}
 * per model turn -- so a caller can show progress while a whole song is being
 * built. It may be async; it is awaited, so a caller that persists progress
 * can do so without racing itself.
 */
export async function runComposeTurn({
  apiKey,
  model = DEFAULT_MODEL,
  // How hard the model works: by default a level higher for a whole song
  // than for an edit or a loop (turnEffort).
  effort = /** @type {string | null} */ (null),
  message,
  history = [],
  session,
  // The song has no name yet (never saved): the turn is asked to give it one,
  // and hands it back as `title`, for the save box to offer.
  unnamed = false,
  // Play the song back and say what was heard: handed the song as it stands,
  // resolves the browser's meter report (mcp/hearing.mjs) or null when nobody
  // could listen. Called at most once a turn. Absent, the turn is not heard.
  listen = /** @type {null | ((session: unknown) => Promise<unknown>)} */ (null),
  // The critic turn: once the song is said to be finished, a second model
  // call reads it against the request and its notes are sent back, once
  // (mcp/critic.mjs). Only for a turn that wrote a substantial amount.
  critic = CRITIC_ON,
  // The model the critic runs on: a strong one whatever wrote the song.
  criticModel = /** @type {string | null} */ (null),
  // The planner (mcp/planner.mjs): "on" for opus, or a model id. A whole-song
  // turn is then planned on that model and built on PLAN_BUILDER (haiku);
  // `model` is what an edit or a question runs on, and what a song is built
  // on when its plan fails. Unset or "off", no plan.
  planner = process.env.COMPOSE_PLANNER || "",
  // What builds a planned song, when the caller says (an admin's pick, per
  // step): haiku otherwise. Named, it may be the planner's own model.
  builder = /** @type {string | null} */ (null),
  // Whether code writes a plan's parts (planner.mjs scaffoldPlan), leaving
  // the model the sounds; false has the model type the whole plan in.
  scaffold = true,
  // A freesound.org API key: with one, the turn can search for recorded
  // sounds and put them on sampler tracks (search_sounds, add_sound_track).
  soundsKey = /** @type {string | null} */ (null),
  // What the turn cost, summed over its requests. The caller may hand in its
  // own object so a turn that fails partway still says what it spent.
  // The critic's own request is counted apart (`usage.critic`, with its
  // model), since it is priced at another model's rates.
  usage = /** @type {any} */ ({ in: 0, out: 0, cacheRead: 0, cacheWrite: 0 }),
  onEvent = async (_event) => {},
  // An OpenRouter key: with one, a model id with a vendor in front of a slash
  // ("openai/gpt-5") runs there (lib/openRouter.js), whichever of the turn,
  // its planner or its critic it is. `apiKey` is then optional.
  openRouterKey = /** @type {string | null} */ (null),
  // The API client, for a test to hand in its own.
  client = /** @type {any} */ (null),
}) {
  const ctx = newCtx(session, { soundsKey });
  effort = effort || turnEffort(message);
  // set_groove's choice lands in the polish pass, on what this turn wrote.
  ctx.deferGroove = true;
  const anthropic = client || routedClient({
    anthropic: apiKey ? new Anthropic({ apiKey }) : null,
    openRouter: openRouterKey ? openRouterClient({ apiKey: openRouterKey }) : null,
  });
  // Whether there is a key for a model's side. A planner or critic with none
  // is done without, rather than failing the turn.
  const reach = (m) => !!client || (isOpenRouterModel(m) ? !!openRouterKey : !!apiKey);
  // The plan, made first and fresh: a whole song only, on the planner's
  // model. A plan that fails or does not check out leaves the turn as it was.
  const build = builder || PLAN_BUILDER;
  const asked = wantsSong(message) ? plannerModelFor(builder ? "" : PLAN_BUILDER, planner) : null;
  const plannerModel = asked && reach(asked) && reach(build) ? asked : null;
  let plan = null;
  // The turn's clock starts before the plan: the plan is one long request,
  // and a time that left it out read a nine minute song as four.
  const startedAt = Date.now();
  let planMs = /** @type {number | null} */ (null);
  if (plannerModel) {
    await onEvent({ type: "tool", name: "plan", ok: true, summary: "planning the song" });
    const pu = usage.planner = { model: plannerModel, in: 0, out: 0, cacheRead: 0, cacheWrite: 0 };
    plan = (await makePlan({ anthropic, model: plannerModel, message, session, guide: composeGuide(), usage: pu }))?.plan ?? null;
    planMs = Date.now() - startedAt;
    await onEvent({ type: "tool", name: "plan", ok: !!plan, summary: plan ? `planned: ${plan.tracks.length} tracks, ${plan.sections.length} section${plan.sections.length === 1 ? "" : "s"}` : "couldn't plan it this time, building without a plan" });
    // Planned, the song is built on haiku; unplanned, on the turn's model.
    if (plan) model = build;
    // The planner names an unnamed song; the builder does not have to.
    if (plan && unnamed && plan.title) {
      ctx.songName = plan.title;
      if (plan.genre) ctx.songGenre = genreTag(plan.genre);
    }
  }
  const wanted = criticModel || criticModelFor(model, process.env.COMPOSE_CRITIC_MODEL, { planned: !!plan, plannedOverride: process.env.COMPOSE_PLANNED_CRITIC_MODEL });
  const reviewer = reach(wanted) ? wanted : model;
  const tools = anthropicTools({ sounds: !!soundsKey });
  // What the song looked like before the turn. Loading a song back into the
  // studio is not free -- applySet tears down every track and voice and stops
  // the transport -- so a turn that answered a question, or edited and undid
  // itself, must be able to say it changed nothing.
  const before = JSON.stringify(ctx.song);

  // What the plan spells out, code writes: the tracks, every part's steps and
  // notes, the chain. The model is left the sounds and the details, instead
  // of typing two hundred tool calls it was only copying.
  const built = plan && scaffold && process.env.COMPOSE_PLAN_SCAFFOLD !== "off" ? scaffoldPlan(plan, { message, session }) : null;
  if (built) {
    ctx.song = built.song;
    if (plan.groove && !ctx.groove) ctx.groove = normalizeGroove({ feel: plan.groove });
    await onEvent({ type: "tool", name: "plan", ok: true, summary: `wrote the plan's parts: ${built.made.length} track${built.made.length === 1 ? "" : "s"}, ${plan.sections.length} section${plan.sections.length === 1 ? "" : "s"}` });
  }
  const ask = !plan ? message : built ? scaffoldedMessage(message, plan, built) : plannedMessage(message, plan);

  // A conversation must begin with a user turn. The transcript this comes from
  // does not reliably: a failed turn leaves a user message whose reply was an
  // error, the panel drops error turns on the way here, and that orphaned user
  // message shifts the parity -- so a window taken off the end can open on an
  // assistant turn. The API rejects that, and since the error is kept in the
  // song's stored chat, it would have rejected every later turn in that
  // conversation too. (Consecutive same-role turns are fine; the API folds
  // them into one, so only the leading edge needs cutting.)
  const recent = history
    .filter((h) => h && (h.role === "user" || h.role === "assistant") && typeof h.text === "string")
    .slice(-MAX_HISTORY_TURNS);
  while (recent.length && recent[0].role !== "user") recent.shift();

  const messages = [
    ...recent.map((h) => ({ role: h.role, content: h.text })),
    { role: "user", content: unnamed && !ctx.songName ? `${ask}\n\n(This song has no name yet. Once you know what it is, give it one with name_song, and say its genre there too.)` : ask },
  ];

  let reply = "";
  let toolCalls = 0;
  let toolErrors = 0;
  // Which tools failed, by name, for the turn's record: a name and a count,
  // never an error's words.
  const toolFails = {};
  let nudges = 0;
  let cutoffs = 0;
  // How many times a planned turn was sent back for parts of the plan it left out.
  let planChecks = 0;
  let rounds = 0;
  // What the production check found the first time the turn stopped, and how
  // the listen went: both are kept with the turn's record (compose_turns).
  let lintFirst = null;
  // The same, in words, for the run's review record (workers/composeJob.ts),
  // with every tool call as it was made and the critic's notes.
  let lintFirstNotes = null;
  const trace = [];
  const criticSaid = [];
  let heard = null;
  let hearNotes = 0;
  // How many times it was played back, how many things the last listen still
  // found when there was more than one, and how many faders code moved.
  let listens = 0;
  let hearLeft = null;
  let balanced = 0;
  let hearNudges = 0;
  // A second listen is only worth its minute when code moved a fader on the
  // first: that is what it checks. A revision the model made from the notes
  // alone is not played back again.
  let faderMoved = false;
  let heardAs = null;
  // Why the listen went as it did: null with no listener at all, "unreached"
  // until one is asked, then "ok", "bad" (a report that did not fit the
  // song) or "none" (nothing came back; the job knows why).
  let hearWhy = listen ? "unreached" : null;
  // The review: null when the turn was not reviewed, else whether it came
  // back readable, and how many notes it had.
  let reviewed = null;
  let criticNotes = 0;
  const polished = [];
  const feel = !wantsMechanical(message);
  const polish = async () => {
    const did = polishSong(ctx.song, session, { feel: feel || !!ctx.groove, room: feel && !DRY_RE.test(String(message || "")), groove: ctx.groove || null });
    for (const line of did) {
      polished.push(line);
      await onEvent({ type: "tool", name: "polish", ok: true, summary: `polish: ${line}` });
    }
  };
  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    // The stable prefix is big -- the compose guide plus the tool schemas --
    // and the prefix renders tools -> system -> messages, so one breakpoint on
    // the system block covers the tools too. Over the dozens of rounds a whole
    // song takes, that is most of what each round would otherwise wait on.
    // The top-level cache_control is the second breakpoint: it lands on the
    // last block of `messages`, which only ever grows by appending within a
    // turn, so each round reads every earlier round's tool calls and results
    // back from the cache and pays full price only for the newest ones.
    const res = await anthropic.messages
      .stream({
        model,
        max_tokens: MAX_REPLY_TOKENS,
        output_config: { effort },
        cache_control: { type: "ephemeral" },
        system: [{ type: "text", text: systemPrompt(), cache_control: { type: "ephemeral" } }],
        tools,
        messages,
      })
      .finalMessage();

    const u = res.usage;
    usage.in += u.input_tokens || 0; usage.out += u.output_tokens || 0;
    usage.cacheRead += u.cache_read_input_tokens || 0; usage.cacheWrite += u.cache_creation_input_tokens || 0;
    // OpenRouter says what a request cost; there is no price table for it.
    if (u.cost_usd) usage.usd = (usage.usd || 0) + u.cost_usd;
    console.log(
      `[compose] round ${round} ${Date.now() - startedAt}ms in=${u.input_tokens} cache_read=${u.cache_read_input_tokens ?? 0} cache_write=${u.cache_creation_input_tokens ?? 0} out=${u.output_tokens}`,
    );

    // A reply that ran into the ceiling stopped mid-block, and that is not the
    // model saying it is done. Its last block is the one that was cut: text
    // or thinking is dropped (half a thinking block cannot be sent back), a
    // tool call is kept and answered with an error instead of being run on
    // half its input.
    const cutOff = res.stop_reason === "max_tokens";
    let content = res.content;
    if (cutOff && content.length && content[content.length - 1].type !== "tool_use") content = content.slice(0, -1);
    const toolUses = content.filter((b) => b.type === "tool_use");
    const canRetryCut = cutOff && cutoffs < MAX_CUTOFFS && round < MAX_TOOL_ROUNDS - 1;
    if (cutOff) console.log(`[compose] round ${round} cut off at max_tokens (${toolUses.length} tool calls in it)`);
    rounds++;

    if (toolUses.length === 0 && canRetryCut) {
      // Nothing of the reply is kept: what is left of it is at most thinking,
      // which is not a turn on its own. The model is told and goes again.
      cutoffs++;
      await onEvent({ type: "tool", name: "check", ok: false, summary: "that reply ran too long, carrying on" });
      messages.push({ role: "user", content: CUT_OFF });
      continue;
    }
    if (content.length) messages.push({ role: "assistant", content });

    if (toolUses.length === 0) {
      reply = content
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      // Stopping is not the same as finishing. A smaller model handed a long
      // brief (a whole bebop song) can stop after a few calls, or none, with
      // the starter tracks still empty. When it stops with the song unchanged
      // after being asked for one, or with tracks that will be silent, say so
      // and send it back, a bounded number of times.
      const changedNow = JSON.stringify(ctx.song) !== before;
      const canGoOn = round < MAX_TOOL_ROUNDS - 1;
      const sendBack = async (text, what) => {
        await onEvent({ type: "tool", name: "check", ok: false, summary: what });
        messages.push({ role: "user", content: text });
      };
      // A planned turn is also sent back for what of the plan it left out,
      // twice at most, on its own count.
      const short = incomplete(ctx, before, toolCalls, message);
      const gap = !short && planChecks < MAX_PLAN_CHECKS && canGoOn ? planGaps(ctx.song, plan) : null;
      if (gap) {
        planChecks++;
        await sendBack(gap, "following the plan, carrying on");
        continue;
      }
      const notDone = short;
      if (notDone && nudges < MAX_NUDGES && canGoOn) {
        nudges++;
        await sendBack(notDone, "not finished yet, carrying on");
        continue;
      }
      // What the production check finds on the song as the model left it: kept
      // with the turn's record, to tell one guide or model from another.
      if (lintFirst == null && changedNow) {
        lintFirstNotes = sb.productionNotes(ctx.song);
        lintFirst = lintFirstNotes.length;
      }
      // It says it is done. The polish pass first, so that every check after
      // it reads the song that will land, and the model is only asked for
      // what code cannot do.
      if (changedNow) await polish();
      const lint = nudges < MAX_NUDGES && canGoOn ? productionNudge(ctx, before) : null;
      if (lint) {
        nudges++;
        await sendBack(lint, "a production check, carrying on");
        continue;
      }
      // Then the critic, before the listen: what it sends back gets rewritten,
      // and the listen should be of the song that lands.
      if (changedNow && critic && reviewed == null && canGoOn && criticWanted(before, ctx.song)) {
        await onEvent({ type: "tool", name: "critic", ok: true, summary: "a second listener is reading it" });
        const review = await critique({ anthropic, model: reviewer, song: ctx.song, message, before, plan });
        reviewed = !!review;
        if (review?.usage) {
          const cu = review.usage;
          const c = usage.critic || (usage.critic = { model: reviewer, in: 0, out: 0, cacheRead: 0, cacheWrite: 0 });
          c.in += cu.input_tokens || 0; c.out += cu.output_tokens || 0;
          c.cacheRead += cu.cache_read_input_tokens || 0; c.cacheWrite += cu.cache_creation_input_tokens || 0;
          if (cu.cost_usd) c.usd = (c.usd || 0) + cu.cost_usd;
        }
        const back = review ? criticNudge(review.notes) : null;
        if (back) {
          criticNotes = review.notes.length;
          criticSaid.push(...review.notes);
          await onEvent({ type: "tool", name: "critic", ok: false, summary: `critic: ${criticNotes} note${criticNotes === 1 ? "" : "s"} to consider` });
          messages.push({ role: "user", content: back });
          continue;
        }
        await onEvent({ type: "tool", name: "critic", ok: true, summary: review ? "critic: nothing to change" : "the critic couldn't read it this time" });
      }
      // The critic's notes were acted on: whatever that rewrite introduced.
      if (changedNow && criticNotes && canGoOn) {
        const fresh = productionRecheck(ctx);
        if (fresh) {
          await sendBack(fresh, "checking the revision");
          continue;
        }
      }
      // Then the listen. Levels that are off are moved in code and the song is
      // played once more to check; the model is told only what code cannot
      // fix, and what it changes is checked by the second listen too.
      let goOn = false;
      while (changedNow && listen && listens < MAX_LISTENS && canGoOn && (listens === 0 || faderMoved)) {
        listens++;
        await onEvent({ type: "tool", name: "listen", ok: true, summary: listens > 1 ? "listening again, to check" : "listening back" });
        let report = null;
        let raw = null;
        try {
          raw = await listen(serializeCtx(ctx));
          report = sanitizeReport(raw, ctx.song);
        } catch (e) {
          console.error("[compose] listen failed", e);
        }
        if (listens === 1 || report) hearWhy = report ? "ok" : raw ? "bad" : "none";
        if (raw && typeof raw === "object" && typeof raw.by === "string") heardAs = raw.by;
        if (!report) {
          if (heard == null) heard = false;
          await onEvent({ type: "tool", name: "listen", ok: true, summary: "couldn't listen this time" });
          break;
        }
        heard = true;
        const found = hearingNotes(ctx.song, report).notes.length;
        if (listens === 1) hearNotes = found; else hearLeft = found;
        // The balance, in code: only the faders this turn's polish set.
        const fix = balanceFromReport(ctx.song, report, (t) => wasLevelled(ctx.song, t));
        const movedSet = new Set(fix.moved.map((m) => m.index));
        faderMoved = !!(fix.moved.length || fix.trimmed);
        if (fix.moved.length || fix.trimmed) {
          balanced += fix.moved.length;
          const what = [fix.moved.length ? `rebalanced ${fix.moved.map((m) => `${m.name} ${m.db > 0 ? "+" : ""}${m.db}dB`).join(", ")}` : "", fix.trimmed ? `the whole mix ${fix.trimmed}dB, out of the limiter` : ""].filter(Boolean).join("; ");
          await onEvent({ type: "tool", name: "polish", ok: true, summary: `heard and fixed in code: ${what}` });
        }
        const again = listens < MAX_LISTENS && faderMoved;
        const did = fix.moved.length || fix.trimmed ? "The levels that were off have already been put right in code, so leave vol alone unless a note above is about it." : "";
        const back = hearNudges < MAX_LISTENS ? hearingNudge(ctx.song, report, { moved: movedSet, trimmed: !!fix.trimmed, again, did }) : null;
        if (back) {
          hearNudges++;
          const n = back.split("\n- ").length - 1;
          await onEvent({ type: "tool", name: "listen", ok: false, summary: `heard ${n} thing${n === 1 ? "" : "s"} to fix` });
          messages.push({ role: "user", content: back });
          goOn = true;
          break;
        }
        if (!fix.moved.length && !fix.trimmed) {
          await onEvent({ type: "tool", name: "listen", ok: true, summary: "heard it: nothing silent, levels in balance" });
          break;
        }
        // Code moved faders and nothing else was wrong: play it again.
      }
      if (goOn) continue;
      break;
    }
    toolCalls += toolUses.length;

    const results = [];
    const cutCall = cutOff ? toolUses[toolUses.length - 1] : null;
    if (cutCall) cutoffs++;
    for (const tu of toolUses) {
      const r = tu === cutCall ? { ok: false, error: CUT_OFF_CALL }
        : built && tu.name === "new_song" ? { ok: false, error: "The song is already built from the plan: do not start it again. Set the sounds and the details." }
        : await runTool(ctx, tu.name, tu.input);
      if (!r.ok) {
        toolErrors++;
        const k = tu === cutCall ? "cutoff" : TOOLS_BY_NAME.has(tu.name) ? tu.name : "unknown";
        toolFails[k] = (toolFails[k] || 0) + 1;
      }
      if (trace.length < TRACE_MAX) trace.push({ round, name: tu.name, input: clip(tu.input), ok: r.ok, ...(r.ok ? {} : { error: String(r.error).slice(0, 500) }) });
      await onEvent({ type: "tool", name: tu.name, ok: r.ok, summary: r.ok ? summarize(tu.name, r.result) : r.error });
      const text = r.ok ? resultText(tu.name, r.result) : r.error;
      results.push({ type: "tool_result", tool_use_id: tu.id, content: text, is_error: !r.ok });
    }
    messages.push({ role: "user", content: results });
    await onEvent({ type: "round", round, ms: Date.now() - startedAt });

    if (round === MAX_TOOL_ROUNDS - 1) {
      reply = "I got a long way into this but ran out of steps before I could finish and explain it -- have a listen, and tell me what to pick up.";
    }
  }

  // Again at the very end: whatever the turn wrote after its listen gets the
  // same pass, and what was already polished is left as it is.
  if (JSON.stringify(ctx.song) !== before) await polish();
  // Asked for music and still holding an empty song after every send-back:
  // the song that was open is handed back untouched, since a turn that lands
  // puts this in its place.
  if (JSON.stringify(ctx.song) !== before && leftEmpty(ctx, message)) {
    console.log("[compose] turn ended with an empty song; handing back the one it started from");
    ctx.song = JSON.parse(before);
    reply = "I didn't manage to build that one: I ran out of room before any of it was written. Your song is as it was. Ask again and I'll have another go.";
  }
  const after = JSON.stringify(ctx.song);
  console.log(`[compose] turn ${rounds} rounds in=${usage.in} cache_read=${usage.cacheRead} cache_write=${usage.cacheWrite} out=${usage.out}`);
  return {
    reply: reply || "Done.",
    // Which model actually ran it, so the transcript can say so.
    model,
    session: serializeCtx(ctx),
    // Compared rather than inferred from which tools ran: a tool can be called
    // and leave the song exactly as it was, and that is still nothing to
    // reload for.
    changed: after !== before,
    // The name the turn gave the song, if it gave one.
    title: ctx.songName || null,
    // And the genre it said the song is, as a tag for it.
    genre: ctx.songGenre || null,
    warnings: sb.validate(ctx.song).warnings,
    // How the turn went, in numbers: kept with its record so one change to
    // the guide or the model can be told from another.
    stats: {
      rounds, toolCalls, toolErrors, toolFails, nudges, cutoffs,
      lintFirst, lintLast: after !== before ? sb.productionNotes(ctx.song).length : null,
      heard, hearNotes, hearWhy, listens, hearLeft, balanced, heardAs,
      critic: reviewed, criticNotes: reviewed == null ? null : criticNotes, criticModel: reviewed == null ? null : reviewer,
      effort, polished: polished.length,
      planned: plannerModel ? !!plan : null, plannerModel, planChecks, planMs, scaffolded: !!built,
      tracks: ctx.song.tracks?.length ?? 0, sections: sb.songSections(ctx.song).length,
    },
    usage,
    ms: Date.now() - startedAt,
    // What a person reviewing the run later needs and the numbers above
    // cannot say: the plan, what each check said, and every call made.
    review: {
      plan,
      productionFirst: lintFirstNotes,
      productionLast: after !== before ? sb.productionNotes(ctx.song) : null,
      critic: criticSaid,
      polished,
      trace,
    },
  };
}

// A run's review record keeps every tool call, each input cut to a size
// that still shows what was asked for.
const TRACE_MAX = 600;
function clip(input) {
  const t = JSON.stringify(input ?? null);
  return t.length <= 2000 ? input : { clipped: t.slice(0, 2000) };
}
