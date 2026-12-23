// The planner: a strong model writes the song, a cheaper one builds it.
//
// A whole song is two kinds of work. Deciding what it is (which instruments,
// what each part plays in each section, the hook, how the sections differ) is
// a few thousand tokens of judgement. Building it is dozens of rounds of tool
// calls, re-reading the whole conversation every round, where most of a
// turn's tokens go. So a whole-song turn can make one request first, on the
// planner's model (Fable by default), with no tools and none of the loop's
// conversation: the request, the compose guide, the engine catalog. It
// replies with a plan as JSON, which is checked against the engine's own
// tables here (every engine and preset exists, every pattern is a slot, every
// part names a track), sent back once with what was wrong, and then handed to
// the composing model as part of its request: build exactly this.
//
// The plan is made fresh for every turn and never kept: a plan is the song,
// not the genre, and two builds of one genre should not share one.
//
// Never throws: a plan that fails or cannot be read costs the plan, and the
// turn runs as it would have without one. Plain JS and no SDK import, so
// node --test runs it.

import * as sb from "../public/js/songBuilder.js";
import { GROOVE_NAMES } from "./groove.mjs";
import { startsFresh } from "./variety.mjs";

export const PLANNER_EFFORT = process.env.COMPOSE_PLANNER_EFFORT || "medium";
const MAX_TRACKS = 14;
const MAX_SECTIONS = 12;
const MAX_TEXT = 600;
const SAME_AS = /^same as\s+(.+?)\s*\.?$/i;

/** The engine catalog as the planner reads it: one line an engine. */
export function catalogText() {
  return sb.describeEngines()
    .filter((e) => e.type !== "midi" && e.type !== "custom" && e.type !== "saved")
    .map((e) => `${e.key} [${e.character?.kind ?? e.group}] ${e.character?.sound ?? e.label}${e.character?.basedOn ? ` | based on: ${e.character.basedOn}` : ""}${e.presets.length ? ` | presets: ${e.presets.map((p) => p.name).join(", ")}` : ""}`)
    .join("\n");
}

