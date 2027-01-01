# Live code and the song builder

Part of seqbaby's engineering notes (see CLAUDE.md for the index). Covers: Strudel (the code drawer), songBuilder.js and the MCP server.

## Live code — Strudel (`codePanel.js` + `strudel.js` + `miniNotation.js`)

The `code` button in the transport opens a drawer docked under the tracks: a
Strudel-style editor, **opened on the song itself written as code**.
ctrl/⌘-Enter runs the code INTO the song, ctrl/⌘-. stops. Strudel only,
by choice: it read Tidal's Haskell too at first, and that was cut, since a
second language doubled every surface (a second parser, a second export).

```
code ─▶ readCode (a JavaScript-subset parser, never eval) ─▶ Patterns ─▶ realize ─▶ track blueprints
                                                                                 │
running engine ◀── mergeSet ◀── writeTracks(fromBlob(serializeSet())) ◀──────────┘
```

- **A pattern is a query, as it is in Strudel and Tidal** (`miniNotation.js`): a function
  from a span of cycles to the events that START in it. The notation is then a
  few combinators (`timecat`, `slowcat`, `fast`, `stack`, `polymeter`,
  `euclidPat` ...) and the whole of it works, `<a <b c>>` and `hh*<2 4>`
  included, instead of a string expanded straight into steps (which is where
  `<a b>` and `/3` get lost). Onsets only: seqbaby's unit is a note that
  starts, so nothing ever carries a fragment of an event.
- **No `eval`.** A pasted snippet, or a jam peer's, is data: a small parser
  for the JavaScript Strudel is written in (labels, `const`, calls, method
  chains, arrow functions, arithmetic, `true` / `false`) produces pattern
  values, and only the functions strudel.js lists exist. What is not supported is not
  silently dropped: every run lists what it left out or approximated (`every`,
  `jux`, `sometimes`, `vowel`, a sound with no match ...).
- **Each SOUND is a track**, because a seqbaby track is one instrument:
  `$: s("bd*4, ~ cp, hh*8")` is three. A track is named for its label (`bass:`),
  or `.p("name")`, plus the sound when one label plays several; an unlabelled `$:` is
  named for its sound. Sounds pick engines (`voiceFor`): drum names by role and
  `.bank()` (808 by default, `RolandTR909`, CR78 / R8 / techno kits on the
  sampler), synth and GM names by rule (sawtooth → poly saw, supersaw →
  contagion, tb303 → silverbox, piano → tines, *bass* → electric bass, a sine
  under C3 → subby, `.fm()` → hexop). `EXPORT_SOUND` is the table both ways, so
  a round trip keeps its instruments.
- **A track is as long as its pattern takes to repeat**: the code is queried 32
  cycles ahead and the shortest period found (up to 16 cycles). One cycle is
  one bar. The grid is 16 steps a cycle, doubled (track `speed` 2, 4, 8) until
  no two onsets share a step, or halved (speed ½, ¼) only when the pattern is
  too long for 64 steps at 16 a cycle. An onset off the grid (a triplet) is a
  step nudge (`offsets`), exact. Stacked notes at one onset are the step's
  `extraNotes`; a chord symbol is a root plus the nearest `CHORD_TYPES` entry.
- **Controls**: a value that is the same on every note sets the knob (`lpf` Hz
  → cutoff through the knob's own curve, `lpq`, `room` / `size`, `delay` /
  `delaytime` / `delayfeedback`, `crush`, `coarse`, `shape`, `distort`, a
  constant `gain` → the fader); one that changes per note becomes an
  automation lane (cutoff, reson, the fx wets), a varying `gain` step
  velocities; a signal (`sine.range(a, b).slow(4)`) becomes a synced LFO, the knob parked mid-range.
  LFOs made this way carry `fromCode`, so the next run replaces them and leaves
  a hand-made LFO alone.
- **Running is an upsert by name, onto the running engine.** `writeTracks`
  rewrites a track the code names (its pattern slots, its grid, and only the
  settings the code gives, so a knob moved by hand and not mentioned stays), a
  new name is a new track, and a name the LAST run made that this one no
  longer mentions is removed: deleting a line stops it, as in Strudel. Tracks
  the code never named are left alone, and a starter track that happens to
  share a name (`bass:`) is taken over, which is the way to drive an existing
  track from code. `mergeSet` writes it, so the transport keeps going and
  untouched tracks keep their voices; one run is one undo step
  (`markExternalEdit`), and a jam hears it like any other edit. A song
  arriving (`seqbaby:setapplied` / `newset`) forgets which tracks the code
  made, so a run can never remove another song's tracks.
