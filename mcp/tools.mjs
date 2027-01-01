// The seqbaby tool table: name, description, zod input schema and a handler
// per tool, shared by anything that wants an agent to write a song through
// songBuilder.js. mcp/server.mjs wires these onto an McpServer for stdio
// clients; composeTurn.mjs beside it wires the same table onto the Anthropic
// Messages API for the studio's own chat panel. One table, so a tool's
// description or validation doesn't drift between the two.
//
// A handler takes (ctx, args) where ctx = { song, songName } is a plain
// mutable object the caller owns -- tools that replace the whole song
// (new_song, load_song) reassign ctx.song rather than returning a new one,
// since a return value can't rebind the caller's variable.

import { z } from "zod";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as sb from "../public/js/songBuilder.js";
import * as strudel from "../public/js/strudel.js";
import { ANALOG_FILTER_INFO, ANALOG_FILTER_TYPES, FILTER_TYPES } from "../public/js/soundDefaults.js";
import { genreById, searchGenres } from "../app/songs/genres.js";
import { GROOVES, GROOVE_NAMES, grooveSong, normalizeGroove, wantSwing } from "./groove.mjs";
import { SOUND_MAX_SECONDS, SoundError, bytesToBase64, fetchSound, searchSounds, soundSource } from "../lib/freesound.js";

/** Freesound in a turn: how many searches and how many sounds one may take.
 *  A sound is carried in the session as base64, and a search spends the
 *  site's daily quota, so both are counted on the ctx. */
export const SOUND_SEARCHES_PER_TURN = 8;
export const SOUNDS_PER_TURN = 6;
/** A tool flagged `needs: "sounds"` is only offered where there is a key. */
const soundsKey = (ctx) => {
  if (!ctx.soundsKey) throw new sb.SongError("sound search is not set up here: use the bundled samples (describe_engine sampler lists them)");
  return ctx.soundsKey;
};
const asSongError = (e) => { throw e instanceof SoundError ? new sb.SongError(e.message) : e; };

/** The compose skill's path within the repo, for whoever can locate the repo. */
export const GUIDE_RELATIVE = path.join(".claude", "skills", "compose", "SKILL.md");

/**
 * Where this file sits, when that question has an answer.
 *
 * `import.meta.url` is only meaningful while this module is loaded AS A FILE:
 * `node mcp/server.mjs`, `node --test`. Put through a bundler it is rewritten
 * to whatever the build machine's path was (webpack) or dropped entirely
 * (esbuild gives `{}`), so it is resolved lazily and never trusted -- computing
 * it at import time meant a bundler that dropped it took the whole importing
 * module down with it before any caller could fall back. composeTurn.mjs is
 * the caller that has to survive exactly that.
 */
function repoRoot() {
  const here = import.meta.url;
  if (typeof here !== "string" || !here.startsWith("file:")) return null;
  return path.resolve(path.dirname(fileURLToPath(here)), "..");
}

/** The compose skill, front matter stripped -- what an agent needs to know
 *  before writing a song: which engine for which role, the order of work.
 *  Throws where the module's own path is unknowable; see repoRoot(). */
export function guideText() {
  const root = repoRoot();
  if (!root) throw new Error("compose guide: this module has no file path in this environment");
  const raw = fs.readFileSync(path.join(root, GUIDE_RELATIVE), "utf8");
  return raw.replace(/^---[\s\S]*?---\s*/, "");
}

/** A genre as a song tag: the picker's own name for it when it is one of the
 *  listed genres (by id, name or alias), else the words as given. */