export function plannerSystem(guide) {
  return `You plan songs for seqbaby, a browser step sequencer. You do not build them: a smaller model will, by calling tools that add tracks, write step patterns, set sounds and chain patterns into sections. It follows your plan literally and has little taste of its own, so every musical decision is yours, made concretely enough to type in. It cannot hear, and neither can you: decide in terms of notes, rhythms and knobs.

The studio's compose guide follows. It is written for the model that builds, and it is your reference for which engine suits which role, how sections are laid out (patterns 0..31 played in chain mode), and what makes a sequenced song sound produced.

<guide>
${guide}
</guide>

The engines (key [kind] what it sounds like | the real instrument it is based on | presets). Use what you know of the real instrument: its records, its patterns, how its knobs are played. Never put a hardware brand or model name in the title or a track's name.
${catalogText()}

Reply with ONE JSON object and nothing else (no prose, no code fence), in this shape:
{
  "title": "a two- or three-word name for this song, lower case, evocative and specific to it (an image, a place, a mood: \"cold squelch\", \"fog over harbour\"); never generic, never the genre or a word like song, track, beat or groove",
  "genre": "the genre, a few words",
  "bpm": 124, "swing": 0.0,
  "scale": { "root": "A", "mode": "minor" } or null,
  "groove": one of ${GROOVE_NAMES.map((g) => JSON.stringify(g)).join(", ")},
  "hook": "the one thing a listener remembers, which track carries it, and its notes and rhythm",
  "harmony": "the progression, chord by chord with roots and how many bars each",
  "tracks": [
    { "name": "bass", "engine": "dm:bass", "preset": "a preset name from the list to start from, or null to build the patch from the engine's knobs",
      "role": "kick | snare | hat | perc | bass | sub | chords | pad | keys | lead | vox | texture | fx bus",
      "sound": "the sound in knob terms: which sliders, filter, envelope and fx to set and roughly where (e.g. cutoff low, decay short, a little drive, delay 3/16 at 0.2 wet)" }
  ],
  "sections": [
    { "name": "intro", "pattern": 0, "bars": 8, "length": 16,
      "parts": {
        "<track name>": { "steps": "x...x...x...x...", "notes": ["A1", "C2"], "detail": "anything the steps cannot say: chords, a slide, an arp, a step only on some passes" },
        "<another track>": "same as <an earlier section>"
      },
      "change": "what is different from the section before, and the fill or transition at its end" }
  ]
}

Rules:
- Use only engine keys and preset names from the list above. A preset is only a starting point, never the finished sound: every song needs its own patches. With a preset, "sound" names three or four knobs to move away from it and which way; without one (preferred on the analog and drum synths), "sound" is the patch in knob terms. Never two tracks on the same preset.
- 4 to ${MAX_TRACKS} tracks, each with a distinct job and register. At most one reverb bus, as a track with engine "bus" and role "fx bus".
- No drone, noise bed or hum as a background layer unless the request asks for one or the genre is built on it (ambient, drone, dark ambient). It is not a default for techno or anything else with a beat: spend the track on a part with a rhythm.
- "pattern" is a slot 0..31, each section its own slot, in play order. "length" is the pattern's steps (16 a bar, up to 64). "bars" is how many bars chain mode plays it for.
- For a loop or a beat, one section is the answer. For a song, the sections the request or the genre asks for, and they must differ in ways a listener hears: parts entering and leaving, a part changing, tension and release.
- Every part in every section is written out or is "same as <an earlier section>" (that section must have a part for the same track). Tracks left out of a section are silent there.
- A written part's "steps" is a step string the builder pastes into its set_steps tool: one character a step, sixteen to a bar, the section's "length" long (or a length that divides it, which repeats). x a hit, X an accent, o a soft hit, 1-9 a velocity, . a rest, _ holds the hit before it one more step (a tie; a silverbox slides into a note tied into it). Spaces and | are ignored, so write bars as "x...x...|x...x...".
- "notes" (pitched parts; leave it out for drums) is a list of pitches with octaves (A1, C#3, Bb4), one per hit in order; a shorter list repeats. A bass follows the harmony's roots; chords and lead agree with it. A chord on a step is "detail" (e.g. "step 1: minor7 on A3").
- Keep each text field under ${MAX_TEXT} characters. The builder reads all of it, so say what to do, not why.`;
}

/** What the planner is sent: the request, and the song when it has music. */
export function planBrief(message, session, variety = "") {
  const song = session && typeof session === "object" ? sb.fromBlob(session) : null;
  const has = (song?.tracks || []).some((t) => (t.patterns || []).some((p) => p?.steps?.some(Boolean)));
  const context = has
    ? `\n\nThe song open now (the request may build on it or replace it):\n${JSON.stringify(sb.summarize(song))}`
    : "";
  return `Plan a song for this request:\n<request>\n${String(message || "").slice(0, 12000)}\n</request>${context}${variety ? `\n\n${variety}` : ""}`;
}