- **The tokens light up as they play**, as on strudel.cc: each mini-notation
  atom keeps its source offsets, `realize` hands every step the atoms that
  wrote it (`stepLocs`), and the drawer's rAF loop marks the atoms of each
  track's sounding step, read from `t._nowIdx` (paintTrackNow writes it at the
  audible time). Only while the code is exactly what was run.
- **seqbaby's own instruments and controls have names of their own**, since
  Strudel has no silverbox, no chorus and no automation lane. An engine by key,
  old key or menu name with underscores (`s("silverbox")`, `s("dm:303")`,
  `s("electric_guitar")`, `s("plaits:virtual_analog")`: `nativeEngine`, through
  songBuilder's `resolveEngine`; a sampler, granular, midi or bus is not
  makeable from code, its sample is picked in the studio). And eight methods:
  `.knob(key, v)` (any slider or
  panel control), `.preset(name)`, `.fx("stage.control", v)`, `.filter(field,
  v)`, `.eq(band, dB)`, `.comp(field, v)` (`source` is a track NAME, resolved
  after every track exists), `.lfo(target, shape, amount, length, phase,
  bipolar, retrig)` (length in beats or `"2hz"`, shape `euclid(p,s,r,decay)` for the
  ring) and `.aut(target, "values")` (a lane, read per step). They ride the
  events as `_native` and `writeTracks` applies them through the song builder,
  so every key and range is checked against the engine's own tables and a bad
  one is a warning, not a failed run. A string argument is read as WRITTEN
  (`plainArg`, via the `src` a literal's pattern keeps), because mini-notation
  would split `"surf twang"` and `"euclid(3,8)"`. `.p("name")` names a track,
  as Strudel's `.p` names a pattern.
- **A run resets what the LAST run set and this one doesn't** (`touched`,
  handed back to the next `writeTracks`): delete `.fx("chorus.wet", 0.3)` and
  run, and the chorus goes back to off, the way deleting a line removes its
  track. A knob no run ever mentioned is never touched.
- **The pattern bank is in the code as SECTIONS.** `pattern(2).repeat(4)
  .meter('7/8')` starts one: the parts after it write slot 2 (numbered from 1,
  as the pattern bar is), `.repeat` is its bar count in chain mode, and
  `chain()` is chain mode itself. Code with NO section writes one slot, the
  drawer's PIN: the pattern it was written from, whatever is playing when it
  runs (the bar shows `pattern 3`, or `writes pattern 1 (showing 3)` in red).
  Unedited, the pin follows a switch in the pattern bar, the song written again
  from the new pattern; never during chain playback, which switches on its own.
  Before the pin, a run wrote whatever pattern was active at that moment, so
  code written from pattern 1 could land on pattern 3, or on whichever pattern
  chain mode had reached. A section taken out of the code is cleared for the
  code's tracks (`slots`, handed back like `touched`), a track the code owns
  but leaves out of a section is cleared there, and a slot the code never
  names is left alone. The exporter writes sections whenever more than one
  slot has notes, or the song chains.
- **A pattern is as long as its part, the grid is the track's** (`chooseGrid`,
  per name). Patterns have lengths of their own (the studio's `len` field
  resizes only the active one; `t.length` mirrors it), so each part's length
  is the cycles IT takes to repeat, and a run leaves the lengths of slots it
  does not write alone. Speed is per track, so the resolution is the finest
  any part needs. A section with no `.repeat` plays its longest part's bars,
  and the exporter writes `.repeat` only when the song says otherwise.
- **p-lock is `.lock()`.** Parts without it share the track's sound, as
  unlocked patterns do in the studio (two that disagree are merged, the later
  winning, and the run says so). A part with it gives its pattern a sound of
  its own, built from the DEFAULTS up on a scratch track (`lockedSound`), so
  it is exactly what the part says. Running never drops a lock it was not
  told to: before, a run replaced the pattern and its lock with it, and the
  code's sound became every unlocked pattern's too. With the active pattern
  locked, a session's track-level fields ARE that pattern's sound, so the
  writer starts from `baseSound`, and it writes `baseSound` back, whole.