export function genreTag(raw) {
  const said = String(raw || "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!said) return null;
  const hit = genreById(said.replace(/ /g, "-")) || searchGenres(said)
    .find((g) => g.name.toLowerCase() === said || (g.tags || []).some((a) => String(a).toLowerCase() === said));
  return (hit ? hit.name : said).toLowerCase().slice(0, 32);
}

/** What the exported JSON is and the conventions the tools use. No
 *  SEQBABY_URL-specific lines here -- those are added where the caller knows
 *  which studio it's talking to (server.mjs's resource, the compose route's
 *  system prompt). */
export const FORMAT_NOTES = `# The session format

A seqbaby song is one JSON object: the serialized session that \`serializeSet\`
writes and \`applySet\` reads (public/js/session.js). The tools write a SPARSE
song: only what was set. The studio fills every absent field with the same
default the panels start from, so a track with only an engine and a step
string is a complete track.

## Conventions

- **Tracks** are addressed by index into the track list, in the order added.
  **Patterns** are 0..31 per track; a track plays pattern 0 unless the
  arrangement says otherwise. In repeat and chain mode all tracks share the
  pattern number (pattern 3 is pattern 3 on every track); in arrange mode each
  track plays its own timeline of blocks (\`set_blocks\`).
- **Step strings**: \`x\` hit, \`X\` accent (velocity 1), \`o\` soft (0.5), a digit
  1..9 a hit at that velocity in tenths, \`.\` or \`-\` rest, \`_\` extends the hit
  before it by one step. Spaces and \`|\` are ignored, so \`x... x... | x... x...\`
  is fine. A string shorter than the pattern tiles when it divides it: \`x...\`
  over 16 steps is four on the floor.
- **Notes**: MIDI numbers or names (\`C2\`, \`F#3\`, \`Bb1\`). C4 is 60, C2 is 36.
  Given fewer notes than hits they cycle over the hits in order. A step with no
  note plays the engine's default (C2 on a drum kit, the engine's own note
  otherwise).
- **Units** are the slider's own: 0..1 for the four sliders, the filter, every
  fx control unless noted; the eq in dB (-18..18); the compressor in dB /
  ratio / seconds; engine panel controls in the range \`describe_engine\` prints.
- **Steps are sixteenths.** A 16-step pattern is one bar of 4/4; \`set_meter\`
  changes what a bar is (7/8 is 14 steps).
- **One owner per parameter**: a control takes an LFO OR an automation lane,
  not both. They write the same value from different schedules.
- **A track has one rhythm source**: the written steps, the euclid ring, or
  the chance generator. Switching one generator on switches the other off.
- **Cross-track references** (\`out\`, \`comp.source\`) are track indices.
`;

export const trackArg = z.number().int().min(0).describe("track index (0-based, in the order tracks were added)");
export const patternArg = z.number().int().min(0).max(31).optional().describe("pattern 0..31 (default 0)");

// ---- settings taken key by key ------------------------------------------------
// A call that sets eight knobs used to fail whole on the one that was out of
// range or misnamed, and the model then sent all eight again: on the small
// model that was several failed calls a turn. So when a settings call is
// refused, each key is tried by itself: a number past its range is set to the
// nearest end, a key that cannot be set is left out, and the result says
// which, with the builder's own reason. Only a call where nothing could be
// set is still an error.
const RANGE_RE = /(\S+) must be between (-?[\d.]+) and (-?[\d.]+), got (-?[\d.eE+-]+)/;

/** Apply `settings` through `apply(partial)`, salvaging what can be set. */
export function lenient(settings, apply) {
  let first;
  try { return apply(settings); } catch (e) {
    if (e?.name !== "SongError") throw e;
    first = e;
  }
  const keys = Object.keys(settings || {}).filter((k) => settings[k] !== undefined);
  let last = null, set = 0;
  const adjusted = [], skipped = [];
  for (const k of keys) {
    try { last = apply({ [k]: settings[k] }); set++; continue; } catch (e) {
      if (e?.name !== "SongError") throw e;
      const m = RANGE_RE.exec(e.message);
      // (a range refusal about this key, not about the track index)
      if (m && (m[1] === k || m[1].endsWith(`.${k}`))) {
        const lo = Number(m[2]), hi = Number(m[3]), got = Number(m[4]);
        const to = got < lo ? lo : hi;
        try {
          last = apply({ [k]: to }); set++;
          adjusted.push(`${k}: ${got} is outside ${lo}..${hi}, set to ${to}`);
          continue;
        } catch { /* fall through to skipped */ }
      }
      skipped.push(`${k}: ${e.message}`);
    }
  }
  if (!set) throw first;
  const out = last && typeof last === "object" && !Array.isArray(last) ? { ...last } : { result: last };
  if (adjusted.length) out.adjusted = adjusted;
  if (skipped.length) out.skipped = skipped;
  if (skipped.length) out.note = "the rest of the call was applied; send only the skipped keys again, corrected";
  return out;
}

export const TOOLS = [
  // ---- the song --------------------------------------------------------------
  {
    name: "new_song", title: "New song",
    description: "Start a new, empty song. Replaces the current one. Scale is optional: { root: \"C\", mode: \"minor\" }.",
    inputSchema: { name: z.string().optional(), bpm: z.number().min(20).max(300).optional(), swing: z.number().min(0).max(1).optional(),
      scale: z.object({ root: z.union([z.string(), z.number()]), mode: z.string() }).nullable().optional() },
    handler: (ctx, { name, bpm, swing, scale }) => { ctx.song = sb.newSong({ bpm, swing, scale: scale || null }); ctx.songName = name || ctx.songName || null; return { name: ctx.songName || "untitled", ...sb.summarize(ctx.song) }; },
  },
  {
    name: "get_song", title: "Get song",
    description: "The current song, summarised: tempo, scale, every track with its patterns as step strings, its sound and its modulation. Pass a track index for one track in more detail.",
    inputSchema: { track: z.number().int().min(0).optional() },
    handler: (ctx, { track }) => track == null ? { name: ctx.songName || "untitled", ...sb.summarize(ctx.song) } : sb.summarizeTrack(ctx.song, track),
  },
  {
    name: "name_song", title: "Name song",
    description: "Give the song its name: two or three lowercase words that say what it sounds like (\"cold squelch\", \"basement choir\"), not the genre alone. Offered in the save box when the song has not been saved yet.",
    inputSchema: { name: z.string().min(1).max(60), genre: z.string().max(40).optional().describe("the song's genre, in a word or two (\"dub techno\", \"lo-fi hip hop\"): it becomes the song's tag") },
    handler: (ctx, { name, genre }) => {
      ctx.songName = name.trim().replace(/\s+/g, " ").slice(0, 60);
      if (genre) ctx.songGenre = genreTag(genre);
      return { name: ctx.songName, ...(ctx.songGenre ? { genre: ctx.songGenre } : {}) };
    },
  },
  {
    name: "set_tempo", title: "Set tempo", description: "Tempo in bpm (20..300) and swing (0..1).",
    inputSchema: { bpm: z.number().optional(), swing: z.number().optional() },
    handler: (ctx, a) => sb.setTempo(ctx.song, a),
  },
  {
    name: "set_groove", title: "Set groove",
    description: "The song's feel: ONE timing and accent map every part shares, so the tracks sound like one band and not five loops. The kick stays on the grid; hats, the backbeat, the bass and the parts above each lean by as much as their role takes, all the same way. It fills in only what you left plain: timing on a pattern with nothing off the grid, accents on a pattern written at one velocity, so an offset or an accent you spelled is kept. A swung feel sets the song's swing when it has none. Feels: " + GROOVE_NAMES.map((n) => `${n} (${GROOVES[n].tip})`).join("; ") + ". `amount` 0..1, 0.6 by default.",
    inputSchema: { feel: z.enum(GROOVE_NAMES), amount: z.number().min(0).max(1).optional() },
    handler: (ctx, { feel, amount }) => {
      const groove = normalizeGroove({ feel, amount });
      ctx.groove = groove;
      // A compose turn puts it on what the turn wrote, when it ends (the
      // polish pass); anywhere else there is no such pass, so it lands now.
      if (ctx.deferGroove) return { ...groove, swing: wantSwing(ctx.song, groove), applied: "to everything you write this turn, when you finish" };
      return grooveSong(ctx.song, groove);
    },
  },
  {
    name: "set_scale", title: "Set scale",
    description: "The session scale: notes on every track snap to it (the chance generator excepted). Pass null to switch it off. Modes: " + sb.SCALE_NAMES.join(", "),
    inputSchema: { scale: z.object({ root: z.union([z.string(), z.number()]).describe("C, Eb, F# or 0..11"), mode: z.string() }).nullable() },
    handler: (ctx, { scale }) => sb.setScale(ctx.song, scale),
  },
  {
    name: "set_arrangement", title: "Set arrangement",
    description: "How the patterns play: mode \"repeat\" loops one pattern, \"chain\" plays them in order with `repeats` bars each (array from pattern 0, 1..16 bars) and loops back to the first, \"arrange\" plays each track's own timeline of blocks (set_blocks). Chain skips any pattern with no steps on any track, so a section is a pattern number holding at least one step. `repeats` counts BARS of the pattern's meter, not plays: a 32-step pattern needs 2 or the chain moves on halfway. A section longer than 16 bars takes two consecutive patterns. `active` is the pattern the studio opens on (and the one repeat mode loops). get_song's arrangement.sections lists what will play.",
    inputSchema: { mode: z.enum(["repeat", "chain", "arrange"]).optional(), repeats: z.array(z.number().int().min(1).max(16)).optional(), switchMode: z.enum(["immediate", "finish"]).optional(), active: z.number().int().min(0).max(31).optional() },
    handler: (ctx, a) => sb.setArrangement(ctx.song, a),
  },
  {
    name: "set_blocks", title: "Set a track's blocks",
    description: "A track's arrangement, played in arrange mode (set_arrangement mode \"arrange\"): blocks of { slot, start, bars }, which pattern plays from which bar (0-based, in bars of pattern 0's meter) for how long. Blocks are per TRACK, so the drums can hold pattern 0 for 16 bars while the bass moves through 0, 1, 2 and rests for 4: a gap is silence. Overlaps resolve later-wins; the result is sorted. Replaces the track's whole arrangement; [] clears it. The arrangement is as long as the last block on any track and loops. get_song shows every track's blocks in arrange mode.",
    inputSchema: { track: trackArg, blocks: z.array(z.object({ slot: z.number().int().min(0).max(31), start: z.number().int().min(0), bars: z.number().int().min(1) })) },
    handler: (ctx, { track, blocks }) => sb.setBlocks(ctx.song, track, blocks),
  },
  {
    name: "set_meter", title: "Set meter", description: "A pattern's time signature, e.g. \"7/8\". Steps are sixteenths, so 7/8 is a 14-step bar.",
    inputSchema: { pattern: z.number().int().min(0).max(31), meter: z.string() },
    handler: (ctx, { pattern, meter }) => sb.setMeter(ctx.song, pattern, meter),
  },

  // ---- engines -----------------------------------------------------------------
  {
    name: "list_engines", title: "List engines",
    description: "Every sound engine: key, label, group, what it sounds like (`sound`) and how recorded it sounds (`kind`: recorded, modelled, analog, digital, raw, drum, utility; a raw one needs the filter, an envelope and the rack or it sounds like a video game), and the real instrument it is modelled on (`basedOn`), if any. Use describe_engine for what a given one's sliders and panel do. The compose guide says which to reach for.",
    inputSchema: { group: z.string().optional().describe("filter by group: plaits, drum / synth, Emulators, texture, wavetable, sampler, midi, bus") },
    handler: (ctx, { group }) => sb.describeEngines().filter(e => !group || e.group.toLowerCase() === group.toLowerCase()).map(e => ({ key: e.key, label: e.label, group: e.group, kind: e.character?.kind, sound: e.character?.sound, basedOn: e.character?.basedOn, sliders: Object.fromEntries(Object.entries(e.sliders).map(([k, v]) => [k, v.label])), presets: e.presets.map(p => p.name) })),
  },
  {
    name: "describe_engine", title: "Describe engine",
    description: "One engine in full: its character (what it sounds like, what it is for, the settings that make it sound played, and what makes it sound cheap), what each of its four sliders does, its panel controls with ranges and defaults, its presets, and which LFO / automation targets it takes. For the sampler, every bundled sample (`samples`); for granular, every texture.",
    inputSchema: { engine: z.string().describe("engine key or name, e.g. dm:silverbox, silverbox, plaits:fm") },
    handler: (ctx, { engine }) => sb.describeEngine(sb.resolveEngine(engine).key),
  },

  // ---- tracks --------------------------------------------------------------------
  {
    name: "add_track", title: "Add track",
    description: "Add a track. `engine` is a key or a name (808 kick, siege, squall, silverbox, subby, drone, vox, lancet, halo, ladder, oracle, aurora, hellsine, cartridge, gloss, creature, manifold, foundry, leviathan, breath, trellis, plaits:fm, acoustic guitar, nylon guitar, inst:guitar-electric, inst:bass-electric, fx bus ...). A sampler needs `sample` (a bundled sample id or label, e.g. \"salamander/snare\" or \"virtuosity ride\"; describe_engine sampler lists them); a granular track needs `texture`. Returns the new track's index.",
    inputSchema: { engine: z.string(), name: z.string().optional(), length: z.number().int().min(1).max(64).optional().describe("steps per pattern (default 16)"),
      sample: z.string().optional(), texture: z.string().optional(), drumKit: z.boolean().optional().describe("blank steps play C2 and the sampler pitches from C2; guessed from the engine and name when omitted") },
    handler: (ctx, a) => sb.addTrack(ctx.song, a),
  },
  {
    name: "search_sounds", title: "Search sounds", needs: "sounds",
    description: `Search freesound.org for a recorded sound to put on a sampler or granular track: a particular drum hit, a clap in a room, a vinyl crackle, rain, a spoken word, a metal clang. CC0 sounds only. You cannot hear them, so choose by name, tags and length, and search for the plain thing ("808 kick", "rimshot dry", "rain on window") rather than a mood. Reach for it when the bundled samples and the synth engines do not have the sound; a kit is still best built from the bundled ones. At most ${SOUND_SEARCHES_PER_TURN} searches a turn.`,
    inputSchema: { query: z.string().min(2).max(100), maxSeconds: z.number().min(0.2).max(SOUND_MAX_SECONDS.granular).optional().describe(`longest sound wanted, in seconds (default 4; a one-shot is under 2, a loop or a texture longer; up to ${SOUND_MAX_SECONDS.granular})`) },
    handler: async (ctx, { query, maxSeconds }) => {
      const key = soundsKey(ctx);
      ctx.soundSearches = (ctx.soundSearches || 0) + 1;
      if (ctx.soundSearches > SOUND_SEARCHES_PER_TURN) throw new sb.SongError(`that is ${SOUND_SEARCHES_PER_TURN} searches this turn already: pick from what you have, or use a bundled sample`);
      const out = await searchSounds({ key, query, maxSeconds: maxSeconds ?? 4, limit: 10, fetch: ctx.fetch }).catch(asSongError);
      if (!out.sounds.length) return `nothing CC0 under ${maxSeconds ?? 4}s matches ${JSON.stringify(query)}: try plainer words or a longer maxSeconds`;
      return out.sounds.map((s) => ({ id: s.id, name: s.name, seconds: s.seconds, tags: s.tags.join(" ") }));
    },
  },
  {
    name: "add_sound_track", title: "Add sound track", needs: "sounds",
    description: `Add a track that plays a freesound.org sound found with search_sounds, by its id. \`engine\` is "sampler" (the default: the sound played per step, pitched by the note, C4 its own pitch, or C2 on a drum kit) or "granular" (the sound as a texture to spray grains from; up to ${SOUND_MAX_SECONDS.granular}s). A sampler sound may be up to ${SOUND_MAX_SECONDS.sampler}s. Returns the new track's index, as add_track does. At most ${SOUNDS_PER_TURN} a turn.`,
    inputSchema: { sound: z.number().int().positive().describe("the sound's freesound id, from search_sounds"), name: z.string().optional(), engine: z.enum(["sampler", "granular"]).optional(),
      length: z.number().int().min(1).max(64).optional().describe("steps per pattern (default 16)"), drumKit: z.boolean().optional().describe("blank steps play C2 and the sample's own pitch is C2; guessed from the names when omitted") },
    handler: async (ctx, { sound, name, engine, length, drumKit }) => {
      const key = soundsKey(ctx);
      if ((ctx.soundsTaken || 0) >= SOUNDS_PER_TURN) throw new sb.SongError(`that is ${SOUNDS_PER_TURN} sounds this turn already: use the bundled samples or a synth engine for the rest`);
      const kind = engine === "granular" ? "granular" : "sampler";
      const s = await fetchSound({ key, id: sound, maxSeconds: SOUND_MAX_SECONDS[kind], fetch: ctx.fetch }).catch(asSongError);
      const made = sb.addTrack(ctx.song, {
        engine: kind === "granular" ? "dm:granular" : "sampler", name: name || s.name.replace(/\.[a-z0-9]{2,4}$/i, "").slice(0, 40), length, drumKit,
        upload: { name: s.name, audio: bytesToBase64(s.bytes), mime: s.mime, source: soundSource(s) },
      });
      ctx.soundsTaken = (ctx.soundsTaken || 0) + 1;
      return { ...made, sound: s.name, seconds: s.seconds };
    },
  },
  {
    name: "remove_track", title: "Remove track", description: "Remove a track; later indices move down, sends to it go back to master.",
    inputSchema: { track: trackArg },
    handler: (ctx, { track }) => { sb.removeTrack(ctx.song, track); return sb.summarize(ctx.song); },
  },
  {
    name: "set_track", title: "Set track",
    description: "Track settings: name, length (resizes every pattern; with `pattern`, only that one, since patterns have lengths of their own), mute, solo, glide (0..0.5 s), speed (tempo multiple: 0.5 half time, 2 double), density, drumKit, out (\"master\" or the index of an fx bus track), samplePlay (a sampler: \"trigger\" plays the whole sample whatever the step's length, \"gate\" stops it when the step ends; left alone a drum kit rings on and anything else stops with its note), samplePitch (a sampler: \"lock\" ignores the step's note, \"speed\" resamples the sample so higher is shorter, \"shift\" changes the pitch and keeps the length: use it to play a melody on a sound without its length changing).",
    inputSchema: { track: trackArg, name: z.string().optional(), length: z.number().int().optional(), pattern: z.number().int().min(0).max(31).optional().describe("with length: resize only this pattern (0..31)"), mute: z.boolean().optional(), solo: z.boolean().optional(),
      glide: z.number().optional(), speed: z.number().optional(), density: z.number().optional(), drumKit: z.boolean().optional(), samplePlay: z.enum(["trigger", "gate"]).optional(), samplePitch: z.enum(["lock", "speed", "shift"]).optional(),
      out: z.union([z.literal("master"), z.number().int()]).optional() },
    handler: (ctx, { track, ...opts }) => sb.setTrack(ctx.song, track, opts),
  },
  {
    name: "set_send", title: "Set send",
    description: "A send: `amount` (0..1) of a track copied into an fx bus, beside wherever its output goes. The way to share ONE reverb or delay bus between several tracks at different amounts with their dry signal untouched (set_track's `out` moves the whole track into the bus instead). Put the bus's reverb or delay fully wet. The level is squared: 1 is unity, 0.5 is 12dB down. 0 removes the send.",
    inputSchema: { track: trackArg, bus: z.number().int().min(0).describe("the fx bus track's index"), amount: z.number().min(0).max(1) },
    handler: (ctx, { track, bus, amount }) => sb.setSend(ctx.song, track, bus, amount),
  },
  {
    name: "set_master", title: "Set master",
    description: "The master chain, on the whole mix before the limiter: low / mid / high in dB (-12..12: a shelf at 120Hz, a wide bell at 1kHz, a shelf at 6kHz), glue 0..1 (bus compression: 0.3 to 0.5 pulls a mix together) and drive 0..1 (saturation: density and harmonics). Everything at 0 is the bare sum of the tracks. Gentle settings: this is on every track at once.",
    inputSchema: { low: z.number().min(-12).max(12).optional(), mid: z.number().min(-12).max(12).optional(), high: z.number().min(-12).max(12).optional(), glue: z.number().min(0).max(1).optional(), drive: z.number().min(0).max(1).optional() },
    handler: (ctx, a) => sb.setMaster(ctx.song, a),
  },
  {
    name: "set_mute_scene", title: "Set mute scene",
    description: "One of the studio's four mute scenes (scene 0..3): the list of track indices muted when its button is tapped, for a drop or a breakdown played by hand; a second tap puts back the mutes from before. null empties the scene. It does not mute anything now (set_track's mute does).",
    inputSchema: { scene: z.number().int().min(0).max(3), tracks: z.array(z.number().int().min(0)).nullable() },
    handler: (ctx, { scene, tracks }) => sb.setMuteScene(ctx.song, scene, tracks),
  },

  // ---- steps ------------------------------------------------------------------------
  {
    name: "set_steps", title: "Set steps",
    description: "Write a pattern's rhythm from a step string: x hit, X accent, o soft, 1-9 velocity, . rest, _ tie; spaces and | ignored; a shorter string tiles. Optional `notes` go to the hits in order (cycling), `velocity` scales every hit. Replaces the pattern's steps.",
    inputSchema: { track: trackArg, pattern: patternArg, steps: z.string(), notes: z.union([z.array(z.union([z.string(), z.number(), z.null()])), z.string(), z.number()]).optional(), velocity: z.number().min(0).max(1).optional() },
    handler: (ctx, { track, ...a }) => sb.setSteps(ctx.song, track, a),
  },
  {
    name: "set_notes", title: "Set notes",
    description: "Pitches for a pattern: MIDI numbers or names (C2, F#3). One per step writes per step; fewer cycle over the hits in order; a single value goes to every hit. null keeps the engine's default note.",
    inputSchema: { track: trackArg, pattern: patternArg, notes: z.union([z.array(z.union([z.string(), z.number(), z.null()])), z.string(), z.number()]) },
    handler: (ctx, { track, ...a }) => sb.setNotes(ctx.song, track, a),
  },
  {
    name: "set_step", title: "Set step",
    description: "One step in detail (counted from 0; a step past the pattern's end, up to 63, writes the pattern out longer by repeating it and then changes that step, so step 60 of a 32-step pattern is a change on every other round; refused where the section ends before it): on, note, velocity 0..1, length in steps, chord (" + sb.CHORD_NAMES.join(" ") + "), complexity (inversion 0..4), ratchet (1..8 retriggers), prob (0..1: how often the step plays; under 1 it sits some passes out, differently each pass), cond (a trig condition: \"fill\" only while the studio's fill button is held, \"!fill\" only while it is not, \"first\" / \"!first\" the first pass or every other, or \"a:b\" the a-th of every b passes of the pattern, e.g. \"1:2\", \"4:4\" for a turnaround; \"\" clears it), offset (-0.5..0.5 of a step), arp + arpRate (beats per note) + arpRange (octaves) + arpDir, strum (ms between a chord's notes, -80..80: positive low to high, negative high to low), extraNotes (more pitches stacked on the step), word (vox tracks: the syllable this note sings, e.g. \"la\", \"night\", \"mmm\", in place of the lyric's next one; \"\" clears it).",
    inputSchema: { track: trackArg, pattern: patternArg, step: z.number().int().min(0), on: z.boolean().optional(), note: z.union([z.string(), z.number(), z.null()]).optional(),
      velocity: z.number().optional(), length: z.number().int().optional(), chord: z.string().optional(), complexity: z.number().int().optional(), ratchet: z.number().int().optional(),
      prob: z.number().min(0).max(1).optional(), cond: z.string().optional(),
      offset: z.number().optional(), arp: z.boolean().optional(), arpRate: z.number().optional(), arpRange: z.number().int().optional(), arpDir: z.enum(["up", "down", "updown", "random"]).optional(),
      strum: z.number().optional(), extraNotes: z.union([z.array(z.union([z.string(), z.number()])), z.string()]).nullable().optional(),
      word: z.string().optional() },
    handler: (ctx, { track, ...a }) => sb.setStep(ctx.song, track, a),
  },
  {
    name: "clear_pattern", title: "Clear pattern", description: "Empty a pattern on a track.",
    inputSchema: { track: trackArg, pattern: patternArg },
    handler: (ctx, { track, pattern }) => { sb.clearPattern(ctx.song, track, pattern ?? 0); return "cleared"; },
  },
  {
    name: "copy_pattern", title: "Copy pattern", description: "Copy one of a track's patterns onto another (steps, notes, lanes, everything), to vary from.",
    inputSchema: { track: trackArg, from: z.number().int().min(0).max(31), to: z.number().int().min(0).max(31) },
    handler: (ctx, { track, from, to }) => { sb.copyPattern(ctx.song, track, { from, to }); return sb.describePattern(ctx.song.tracks[track], to); },
  },

  {
    name: "copy_section", title: "Copy section",
    description: "Copy pattern `from` onto pattern `to` on every track at once (or only `tracks`): a whole section, to vary from. The way a song is built from its loop: write pattern 0, copy_section it to 1, 2, 3, then thin, fill or rewrite each copy (clear_pattern drops a part from one section).",
    inputSchema: { from: z.number().int().min(0).max(31), to: z.number().int().min(0).max(31), tracks: z.array(z.number().int().min(0)).optional().describe("only these track indices (default every track)") },
    handler: (ctx, { from, to, tracks }) => sb.copySection(ctx.song, { from, to, tracks }),
  },

  // ---- sound ----------------------------------------------------------------------
  {
    name: "set_params", title: "Set params",
    description: "Sound parameters: vol, the four sliders harm / timb / morph / decay (what they do depends on the engine: describe_engine says), the osc mix osc1..osc4, the mod row ultra / fm / metal / noise, and any engine panel control by its key (gtpick, bsgrind, subdrop, d3lvl, vcut2, gspeed, sbaccent ...). Each is checked against its own range.",
    inputSchema: { track: trackArg, params: z.record(z.string(), z.union([z.number(), z.string()])) },
    handler: (ctx, { track, params }) => lenient(params, (p) => sb.setParams(ctx.song, track, p)),
  },
  {
    name: "apply_preset", title: "Apply preset",
    description: "Load a preset onto a track: a hexop voice (e.piano, bass, bell, brass, marimba, organ, pad), a guitar tone (surf twang, brit stack, fuzz lead ...), a bass tone (motown, dub, slap funk ...) a subby patch (808, reese, acid, drill slide ...), a drone patch (dark grone, cathedral, reverse tide, glacier ...), a vox voice (choir aah, soul lead, doo wop, hallelujah ...), a squall drum (round kick, crack snare, shut hat, rubber bass ...), a siege kick (808, 909, techno, rumble, gabber, bassline ...) a lancet strike (tight analog, slap crack, fm clap, boom bap, roll the dice ...) a halo cymbal (808 closed, pedal hat, ride, crash, china, gong, shaker ...), a breath instrument (alto sax, tenor sax, trumpet, muted trumpet, trombone, tuba, french horn, flute, clarinet, brass section, horn stabs ...), a trellis patch (slow bloom, front porch, climbing vine, corner stabs ...), a ladder patch (grand bass, funk lead, sync lead, pulse strings ...) an oracle patch (poly brass, strings, warm pad, pulse keys ...), an aurora pad (first light, silk strings, horizon swell, reverse bloom, breathing room ...), a hellsine patch (sine bass, power chug, octave snarl, glitch grind ...), a cartridge patch (hero lead, chord racer, pixel bass, chip kick ...), a gloss patch (sugar rush, glitter lead, latex pop, blown 808 ...), a creature patch (first rain, fireflies, into focus, night meadow ...), a manifold patch (slow prism, wire choir, tin rain, torn edge ...), a leviathan patch (deep wobble, jaw, tar pit, wide open ...), a foundry patch (cold swarm, pulse bass, robot vowel, tin gamelan ...), a silverbox patch (acid line, squelch, rubber bass ...), a contagion patch (trance saws, supersaw pluck, reese, night pad ...), a snarl patch (growl bass, ultra lead, metal fold ...), a drift patch (slow chorus, string machine, house stab ...) or a tines patch (suitcase, bright stage, wurly bite, dream wash ...). The sampled instruments (inst:) have none. Complete: every panel control plus the four sliders. describe_engine lists them.",
    inputSchema: { track: trackArg, preset: z.string() },
    handler: (ctx, { track, preset }) => sb.applyPreset(ctx.song, track, preset),
  },
  {
    name: "set_filter", title: "Set filter",
    description: "The track's filter and its envelope: type is lowpass (default), highpass, bandpass, notch, or one of eight analog-modeled characters — "
      + ANALOG_FILTER_TYPES.map(k => `${k} (${ANALOG_FILTER_INFO[k].description})`).join("; ")
      + ". Same two knobs (cutoff, reson) whichever type. The rest 0..1: cutoff, reson, env (how far the envelope opens the filter per note), attack, decay, sustain, release.",
    inputSchema: { track: trackArg, type: z.enum(FILTER_TYPES).optional(), cutoff: z.number().optional(), reson: z.number().optional(), env: z.number().optional(), attack: z.number().optional(), decay: z.number().optional(), sustain: z.number().optional(), release: z.number().optional() },
    handler: (ctx, { track, ...f }) => lenient(f, (x) => sb.setFilter(ctx.song, track, x)),
  },
  {
    name: "set_eq", title: "Set eq", description: "Five bands in dB, -18..18: low (shelf 250 Hz), lomid (peak 600 Hz), mid (peak 1.2 kHz), himid (peak 3 kHz), high (shelf 5 kHz). Each band's frequency can move: lowFreq ... highFreq (20..20000 Hz); the three bells take a width: lomidQ, midQ, himidQ (0.1..18).",
    inputSchema: { track: trackArg, low: z.number().optional(), lomid: z.number().optional(), mid: z.number().optional(), himid: z.number().optional(), high: z.number().optional(),
      lowFreq: z.number().optional(), lomidFreq: z.number().optional(), midFreq: z.number().optional(), himidFreq: z.number().optional(), highFreq: z.number().optional(),
      lomidQ: z.number().optional(), midQ: z.number().optional(), himidQ: z.number().optional() },
    handler: (ctx, { track, ...e }) => lenient(e, (x) => sb.setEq(ctx.song, track, x)),
  },
  {
    name: "set_comp", title: "Set compressor",
    description: "The track compressor: threshold dB (-60..0), ratio (1..20), attack s (0..1), release s (0.02..2), knee dB (0..30), enabled, and source: \"self\" or the index of a track to sidechain from (the classic: bass ducked by the kick).",
    inputSchema: { track: trackArg, enabled: z.boolean().optional(), source: z.union([z.literal("self"), z.number().int()]).optional(), threshold: z.number().optional(), ratio: z.number().optional(), attack: z.number().optional(), release: z.number().optional(), knee: z.number().optional() },
    handler: (ctx, { track, ...c }) => lenient(c, (x) => sb.setComp(ctx.song, track, x)),
  },
  {
    name: "set_fx", title: "Set fx",
    description: "One stage of the track's fx rack. Stages, in default chain order: gain, vinyl, cassette, fuzz, distortion, overdrive, ringmod, shaper, crush, autowah, chorus, phaser, flanger, pitchshift, harmonizer, talkbox, vocoder, repeat, tapestop, fuzzgun, resonator, rotary, prism, nam, ott, granulator, pan, delay, tapeecho, shimmer, reverb, pump (plus amp: level, the rack's output). A stage is on when its wet (or amount) is above 0; gain.drive and pan.pos rest at 0.5 (unity, centre) and are on off it. A stage can be on a track more than once: name a copy \"delay#2\" (made if absent; settings null takes it off) and its LFO / lane keys are the stage's with #2 after them (delay_time#2, fx.delay.time#2). set_fx_chain orders them. Controls are 0..1 except crush.bits 1..16, pitchshift.semitones -12..12, delay.time 0.05..1 s (or sync + div), reverb.decay 0.2..8 s, shaper.mode (saturate softclip clip serge fold wrap). prism is four modules in series, each a character and an amount: charmode (drive sweeten fuzz howl swell) + char, movemode (doubler vibrato phaser tremolo pitch) + move, diffmode (cascade reels space collage reverse) + diff, texmode (filter squash cassette broken interference) + tex; then tilt, rate (movement speed), time (diffusion time), sens, drift; wet is the mix. repeat is a beat repeat / slicer on the sequencer's grid: mode (repeat: capture `grid` at `offset` into every `interval` and repeat it for `gate`; slice: swap each `grid` slice, with chance, for another from the `interval` before), chance, interval (4..64 steps), offset, gate (1..32 steps), grid (1/64..1 bar), vary, pitch, decay, all 0..1 (the list ones pick an entry); wet 1 is an insert. vocoder makes the track (the voice) speak through a carrier: carrier (saw pulse noise, on the track's own notes with notes follow, or C3 with notes fixed; or track, with source the index of another track whose sound is the carrier and hide true to take that track out of the mix), pitch (0.5 = no change, two octaves either way), formant (0.5 neutral), sharp, release, hiss, detune.",
    inputSchema: { track: trackArg, stage: z.string(), settings: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])).nullable() },
    handler: (ctx, { track, stage, settings }) => (settings ? lenient(settings, (x) => sb.setFx(ctx.song, track, stage, x)) : sb.setFx(ctx.song, track, stage, settings) ?? "removed"),
  },
  {
    name: "set_fx_chain", title: "Set fx chain",
    description: "The order a track's fx run in, first to last: stage names and copies (\"gain fuzz delay#2 reverb delay\"). Stages left out run after, in the default order. null for the default order.",
    inputSchema: { track: trackArg, chain: z.union([z.array(z.string()), z.string()]).nullable() },
    handler: (ctx, { track, chain }) => sb.setFxChain(ctx.song, track, chain),
  },

  // ---- modulation --------------------------------------------------------------------
  {
    name: "add_lfo", title: "Add LFO",
    description: "Modulate a parameter. target: an LFO key (cutoff, reson, vol, harm, delay, verb, fuzz_drive, gtr_pick, hexop_3lvl, sub_drop, euclid_rotate ...; describe_engine lists the engine's). shape: sine triangle sawtooth square randsq (sample-and-hold) euclid (a rhythm of taps). amount: peak-to-peak depth 0..1. length: the synced cycle (\"4 steps\", \"1 bar\", \"2 beats\"), or rate in Hz with sync false. bipolar: swing either side of the slider (waveform default) or lift from it (euclid default). retrig: every note starts the cycle again (a wobble or a sweep that lands the same on each note). For shape euclid, euclid: { pulses, steps, rotate, decay }.",
    inputSchema: { track: trackArg, target: z.string(), shape: z.enum(sb.LFO_SHAPES).optional(), amount: z.number().min(0).max(1).optional(), length: z.union([z.string(), z.number()]).optional(),
      rate: z.number().optional(), sync: z.boolean().optional(), bipolar: z.boolean().optional(), phase: z.number().min(0).max(1).optional(), retrig: z.boolean().optional(),
      euclid: z.object({ pulses: z.number().int().optional(), steps: z.number().int().optional(), rotate: z.number().int().optional(), decay: z.number().optional() }).optional() },
    handler: (ctx, { track, ...a }) => sb.addLfo(ctx.song, track, a),
  },
  {
    name: "remove_lfo", title: "Remove LFO", description: "Take the LFO off a target.",
    inputSchema: { track: trackArg, target: z.string() },
    handler: (ctx, { track, target }) => { sb.removeLfo(ctx.song, track, target); return "removed"; },
  },
  {
    name: "set_automation", title: "Set automation",
    description: "A per-step lane on a pattern: target (cutoff, reson, vol, fx.delay, fx.reverb.decay, gtr.pick, hexop.3lvl ...) and one value 0..1 per step (fewer values tile). A control with an LFO should not also get a lane.",
    inputSchema: { track: trackArg, pattern: patternArg, target: z.string(), values: z.array(z.number().min(0).max(1)) },
    handler: (ctx, { track, ...a }) => sb.setAutomation(ctx.song, track, a),
  },
  {
    name: "remove_automation", title: "Remove automation", description: "Take a lane off a pattern.",
    inputSchema: { track: trackArg, pattern: patternArg, target: z.string() },
    handler: (ctx, { track, ...a }) => { sb.removeAutomation(ctx.song, track, a); return "removed"; },
  },

  // ---- generators ------------------------------------------------------------------
  {
    name: "set_euclid", title: "Set euclid",
    description: "The euclidean generator: `pulses` hits spread evenly over `steps`, rotated by `rotate`. Live (on, the default) it replaces the track's written rhythm and pulses / steps / rotate become LFO and automation targets. gate: short (one-step hits) or legato. Turning it on turns the chance generator off.",
    inputSchema: { track: trackArg, on: z.boolean().optional(), pulses: z.number().int().optional(), steps: z.number().int().optional(), rotate: z.number().int().optional(), gate: z.enum(["short", "legato"]).optional(), accent: z.boolean().optional() },
    handler: (ctx, { track, ...e }) => sb.setEuclid(ctx.song, track, e),
  },
  {
    name: "set_chance", title: "Set chance",
    description: "The chance generator: a whole part, rhythm and pitch, from probabilities (a meloDICER). note: base note value (" + sb.CHANCE_NOTE_LABELS.join(" ") + "); variation -1..1 reaches shorter / longer values; legato and rest 0..1; scale: pitch names to allow ([\"C\",\"Eb\",\"G\"]) or pitches: twelve weights C..B; lo / hi: the pitch range; first / last: the window in steps; rhythmSeed / melodySeed: the two dice (change one to re-throw); rhythmRepeat / melodyRepeat: how many passes of the window a throw is held for before a new one (0, the default, holds it until re-thrown; 1 is a fresh throw every pass; 4 lets a phrase repeat four times, then moves on). Same seeds replay the same part. Turning it on turns euclid off.",
    inputSchema: { track: trackArg, on: z.boolean().optional(), note: z.union([z.string(), z.number()]).optional(), variation: z.number().optional(), legato: z.number().optional(), rest: z.number().optional(),
      scale: z.array(z.string()).optional(), pitches: z.array(z.number()).optional(), lo: z.union([z.string(), z.number()]).optional(), hi: z.union([z.string(), z.number()]).optional(),
      first: z.number().int().optional(), last: z.number().int().optional(), triplets: z.boolean().optional(), thirtySeconds: z.boolean().optional(),
      rhythmSeed: z.number().int().optional(), melodySeed: z.number().int().optional(),
      rhythmRepeat: z.number().int().min(0).max(64).optional(), melodyRepeat: z.number().int().min(0).max(64).optional() },
    handler: (ctx, { track, ...c }) => sb.setChance(ctx.song, track, c),
  },

  {
    name: "set_weave", title: "Set weave",
    description: "Cross a track's pattern with another one, live, with nothing written: with = another track's index (or null for this track itself, then give slot), slot = which of its patterns (null: whatever it is playing). rule: rhythm (their rhythm, this track's notes in order), notes (this track's rhythm, their notes), beats (a beat of each in turn), passes (once through each in turn). Locks a bassline to the kick, or lends a lead's melody to another sound. Turning it on turns euclid and chance off.",
    inputSchema: { track: trackArg, on: z.boolean().optional(), with: z.number().int().min(0).nullable().optional(), slot: z.number().int().min(0).max(31).nullable().optional(), rule: z.enum(["rhythm", "notes", "beats", "passes"]).optional() },
    handler: (ctx, { track, ...w }) => sb.setWeave(ctx.song, track, w),
  },
  {
    name: "set_chords", title: "Set chords",
    description: "The song's chord progression, which the melodic tracks follow as they play: write each part once on the key's home chord and it is moved under every chord, instead of writing a pattern per chord. chords: names in order ([\"Am\",\"F\",\"C\",\"G7\"]) or {name, beats}; beats: how long each lasts (4). It counts from play and goes round. Set the scale first. null takes it off. follow sets what tracks do, by track index: move (the part moves along the scale, the default), chord (nearest chord notes: pads), root (the chord's root: bass), off (plays what is written; samplers' default). Drums never follow.",
    inputSchema: { chords: z.array(z.union([z.string(), z.object({ name: z.string(), beats: z.number().int().optional() })])).nullable().optional(), beats: z.number().int().min(1).max(64).optional(), on: z.boolean().optional(),
      follow: z.array(z.object({ track: trackArg, follow: z.enum(["move", "chord", "root", "off"]) })).optional() },
    handler: (ctx, { follow, ...c }) => {
      const set = c.chords !== undefined || c.on != null ? sb.setConductor(ctx.song, c) : ctx.song.conductor ?? null;
      return { chords: set, follow: (follow || []).map(f => ({ track: f.track, follow: sb.setFollow(ctx.song, f.track, f.follow) })) };
    },
  },

  // ---- code ---------------------------------------------------------------------------
  {
    name: "write_code", title: "Write code",
    description: "Write tracks from Strudel code (strudel.cc), the fastest way to spell rhythm and melody. Strudel: `setcpm(124/4)`, `$: s(\"bd*4, ~ cp, hh*8\").bank(\"RolandTR909\")`, `bass: note(\"<c2 eb2>*8\").s(\"sawtooth\").lpf(800)`, `n(\"0 2 4\").scale(\"C4:minor\")`, `chord(\"<Cm7 G7>\").voicing()`, `.lpf(sine.range(300,2000).slow(4))`. Full mini-notation (`[] <> , * / ! @ ? _ (k,n,r) {}%n ..`). Each SOUND becomes a track (named for its label, plus the sound when a label plays several); a track of the same name is rewritten, others are kept. One cycle is one bar; a pattern takes as many bars as it needs to repeat (up to 64 steps). Sounds map to engines (bd/sd/hh/cp/oh -> 808, 909 with bank RolandTR909; sawtooth -> poly saw; supersaw -> contagion; tb303 -> silverbox; piano/epiano -> tines; *bass* -> electric bass; sine under C3 -> subby; drone -> the drone; siege -> the siege, a bass drum synth). lpf/lpq/room/size/delay/crush/distort/shape/gain set the sound; per-note values become automation lanes; signals become LFOs. seqbaby's own instruments by name or key (s(\"silverbox\"), s(\"subby\"), s(\"drone\"), s(\"siege\"), s(\"electric_guitar\"), s(\"dm:contagion\")) and seqbaby-only controls: .knob(\"sbaccent\", 0.9) (any slider or panel control), .preset(\"surf twang\"), .fx(\"chorus.wet\", 0.4) (any fx rack control), .filter(\"type\", \"squelch\"), .eq(\"low\", -3), .comp(\"threshold\", -24) / .comp(\"source\", \"kick\"), .lfo(\"cutoff\", \"sine\", 0.4, 16) (target, shape, amount, length in beats or \"2hz\"), .aut(\"fx.delay\", \"0 0.5 1\") (a lane, 0..1 per step), .p(\"name\"). The pattern bank: pattern(2).repeat(4) starts a section writing slot 2 (from 1), .lock() on a part gives that pattern its own sound (p-lock), chain() is chain mode, and Strudel's arrange([4, a], [8, b]) fills consecutive slots in chain mode; code with no sections writes the slot `pattern` names. Returns what was made plus a warning per thing that does not translate (every, jux, sometimes ...).",
    inputSchema: { code: z.string(), pattern: z.number().int().min(0).max(31).optional().describe("the slot (0..31) code with no pattern() sections writes (default 0)") },
    handler: (ctx, { code, pattern }) => {
      const read = strudel.readCode(code);
      const res = strudel.writeTracks(ctx.song, strudel.realize(read), { pattern: pattern ?? 0 });
      return { made: res.made, changed: res.changed, bpm: res.bpm, warnings: res.warnings, tracks: sb.summarize(ctx.song).tracks };
    },
  },
  {
    name: "song_as_code", title: "Song as code",
    description: "The song's active pattern of every track written as Strudel code. Portable by default: stock sounds and only the effects Strudel has, with a strudel.cc link that opens it and a warning per thing left out. native: true writes seqbaby's own form instead (instruments by name, every knob, fx, eq, compressor, LFO and lane), which write_code reads back into the same song.",
    inputSchema: { native: z.boolean().optional() },
    handler: (ctx, { native }) => {
      const out = strudel.sessionToCode(ctx.song, { native: !!native });
      return native ? out : { ...out, url: strudel.strudelUrl(out.code) };
    },
  },

  // ---- out ---------------------------------------------------------------------------
  {
    name: "validate_song", title: "Validate song", description: "Check the song will load, and name silent tracks and unused buses. `production` lists what will make it sound programmed rather than produced (flat velocities, one-step blips, no rests, a bare oscillator unfiltered, modal as a melody, no reverb or delay, nothing off the grid): advice, fix what applies. Run before exporting.",
    inputSchema: {},
    handler: (ctx) => sb.validate(ctx.song),
  },
  {
    name: "export_song", title: "Export song",
    description: "The song as the JSON the studio loads. A track's own audio (an uploaded or freesound sample) is left out of what is returned here.",
    inputSchema: {},
    // The audio is megabytes of base64: nothing a reader of this result acts
    // on. (The stdio server's own export_song writes the whole file.)
    handler: (ctx) => { const o = JSON.parse(sb.toJSON(ctx.song)); for (const t of o.tracks || []) if (t.uploadAudio) t.uploadAudio = "(audio left out)"; leaveOutCaptures(o); return o; },
  },
  {
    name: "load_song", title: "Load song",
    description: "Adopt an existing song for editing, from its JSON text. Replaces the current song.",
    inputSchema: { json: z.string(), name: z.string().optional() },
    handler: (ctx, { json, name }) => { ctx.song = sb.fromBlob(JSON.parse(json)); ctx.songName = name || ctx.songName; return { name: ctx.songName || "untitled", ...sb.summarize(ctx.song) }; },
  },
];

export const TOOLS_BY_NAME = new Map(TOOLS.map(t => [t.name, t]));

/** A NAM capture's weights (fxConfig.nam.model.w, anywhere in a song) are tens of kilobytes of base64: left out of what the model reads. */
function leaveOutCaptures(o) {
  if (!o || typeof o !== "object") return;
  if (typeof o.w === "string" && ((typeof o.arch === "string" && o.cfg) || o.ir === true)) { o.w = "(capture weights left out)"; return; }
  for (const v of Object.values(o)) leaveOutCaptures(v);
}