const str = (v, max = MAX_TEXT) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** The first JSON object in a reply, or null. */
export function extractPlan(text) {
  const t = String(text || "");
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try {
    const v = JSON.parse(t.slice(a, b + 1));
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

// Words that make a name generic. A title made only of these and the genre's
// own words names nothing, so it is dropped and the builder names the song.
const GENERIC = new Set("a an the my our new untitled song songs track tracks beat beats tune tunes groove grooves jam jams loop loops demo sketch idea mix music vibe vibes vibe theme piece number one two 1 2 3 v1 v2".split(" "));
export function specificTitle(title, genre = "") {
  const t = String(title || "").toLowerCase().replace(/\s+/g, " ").trim();
  if (!t) return "";
  const genreWords = new Set(String(genre).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  const words = t.split(/[^a-z0-9']+/).filter(Boolean);
  return words.every((w) => GENERIC.has(w) || genreWords.has(w)) ? "" : t;
}

/**
 * A plan checked against the engine's tables, and what was wrong with it.
 * What is wrong and can be put right here is (a preset that does not exist
 * is dropped, a text cut to length); what cannot is an error, and a plan with
 * errors goes back to the planner once.
 * @returns {{ plan: any, errors: string[] }}
 */
export function checkPlan(raw) {
  const errors = [];
  if (!raw || typeof raw !== "object") return { plan: null, errors: ["the reply was not a JSON object"] };
  const plan = {
    title: specificTitle(str(raw.title, 60), str(raw.genre, 60)), genre: str(raw.genre, 60),
    bpm: Number(raw.bpm), swing: Number(raw.swing) || 0,
    scale: raw.scale && typeof raw.scale === "object" ? { root: str(raw.scale.root, 3), mode: str(raw.scale.mode, 24).toLowerCase() } : null,
    groove: GROOVE_NAMES.includes(raw.groove) ? raw.groove : null,
    hook: str(raw.hook), harmony: str(raw.harmony),
    tracks: [], sections: [],
  };
  if (!(plan.bpm >= 40 && plan.bpm <= 300)) errors.push(`bpm ${JSON.stringify(raw.bpm)} is not a tempo (40..300)`);
  if (plan.scale && !sb.SCALE_NAMES.includes(plan.scale.mode)) errors.push(`scale mode ${JSON.stringify(plan.scale.mode)} is not one of: ${sb.SCALE_NAMES.join(", ")}`);
  const tracks = Array.isArray(raw.tracks) ? raw.tracks : [];
  if (tracks.length < 1) errors.push("no tracks");
  if (tracks.length > MAX_TRACKS) errors.push(`${tracks.length} tracks; at most ${MAX_TRACKS}`);
  const names = new Set();
  for (const t of tracks.slice(0, MAX_TRACKS)) {
    const name = str(t?.name, 40);
    if (!name) { errors.push("a track has no name"); continue; }
    if (names.has(name.toLowerCase())) errors.push(`two tracks are called ${name}`);
    names.add(name.toLowerCase());
    let engine = null;
    try {
      engine = sb.resolveEngine(t.engine).key;
    } catch (e) {
      errors.push(`track ${name}: ${e?.message || "unknown engine"}`);
    }
    let preset = t.preset == null || t.preset === "" ? null : String(t.preset);
    if (engine && preset) {
      const presets = sb.describeEngine(engine).presets.map((p) => p.name);
      if (!presets.includes(preset)) {
        errors.push(`track ${name}: ${engine} has no preset ${JSON.stringify(preset)}${presets.length ? ` (its presets: ${presets.join(", ")})` : " (it has none)"}`);
        preset = null;
      }
    }
    plan.tracks.push({ name, engine: engine || str(t.engine, 40), preset, role: str(t.role, 24), sound: str(t.sound) });
  }
  const sections = Array.isArray(raw.sections) ? raw.sections : [];
  if (sections.length < 1) errors.push("no sections");
  if (sections.length > MAX_SECTIONS) errors.push(`${sections.length} sections; at most ${MAX_SECTIONS}`);
  const slots = new Set();
  for (const s of sections.slice(0, MAX_SECTIONS)) {
    const name = str(s?.name, 40) || "section";
    const pattern = Number(s?.pattern);
    if (!Number.isInteger(pattern) || pattern < 0 || pattern > 31) errors.push(`section ${name}: pattern ${JSON.stringify(s?.pattern)} is not a slot 0..31`);
    else if (slots.has(pattern)) errors.push(`section ${name}: pattern ${pattern} is used by another section; each section is its own slot`);
    slots.add(pattern);
    const length = Number(s?.length) || 16;
    if (!(length >= 1 && length <= 64)) errors.push(`section ${name}: length ${length} is not 1..64 steps`);
    const parts = {};
    for (const [k, v] of Object.entries(s?.parts && typeof s.parts === "object" ? s.parts : {})) {
      if (!names.has(k.toLowerCase())) { errors.push(`section ${name}: part for ${JSON.stringify(k)}, which is not a track`); continue; }
      const part = readPart(v, length, k, plan.sections);
      if (part.error) errors.push(`section ${name}, ${k}: ${part.error}`);
      else parts[k] = part.part;
    }
    if (!Object.keys(parts).length) errors.push(`section ${name}: no parts`);
    plan.sections.push({ name, pattern, bars: Math.max(1, Math.min(64, Number(s?.bars) || 1)), length, parts, change: str(s?.change) });
  }
  return { plan, errors };
}

/**
 * One part of a section, read: `{same: <section name>}`, or `{steps, notes,
 * detail}` with the steps and notes as the builder's own parsers read them,
 * so the builder can paste them in. `{error}` when it cannot be.
 */
function readPart(v, length, track, earlier) {
  if (typeof v === "string") {
    const m = SAME_AS.exec(v.trim());
    if (!m) return { error: `${JSON.stringify(v.slice(0, 60))} is neither a part ({"steps": ...}) nor "same as <section>"` };
    const from = earlier.find((e) => e.name.toLowerCase() === m[1].toLowerCase());
    if (!from) return { error: `"same as ${m[1]}", which is not an earlier section` };
    const key = Object.keys(from.parts).find((x) => x.toLowerCase() === track.toLowerCase());
    if (!key) return { error: `"same as ${from.name}", which has no part for ${track}` };
    return { part: { same: from.name } };
  }
  if (!v || typeof v !== "object") return { error: "not a part" };
  const steps = String(v.steps ?? "").trim();
  if (!steps) return { error: "no steps" };
  let parsed;
  try { parsed = sb.parseSteps(steps); } catch (e) { return { error: e?.message || "bad steps" }; }
  const m = parsed.steps.length;
  if (m > length || length % m !== 0) return { error: `steps is ${m} long, which does not fit the section's ${length} (write ${length}, or a length that divides it)` };
  if (!parsed.steps.some(Boolean)) return { error: "steps has no hits (leave the track out of the section instead)" };
  let notes = null;
  if (v.notes != null && v.notes !== "" && !(Array.isArray(v.notes) && !v.notes.length)) {
    const list = sb.noteList(v.notes);
    notes = (Array.isArray(list) ? list : [list]).map((x) => x == null ? null : String(x));
    for (const x of notes) {
      if (x == null) continue;
      try { sb.toMidi(x); } catch { return { error: `note ${JSON.stringify(x)} is not a pitch like A1 or C#3` }; }
    }
  }
  return { part: { steps, notes, detail: str(v.detail) } };
}

/** The part a section's track plays, following "same as" back to where it is written. */
function resolvePart(plan, section, track) {
  let s = section;
  for (let i = 0; i < MAX_SECTIONS && s; i++) {
    const key = Object.keys(s.parts).find((x) => x.toLowerCase() === track.toLowerCase());
    const p = key ? s.parts[key] : null;
    if (!p) return null;
    if (!p.same) return p;
    s = plan.sections.find((e) => e.name === p.same);
  }
  return null;
}

/** What a written part puts on each of `n` steps: hit or not, and its MIDI note (setSteps + setNotes). */
function expected(part, n) {
  const parsed = sb.parseSteps(part.steps);
  const m = parsed.steps.length;
  const hits = Array.from({ length: n }, (_, i) => !!parsed.steps[i % m]);
  const notes = Array(n).fill(undefined);
  if (part.notes) {
    const midi = part.notes.map((x) => x == null ? null : sb.toMidi(x));
    if (midi.length === n) midi.forEach((x, i) => { notes[i] = x; });
    else { let k = 0; for (let i = 0; i < n; i++) if (hits[i]) notes[i] = midi[k++ % midi.length]; }
  }
  return { hits, notes };
}

/** A part as the builder reads it: the tool call to make. `index` maps a plan track to its place in the song. */
function partLine(plan, section, track, part, index = null) {
  const pi = plan.tracks.findIndex((t) => t.name.toLowerCase() === track.toLowerCase());
  const ti = index ? index[pi] : pi;
  if (part.same) {
    const from = plan.sections.find((e) => e.name === part.same);
    return `copy_pattern track ${ti} from ${from.pattern} to ${section.pattern}`;
  }
  const notes = part.notes ? ` notes ${JSON.stringify(part.notes)}` : "";
  return `set_steps track ${ti} pattern ${section.pattern} steps "${part.steps}"${notes}${part.detail ? `. Then: ${part.detail}` : ""}`;
}

/** The plan as the composing model reads it: plain lines, in build order. */
export function planText(plan) {
  const out = [];
  out.push(`Song: ${plan.title || "untitled"}${plan.genre ? ` (${plan.genre})` : ""}, ${plan.bpm} bpm${plan.swing ? `, swing ${plan.swing}` : ""}${plan.scale ? `, scale ${plan.scale.root} ${plan.scale.mode}` : ""}${plan.groove ? `, groove ${plan.groove}` : ""}.`);
  if (plan.harmony) out.push(`Harmony: ${plan.harmony}`);
  if (plan.hook) out.push(`Hook: ${plan.hook}`);
  out.push("", "Tracks (add them in this order; track N is the Nth below, counting from 0):");
  plan.tracks.forEach((t, i) => {
    out.push(`${i}. ${t.name}: ${t.engine}${t.preset ? `, preset ${t.preset}` : ""}${t.role ? ` (${t.role})` : ""}${t.sound ? `. Sound: ${t.sound}` : ""}`);
  });
  out.push("", `Sections (chain mode, in this order):`);
  for (const s of plan.sections) {
    out.push(`- ${s.name}: pattern ${s.pattern}, ${s.length} steps, plays ${s.bars} bar${s.bars === 1 ? "" : "s"}.${s.change ? ` ${s.change}` : ""}`);
    for (const [k, v] of Object.entries(s.parts)) out.push(`    ${k}: ${partLine(plan, s, k, v)}`);
  }
  return out.join("\n");
}

/** The composing model's request, with the plan in it. */
export function plannedMessage(message, plan) {
  return `${message}

A producer has already planned this song. Build exactly this plan with the tools: the tracks with these engines, presets and sounds, every part as written in every section, the sections chained in this order for these bars. Each part is given as the tool call to make: make it with exactly those steps and notes, then anything after "Then:". A section longer than 16 steps needs the track's length set first (set_track). Do not change the instruments, the tempo, the scale, the form or the parts. Where the plan leaves a detail open (a sound's exact knob values), choose what fits it. Work through it section by section, a few tracks per reply.

<plan>
${planText(plan)}
</plan>`;
}

/**
 * The plan written into a song by code: the tempo, the scale, each track with
 * its engine and preset, every part the plan spells out (its steps and notes
 * are already the builder's own notation, so nothing has to be typed again),
 * and the chain. What is left for the composing model is what a plan only
 * describes: each sound, and each part's `detail`.
 *
 * Only for a song that starts empty or a request that replaces it: a plan
 * that builds on the open song is left to the model. A track code cannot make
 * (a sampler or a granular track, whose sample the plan does not name) is
 * left out, and `left` names it for the model to add.
 * @returns {{ song: any, made: number[], left: number[] } | null} plan track indices
 */
export function scaffoldPlan(plan, { message = "", session = null } = {}) {
  if (!plan?.tracks?.length || !plan.sections?.length) return null;
  if (!startsFresh(message, session)) return null;
  try {
    const song = sb.newSong({ bpm: plan.bpm, swing: Math.max(0, Math.min(1, plan.swing || 0)), scale: plan.scale || null });
    const made = [], left = [];
    const at = new Map();
    plan.tracks.forEach((t, pi) => {
      try {
        sb.addTrack(song, { engine: t.engine, name: t.name });
      } catch {
        left.push(pi);
        return;
      }
      const i = song.tracks.length - 1;
      at.set(pi, i);
      made.push(pi);
      if (t.preset) {
        try { sb.applyPreset(song, i, t.preset); } catch { /* the sound is the model's anyway */ }
      }
    });
    if (!made.length) return null;
    for (const s of plan.sections) {
      for (const pi of made) {
        const t = plan.tracks[pi];
        const part = resolvePart(plan, s, t.name);
        if (!part) continue;
        const i = at.get(pi);
        sb.setTrack(song, i, { length: s.length, pattern: s.pattern });
        sb.setSteps(song, i, { pattern: s.pattern, steps: part.steps, ...(part.notes ? { notes: part.notes } : {}) });
      }
    }
    if (plan.sections.length > 1) {
      const repeats = Array(Math.max(...plan.sections.map((s) => s.pattern)) + 1).fill(1);
      for (const s of plan.sections) repeats[s.pattern] = Math.max(1, Math.min(16, s.bars));
      sb.setArrangement(song, { mode: "chain", repeats });
    }
    return { song, made, left };
  } catch (e) {
    console.error("[compose] could not write the plan in code", e);
    return null;
  }
}

/** The composing model's request when code has already written the plan's parts. */
export function scaffoldedMessage(message, plan, built) {
  const index = [];
  built.made.forEach((pi, i) => { index[pi] = i; });
  built.left.forEach((pi, k) => { index[pi] = built.made.length + k; });
  const out = [];
  out.push(`Song: ${plan.title || "untitled"}${plan.genre ? ` (${plan.genre})` : ""}, ${plan.bpm} bpm${plan.scale ? `, scale ${plan.scale.root} ${plan.scale.mode}` : ""}.`);
  if (plan.harmony) out.push(`Harmony: ${plan.harmony}`);
  if (plan.hook) out.push(`Hook: ${plan.hook}`);
  out.push("", "Tracks already in the song, with their notes written. Set each one's sound:");
  for (const pi of built.made) {
    const t = plan.tracks[pi];
    out.push(`${index[pi]}. ${t.name}: ${t.engine}${t.preset ? `, preset ${t.preset} (already applied)` : ""}${t.role ? ` (${t.role})` : ""}. Sound: ${t.sound || "a patch of its own that fits its role"}`);
  }
  if (built.left.length) {
    out.push("", "Tracks NOT in the song yet (they need a sample you choose). Add them in this order, then write their parts:");
    for (const pi of built.left) {
      const t = plan.tracks[pi];
      out.push(`${index[pi]}. ${t.name}: ${t.engine}${t.role ? ` (${t.role})` : ""}${t.sound ? `. Sound: ${t.sound}` : ""}`);
      for (const s of plan.sections) {
        const key = Object.keys(s.parts).find((x) => x.toLowerCase() === t.name.toLowerCase());
        if (key) out.push(`    ${s.name}${s.length !== 16 ? ` (${s.length} steps: set_track length ${s.length} pattern ${s.pattern} first)` : ""}: ${partLine(plan, s, key, s.parts[key], index)}`);
      }
    }
  }
  const details = [];
  for (const s of plan.sections) {
    for (const pi of built.made) {
      const t = plan.tracks[pi];
      const key = Object.keys(s.parts).find((x) => x.toLowerCase() === t.name.toLowerCase());
      const p = key ? s.parts[key] : null;
      if (p && !p.same && p.detail) details.push(`- ${s.name} (pattern ${s.pattern}), track ${index[pi]} ${t.name}: ${p.detail}`);
    }
    if (s.change) details.push(`- ${s.name} (pattern ${s.pattern}): ${s.change}`);
  }
  if (details.length) out.push("", "What the written steps cannot say, to add on top of them:", ...details);
  return `${message}

A producer has planned this song, and its tracks, every part's steps and notes, the tempo, the scale and the chain of sections are ALREADY written into the song exactly as planned. Do not call new_song, do not add the tracks again, and do not rewrite steps or notes that are there. Your work is what is left: each track's sound (set_params, set_filter, set_fx, set_eq, set_comp, sends: the plan says where each one goes), and the details listed at the end (a chord on a step, a slide, a fill, a step that plays only some passes). Do a few tracks per reply, many tool calls in each.

<plan>
${out.join("\n")}
</plan>`;
}

/**
 * What the song still lacks of the plan, as a message to send the composing
 * model back with, or null: tracks and sections missing, and written parts
 * whose steps or notes are not the plan's.
 */
export function planGaps(song, plan) {
  if (!plan) return null;
  const have = new Set((song.tracks || []).map((t) => String(t.name || "").toLowerCase()));
  const missing = plan.tracks.filter((t) => !have.has(t.name.toLowerCase())).map((t) => t.name);
  const gaps = [];
  if (missing.length) gaps.push(`the plan's tracks ${missing.join(", ")} are not in the song (by name)`);
  const empty = [];
  for (const s of plan.sections) {
    const written = (song.tracks || []).some((t) => t.patterns?.[s.pattern]?.steps?.some(Boolean));
    if (!written) empty.push(`${s.name} (pattern ${s.pattern})`);
  }
  if (empty.length) gaps.push(`nothing is written in ${empty.join(", ")}`);
  const off = [];
  for (const s of plan.sections) {
    for (const t of plan.tracks) {
      const part = resolvePart(plan, s, t.name);
      if (!part) continue;
      const tr = (song.tracks || []).find((x) => String(x.name || "").toLowerCase() === t.name.toLowerCase());
      const pat = tr?.patterns?.[s.pattern];
      if (!pat?.steps?.some(Boolean)) continue;
      const n = pat.steps.length;
      const want = expected(part, s.length);
      const wrong = [];
      // A pattern set_step wrote out longer is the part with later rounds
      // varied: each planned step has to be there in one round of it.
      const rounds = n / s.length;
      const some = (i, is) => Array.from({ length: rounds }, (_, r) => i + r * s.length).some(is);
      if (!Number.isInteger(rounds)) wrong.push(`${n} steps, not ${s.length}`);
      else if (want.hits.some((h, i) => !some(i, (j) => h === !!pat.steps[j]))) wrong.push("the steps");
      else if (want.notes.some((x, i) => x !== undefined && x != null && !some(i, (j) => pat.notes?.[j] === x))) wrong.push("the notes");
      if (wrong.length) off.push(`${t.name} in ${s.name} (${wrong.join(", ")})`);
    }
  }
  if (off.length) gaps.push(`these parts differ from the plan: ${off.slice(0, 8).join("; ")}${off.length > 8 ? `; and ${off.length - 8} more` : ""}`);
  if (plan.sections.length > 1 && song.patternMode === "repeat") gaps.push("the song is not in chain mode");
  if (!gaps.length) return null;
  return `The song does not follow the plan yet: ${gaps.join("; ")}. Build the rest of the plan now, then reply.`;
}

/**
 * Ask for a plan: one request, checked, sent back once with its errors.
 * @returns {Promise<{ plan: any, usage: { in: number, out: number, cacheRead: number, cacheWrite: number } } | null>}
 */
export async function makePlan({ anthropic, model, message, session, guide, variety = "", effort = PLANNER_EFFORT, usage = null }) {
  const spent = usage || { in: 0, out: 0, cacheRead: 0, cacheWrite: 0 };
  const add = (u) => {
    if (!u) return;
    spent.in += u.input_tokens || 0; spent.out += u.output_tokens || 0;
    spent.cacheRead += u.cache_read_input_tokens || 0; spent.cacheWrite += u.cache_creation_input_tokens || 0;
    if (u.cost_usd) spent.usd = (spent.usd || 0) + u.cost_usd;
  };
  const system = plannerSystem(guide);
  const messages = [{ role: "user", content: planBrief(message, session, variety) }];
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await anthropic.messages
        .stream({ model, max_tokens: 32000, output_config: { effort }, system, messages })
        .finalMessage();
      add(res.usage);
      if (res.stop_reason === "refusal") return null;
      const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
      const { plan, errors } = checkPlan(extractPlan(text));
      if (!errors.length) return { plan, usage: spent };
      console.log(`[compose] plan attempt ${attempt} had ${errors.length} problems`);
      if (attempt === 1) return null;
      messages.push({ role: "assistant", content: text || "{}" });
      messages.push({ role: "user", content: `That plan does not check out against the studio:\n- ${errors.join("\n- ")}\nReply with the whole plan again, corrected, as one JSON object and nothing else.` });
    }
  } catch (e) {
    console.error("[compose] planner failed", e);
  }
  return null;
}