- **Strudel's `arrange([4, a], [8, b])` is the bank too**: consecutive slots
  from the first, each playing its cycles as bars, chain mode on. The portable
  export writes a chained song that way (`const p1 = stack(...)`), so
  strudel.cc plays the whole arrangement.
- **The code is the song's, written when the drawer opens** (`sessionToCode`
  with `native: true`): seqbaby's instruments by name, and every panel knob, fx
  control, filter field, eq band, compressor setting, LFO and automation lane
  that differs from its default. Running it unchanged changes nothing (the
  tests round-trip every field of it), and its tracks
  become the code's, so deleting a track's line and running removes it. What
  the code cannot hold without changing the sound (arps, chord inversions,
  nudged steps, sample regions) and what it cannot make (sample, granular,
  midi, bus, live-generator tracks) is written as a COMMENT and left out of the
  code's names, so a run leaves those tracks exactly as they are. Reopened onto
  the same song, the drawer shows what was in it when it closed (code with an
  `every()` in it survives a close); onto a changed song, the song again.
  Nothing is kept in localStorage: the code is the song's.
- **Open, it follows the song.** history.js fires `seqbaby:songedited` from
  the place it makes an undo entry (and after an undo / redo), so the drawer
  hears every settled edit the stack does, a jam peer's and a compose
  audition's included, and none of the noise it filters (a lane rewriting a
  knob while playing). Code still exactly as the drawer wrote it
  (`_generated`) is written again, caret and scroll kept; code that has been
  typed in is never overwritten, and `from song` turns accent with a dot
  (`is-stale`) instead. A run clears the dot, and its own edit (the
  `run code` label) is not taken for the song moving. history.js ignores
  interactions inside `.sq-code`, so typing in the drawer is never an edit and
  a run is always labelled as one.
- **Right-click a knob and the menu says how code spells it** (`in code
  .lpf(1200)`, `.knob('d3lvl', 0.9)`, `.fx('chorus.rate', 0.5)`), with the
  track's current value. `codeForControl` (strudel.js) maps the control's
  class to the drawer's own names, the ones `sessionToCode` writes, and a test
  runs each line back through the reader. paramMenu.js imports strudel.js
  dynamically, since the studio otherwise loads it only when the drawer runs.
- **Portable is the other form** (`sessionToCode` without `native`): stock
  sounds (`EXPORT_SOUND`, gm_ names), only the effects Strudel names, lanes as
  per-step value patterns (`.lpf("60!4 1095!4")`), and one warning per track
  listing what was left out. `strudel.cc ↗` opens code as written when it is
  plain Strudel and as its portable version when it uses seqbaby's names
  (`realize(...).native`), because strudel.cc knows none of them. A track whose
  name is not an identifier is written `$: ... .p('name')`, so the name comes
  back.
- **Speed below 1 starts on the beat now.** A slow track's accumulator used to
  start at 0, so a half-speed track fired on every odd sixteenth, a tick late;
  `startPlayback` starts it at `1 - speed`. Found because a long pattern
  written at speed ½ came out a sixteenth behind.
- MCP: `write_code` / `song_as_code` (mcp/tools.mjs, `native` for seqbaby's
  own form), so an agent can spell a part in mini-notation. Tests:
  `test/strudel.test.js`.

## Writing a song without a browser (`songBuilder.js` + `mcp/`)

Everything in the studio edits a live session, so an agent had no way to
make a song short of driving the UI. What it can produce is the one thing the
studio also reads: the serialized session. `songBuilder.js` builds that blob
from calls, and `mcp/server.mjs` puts those calls on the wire as MCP tools.

```
agent ──▶ mcp/server.mjs ──▶ songBuilder.js ──▶ { _version, bpm, tracks: [...] }
              │                    │                       │
   resources: the engine     validates against     applySet (the studio), the import
   catalog, the targets,     engineData.js,        button, POST /api/share → ?s=<id>,
   the compose guide         constants.js ...      or audition.mjs (headless, meters)
```

- **The builder is pure, and that decided where the engine's tables live.**
  It imports only engineData.js, soundDefaults.js, theoryData.js,
  constants.js, chanceGen.js and sessionFormat.js, none of which touch the
  DOM, Tone or a worklet, so `node --test` runs it. That is why the panel
  tables moved out of hexop.js / guitar.js / bass.js / subbass.js /
  contagion.js and the defaults out of track.js / fxRack.js / signal.js:
  validating an agent's `gtpick: 0.9` against a COPY of the guitar's range
  table would be right until the next control was added. Each engine module
  re-exports its own tables, so the "one list, three namespaces" story in
  each of them is unchanged; the list is one file over.
- **The song it writes is sparse.** A track is an engine key, a name, a
  length, and only the params / filter / fx / lfo entries that were set;
  applySet fills the rest through createTrack, from the same defaults
  (soundDefaults.js) the panels start from. Two things are written whole
  because the loader takes them whole: an fx stage (`Object.assign` on
  `t.fxConfig` is shallow, so `{ delay: { wet } }` alone would lose the
  delay's time) and an LFO entry. Patterns are written with every per-step
  array (`emptyPatternBlob`, checked against emptyPattern's field list by
  the tests), and the cross-track references are indices, as in the format.
- **It refuses what the studio would refuse, with the reason.** An engine
  that does not exist (with near misses), a param outside its slider's
  range, an LFO on a key the engine has no AudioParam for (`canModulateKey`,
  the same gate the mod picker uses), a lane on a generator that is off, a
  send that would feed back, a sidechain from itself. Every refusal is a
  `SongError` whose message names the choices, because the reader is an
  agent that will act on it.
- **Step strings** are the way in for rhythm: `x` hit, `X` accent, `o` soft,
  a digit 1..9 a velocity, `.` rest, `_` a tie extending the hit before it,
  a shorter string tiling a longer pattern. `describePattern` reads one back
  the same way, so `get_song` shows an agent what it wrote in the notation
  it wrote it in.
- **The MCP server holds one song** and keeps the tool list short (43 tools on stdio, 41 of them shared with the compose panel, which lacks
  `share_song` and `audition_song`; two more, `search_sounds` and
  `add_sound_track`, where there is a freesound key:
  song / engines / tracks / steps / sound / modulation / generators / code /
  out). `write_code` takes Strudel code (strudel.js, the same reader as
  the studio's code drawer), which is the tersest way an agent has to spell a
  part; `song_as_code` writes the song back out as Strudel.
  What an agent needs to KNOW is served as resources rather than packed into
  descriptions: `seqbaby://engines` (the catalog with what each slider does
  per engine, every panel control with its range, the presets, the targets
  each engine takes), `seqbaby://targets`, `seqbaby://samples`,
  `seqbaby://format`, `seqbaby://song`, and `seqbaby://guide`.
- **The guide is the compose skill** (`.claude/skills/compose/SKILL.md`),
  read by the server at request time with its front matter stripped, so
  there is one copy. The tools give an agent the ability to write a song;
  the skill gives it taste: which engine for which role, that a silverbox
  accent is a velocity above 0.6 and a slide is a tie, that subby needs
  drive to be heard on a phone, that a reverb belongs on a bus, and the order
  of work. Its front-matter description is short on purpose: the description
  sits in every context, the body loads when someone asks for music.
- **`audition_song` is the one way an agent can hear.** `mcp/audition.mjs`
  opens the studio in a headless Chromium (playwright, optional), `applySet`s
  the song, presses play and reads every track's `meterAnalyser` and the
  master for a few seconds: rms and peak in dB, a `silent` flag, whether the
  master is near the limiter. One buffer per analyser at its own fftSize: a
  shared one kept the tail of a louder track's read and handed every quieter
  track the same peak. `SEQBABY_URL` picks the studio (the live site by
  default, a dev server for work on the engine).
- **share_song is the anonymous share route**, `POST /api/share` with
  `{ session }`, which is unauthenticated by design: an agent needs no
  account to hand back a link. Saving into an account (`saveSong`) is a
  server action behind a signed-in session and is deliberately not a tool.
- Adding a tool: a function in songBuilder.js (validate, mutate the song,
  return something an agent can read), a test, and a `registerTool` in
  server.mjs with a zod shape. Adding an engine control: its table entry in
  engineData.js is all the builder needs; the compose guide is where to say
  what it is FOR.
