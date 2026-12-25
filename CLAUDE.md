# seqbaby

Multi-engine browser step sequencer. A hand-written vanilla Web Audio engine
(Mutable Instruments Plaits via `@vectorsize/woscillators`, Tone.js drum/synth
recipes, worklet models of the silverbox / contagion / hexop plus ten
analog emulators, wavetable + granular + unified sampler
engines, Web MIDI) wrapped in a thin Next.js shell on Cloudflare Workers
(OpenNext, D1, R2, Durable Objects, Better Auth) for accounts, cloud songs, a
patch gallery, share links, jam rooms and compose jobs. 32-pattern bank with filter /
env / fx / eq / comp / mod / automation per track.

## Tech stack

- **Shell**: Next.js 16 (App Router) + React 19 in `app/`. SSRs the engine's
  static DOM (`app/studioMarkup.ts`), then `app/ScriptLoader.tsx` injects the
  engine scripts in order: `public/tone.js` (Tone.js 15, vendored) →
  `public/woscillators.js` →
  `public/js/main.js` (ES module). No middleware: a session is read where it
  is needed (`lib/auth/session.ts`).
- **Engine**: ~90 dependency-free vanilla ES modules in `public/js/`. No
  bundler — edit, reload. `window.seqbaby` (from `appApi.js`) exposes `state`
  and serialize/apply hooks to the React shell (typed in `app/seqbaby.d.ts`).
- **Accounts + data**: D1 (SQLite) for the tables (`db/migrations/`), R2 for
  samples, share links and any value too big for a D1 row, Better Auth for
  accounts (`lib/auth/`). There is no Row Level Security: every rule about who
  may read or write what is a WHERE clause in `lib/data/*.js`, held by
  `test/data.test.js`. Server actions in
  `app/{songs,patches,profile,auth,account}/actions.ts` resolve the caller and
  hand off to `lib/data/`. Saving an existing song appends to its version tree
  — see the song versions section. See the Cloudflare section below.
- **Anonymous sharing**: `app/api/share/route.ts` (public songs rows, then
  quick shares in `lib/data/shares.js`: a `shares` row plus the session in R2).
  The link preview is `app/shareCard.ts` (one card, built in one place
  because og/twitter metadata does not inherit field-by-field between
  segments), titled with the song when the URL names one — see the share card
  section below.
- **Persistence (local)**: localStorage `seqbaby.sets.v1` (saved sessions).
  Saved patches are the account's (see the patch bay section).
- **Deploy**: Cloudflare Workers via OpenNext (`@opennextjs/cloudflare`,
  `wrangler.jsonc`, `open-next.config.ts`, `worker.ts`). `npm run deploy`
  builds and deploys; Workers Builds can deploy on push to `main`, with
  preview URLs per branch. Workers Paid plan (the bundle and CPU limits).

## Layout

```
.
├── app/                       Next.js shell — routing, auth, account UI, server actions
│   ├── page.tsx               the homepage at /: a toy sequencer, published songs, who made them (home/)
│   ├── studio/page.tsx        the studio at /studio: SSRs engine DOM, boots engine, AccountBar
│   ├── home/                  the homepage's parts: feed.ts (public songs, people, patches; cookie-less), Toy.tsx, Who.tsx,
│   │                          SongCard.tsx (a song's card, shared with /songs),
│   │                          PatchCard.tsx + patchPreview.js (what a patch card draws and plays)
│   ├── songs/page.tsx         the songs explorer at /songs: search, sort, filter by bpm and instrument
│   │                          (Explorer.tsx, explore.js, exploreFeed.ts, Pager.tsx shared with /people)
│   ├── people/page.tsx        the people explorer at /people: search, sort, filter by tempo, instrument, what they make
│   │                          (PeopleExplorer.tsx, people.js, peopleFeed.ts, PersonCard.tsx)
│   ├── studioMarkup.ts        engine's static DOM skeleton (raw HTML string)
│   ├── StudioBody.tsx         renders it, once: React must never rewrite the engine's DOM (see Gotchas)
│   ├── ScriptLoader.tsx       injects Tone → woscillators → js/main.js in order
│   ├── AccountBar/SongsMenu/SaveButton/OpenSongOnLoad.tsx
│   ├── PatchBay.tsx + patches/bay.ts  the account's saved patches, handed to the engine
│   ├── NewSongButton.tsx      top-bar `new`: blanks the engine, clears the open song
│   ├── DefaultTemplate.tsx    what a new song starts from, when the account named one
│   ├── VersionTree.tsx        a song's version history, drawn as the tree it is
│   ├── songs/openSong.ts      which song + version the studio holds, and whether it is a template (shared by the two save UIs)
│   ├── songs/songName.js     names a song nobody named, from what is in it
│   ├── songs/suggestName.ts  the name both save UIs offer in a blank name field
│   ├── Preloader.tsx + preloaderMarkup.ts  loading overlay: markup + inline driver
│   ├── login/ settings/ u/[username]/       auth, account settings, public profiles
│   ├── set/[id]/              the set player: a recorded live set replayed in the studio (SetPlayer.tsx, forkStore.ts)
│   ├── GroovePicker.tsx + songs/genres.js  the compose panel's `genre` tab: search 184 genres by name / alias / family, pick one, and a compose turn builds a whole song in it
│   ├── ComposeChat.tsx        the in-studio compose panel: ask for a song, in words; a turn's changes land in a review bar (audition / keep), never straight in
│   ├── JamPanel.tsx           the jam room: who is in it, the connection (a WebSocket to workers/jamRoom.ts), the invite link. The engine half is public/js/jam.js
│   ├── shareCard.ts + shareCopy.js  the link preview, and its sentences (who shared what)
│   ├── api/share/route.ts     anonymous ?s=<slug> share endpoint
│   ├── api/patch/[id]/route.ts  a public patch's config, for a homepage patch card to play
│   ├── api/compose/route.ts   starts a compose turn; api/compose/status polls one;
│   │                          api/compose/heard takes the panel's listen, api/compose/outcome what became of a turn
│   ├── composeHear.ts         the panel's ears: plays a turn's song silently in the hidden engine, posts the meters
│   ├── api/auth/[...all]/     Better Auth's endpoints (the links in its emails land here)
│   ├── api/bay/               the studio's patch bay (bodies too big for a server action)
│   ├── api/sounds/            the sampler's sound search (freesound, on the deploy's key) and a sound's audio
│   ├── api/me/route.ts        who is signed in, for islands on cached pages
│   ├── api/unlock/route.ts    an unlock link (?unlock=<code>) sets the compose unlock cookie
│   ├── api/admin/import/      the one-off move from Supabase (off unless MIGRATION_TOKEN is set)
│   └── {songs,patches,profile,auth,account}/actions.ts   server actions over lib/data
├── public/
│   ├── js/                    THE ENGINE — see module map below
│   ├── woscillators.js        Plaits WASM port, exposes window.woscillators
│   ├── wavetables/akwf/       bundled AKWF wavetables (CC0)
│   ├── style.css  favicon.svg  share.{svg,png}
│   ├── icons/                 homescreen PNGs, baked from favicon.svg
│   │                          by scripts/make-app-icons.mjs
│   └── manifest.webmanifest   installed-app name / colours / icon sizes
├── lib/
│   ├── cf.ts                  the Worker's bindings from anywhere on the server (cfEnv, cfDb)
│   ├── auth/                  Better Auth: config.js (pure, tested), index.ts (getAuth),
│   │                          session.ts (currentUser), mail.ts (the EMAIL binding), nameBase.js
│   ├── data/                  every read and write of D1 and R2, plain JS taking the bindings:
│   │                          db.js, blob.js, songs.js, patches.js, profiles.js, shares.js, importer.js
│   ├── composeModels.js       the model a compose turn runs on (default + transcript labels)
│   ├── composeKey.js          whose key it runs on: the shape check + the mask
│   ├── openRouter.js          other models for a compose turn: an OpenRouter client in the Anthropic SDK's shape, routed by model id
│   ├── composeJobs.js         a running turn's record, its two secrets, and the limits
│   ├── data/composeTurns.js   how each turn went and whether it was kept (compose_turns)
│   ├── freesound.js           freesound.org: CC0 sound search and fetch, for the sampler's picker and compose
│   ├── songTags.js            a song's tags as stored: one spelling per tag, distinct, at most eight
│   ├── jamWire.js             a jam message cut into parts the transport will carry, and put back together
│   └── api.js                 share put/get for the legacy static server (in memory)
├── db/migrations/             the D1 schema (0001_init.sql: auth, profiles, songs, versions, chats, likes, patches, shares;
│                              0002_compose_turns.sql: how compose turns went; 0003_sets.sql: recorded live sets;
│                              0004_compose_critic.sql: the critic's columns on compose_turns;
│                              0005_song_tags.sql: songs.tags;
│                              0006_song_key.sql: songs.song_key;
                             0007_plans_admin.sql: plans, suspensions, admin_log;
                             0008_pro_requests.sql: requests for pro;
                             0009_turn_cost.sql: tokens and cost per compose turn;
                             0010_turn_diagnostics.sql: why a listen was skipped, which tools failed;
                             0011_turn_ears.sql: effort, the critic's model and cost, listens;
                             0012_turn_planner.sql: the planner's model and cost, whether a plan was used;
                             0013_playlists.sql: saved playlists;
                             0014_playlist_share.sql: a saved playlist's share id)
├── worker.ts                  the Worker's entry: OpenNext's handler + the jam socket route + the Durable Objects
├── workers/                   jamRoom.ts (a jam room), composeJob.ts (a compose turn, and the usage limits)
├── wrangler.jsonc  open-next.config.ts  cloudflare-env.d.ts (generated)  cloudflare-secrets.d.ts
├── test/                      node --test suites (engine-side, no browser; the data layer on node:sqlite)
├── mcp/                       the MCP server: an agent writes a song through songBuilder.js
│   ├── server.mjs             tools + resources over stdio (.mcp.json names it for Claude Code)
│   ├── audition.mjs           plays a song in a headless browser and reads the meters
│   ├── polish.mjs             a compose turn's mix and feel pass, in code (levels by role, the groove)
│   ├── groove.mjs             the groove: one timing and accent map every part of a song shares
│   ├── variety.mjs            what keeps a new song from being the last one: song memory + random starting ideas
│   ├── references.mjs         artists, labels and scenes to hear a genre through, one drawn per song
│   ├── hearing.mjs            the studio's meter report, checked and read as notes for the model
│   ├── loudness.mjs           levels in code: the fader for a role from how loud each sound measured (loudnessData.mjs,
│   │                          made by scripts/make-loudness.mjs), and the rebalance after a listen
│   └── README.md              connecting a client, the tool list, env
├── .claude/skills/compose/    the compose guide: which engine, step strings, order of work
│                              (served by the server as seqbaby://guide)
├── firmware/fm1/              the M-VAVE FM-1 controller firmware (C, on fm1-base; its own README)
├── server.js                  legacy static server (npm run legacy:dev)
└── next.config.mjs  tsconfig.json (excludes public/js from TS)
```

### Engine module map (`public/js/`)

- `main.js` — bootstrap `init()`: creates the AudioContext, binds Tone to it,
  wires all UI, starter tracks, unlock listeners. Entry point.
- `transport.js` — `ensureAudio()`, `togglePlay()`, the single
  `Tone.getTransport().scheduleRepeat` loop, `loadWorklet()`, `requestMidiIfNeeded()`.
- `voices.js` — every voice class + `buildVoiceForEngine` dispatch + the
  emulator builder functions.
- `state.js` — global `state`, `emptyPattern`, `aliasPattern`, `switchPattern`.
- `catalog.js` — `buildEngineCatalog()`, the saved-patch list (the account's,
  through a backend the shell hands it), engine dropdowns.
- `signal.js` — per-track graph wiring (filter/eq/comp/fxRack), filter env, and
  output routing: `t.out` → master or an fx bus track (`routeTrackOutput`,
  `wouldFeedback`, `soloAudibleTracks`, `refreshOutputSelects`).
- `fxRack.js` — `FXRack` chain + `defaultFxConfig`.
- `crusher.js` — the bitcrusher: a converter model (sample-and-hold clock +
  quantiser) as an AudioWorklet, same file shape as the engine worklets. See
  the bitcrush section below.
- `reverb.js` — the reverb: a feedback delay network as an AudioWorklet, same
  file shape again. It is the rack's, not an engine's, and it exists because a
  convolution reverb's decay cannot be changed without re-rendering it. See the
  reverb section below.
- `vocoder.js` — the vocoder: a sixteen-band channel vocoder as one
  AudioWorklet rack stage, the track as the voice and a carrier made in the
  node on the track's own notes. Same file shape as crusher.js. See the
  vocoder section below.
- `prism.js` — the prism: a four-module console (character → movement →
  diffusion → texture → tilt) as one AudioWorklet rack stage. Same file
  shape as crusher.js/reverb.js. See the prism section below.
- `repeat.js` — the repeat: a beat repeat and a live slicer as one
  AudioWorklet rack stage, clocked by the transport's steps. Same file shape
  again. See the repeat section below.
- `fuzzgun.js` — the fuzz gun: the track fired as shots of octave fuzz on
  the transport's grid, each with a falling zap, one AudioWorklet rack
  stage clocked as repeat.js is. See the fuzz gun section below.
- `fxStageSpecs.js` / `stageSources.js` / `workletStages.js` — nine rack
  stages on one path: tape stop, pump, resonator, harmonizer, ott, rotary,
  shimmer, talk box. `fxStageSpecs.js` is what each one is, as data (knobs,
  selects, clock, notes, colour; **no imports**); `stageSources.js` their
  processors as source text; `workletStages.js` the browser half. See the
  worklet stages section below.
- `namRig.js` — a capture on the nam stage playing a guitar's or bass's
  amp: their own amp and cab bypassed and greyed while it is on.
- `namAmps.js` / `namBassAmps.js` — seqbaby's own amp captures, GENERATED by
  `scripts/nam-amps/pack.mjs`: the guitar's amps and the nam stage's list.
- `nam.js` / `namKernel.js` — the `nam amp` rack stage: a Neural Amp
  Modeler capture (.nam) loaded from disk and run per sample in an
  AudioWorklet, the WaveNet's loops in WebAssembly SIMD (`namKernel.js`,
  generated from `scripts/nam-kernel.wat`). See the NAM section below.
- `filterModels.js` — the filter control's eight analog-modeled characters
  (fat/crisp/squelch/edge/poly/velvet/scream/growl), an AudioWorklet insert
  effect standing in for the plain BiquadFilterNode when `t.filter.type`
  names one of them. Same file shape as crusher.js/reverb.js. It is the
  filter's, not an engine's or the rack's — `signal.js`'s `ensureFilter` /
  `setFilter` build and switch it. See the analog filter models section
  below.
- `lfo.js` — LFO configs, `getModTarget`/`canModulate`, tempo sync, setter loop.
- `automation.js` — per-step parameter automation (`AUTOMATION_TARGETS`).
- `paramHold.js` — `holdParamAt` / `fadeStop`, no imports (see the clicks and
  timing section).
- `paramTargets.js` — control class → `{lfo, auto}` key map, the mod/automation
  exclusivity helpers, the label indicators, and the per-parameter descriptions
  (generic fallbacks only — the engines describe their own sliders, see below).
- `paramMenu.js` — right-click a parameter → its mod + automation, in a modal.
- `syncTrackSoundUI(t)` (render.js) — writes a track's whole sound back into its
  controls. The one place that job lives: session load, patch load and a
  pattern-lock recall all call it (it used to be copy-pasted in two of them,
  which is how the eq/comp sliders came to be missing from session load — and
  the sidechain-source select, which is in the p-lock snapshot, was missing from
  all three). It writes the source select's VALUE only; the options belong to
  `refreshCompSourceDropdowns`, which is the one that knows the track list.
- `render.js` / `stepGrid.js` / `stepEditor.js` /
  `patternBar.js` / `scaleUI.js` / `meters.js` / `beat.js` — UI.
- `keyboard.js` — computer-keyboard performance mode + capture.
- `vim.js` — vim mode, a toggle (`` ` ``; there is no button): normal /
  insert / play / visual / command over the step-input cursor. The studio's
  only keyboard layer besides the piano keys. See the keyboard section.
- `knobNav.js` — vim's knob navigator: the picked knob (a panel's, or one
  named with `:k`), hjkl between knobs as drawn, the trackpad and `- / =`
  turning it.
- `knobRecord.js` — recording knob moves into automation lanes while record
  is armed and the transport plays. See the modulation section.
- `eqDraw.js` — the eq panel as a curve you drag and draw on, after Pro-Q,
  over the panel's hidden inputs. Its response math (RBJ biquads, as a
  BiquadFilterNode makes them) is pure and tested in `test/eqDraw.test.js`.
- `knob.js` — the rotary knob layer, drawn over the native range inputs without
  replacing them. See the Knobs section below.
- `enginePicker.js` — the instrument picker: a button on the track head that
  opens a searchable grid of every engine, with group chips. A skin over the track's `.sq-track__engine` select, which
  stays in the DOM hidden and stays the value, as knob.js does for the ranges:
  its `value` accessor is shadowed so the button repaints on a plain `.value =`
  write, and a pick writes the select and dispatches its `change`, so renderTrack's
  listener (sampler / granular source modals included), undo and the jam ring
  (`ringTarget` redirects to the button) are unchanged. Options come from the
  select's own optgroups, so saved patches appear without the picker knowing.
  Engines with a preset table (hexop voices, guitar / bass / subby tones, from
  engineData.js) get a section of preset cards (the `presets` chip, and a
  `N tones ›` jump on the engine card). A preset card picks the engine as above,
  then writes the track's own preset dropdown (`PRESET_TABLES[key].sel`) and
  dispatches its `change`, so the panel's listener applies it.
  The `samples` chip lists every bundled kit sample (by kit) and the granular
  textures; a sample is not an option of the select, so picking one goes
  through the `pickSample` hook renderTrack hands in (`loadBundledSample` /
  `loadGranularTexture`, main.js, the same code the source modals run),
  loaded straight onto the track with no source modal. The sampler and
  granular cards get a `N samples ›` / `N textures ›` jump.
- `modMotion.js` — the second needle: where an LFO or an automation lane has
  actually pushed a parameter, drawn on the knob while the slider stays the
  base. See the modulation section below.
- `macro.js` — XY macro pads, cross-track. See the Macro pads section below.
- `trigCond.js` — whether a written step fires this pass: its probability
  and trig condition (`stepFires`, `TRIG_CONDS`). **No imports**; tested in
  `test/trigCond.test.js`. See the trig conditions section.
- `perform.js` — the transport's performance cluster: the fill button
  (`state.fill`) and the four mute scenes. See the fill and mute scenes
  section.
- `master.js` — the master chain: tone, glue and drive between the master
  gain and the limiter, and its panel. See the master chain section.
- `trackSwitch.js` — the transport's `track` select: go to a track from the
  pinned bar (`focusTrack`). See the transport section.
- `trackBar.js` — the groove view's track bar: mute and solo for every
  track, with fill and the mute scenes, pinned under the pattern bar.
  Desktop only. See the fill and mute scenes section.
- `fm1.js` / `fm1Proto.js` — an M-VAVE FM-1 running seqbaby's firmware
  (`firmware/fm1`) as the studio's controller, over Web MIDI. `fm1Proto.js`
  is the wire, **no imports**, held to the firmware's header by
  `test/fm1Proto.test.js`. See the FM-1 section.
- `cue.js` — the headphone cue: a cue button per track, a cue bus, and where
  it goes (split mono, or an interface's second pair). Also the one place the
  master meets `ctx.destination`. See the cue section.
- `session.js` — serialize/apply sets + track patches, legacy migration, and
  `newSet()` / `onNewSet()`: blanking the session back to `STARTER_TRACKS`
  (the same list main.js builds at boot) by running a blank blob through
  `applySet`, so every global a song can touch is written rather than left
  behind. Behind the top bar's `new`, an `<a href="/studio">`, so opening it
  in a new tab gives a blank editor too. (The logo is `<a href="/">`, the
  homepage; a plain click asks first when there is work to lose,
  `onLeaveStudio`.) It
  fires `seqbaby:newset` for the shell, whose open-song slot has to clear
  with it (`app/NewSongButton.tsx`). Its per-track reader — `migrateTrackData`
  / `trackShellFor` / `loadTrackFromData` — is exported, because liveSet.js
  loads a track through exactly the same one.
- `liveSet.js` — the same session format written onto a **running** engine:
  `applyGlobalsInPlace`, `applyTrackInPlace` and `mergeSet`. history.js's
  in-place restore was the first two, and the compose panel's audition needed
  the same thing, so they live here and history.js owns only when. See the
  live merge section below.
- `lookahead.js` — `stretchLookAhead` / `restoreLookAhead`: Tone's lookahead
  raised to 1s while a mix deck is built, landed or ejected with the
  transport running, so a main-thread stall does not drop audio. See the mix
  section.
- `clips.js` — a pattern slot launched on ONE track (`launchClip`,
  `requestClipLaunch`, `stopClip`), the per-track step-count seeding the
  transport shares (`seedTrackCount`), arrange mode's bar-line work
  (`applyArrangementBar`, `advanceArrangement`, `seedArrangement`) and the
  arrangement recorder (`recordArrangementBar`). See the clips section.
- `arrangement.js` — a track's timeline of pattern blocks as arithmetic over
  plain arrays, **no imports**: `normalizeBlocks`, `blockAt`, `placeBlock`
  (cuts what it lands on), `writeBar` (the recorder), `remapSlots`,
  `chainToBlocks`. Tested in `test/arrangement.test.js`; songBuilder.js
  validates an agent's blocks through it.
- `pianoEditor.js` / `pianoView.js` / `pianoRoll.js` / `rollNotes.js` —
  the piano roll. `pianoEditor.js` is the editor itself (an FL Studio style
  roll, `createPianoEditor`), with two homes: `pianoView.js` is the
  instance in `#piano`, the fourth view, every pattern end to end;
  `pianoRoll.js` is the instance a track's `roll` button opens in a modal,
  on that track's current pattern, which is the piano roll on a phone.
  `rollNotes.js` reads a pattern's step arrays as a free list of notes and
  folds a list back, **no imports**, tested in `test/rollNotes.test.js`.
  See the piano roll section.
- `patternPicture.js` — a pattern as a picture (`patternSvg`): one pass of
  its notes, pitch against time, as an SVG the clip cells and the
  arrangement's blocks wear as a CSS mask. **No imports**; tested in
  `test/patternPicture.test.js`.
- `views.js` / `clipView.js` / `arrangeView.js` / `trackDetail.js` — the
  view switcher and the two views that are not the track list: the clip grid
  (tracks x slots) and the arrangement timeline, each with the selected
  track's own card under it (trackDetail.js, the card moved out of `#tracks`
  and back). Both are rebuilt whole from engine state on `seqbaby:clips` and
  the session events, only while open.
- `mix.js` / `mixView.js` / `mixPlan.js` — the mix: the fifth view, a channel
  strip per track, and a second song loaded onto deck B beside the open one
  with a crossfader between them. `mix.js` is the engine half (loading deck
  B, its scene and chain, the crossfader, the tempo, land / keep / eject),
  `mixView.js` the desk, `mixPlan.js` the arithmetic, **no imports**, tested
  in `test/mixPlan.test.js`. See the mix section.
- `automix.js` — the playlist and automix: songs in an order, each mixed
  into the next as it ends, on the mix's own decks. See the playlist section.
- `viewSplit.js` — the clip, arrangement, piano and mix views as two panes, one
  over the other: the view on top, the selected track's card (trackDetail.js)
  below, a handle between them dragged (or arrowed, double-click resets) to
  share the height. The section fills what the pinned bar and transport
  leave (`--sq-transport-h`, measured here), each pane scrolls on its own,
  and the split is a fraction per view per browser (`seqbaby.split.v1`).
  A view's toolbar is sticky at `--split-stick`, which viewSplit.js writes on
  the top pane on window scroll, resize and `seqbaby:view`: how far the
  pane's top has slid under the pinned transport (the window scrolls a
  little too), so the toolbar stays in sight below it. That is the fallback:
  the window should not scroll at all in these views, since `--split-trim`
  (measured by `fit`: whatever the page has under the section, the add-track
  row and the page's padding) comes off the section's height, and the
  section has no top padding, so a toolbar sits flush under the transport
  with the view scrolling beneath it.
- `engineData.js` / `soundDefaults.js` / `theoryData.js` — the engine as DATA,
  with **no imports** (engineData none at all; the other two only each other
  and constants.js): the engine catalog, the four sliders' labels per engine,
  every emulator panel's control list / ranges / defaults / presets and the
  granular controls (engineData); the fx rack, track params, filter, eq,
  compressor and euclid defaults (soundDefaults); the scales, chord types and
  note names (theoryData). The engine modules that owned these
  (catalog.js, hexop.js, guitar.js, bass.js, subbass.js, contagion.js,
  voices.js, fxRack.js, signal.js, track.js, euclid.js, theory.js) import
  their own tables back and re-export them, so every existing
  `import { GUITAR_DEFAULTS } from "./guitar.js"` still holds. `constants.js`
  is pure for the same reason (it no longer reads `window.woscillators`;
  `wosc` lives in voices.js) and holds the LFO keys, the automation targets
  and the gates over an engine KEY (`canModulateKey`, `canAutomateKey`,
  `voiceAutoKeysForEngineKey`), which lfo.js and automation.js hand a
  track's engine to. See the song builder section below for why.
- `songBuilder.js` — writing a song without a browser: builds the serialized
  session from calls (add a track, spell its steps, set its sound, put an LFO
  on it) validated against the tables above. Not imported by the engine; run
  by `mcp/server.mjs` and `test/songBuilder.test.js`. See its section.
- `miniNotation.js` / `strudel.js` / `codePanel.js` — Strudel.
  `miniNotation.js` is the mini-notation and the pattern algebra under it (no
  imports); `strudel.js` reads Strudel's JavaScript into
  tracks, and writes a song back out as Strudel (pure, for songBuilder.js's
  reason: it builds through songBuilder); `codePanel.js` is the studio's code
  drawer, which imports `strudel.js` only when it runs something. See the live
  code section.
- `sessionFormat.js` — the serialized-session format: `SET_VERSION` and
  `validateSet()`. No imports, deliberately: every other engine module
  touches the DOM or Tone at import time, and keeping this one pure is what
  lets `node --test` exercise it outside a browser. `applySet` calls it
  before its teardown, so a bad blob fails instead of emptying the session.
  Also `migrateLegacyNames` / `migrateTrackNames`, which undo the emulator
  rename on the way in — same reasoning, same test file.
- `patternSound.js` — p-lock: a track's sound stored per pattern, captured on
  the way out of a pattern and diff-applied on the way in.
- `history.js` / `historyStore.js` — undo/redo over the whole session. The store
  is the stack and the structural sharing that pays for it, and has **no
  imports** for `chanceGen.js`'s reasons; `history.js` is the engine half, and
  only the *when*: what a snapshot is taken from and when one is taken. Putting
  one back is `mergeSet` (liveSet.js). See the undo/redo section below.
- `jam.js` / `jamSync.js` / `jamActivity.js` — a jam: several studios holding
  one song. `jam.js` is the engine half — WHEN this studio has something to
  tell the room (history.js's event watch and settle, `serializeSet` as the
  thing compared) and HOW a peer's change is written onto a running sequencer
  (`mergeSet`). `jamSync.js` is the diff a peer is sent and the guard on
  applying one, with **no DOM** (`historyStore.js` is its one import) so
  `node --test` runs it. `jamActivity.js` reads that same diff back into a
  colour-coded border — which track, which knob, which pattern slot a peer's
  patch touched — so a border here and a peer's dot in the jam panel are
  always the same colour, from the same id, without the two agreeing on it.
  The room itself is the shell's (`app/JamPanel.tsx`). See the jam section.
- `batch.js` — `batch(fn)` / `deferred(name, subject, fn)`, **no imports**:
  the refreshes that walk every track (`refreshAllTrackOutputs`,
  `refreshOutputSelects`, `refreshCompSourceDropdowns`, `refreshNoiseBeds`)
  and a track's own `refreshParamIndicators` / `refreshPanelBadges` are held
  inside a batch and run once at its end. `applySet` wraps its remove / create
  / load loop in one: unbatched, an eight-track load ran 17 passes over every
  output and nine badge refreshes a track (measured ~1.15s, ~0.87s batched).
  Only that loop: the index resolution after it runs unbatched, as before.
  Tested in `test/batch.test.js`.
- `track.js` — track lifecycle (create/resize/clone), `shiftPattern` (the
  track head's ◂ ▸: a pattern rotated a step, or a beat with shift, every
  per-step array and lane moving with it, wrapping), and the track head's
  `copy` / `paste`: one page-wide clipboard holding a track's current pattern
  (`clonePattern`), pasted over the pattern another track is on. Notes and
  lanes travel; the sound (p-lock) stays the target's, and lanes its engine
  cannot play are dropped.
- `setRecorder.js` / `setFormat.js` — recorded live sets: the recorder
  (the transport's `set` button) and the replay the set player drives.
  `setFormat.js` is the format and its arithmetic, **no imports** but
  sessionFormat.js. See the live sets section.
- `bounce.js` — WAV render via MediaRecorder.
- `measure.js` — `measureSet(session)`: a session played with the master
  disconnected from the output, each section on its own, every track's meter
  read. For the compose panel's listen; it replaces the engine's session, so
  it only ever runs in the hidden `/studio?embed` frame.
- `buffers.js` — sample decode/normalize cache, `startSampleSource`.
- `wavetableEditor.js` — in-app wavetable frame editor for `wt:akwf`.
- `silverbox.js` — the silverbox circuit model: AudioWorklet processor source +
  registration + voice builder. See the silverbox section below.
- `contagion.js` — the contagion model, same shape: processor source string,
  Blob-URL registration, voice builder, and its panel key lists.
- `guitar.js` — the electric guitar: the whole rig (waveguide string, pickup,
  cab, and an amp that is a NAM capture of our own) in one AudioWorklet, plus the famous-tone
  table. Same file shape as the three above. See the guitar section below.
- `bass.js` — the electric bass, guitar.js's sibling: same waveguide, wound and
  stiffer, with a parallel dirt path, a rig compressor and an octaver.
- `subbass.js` — **subby**, the sub bass: a monophonic synth for the bottom two
  octaves, whose defining part is the parallel harmonics path that makes a 40Hz
  note audible on a speaker that cannot reproduce 40Hz, plus a 303 resonator
  band-split above the crossover so the acid never reaches the fundamental. See
  the subby section.
- `drone.js` — **drone**, after the Grone: an equation (bytebeat)
  oscillator into an MS-20 style filter, an LFO, a delay that runs backwards
  and a granular cloud, all in one AudioWorklet, with notes that latch. See
  the drone section.
- `vox.js` — **vox**, a singing voice: a glottal pulse through five
  formants, consonants run before the vowel, phrases sung a syllable a note,
  and a choir of copies per note, in one AudioWorklet. See the vox section.
  `voxPhonetic.js` is its lyric's English reader (CMUdict + letter-to-sound),
  pure, its dictionary fetched only when the phonetic box is ticked.
- `breath.js` — **breath**, the wind instruments: a reed, lips or a jet,
  a body of two formants, breath noise and a section of up to four players
  a note, additive, in one AudioWorklet. See the breath section.
- `lancet.js` — **lancet**, a snare drum synthesizer: seven models (analog,
  slap, modal, physical, fm, granular, blend) under four knobs and an fx
  amount, a velocity amount and a per-hit randomizer, in one AudioWorklet.
  See the lancet section.
- `halo.js` — **halo**, a cymbal synthesizer: four models (metal, fm, modal,
  noise) under four knobs, a strike, a bloom, a choke that makes the step's
  length a hi-hat's pedal, a mono-safe width and a per-hit variation, in one
  AudioWorklet. See the halo section.
- `siege.js` — **siege**, the bass drum synth, a siege engine for the low end: a
  sine under a pitch envelope, with a drive (a two-stage wavefolder or a
  clipper) AFTER the amplitude envelope, a 3-pole 30Hz low cut, gate mode
  and pitch lock, in one AudioWorklet. See the siege section.
- `ladder.js` — **ladder**, the transistor-ladder monosynth after the
  Minimoog: six-wave oscillators, a mixer that overloads the filter, the
  4-pole feedback ladder with the saturator in its loop, two contours, the
  mod wheel, mono low-note priority, in one AudioWorklet. See the ladder
  section.
- `oracle.js` — **oracle**, the poly analog after the Prophet-6: two
  morphing VCOs with slop, a sub, noise, an ADSR, a drive on the summed
  voices and a stereo chorus, six voices in one AudioWorklet. See the oracle
  section.
- `hellsine.js` — **hellsine**, a sine torn through a pedal chain: sines
  folded per voice, then on the sum a fuzz / clip / octave stage, a
  crusher, feedback around the drive, a gate keyed on the input and a
  mono-safe width, in one AudioWorklet. See the hellsine section.
- `hexop.js` — the hexop, same shape again, plus the 32-algorithm
  table, the panel's generated key lists and the preset voices. See the hexop
  section below.
- `euclid.js` — the euclidean rhythm generator behind the ring button beside the
  dice: Bjorklund proper (not the `(i*k)%n < k` shortcut, which lands on a
  rotation of the canonical pattern), its panel, and **live mode** — where the
  transport generates the track's rhythm instead of reading its steps, which is
  what makes the three counts modulatable. The ring is also an LFO shape
  (lfo.js). See the euclid section below.
- `chance.js` / `chanceGen.js` — the chance generator behind the die button
  beside the ring: a whole part (rhythm AND pitch) from probabilities, in the
  manner of Vermona's meloDICER. `chanceGen.js` is the generator proper and has
  **no imports**, for `sessionFormat.js`'s reasons; `chance.js` is the track and
  DOM half. See the chance section below.
- `stepSource.js` — `stepGateAt(t, idx)`: what a step plays, and which of the
  three things decided it — the written pattern, the euclid ring, or the chance
  generator. Also the exclusivity: a track has ONE rhythm source, so switching
  one generator on switches the other off (`setLiveGenerator`). transport.js and
  stepGrid.js ask this rather than asking a generator, and neither generator
  imports the other.
- `theory.js` / `meter.js` / `generate.js` / `curves.js` / `params.js` /
  `constants.js` / `dialogs.js` / `dom.js` / `icons.js` / `appApi.js` /
  `types.js` (JSDoc typedefs — data-model source of truth).

## Dev commands

```
npm run db:migrate:local   # once (and after a schema change): D1 schema into wrangler's local DB
npm run dev            # Next.js dev server on :3000, with local D1 / R2 (not jam or compose, see below)
npm run preview        # the real Worker build (OpenNext) under wrangler dev on :8787
npm run deploy         # build, apply new D1 migrations, deploy to Cloudflare
npm run cf-typegen     # regenerate cloudflare-env.d.ts after changing wrangler.jsonc
npm run legacy:dev     # pre-Next static Node server on :5173 (engine assets only)
npm test               # node --test: the pure modules (session format, chance gen,
                       #   version tree, song names, share card copy, the song builder, the jam diff,
                       #   song previews, a compose turn's change summary, grid avatars, the songs and people explorers,
                       #   the Strudel bridge, the reverb, the filter models, the guitar, the contagion,
                       #   the vox and its phonetic reader, the breath, the lancet, the halo, the prism, the repeat, the fuzz gun, the worklet stages, the vocoder,
                       #   the ladder, the oracle, the hellsine, the nam stage, the arrangement, the piano view's notes,
                       #   the data layer's access rules, auth, the Supabase importer,
                       #   the compose turn's polish pass and hearing notes, the OpenRouter client)
npm run compose:eval   # a fixed set of compose turns, run and scored (real tokens; see the compose section)
npm run mcp            # the MCP server on stdio (mcp/server.mjs) — an agent writes songs
```

Nothing has to be configured to run locally: `next dev` gets the Worker's
bindings from wrangler's local simulation (`initOpenNextCloudflareForDev` in
next.config.mjs), so D1 and R2 work with nothing deployed. The Durable
Objects do NOT: that simulation does not load `worker.ts`, so jam rooms and
compose jobs (and the `/api/jam` socket route, which is `worker.ts`'s) only
work under `npm run preview`, the real Worker build. Everything else works
under `next dev`. Run `npm run db:migrate:local` once first, or every page that reads
the database comes up empty (they never throw). Secrets go in `.dev.vars`
(see `.dev.vars.example`); auth email is written to a file under `.wrangler/`
by the local email simulation, and the path is printed in the dev log. The
engine modules themselves (`public/js`, the tests, the MCP server) need no
env.

## Audio signal chain (per track)

```
voice → filterNode → eqNode → compressor → fxRack → masterGain → masterLimiter → ctx.destination
                                              ↑           ↑            ↑
       per-track meterAnalyser taps fxRack.output         │   masterAnalyser taps masterGain (pre-limiter)
                                                          │
                            or, when t.out names an fx bus track, into that
                            track's BusVoice input and down its chain instead
```

- `filterNode` — native `BiquadFilterNode` (lowpass). `fireFilterEnv(t, time,
  duration)` schedules an ADSR sweep on `frequency`. For sampler voices the
  sustain extends to the buffer duration so the env shapes the whole sample.
- `eqNode` — `EQChain`: lowshelf 250Hz / peaking 600Hz / peaking 1.2kHz /
  peaking 3kHz / highshelf 5kHz (`EQ_BANDS` in signal.js — low/mid/high are the
  original three bands at their original frequencies; lomid/himid are new
  peaking bands either side of mid, defaulting to 0dB, so an old song with
  only the three original keys in `t.eq` sounds exactly as it did).
  Each band's frequency and (bells only) Q move too: `t.eq.<band>Freq` /
  `t.eq.<band>Q`, absent meaning the band's default (`EQ_BAND_DEFS`,
  `eqValue`, `EQ_KEYS` in soundDefaults.js), so an old song is unchanged.
  The panel is drawn, not sliders (`eqDraw.js`, Pro-Q style): a spectrum of
  the eq's output behind the curve (`eqAnalyser`, signal.js, made only while
  the graph is on screen), a coloured node per band (drag across for
  frequency, up/down for gain, shift fine, wheel or wider/narrower for a
  bell's Q, double-click resets), and a drag across empty space DRAWS the
  gains. The range inputs stay in the panel, hidden and excluded from the
  knobs, as the value: the graph writes them through their own `input`
  events and repaints on any `.value` write, so save, undo, p-lock, a jam
  and the right-click menu are unchanged.
  **Every eq key takes an LFO, a lane and a macro pad**, one key in three
  spellings: `.p-eq-<key>` / `eq_<key>` / `eq.<key>` (`eq_lomidQ`,
  `eq.highFreq`; `EQ_LFO_KEYS` / `EQ_AUTO_KEYS` / `eqKeyOfTarget` in
  constants.js), on any engine, a bus included: 13 targets, since a shelf has
  no Q. They drive the band's BiquadFilterNode (`eqParam`, lfo.js) and never
  `t.eq`, so the panel stays the base. A gain swings its ±18dB linearly (an
  ordinary audio-rate LFO); a frequency or a Q travels in OCTAVES
  (`eqToUnit` / `eqFromUnit`, soundDefaults.js): curved LFO keys, log lanes
  (the middle of a freq lane is ~630Hz, not 10kHz), and the inputs say
  `data-scale="log"`, which `controlUnit` / `unitToControl` (paramTargets.js)
  read for knob recording and the pads. An eq lane writes nothing stored, so
  `runAutomationForStep` hands a band back to the panel the step its lane
  stops playing (off, removed, another pattern), and `restoreLaneBases` on
  stop (`releaseEqLanes`). The graph draws what is HEARD: modMotion hands each
  driven input's `_motion` sink the live 0..1, the curve follows it, a small
  dot trails the handle, and the handle (dashed while driven) stays the base.
  The dot's right-click is the gain's menu; the freq / gain / Q readouts under
  the graph are each their own control's right-click. Tests:
  `test/eqMod.test.js`.
- `compressor` — `TrackCompressor`: native `DynamicsCompressorNode` (self) or
  an analyser-driven envelope follower ducking a pre-output gain (sidechain
  from any track's `voice.getOutputNode()`).
- `fxRack` — `FXRack`, serial chain in this order: **gain → vinyl → cassette → fuzz →
  ring mod → wave shaper → crush → auto-wah → chorus → phaser → flanger →
  pitch shift → harmonizer → talk box → vocoder → repeat → tape stop → fuzz gun → resonator → rotary → prism → nam → ott → pan → delay → shimmer → reverb → pump**. `defaultFxConfig()` keys match. That is
  the order of a song with no `fxConfig.order`; see the fx chain section below
  for a track's own order and a stage added more than once.
- **gain and pan are stages like any other** (one GainNode, one
  StereoPannerNode), so they go wherever the chain puts them. Their level
  control does nothing in the middle of its knob (`FX_STAGE_NEUTRAL`,
  constants.js), and `fxStageLevel` measures from there, so a stage is "on"
  only off centre. `gain` is what the amp's drive was: an input gain in front
  of every stage, which a reorderable chain made meaningless, so the amp keeps
  only `out` and `migrateAmpDrive` (sessionFormat.js) moves an old song's
  drive into a gain stage at the top of its chain. `pan` takes an LFO
  (auto-pan, `LFO_AMP_SCALE` 2: the knob's 0..1 is the panner's -1..1) and is
  Strudel's own `.pan`.
- **crush is a converter, not a rounding function** (`crusher.js`) — see the
  bitcrush section below.
- **prism is four effects in one stage** (`prism.js`) — see the prism section
  below.
- **repeat runs on the sequencer's clock** (`repeat.js`) — see the repeat
  section below.
- **reverb is a feedback delay network, not a convolver** (`reverb.js`) — see
  the reverb section below. Its wet/dry is still a `Tone.CrossFade`, so `wet`
  is the same Tone.Param an LFO connects to and a lane ramps.
- **The vinyl crackle and cassette hiss beds only play while the track plays.**
  Each is a looping noise source inside the rack, so left alone they sounded
  whenever the master bus was open: before the first play, after a keyboard
  note reopened the bus, and on a muted track. `vinylNoiseGate` /
  `cassetteHissGate` (fxRack.js, `setNoiseBedActive`) sit after the level gains
  the automation lanes ramp, and `refreshNoiseBeds` (signal.js)
  decides them from the transport plus mute / solo (`noiseBedActive`; a bus counts
  as playing when something audible feeds it). Called from play / stop, the mute
  and solo buttons, history restore, `applySet`, duplicate / remove track, and
  once when a rack is built. A note played by hand counts too: the computer
  keyboard holds the beds open per key (`holdNoiseBed` / `releaseNoiseBed`) and
  the sample auditions hold them for the sample's length, each closing a 1.5s
  tail after the note so a release is not cut off. A hand-played note goes
  through mute, so its hold does as well.
- Master bus: `masterGain` → the master chain (`master.js`: EQ, glue, drive,
  each out of the circuit until turned up) → `masterLimiter`
  (DynamicsCompressor as brickwall safety, threshold −2dB ratio 20) →
  destination. See the master chain section below.
- Where the rack's output goes is `t.out` — `"master"` or an fx bus track's id
  (`routeTrackOutput` in signal.js). See the fx bus section below. A share of
  it can ALSO go into a bus (`t.sends`, the same section).

## Bitcrush (`crusher.js`) — a converter, not a rounding function

The crush stage models the whole path through a converter that is too slow and
too short, because that is what "crushed" means:

```
in ──▶ S/H clock (rate) ──▶ quantiser (bits, clips at full scale) ──▶ out
           ▲                        no reconstruction filter
           └── one clock for every channel, free of the host's rate
```

- **The sample rate is the bigger half of the effect**, and it is what the
  stage was missing: it was `Tone.BitCrusher`, which quantises and nothing
  else. Quantisation alone is a noise floor — measured, 8 bits puts its
  harmonics 44dB under the signal and 4 bits 20dB under, ~6dB per bit, which is
  correct and which on a drum loop is hiss. What everyone means by crushed is
  the aliasing: decimate to 4kHz and a 3kHz tone folds down to 1kHz **louder
  than what is left of the original** (measured +9.5dB), off the harmonic
  series and out of tune with the track. With the clock at 8kHz a 1kHz tone
  grows images at 7k / 9k / 15k (−17 / −19 / −22dB, the zero-order hold's own
  sinc rolloff) and nothing at 5k, which is not an image of it.
- **The clock is free-running and fractional.** The hold period is almost never
  a whole number of host samples, so it is a phase accumulator and the input is
  read by linear interpolation at the instant the clock actually fires.
  Snapping ticks to host samples instead quantises the rate itself — at 48k you
  could only have 48000/n, so 24k, 16k, 12k and nothing in between up top — and
  puts jitter sidebands on everything. Measured: 8000Hz asked, 8000 delivered;
  7300 asked, 7300 delivered.
- **A converter clips at full scale**: past +FS there are no codes left. The
  levels are laid out as two's complement — 2^bits codes, mid-tread, −1 to
  1 − step — so negative full scale is one code further out than positive
  (measured at 8 bits: −1 and +0.992188), zero is a code, and digital silence
  stays silent. This is the one way an old song can sound different: a signal
  the rack's drive pushed past ±1 used to sail through the crusher and now
  clips, which is the accurate behaviour and the reason driving a crushed track
  reads as a converter overloading.
- **No anti-alias filter in, no reconstruction filter out**, deliberately. Both
  are what a good converter has and what the machines this sounds like did not;
  either one removes the effect.
- **It is a worklet because a sample-and-hold has state.** A WaveShaper is
  memoryless — it can quantise (that is all Tone's crusher is) but it can never
  hold a value across samples. Registered from a Blob URL by `loadWorklet()`
  with the engine worklets; if that fails the rack falls back to
  `Tone.BitCrusher` (quantise-only, which is exactly what this stage used to
  be) so the track is never silent — and `crushRateParam` is null on that path,
  which every write already checks.
- **Controls** — `wet` / `bits` / `rate` in `t.fxConfig.crush`. `rate` is a
  0..1 knob mapped exponentially to 250Hz..48kHz, in **hertz rather than a
  fraction of the host rate**, so a song does not change character between a
  44.1k machine and a 48k one; the top of the knob is one hold per host sample,
  which is no decimation at all, and reads `off` (`crushRateLabel`, through
  `setKnobReadout` — the number under the knob is a clock, not a fraction).
  Mod + automation as `crush_rate` / `fx.crush.rate`, both real AudioParams on
  the worklet node, so a swept clock ramps rather than stepping.
- **A song written before the clock has no `rate`, and gets 1** — no
  decimation, which is all the stage ever did. That default is written by
  `migrateCrushRate` in sessionFormat.js (with the emulator rename, and tested
  beside it) rather than where the value is read, because `applyCrush` takes
  partial configs — the automation lane sends bits alone — so an absent rate
  there means "leave it", not "1".
- **The wet/dry is the rack's own linear crossfade** now, not a Tone effect's
  equal-power one, matching every other parallel stage in the file (vinyl,
  cassette, fuzz, ring mod, shaper). For an effect whose output is correlated
  with its input, linear is what keeps the level put; equal power lifts it by
  up to 3dB in the middle of the knob.

## Reverb (`reverb.js`) — a tank, not an impulse response

A feedback delay network, and it replaced a convolution reverb for one reason:
**a convolution reverb's decay IS its impulse response**, so the decay knob
could not be turned without rendering `decay` seconds of noise through an
OfflineAudioContext and re-partitioning the convolver's FFT.

```
in ─ dc ─ predelay ─ 4 allpass diffusers ─┬─▶ 8 delay lines ─┬─▶ L
                                          │   damp · decay   │
                                          │   Hadamard mix   ├─▶ R
                                          └──────────────────┘
```

- **The decay is a coefficient.** A line of L samples keeps
  `10^(-3L/(T·sr))` of itself each lap, so a tail length is eight `pow()`
  calls when it moves and nothing at all when it does not. That is the whole
  point: see the clicks-and-timing section for what it replaced and what the
  numbers were.
- **The gain is per line, and it has to be.** The short lines come round more
  often, so one gain for all eight would give eight different decay times and a
  tail that changes colour as the short ones drop out.
- **The lengths are times, not sample counts**, rounded up to primes at
  construction: the same room at 44.1k and at 48k, and no two lines sharing a
  period, so the tank's modes spread instead of piling up. Measured: RT60 2.01s
  at 44.1k, 2.01s at 48k, 1.98s at 96k, all for a 2s decay.
- **The mixing matrix is an 8-point Hadamard**, applied as a butterfly — 24
  adds and a scale where the matrix is 64 multiplies. Orthonormal, which is
  what makes the energy the lines lose exactly the energy the coefficients
  asked them to lose. With a matrix that is not, the gains mean nothing and the
  tank either dies early or runs away.
- **Damping is one pole per line, inside the loop.** Its DC gain is 1, so it
  does not touch the decay the coefficients ask for — but it still takes the
  top off a little further every lap, and the broadband tail comes out about
  12% short. Flat across 0.35..8s, so the coefficients are computed for a
  target `DECAY_COMP` longer and the knob then reads true: measured, RT60
  tracks the knob within 1% from 0.35s to 8s. Below ~0.3s it stops holding (the
  long lines are damped so hard the short ones carry the tail, which runs
  long), so 0.2s asks for 0.25s. Pinned in the tests rather than fixed — the
  alternative is line lengths that make every longer setting sound like a
  smaller room.
- **Sweeping the decay must not sweep the volume.** A tank holds more energy
  the longer it holds it, worth a full 6dB across the knob, and the convolution
  reverb this replaces was normalized per impulse response and did not do that
  — every saved song's wet setting was chosen against that. So the output trim
  moves with the decay (`LEVEL_EXP`, measured rather than derived: the
  ideal-delay-line model says amplitude should go as `sqrt(decay)` and the
  damping flattens it to nearly a fifth of that). Measured, the wet level now
  varies under 1dB across the whole range. The trim is **ramped, not stepped** —
  the coefficients may jump, since changing how fast a signal is decaying is
  not a discontinuity in it, but a gain on the output may not.
- **The read heads wander.** Without it the tank is a bank of fixed resonators
  and a long tail rings on a chord of its own modes; half a millisecond at well
  under a hertz smears them, on mutually prime-ish rates so the eight never
  line up.
- **The wet/dry stays a `Tone.CrossFade`**, deliberately. `wet` is then the
  same equal-power Tone.Param an LFO connected to (`rack.reverbCross.fade`) and
  an automation lane ramped, so every saved song's reverb balance is exactly
  what it was. Only the box between `a` and `b` changed.
- **The idle skip counts silent INPUT as well as silent output**, and that is
  not an optimisation detail — keying it off the output alone swallowed the
  tail of every sound arriving after a pause. A sample can be sitting in the
  predelay or partway down a line with the output still silent, so the block
  carrying a new sound was processed, the next had no input, the output had not
  caught up, and the tank was skipped from there on. The threshold is well past
  the longest path through it (predelay + longest line, ~90ms).
- **`process()` never returns false.** A processor that does is finished for
  good, and a reverb that retired itself during a quiet passage would be gone
  for the rest of the session.
- **Loading** — same Blob-URL registration as the engine worklets, from
  `loadWorklet()` in transport.js. A failure falls back to `Tone.Reverb` with
  the throttle that used to be the only thing standing between a decay lane and
  a 180ms frame, so a track never loses its tail.
- `reverb.js` is importable from Node (no DOM, no Tone), which is what lets
  `test/reverb.test.js` render the tank and measure all of the above.

## Prism (`prism.js`) — a four-module console in one rack stage

Four effects, side by side or in series, each module a choice of five
characters and one amount knob, with five knobs shared between them. The modules are voiced to be
stacked: a drive for a doubler after it, an echo a tape texture then wears
down. Not a model of any particular pedal; the characters are reasoned
versions of what their names say.

```
in ─▶ CHARACTER ─▶ MOVEMENT ─▶ DIFFUSION ─▶ TEXTURE ─▶ TILT ─▶ out
      drive        doubler     cascade      filter
      sweeten      vibrato     reels        squash
      fuzz         phaser      space        cassette
      howl         tremolo     collage      broken
      swell        pitch       reverse      interference
```

- **Config** is `t.fxConfig.prism`: `wet` (the mix, the stage's level key),
  `char` / `move` / `diff` / `tex` (the four amounts), `charmode` /
  `movemode` / `diffmode` / `texmode` (the characters, by name, from
  `PRISM_MODES` in soundDefaults.js), and `tilt` / `rate` / `time` / `sens` /
  `drift`. Every knob is 0..1 and a k-rate AudioParam on the node, so one list
  (`PRISM_KNOBS`) spells all three namespaces: `fx-prism-<k>`, `prism_<k>`,
  `fx.prism.<k>`. The mix is the rack's linear crossfade around the node
  (`prismWetBus`), like crush.
- **The row is laid out as the console** (`.sq-prism`, studioMarkup.ts): the
  mix and how the modules run on top, then a numbered, coloured line per
  module (which character, its `amount`, and the one knob that is only its:
  movement's `rate`, diffusion's `time`), then `all`: tilt, sens, drift. The
  sign between two modules is the routing (`+` side by side, an arrow in a
  chain, CSS `:has()` on the route select). The controls keep their classes,
  so nothing that finds one by class changed, a copy (`prism#2`) included.
- **Two routings** (`route`, the row's first select; `PRISM_ROUTES`, and
  `PRISM_SELECTS` is the four characters plus it). `split`, the default:
  every module works on the INPUT alone and what each did to it is added up
  (`x = dry + Σ (module(dry) - dry) × amount`), so the echo is not an echo of
  the fuzz. `chain`: each feeds the next, as the diagram is drawn. One module
  alone is identical either way (tested). The routing rides fifth in the
  `modes` message (`prismNodeModes`), switched at once. A prism config with
  no `route` was written when there was only the chain, and
  `migratePrismRoute` (sessionFormat.js) says so, copies (`prism#2`),
  `baseSound` and locked patterns included.
- **A module at amount 0 is out of the circuit** and costs nothing; its state is
  cleared when it comes back, so an old echo cannot replay. The first fifth of
  an amount is a crossfade from clean. On `pitch` the amount picks the interval
  (−12, −7, −5, +5, +7, +12), so that module is fully in almost at once.
- **A character change fades the module out, swaps, fades back** (12ms each
  way) and clears its buffers. The modes are a `postMessage`, never a rebuild.
- **Every noise it makes follows its input**: the cassette hiss, the
  interference static, the howl's feedback are scaled by an envelope of the
  signal, so silence in is silence out (tested, all characters at full).
- **The idle skip waits out the longest buffer** (3.4s) on silent input AND
  needs silent output, so a 12s space tail is never cut. The diffusion buffers
  are allocated the first time that module is switched on, not per track.
- **space's tail reads true**: the in-loop damping shortens the tail, so the
  coefficients use a measured `SPACE_COMP` by knob position (within ~10% from
  0.5 to 12s, pinned in `test/prism.test.js`).
- **Partial configs** (a sparse song, a session load assigning the stage whole)
  are filled from the defaults by `applyPrism`, and the filled fields go to the
  node too, so the panel and the node hold the same numbers.
- Loading: Blob-URL registration from `loadWorklet()`; if it fails the stage
  passes the signal through (`prismParams` empty, every write checks).

## Vocoder (`vocoder.js`) — the track speaks through a carrier the stage makes

A channel vocoder as one rack stage. The track it is on is the voice (the
modulator); the carrier is made inside the node, so it needs no second track.

```
track ─┬─▶ 16 band-passes ─▶ 16 envelope followers ─┐
       │   CARRIER ─▶ 16 band-passes (formant) ─────×──▶ Σ ─▶ out
       │   saw / pulse / noise, on the track's notes
       └─▶ high-pass at 5kHz ─ hiss ───────────────────▶ ┘
```

- **The carrier plays the track's own notes.** The transport and the
  keyboard post every note they fire to the rack (`FXRack.notes(midis,
  time)`, forwarded to copies' sub-racks, posted whether or not the stage is
  in the chain), and the processor takes each chord at the instant it lands:
  up to six notes, notes posted for the same instant joined into one chord, a
  later one replacing it. No note-off: the voice's envelope is the gate.
  `notes: "fixed"` holds C3 instead, and follow is C3 until a note arrives
  (a bus has none). `pitch` moves either by ±24 semitones.
- **Sixteen bands, 110Hz to 7.5kHz, a constant ratio apart**, two cascaded
  band-passes a band on both sides. `sharp` is their Q (2.2 to 15).
  `formant` moves the carrier's bands against the voice's, an octave either
  way. The follower's attack is 2ms; `release` is 8 to 400ms.
- **The carrier is tilted towards equal energy a band** (a saw falls, noise
  through constant-Q bands rises), so the output follows the voice's
  spectrum, and a trim per carrier keeps the output near the input's level
  (measured in Node: within 6dB on every carrier, pinned in the test). A
  knee from 0.9 keeps it under full scale.
- **`hiss`** passes the voice above 5kHz straight through: consonants have
  no pitch, and a pitched carrier cannot say them.
- **Mono inside**: the voice is summed for the analysis and the result goes
  to both sides. `detune` is a second oscillator a note, up to ±22 cents.
- **Idle costs nothing**: two seconds without input and the block is
  skipped, state cleared. The input check reads every sample: sampling it
  every eighth read a 9kHz tone at 48kHz as silence.
- **Config** is `t.fxConfig.vocoder`: `wet` (the rack's linear crossfade
  around the node, the stage's level key), `carrier` / `notes`
  (`VOCODER_SELECTS`, a `set` message compared with what the node was last
  told), and `VOCODER_KNOBS` (pitch, formant, sharp, release, hiss, detune),
  each a 0..1 k-rate AudioParam: `fx-vocoder-<k>` / `vocoder_<k>` /
  `fx.vocoder.<k>`. Copies, p-lock, save, undo, a jam, the song builder
  (`setFx`) and code (`.fx('vocoder.carrier', 'noise')`) carry it with no
  code of their own.
- **Another track as the carrier** (`carrier: "track"`, the classic synth
  under a voice). Which track is the TRACK's, not the stage's: `t.vocSrc` (a
  track id, "" for none) and `t.vocHide`, like `out` outside p-lock and
  shared by the stage and its copies. Serialized as `vocSourceIndex` /
  `vocHide`, a track INDEX for `outIndex`'s reason, only when set
  (`vocoderRefs` / `resolveVocoderRefs`, session.js), and resolved wherever
  `outIndex` is: `applySet`, `mergeSet`'s third pass, a mix deck's
  `finishLoad`; `duplicateTrack` copies them. The tap is the source's
  `fxRack.switchGain` (after its filter and fx, before its gate) into
  `rack.vocoderCarrierIn`, the node's second input, fanned to each copy's
  sub-rack; `syncVocoderCarriers` (signal.js, from `routeTrackOutput`, so
  after any rebuild or merge) makes the connections agree and refuses a
  source the track already feeds (`wouldFeedback`). The track's notes do not
  move it; a silent carrier is silence; with no track picked the stage plays
  its own saw. `hide it` shuts the source's `rack.gate` (cue.js's
  `carrierHidden`, beside the cue's own use of that gate), so it is heard
  through the vocoder only, its meter and sends included. The row's `from`
  select and `hide it` box (`.sq-voc__source` / `.sq-voc__hide`, shown by CSS
  only while the carrier is a track; one delegated listener in `wireFxPanel`,
  `setVocoderSource`) are filled by `refreshVocoderSourceDropdowns`, which
  `refreshCompSourceDropdowns` calls and which prunes a source that has gone.
  The builder: `setFx(song, i, "vocoder", {carrier: "track", source: <track
  index>, hide: true})`. Code keeps a source across a run but cannot name
  one.
- Reasoned, not measured against any hardware.
- `test/vocoder.test.js` renders the processor in Node: the carrier on the
  posted note and not the voice's pitch, chords, a note landing at its own
  time, fixed and pitch, the level per carrier, release, the voice's vowels
  coming through, formant, hiss, sharp, silence, the markup and the builder.
- Loading: Blob-URL registration from `loadWorklet()`; a failure passes the
  signal through (`vocoderParams` empty, every write checks).

## Repeat (`repeat.js`) — a beat repeat and a slicer, on the transport's grid

One rack stage, two characters (`mode`), both of which only mean anything on
the beat:

```
repeat   every INTERVAL, at OFFSET into it, with CHANCE: capture GRID of the
         track and repeat it for GATE. PITCH drops each repeat, DECAY fades
         each one, VARY lets a trigger pick a grid either side of the knob.
slice    cut the track into GRID slices as it plays; at each, with CHANCE,
         swap it for a DIFFERENT slice of the INTERVAL before, held for GATE.
         VARY plays some backwards, PITCH transposes them, DECAY chops them.
```

- **The clock is the transport's**, not the stage's own: the scheduler posts
  every step it schedules to every rack (`FXRack.clockStep`: the step's grid
  time, `state.tick`, the step length), ahead of time as it does notes, and
  `stopPlayback` posts a stop (`clockStop`). The processor queues them, snaps
  its step position to each at the exact frame it lands, and integrates
  between. So the grid is the sequencer's sample for sample, a tempo change
  lands on the next step, and a jam's shared start tick lines repeats up
  across screens. Posted whether or not the stage is in the chain, so it
  knows where the bar is the moment it is switched on. No clock for four
  steps: the stage lets go and passes its input.
- **Unswung, and 16 steps to a bar.** The interval and gate are counted in
  steps of `state.tick`, so in 7/8 an interval of 16 steps is not a bar.
- **Every decision is a hash of (step, which)**, the chance generator's and
  the random square's bargain: the same song repeats the same way every time.
  A slice swap never picks the slice that would have played anyway.
- **Insert, not mix**: the node's output is the input except while a repeat
  holds, so the rack's linear crossfade (`repeatWetBus`) makes `wet` 1 an
  insert and less a mix over it.
- **Pitch is -24..+24 semitones, the middle of the knob 0**: per repeat
  (cumulative, capped at ±48) on `repeat`, per swapped slice on `slice`.
  Pitched up, a pass reads faster than the slice lasts, so it loops the slice
  (faded at each loop point) rather than reading past what was recorded. A
  song written when the knob was 0..12 down has no `pitchV`; `migrateRepeatPitch`
  (sessionFormat.js) rewrites its pitch and the lanes on it.
- **Every edge is faded (2ms)**: slice heads and tails, entering and leaving a
  run, a mode switch (fade out, swap, carry on). A repeat is a loop point in
  the middle of a waveform.
- **The discrete knobs are 0..1 AudioParams that pick from lists**
  (`REPEAT_GRID` / `REPEAT_INTERVAL` / `REPEAT_GATE` in soundDefaults.js,
  joined into the processor source as a prelude so the readouts and the
  processor share one table). Read when a decision is made, so an LFO on the
  grid is a ratchet that speeds up and slows down, and a lane on the chance
  is a fill. One list, three namespaces: `fx-repeat-<k>`, `repeat_<k>`,
  `fx.repeat.<k>` (`REPEAT_KNOBS`).
- **The buffer is 10s of stereo, made on the first audio**, not per track.
  It bounds how far back a slice can reach (a swap that would need more, or
  more than has been recorded since the stage came on, plays the input) and
  how long a repeat can hold.
- `test/repeat.test.js` renders the processor in Node with a simulated clock:
  the wire when stopped, which steps sound like which, decay and pitch per
  repeat, determinism, every slice swapped for a different one, reverse,
  chop, letting go on stop, no clicks across a mode switch.
- Loading: Blob-URL registration from `loadWorklet()`; a failure passes the
  signal through (`repeatParams` empty, every write checks).
- **A mode select is compared with what the node was last told**
  (`_repeatMode`, and `_prismModes` for the prism), not with the config: the
  panel writes `t.fxConfig`, which IS `rack.config`, before calling
  `applyRepeat` / `applyPrism`, so comparing the two never saw a change. That
  is how prism's character selects reached the node only at build time.

## Fuzz gun (`fuzzgun.js`) — the track fired as shots, on the transport's grid

```
in ─▶ FUZZ (asymmetric + rectified octave, 2x) ─▶ ZAP (svf lowpass, falling)
     ─▶ LASER (ring mod, falling) ─▶ dc ─▶ GATE (shots) ─▶ out
```

- **Shots on the sequencer's clock**: the same `clockStep` / `clockStop`
  messages the repeat stage takes (`FXRack.clockStep` posts to both). A shot
  is `rate` long (`FUZZGUN_RATES`, 1/64 to a quarter, in steps), open for
  `0.06 + 0.94 × gate` of it, its edges faded 1.2ms. Shots count from the
  global tick, so a pattern lines up with the bar. With no clock for four
  steps (stopped, a key played by hand) it free-runs at the last tempo it
  heard, 120 until it has heard one.
- **`pattern`** (`FUZZGUN_PATTERNS`, a `pattern` message): which shots of a
  cycle fire, steady / gallop / double / triple / pulse / stagger.
  **`spray`**: a hash of the shot's number skips up to 60% of them and
  wobbles the zap of the rest, so a song fires the same shots every time.
- **The fuzz holds its level**: gain `10^(2.4 × fuzz)` with a bias for even
  harmonics, the rectified octave blended by `octave`, divided back out by
  what it does to a -10dB sine. 2x on a midpoint, averaged.
- **The zap** is a TPT svf lowpass that starts `6 × zap` octaves above
  `tone` (250Hz..11kHz) and falls with a time constant of 4ms..0.4s
  (`sweep`), its resonance rising with `zap`, the peak partly taken back
  out. **The laser** is a ring modulator whose carrier falls with it, from
  ~4kHz to 90Hz.
- **The DC blocker is before the gate**, or a shut shot is a blocker
  settling, not silence. Insert, not mix: silence between shots at wet 1,
  the rack's linear crossfade (`fuzzgunWetBus`) below that.
- Knobs `rate gate fuzz octave zap sweep laser tone spray` (`FUZZGUN_KNOBS`),
  each a 0..1 k-rate AudioParam: `fx-fuzzgun-<k>` / `fuzzgun_<k>` /
  `fx.fuzzgun.<k>`; `fuzzgun` / `fx.fuzzgun` the wet. Copies, p-lock, save,
  undo, a jam, the builder (`setFx(song, i, "fuzzgun", {...})`) and code
  (`.fx('fuzzgun.zap', 0.8)`) carry it with no code of their own.
- Reasoned, not measured against any pedal or record. `test/fuzzgun.test.js`
  renders the processor in Node with a simulated clock.
- Loading: Blob-URL registration from `loadWorklet()`; a failure passes the
  signal through (`fuzzgunParams` empty, every write checks).

## The worklet stages (`fxStageSpecs.js` + `stageSources.js` + `workletStages.js`)

Nine rack stages that share one path through the app, so a tenth is a table
entry and a processor rather than fifteen files of wiring:

| stage | what it does | clock / notes |
|---|---|---|
| `tapestop` | the track slows to a halt and spins back up, every N bars landing on the bar line, or on the `brake` knob | clock |
| `pump` | the level shaped on the beat: duck, gate, saw, ramp, trance | clock |
| `resonator` | up to eight tuned comb strings the track strikes, on its notes or fixed, stacked by a chord select | notes |
| `harmonizer` | two pitch-shifted voices, in the song's key on the track's notes, or fixed semitones | notes + scale |
| `ott` | three bands (split so they always sum back) compressed down above -20dB and up below -32dB | |
| `flanger` | two analog delay lines swept against the track, regeneration, a long delay for doubling | |
| `rotary` | a horn and a drum spinning with a rotor's inertia, level and doppler per mic | |
| `shimmer` | a four-line FDN with a pitch shifter in a second feedback path: the tail climbs | |
| `talkbox` | three formants on a vowel knob, or a new vowel each step (`seq`), gliding | clock |

- **The spec is the source** (`WORKLET_STAGE_SPECS`): each knob's default,
  label and tooltip, each select's options, `clock` / `notes` / `scale`, the
  title colour. From it come the defaults (`workletStageDefaults`, spread
  into `defaultFxConfig`), the LFO and lane targets and labels (constants.js),
  the right-click menu's labels and descriptions (paramTargets.js), the song
  builder's select checks, and **the panel row**: `workletStageRowHtml` makes
  it and `installStageRows` puts it into `#track-template` before the first
  track is drawn (renderTrack), after the row of the stage before it in the
  chain. The markup in studioMarkup.ts does not have these rows.
- **In the rack** each is `rack.ws[key] = {in, node, wet, dry, sum, params}`,
  the shape crush and prism have, `wet` the linear crossfade. `applyStage(key,
  cfg)` is the one apply method (FX_APPLY names `applyStage_<key>`, defined in
  a loop on the prototype); selects go as one `set` message, compared with
  what the node was last told. `clockStep` / `clockStop` reach the clocked
  ones, `notes` the note ones, with the song's scale as a 12-bit mask
  (`setStageScaleSource`, transport.js). LFO (`<key>` / `<key>_<knob>`) and
  lane (`fx.<key>` / `fx.<key>.<knob>`) lookups are generic over `rack.ws`.
- **One Blob URL registers all nine** (`loadWorkletStages`, from
  `loadWorklet()`); each processor is wrapped in its own block so their
  helpers cannot collide, after a shared prelude (`STAGE_PRELUDE`: the step
  clock, a notes queue, the selects, `tick()`).
- **The clocked processors count frames with the worklet's `currentFrame`**,
  as repeat.js does: the clock's times are the context's, and a frame count
  from when the node was made is off by however long the context had been
  running. The fuzz gun had that bug and looked right only because it
  free-runs at 120 when no clock syncs it.
- **The harmonizer's window is an even number of the note's periods**
  (`onChord`): a two-tap shifter whose half window is an odd number of
  half-periods cancels the shifted note outright.
- **The flanger is after the Dynacord TAM 21** (it was a sine-swept native
  delay). What is known of the machine is its panel (two lines, short / long
  delay, regeneration, a manual knob, a triangle sweep with depth, an envelope
  follower) and an effect path of 30Hz..12.5kHz; the delay times, the overload
  and the regeneration's top are reasoned. The sweep is a straight line in the
  LOG of the delay (it moves the lines' clock), 0.35..12ms on `flange`,
  12..50ms on `double` where a full depth covers 0.15 of it; the band limits
  and a soft clip sit inside the loop; `fbk` tops out at a loop gain of 0.984,
  so a howl always dies; `phase` minus turns the delayed signal over; `width`
  is the right line's phase against the left's. `rate` and `fbk` keep the old
  keys and the old Hz. `migrateFlanger` (sessionFormat.js, keyed on `mode`
  being absent) gives a sound that used the old one its range and mono sweep,
  and an unused one the new defaults (`NEW_FLANGER`, held to the spec by a
  test).
- **The shimmer's climb is highpassed and lowpassed** inside its loop, and
  fed into the tank along a vector that is not a mode of the Hadamard mix: a
  uniform vector only ever visits two lines, and DC went round and locked up.
- Reasoned, not measured against any unit. `test/workletStages.test.js`
  renders each processor in Node: silence, bounds at every knob up, and what
  each one claims (the stop's pitch and silence on the bar line and the
  brake, the duck and the gate, the strings' pitch, a fixed fifth and a
  scale third, OTT up / down / flat, the rotor's tremolo, the shimmer's climb
  and death, the vowels and the step sequence, the flanger's notches, sweep,
  polarity, width, howl and range change).

## NAM (`nam.js`) — a Neural Amp Modeler capture as a rack stage

The `nam amp` row's `load .nam` reads a capture (an amp or pedal someone
trained with NAM, their own or one shared with them) and runs it on the track.

```
in ─ input gain ─┬─▶ MODEL ─▶ normalize ─▶ gate ─▶ bass / mid / treble ─▶ output ─▶ CAB ─▶ wet
                 └─▶ gate detector ───────────┘                     (ConvolverNode)
```

- **Nobody else's captures ship**: they belong to whoever trained them. The
  row's `pick an amp…` select (`.sq-nam__pick`) lists seqbaby's own twelve
  (seven guitar in `namAmps.js`, five bass in `namBassAmps.js`), trained on `scripts/nam-amps/ampsim.c`, a component-level
  simulation (its README has the steps); picking one also sets its cab when
  the cab is off. What is kept is
  `fxConfig.nam.model = {name, arch, cfg, sr, loud, n, w}`, `w` the weights
  as base64 float32 (~75KB for a standard model; the JSON is ~400KB), so
  save, undo, p-lock, a patch and a jam carry it. Strudel export skips it
  (a run leaves it alone), the song builder refuses to set one, and the MCP
  `export_song` leaves the weights out.
- **What it reads** (`packNamModel`, every weight count checked): every
  WaveNet NAM writes, A1 and A2 (NAM's generic WaveNet: a kernel size,
  activation and gating mode (none / gated / blended) per layer, bottleneck,
  grouped convolutions, layer 1x1 and head 1x1 on or off, FiLM at any of its
  eight places, a head rechannel with its own kernel and dilation, a
  post-stack head, a condition model in front), LSTM, Linear, and a
  SlimmableContainer's largest submodel (how A2 ships: lite and
  full). Mono in and out only. Weight order is NeuralAmpModelerCore's
  (grouped weights laid out dense, block-diagonal); "Tanh" is its fast tanh,
  as the plugin runs it, and a gate's Sigmoid the exact one, as the core
  runs it. The spec is `{v: 2, arrays, head, cond}` (`normWN` reads a song
  saved with the A1 spec the same; `wnCount` counts its weights; both are
  written into the processor source with `String(fn)`, so one copy). One
  builder (`buildWaveNet`) runs A1 and A2 on the kernel's memory, or on a
  plain Float32Array with the same loops in JS (`jsKernel`) where SIMD is
  missing.
- **The WaveNet runs in WebAssembly SIMD inside the worklet** (not a Worker:
  a thread hop per block would add latency). `scripts/nam-kernel.wat`, built
  into `namKernel.js` by `scripts/make-nam-kernel.mjs` (needs wabt, only to
  rebuild): matrix-times-block accumulate, bias set, fast tanh, add. JS keeps
  the orchestration and the less common activations. Measured in Node, a
  standard model is ~7% of a core at 48kHz against ~140% in plain JS, which
  stays as the fallback where SIMD is missing (the row says so).
- **Run at the model's rate**: at another context rate the input is
  resampled to it and back (Catmull-Rom, `RateBridge`), and the row says so.
- Prewarmed on load (receptive field, or 0.5s for an LSTM), swapped under a
  10ms fade, normalized to -18dB by the file's loudness (`norm`), gated by
  the input, then a three-band tone stack and the output.
- Knobs `input output gate bass mid treble mic cabmix` (`NAM_KNOBS`), each a 0..1
  AudioParam: `fx-nam-<k>` / `nam_<k>` / `fx.nam.<k>`; `nam` / `fx.nam` the
  wet. A reset keeps the capture.
- **The cab** (`cab`, `NAM_CABS`): off (the default, so a full-rig capture
  is left alone), eight built-in cabs, or `file`, an impulse response .wav
  loaded with the row's `load IR` (`packNamIR`: mono, silent tail cut, at
  most 0.5s, kept as base64 float32 in `fxConfig.nam.ir`). The built-in
  cabs' impulse responses are made in JS from the guitar's and bass's own
  cab filters (`namCabImpulse`, the same numbers as guitar.js / bass.js at
  their default mic). Every response is scaled to unity power over 80Hz..6kHz
  (`unitEnergy`), so a cab changes the tone and not the level; unit energy
  measured 4-5dB louder on a real capture. A loaded IR at another rate is
  resampled to the context's (`namIRAt`, linear). It is a native
  ConvolverNode between the worklet and the wet bus, a new one swapped in
  under the rack's fade on a change (`_namSyncCab`). The song builder takes
  a built-in cab, not `file` or an IR.
- **Mic position and blend** (`mic`, `cabmix`, shown only while a cab is on):
  after the convolver, a presence bell at 3.2kHz (±6dB) and a lowpass whose
  corner runs linearly from 1.5kHz to 28.5kHz (`namMicCurve`), so the middle
  of the knob leaves the cab as it is, down is the cone's edge (darker), up
  its centre (brighter); then the cab crossfaded with the uncabbed capture.
  Each knob is a ConstantSource's offset wired into those filters and gains,
  so both are AudioParams in `namParams` like the worklet's knobs and take an
  LFO, a lane and a pad (`NAM_KNOBS` has all eight, `NAM_NODE_KNOBS` the six
  on the worklet). They work on built-in cabs and loaded IRs alike.
- **A capture and an IR are files a person loads**, kept whole in the song,
  so anyone opening it hears them. `applyNam` keeps only a model or IR that
  carries its weights (`w`); one without is dropped and the stage stays
  empty.
- **A capture takes the instrument's own amp out by itself** (`namRig.js`):
  while a guitar or bass track has a nam stage (or a copy) with a capture
  and wet above zero (`namOwnsRig`), the voice plays as a DI
  (`setRigBypass` on DrumSynthVoice, the builders' `setRigDi`: amp di and
  cab di posted to the worklet, re-applied on a rebuild) and the panel's
  amp and cab rows (`data-rig`) are greyed and disabled with a line saying
  why. `t.params` keeps the picked amp and cab, so wet at zero or the
  capture unloaded puts them back. `syncNamRig` runs from
  `refreshPanelBadges` (panel edits, loads, p-lock) and `routeTrackOutput`
  (every rebuild). The guitar's `di` amp had never reached its worklet
  (`AMP_IDX` lacked it and fell back to brit); it does now. Both rigs keep
  `di` in their own amp / cab selects too.
- `test/nam.test.js` holds the builders to two naive references: the A1 one
  (`test/namRef.mjs`, WaveNet tanh / gated / relu / standard-sized, LSTM,
  Linear) and a line-by-line transliteration of NAM's generic WaveNet
  (`test/namRefA2.mjs`): NAM's released A2 shape (and its slimmable
  container), and one model with every A2 feature at once, plain JS and
  SIMD alike. The everything-model is scaled so its output follows its
  input (asserted), since a model that only rode a DC level passed with its
  FiLM shifts, blend and head dilation broken. Renders the processor in
  Node. NAM's own example models (A2.nam, wavenet_a2_feature_test.nam,
  wavenet_condition_dsp.nam, slimmable_wavenet.nam, the LSTM) and the
  suite's own A1, A2 and every-feature models were checked by hand against
  NeuralAmpModelerCore's C++ itself (built with a small harness, fast tanh
  on as the plugin has it): every one within float32 rounding, under 3e-6
  of the peak, plain JS and SIMD. Not in the suite: it needs the C++ built.
  Checked against NAM's own example models by hand, not in the suite.

## Analog filter models (`filterModels.js`) — eight characters on the filter control

The filter control's `type` (`t.filter.type`) is one of the plain
BiquadFilterNode shapes (lowpass/highpass/bandpass/notch — unchanged, native)
or one of eight analog-modeled characters — `fat`, `crisp`, `squelch`,
`edge`, `poly`, `velvet`, `scream`, `growl` — run through an AudioWorklet
insert effect standing in for the biquad. Same two knobs (cut, reson) as
every other filter type; only the shape of the response differs.

```
ladder family (fat, crisp, squelch, edge, poly):
  in → [x − k·sat(feedback)] → N one-pole TPT stages (3 or 4) → out
                     ▲                                    │
                     └──────────── feedback tap ───────────┘
svf family (velvet, scream, growl):
  in → [pre-drive, growl/scream only] → 1 or 2 cascaded TPT SVF stages → out
```

- **Two DSP families, not eight separate ones**, because that is what the
  circuits actually are: Moog, Roland's IR3109, the ARP 2600/4072 and the
  CEM3320/SSM2040 chip ladders are all feedback ladders — a saturator INSIDE
  the resonance feedback path, the same structure as `silverbox.js`'s VCF —
  while the Oberheim SEM, Korg MS-20 and Steiner-Parker are state-variable
  designs, the same topology-preserving SVF as `contagion.js`'s `svf()`,
  reused here nearly verbatim (cascaded to 4-pole by running two stages in
  series with `sqrt(Q)` split across them, exactly as contagion's own 4-pole
  mode does, so the two stages' peaks don't multiply).
- **That split is real circuit behavior, not a naming convenience.** A
  feedback ladder's resonance costs passband level as it climbs — the
  saturator inside the loop eats it, the same reasoning silverbox's own docs
  give for "the passband loses level as resonance goes up." An SVF's
  resonance does not cost bass that way; that's why the gentler, smoother
  characters (`velvet`) sit in the SVF family and not the ladder one. A
  BiquadFilterNode-plus-waveshaper approximation can match a slope but not
  this — the saturator has to be inside the feedback path.
- **`squelch` reuses silverbox's own filter**, not a fresh derivation: its
  description (18dB/oct-ish diode ladder, the squelchy acid sound) IS
  silverbox's documented VCF, so `squelch` is a 3-pole ladder with silverbox's
  exact asymmetric diode clip (`f≥0 ? f/(1+0.6f) : f/(1-1.1f)`) and its
  `k = 7.2·resonance` feedback scale. The other four ladder characters are
  4-pole (24dB), differing in saturation curve and how much of the resonant
  bass loss each claws back with makeup gain — `fat` claws back the least
  (warmest, most loss), `poly` the most (cleanest, chip-precise, least loss).
- **No shape control.** The SEM and Steiner-Parker are real multimode
  circuits (lowpass/highpass/bandpass/notch on the same core), but the filter
  panel wasn't given a fifth knob for it — every one of the eight is that
  circuit's lowpass voicing. `scream` and `growl` get their aggression from a
  pre-filter drive that grows with the resonance knob instead (`0.3 + 0.7 ×
  resonance`), so "screamy at high resonance" is what the existing knob does,
  not a fixed amount of grit sitting on top.
- **These are reasoned stylistic differences — pole count, saturation curve,
  how much bass loss is compensated — not measurements against real
  hardware.** There is no physical unit under test here the way there is for
  the reverb's RT60 or the crusher's alias frequencies; the per-model
  constants in `filterModels.js` are honest character, not a claimed
  reproduction.
- **`.frequency` and `.Q` are glued onto the worklet node** under those exact
  names once it's built (`buildAnalogFilterNode`), so `fireFilterEnv`, the
  cutoff/reson branches of `setFilter`, the LFO and the automation lane treat
  it exactly like the native biquad it stands in for — none of that code
  knows or needs to know which kind of node `t.filterNode` is. Only `type`
  itself is special: switching between two models of the same kind (two
  ladder characters, or two SVF ones) is a `postMessage`, live, no rebuild —
  the same contract as silverbox's `wave` switch and contagion's `mode1` /
  `route` / `satCurve`. Crossing between a plain biquad shape and an analog
  model needs an actual different node, so that one case disposes the old
  node and calls `ensureFilter` + `routeVoiceToRack` again.
- **Loading** — same Blob-URL registration as the other worklets, from
  `loadWorklet()` in transport.js. A failure falls back to a plain native
  lowpass, same fallback contract as every other worklet here, so a track is
  never silent while it registers or if it never does.

## Audio start / unlock (hard-won — don't regress)

All of this lives in `main.js` `init()` and `transport.js`:

- **The transport is `Tone.getTransport()`, never `Tone.Transport`.** In Tone 15
  `Tone.Transport` (and `Tone.Draw`) is a constant bound at import to Tone's
  default context, a second AudioContext that only starts on the play click,
  so its clock runs behind ours and every step landed in the transport loop's
  `now + 0.002` clamp: no lookahead, swing and nudges lost, measured note gaps
  off by p95 50-100ms. `getTransport()` is the studio context's.
- The AudioContext is created at `init()` and `Tone.setContext(ctx)` runs
  BEFORE anything reads the transport (its clock latches onto the context's
  time at first access).
- **First-gesture unlock**: capture-phase `pointerdown/keydown/touchstart`
  listeners call `primeAudioForIOS()` whenever the context is suspended.
  Installed permanently — also recovers from browser re-suspends.
- **The phone's gate dialog goes on the tap** (`openAudioGate`, main.js): the
  click does `primeAudioForIOS` (everything that needs the gesture, all
  synchronous) and removes the dialog; `ensureAudio` runs a frame later with
  the status line saying so. It used to wait on the whole build (~1.1s on a
  4x-throttled emulated phone). `ensureAudio` is single-flight, so a play
  press during the build joins it.
- **Keep-alive**: on the context's first transition to "running" (statechange),
  a silent ConstantSource pins the output device open for the session, and
  `state._outputRunningSince` is recorded.
- **Adaptive transport lead**: `togglePlay` starts at `+0.5` when the output
  just spun up (macOS drops the first fraction of a second of DAC output on
  cold start — playhead moves, no sound), `+0.1` when warm.
- **Web MIDI is lazy and never awaited on the play path**: Chrome 124+ pops a
  permission prompt for `requestMIDIAccess`, which burns the play click's user
  activation and leaves the context suspended. `requestMidiIfNeeded()` fires
  in the background, and only when a track actually uses a MIDI engine (play,
  engine switch, session load, track create all call it).
- **Worklet preload**: `loadWorklet()` (single-flight, retries on failure)
  starts the Plaits WASM fetch+compile at init; `ensureAudio`'s await is
  usually instant. `addModule` works on a suspended context.
- **bfcache**: `pagehide` only closes the context when `!e.persisted` —
  closing on bfcache entry leaves the restored page with a dead "closed"
  context (silent forever until reload).
- **Visual latency compensation**: playhead/beat paints are scheduled at
  `time + visualOutputLatency()` — Chrome's reported `ctx.outputLatency`,
  or an ear-tuned 0.18s estimate on Safari (no outputLatency API there).
  `?vlat=<seconds>` URL param overrides for calibration.
- The iOS unlock dance (silent looping `<audio>`, silent buffer + inaudible
  osc primer, touch-only suspend/resume kick, up-front gate dialog on touch
  devices) is in `main.js` — the kick cycle must stay touch-only (on desktop
  Chrome it runs past the gesture and the resume gets rejected).

## Voice types (`buildVoiceForEngine`, voices.js)

| engine type   | class            | notes |
|---|---|---|
| `plaits`      | `PlaitsVoice`    | 4-voice round-robin pool of Plaits WASM oscillators. `modLevelPatched=1, modLevel=0` at init (without the zero, empty tracks emit a continuous tone). Glide via ramp on `noteAudioParameter`. The four sliders keep the hardware's generic names across all 16 models; what each does per model is `PLAITS_MACRO_TIPS` (catalog.js), hung on the fields by `updatePlaitsControlsVisibility`. |
| `drum-synth`  | `DrumSynthVoice` | Recipes via `buildDrumSynthGraph(kind, output)`: 808/909 kit, poly-saw, fm-bell, pad, plus the emulators (below). All Tone.js except the silverbox and the contagion, which are AudioWorklet models (`silverbox.js`, `contagion.js`). |
| `sampler`     | `SamplerVoice`   | THE unified sample voice — plays a user upload or a bundled kit sample chosen via `track.sampleSource` ({kind:"upload"|"bundled", ...}). Absorbed the old `SampleVoice`/`UploadVoice`/`ElevenVoice`. Per-step region/fade/loop via `startSampleSource`; slicing via `t.slices`/`sliceOn`. Pitch from `pitchBase` (36 drum-kit, 60 otherwise); `t.pitchLock` keeps 1×bpm fits pitch-true. |
| `custom` / `saved` | `CustomToneVoice` | Tone.js synth tree from a saved-patch JSON config (`saved:<name>` keys, from the account's patch bay). |
| `granular`    | `GranularVoice`  | Granular sampler (`dm:granular`, "texture" group). See the granular section below. |
| `wavetable`   | `WavetableVoice` | Multi-frame AKWF wavetable synth (`wt:akwf`), morphable, editable in `wavetableEditor.js`. |
| `midi`        | `MidiVoice`      | Web MIDI out; converts audio time → DOMHighResTimeStamp for `output.send`. |
| `instrument`  | `InstrumentVoice` | A multisampled instrument (`inst:<id>`): acoustic, nylon and electric guitar, electric bass. See the instruments section below. |
| `bus`         | `BusVoice`       | The fx bus (`bus`). No instrument — a summing gain other tracks are routed into, plus a mute gain, then the ordinary per-track chain. See the fx bus section below. |

Voice interface: `hit(midi, time, dur, vel, opts?)`, `setParam`,
`getAudioParam`, `setEngine`, `canInPlaceChange`, `getOutputNode`,
`setDestination`, `silence`, `dispose`. Legacy engine keys (`smp:*`, `upload`,
`eleven`) are migrated to `sampler` in `session.js` on load.

## Emulators (`"Emulators"` optgroup)

All engine type `drum-synth`. The three Tone.js analog-mono presets are each
wrapped in `makePolyPool(size, buildOne)`; the silverbox, the contagion, the hexop, the
guitar, the bass, subby, the drone, the vox, the breath, the siege, the lancet, the halo, the ladder, the oracle and the hellsine are the odd ones out — AudioWorklet models that handle
their own voicing (the silverbox, subby and the siege are mono, deliberately; the rest
polyphonic, the ladder by a switch). See their
sections below. The guitar, bass, ladder and oracle keep their old Tone builders in voices.js
(`buildPluckGuitarVoice` / `buildPluckBassVoice` / `buildLadderVoice` / `buildOracleVoice`) purely as worklet fallbacks.

| key             | builder               | pool | character |
|---|---|---|---|
| `dm:silverbox` | `buildSilverboxVoice` | mono | acid-box circuit model, AudioWorklet (`silverbox.js`) |
| `dm:contagion` | `buildContagionVoice` | 8 (internal) | digital multi-filter architecture, AudioWorklet (`contagion.js`) |
| `dm:hexop`     | `buildHexopVoice`     | 16 (internal) | 6-op FM, AudioWorklet (`hexop.js`) |
| `dm:snarl`     | `buildSnarlVoice`     | 4 | saw + ultrasaw + PWM pulse + metalized tri + sub, growl soft-clip |
| `dm:ladder`    | `buildLadderWorkletVoice` | 6 (internal), or mono | transistor-ladder monosynth after the Minimoog, AudioWorklet (`ladder.js`) |
| `dm:drift`     | `buildDriftVoice`     | 6 | DCO + sub + noise → HPF → baked-in chorus |
| `dm:guitar`    | `buildGuitarVoice`    | 6 (internal) | electric guitar rig, AudioWorklet (`guitar.js`) |
| `dm:bass`      | `buildBassVoice`      | 4 (internal) | electric bass rig, AudioWorklet (`bass.js`) |
| `dm:sub`       | `buildSubBassVoice`   | mono | subby, the sub bass, AudioWorklet (`subbass.js`) |
| `dm:drone`     | `buildDroneVoice`     | 6 (internal) | equation-oscillator drone, filter, delay, cloud, AudioWorklet (`drone.js`) |
| `dm:vox`       | `buildVoxVoice`       | 8 (internal) | singing voice: glottis, formants, consonants, choir, AudioWorklet (`vox.js`) |
| `dm:breath`    | `buildBreathVoice`    | 6 (internal) | wind instruments: reed / lips / jet, formants, breath, a section of players, AudioWorklet (`breath.js`) |
| `dm:lancet`    | `buildLancetVoice`    | 4 (internal) | snare synthesizer, seven models, per-hit randomizer, AudioWorklet (`lancet.js`) |
| `dm:halo`      | `buildHaloVoice`      | 6 (internal) | cymbal synthesizer, four models, choke, bloom, stereo width, AudioWorklet (`halo.js`) |
| `dm:siege`       | `buildSiegeVoice`       | mono | the bass drum synth: sine, pitch envelope, fold / clip drive after the envelope, AudioWorklet (`siege.js`) |
| `dm:tines`     | `buildTinesVoice`     | 6 | electric piano |
| `dm:oracle`    | `buildOracleWorkletVoice` | 6 (internal) | the poly analog: morphing VCOs with slop, drive on the sum, chorus, AudioWorklet (`oracle.js`) |
| `dm:hellsine`  | `buildHellsineVoice`  | 6 (internal), or mono | a sine through fold, fuzz, crush, feedback and a gate, AudioWorklet (`hellsine.js`) |

### The emulator names (`migrateLegacyNames`, sessionFormat.js)

All eight are named for what they do rather than for the hardware they model:
`dm:303 → dm:silverbox`, `dm:virus → dm:contagion`, `dm:dx7 → dm:hexop`,
`dm:mini-brute → dm:snarl`, `dm:moog → dm:ladder`, `dm:juno → dm:drift`,
`dm:rhodes → dm:tines`, `dm:prophet6 → dm:oracle`.

A name is spelled in four places, not one — the engine key, the silverbox's
three `params` keys (`sbwave` / `sbaccent` / `sbtune`), the LFO targets
(`hexop_3lvl`) and the automation lanes (`hexop.3lvl`), which the macro pads
store too — so a song written before the rename is rewritten on the way in by
`migrateLegacyNames`, called from `applySet` before it tears anything down, and
`migrateTrackNames` from `applyTrackPatch` for saved patches. Both live in
sessionFormat.js for the reason `validateSet` does: pure functions over a plain
object, so `node --test` can exercise them.

The `params` keys the other emulators use were already spelled with a neutral
prefix and did not move: the contagion's are `v…` and the hexop's `d…`, which
is why `d3lvl` / `hexop_3lvl` / `hexop.3lvl` are one control with three
spellings rather than a consistent one.

`makePolyPool` exposes `trigger` (round-robin) / `release` / `setGlide` /
`setParam` (broadcast) / `getAudioParam` (voice 0's param with every other
voice's tied to it, `tieParams` in paramHold.js, as `PlaitsVoice` does: an
LFO or a lane reaches the whole pool, see "Modulation reaches every voice of
a pool" under Gotchas). The stock harm/timb/morph/decay sliders are relabeled
per-engine by `updatePlaitsControlsVisibility`.

## Ladder (`dm:ladder`, `public/js/ladder.js`)

The transistor-ladder monosynth, modelled on the Minimoog's signal path. It
used to be three Tone oscillators into a Chebyshev waveshaper with no ladder
in it at all, which is why it is a worklet now: the ladder is the instrument.

```
OSC 1 ─┐
OSC 2 ─┼─ MIXER ─▶ LADDER VCF (4-pole, 24 dB/oct) ─▶ VCA ─▶ out
OSC 3 ─┤  (the     ▲  cutoff · emphasis · kbd       ▲
NOISE ─┘  overload) │  ◀── FILTER CONTOUR × amount   │  ◀── LOUDNESS CONTOUR
   │                └── mod wheel (osc 3 / noise) ───┘      (decay switch)
   └── osc 3 in LO is the LFO
```

- **The filter is a feedback ladder with the saturator inside the loop**:
  four one-pole TPT stages, the resonance fed back through a tanh at the
  input pair, 2x oversampled, the same structure as `filterModels.js`'s
  ladder family. That topology costs passband as the emphasis climbs
  (1/(1+k) at DC) and the machine never compensated; a quarter of the loss
  is clawed back (`fat`'s own figure) so the default emphasis does not read
  as a fault. Measured: half emphasis thins the fundamental 8dB, full 13dB.
  The loop gain is `5.3 × emphasis`, so the whistle starts between 0.7 and
  0.75 of the knob (the machine's ~7.5 of 10), bounded by the loop's tanh,
  at the cutoff, tracking the keyboard at full tracking (an octave of keys is
  an octave of whistle, measured within 25 cents). It needs a kick to start:
  a -80dB noise floor rides under the mix at the input pair, as a circuit's
  does, which is what lets every oscillator be switched off.
- **Keyboard tracking is a switch pair** (`ldrkbd`: off, 1/3, 2/3, full),
  around middle C.
- **The mixer overloads the filter's input stage.** One oscillator at its
  default level is 33dB clean; three up full sit a dozen dB dirtier. Warm,
  never a square: the machine's overload is a saturation, not a fuzz. The
  levels are the osc1 / osc2 / osc3 / noise sliders and nothing else.
- **The oscillators are the machine's six waves** (`LADDER_WAVES`: triangle,
  shark, saw, square, wide and narrow pulse, polyBLEP on every edge; `sine`
  is kept for songs written when the bank was Tone oscillators) and six
  ranges (`LADDER_RANGES`: `-7` is LO, seven octaves under 8', then 32' to
  2'). `osc2freq` / `osc3freq` are ±7 semitones, **continuous** now (the
  markup's step went from 1 to 0.01): a few hundredths is the detune. Osc 3
  off the keyboard (`ldrosc3kbd`) sits at A440 times its range and knob,
  which in LO is a 3.4Hz LFO.
- **Two contours**, attack / decay / sustain each (`ldrfatk` / `ldrfdec` /
  `ldrfsus`, `ldratk` / `ldrsus`; the loudness decay is the track's decay
  slider), 1ms..10s attacks and 6ms..12s decays, exponential in the knob. The
  attack charges toward 1.25 and clamps, as a cap into a comparator does.
  **The decay switch** (`ldrdecsw`): on, a note releases at its decay time;
  off, it stops 8ms after the gate. The filter contour's amount is the morph
  slider: up to five octaves.
- **The mod wheel** (`ldrmod`) carries `ldrmodmix` of osc 3 and noise (the
  noise slowed to a 12Hz wobble, as the machine's pink noise reads) to the
  oscillators (`ldroscmod`, ±5 semitones at full, per sub-sample so osc 3 in
  an audio range is FM) and to the filter (`ldrfiltmod`, ±3 octaves, per
  control block). Osc 3 is read before the mixer, so it modulates with its
  mixer level at zero.
- **Drift** (`ldrdrift`): each oscillator walks a few cents on its own and
  the three sit a little apart; ±5 cents at the top of the knob, measured,
  and dead on at zero.
- **Mono mode is the machine** (`ldrmode`): low-note priority, single
  trigger (a note arriving while one is held changes the pitch and leaves the
  contours alone; letting a key go returns the pitch to the lowest still
  held), the track's glide as the glide knob. Poly is six voices stolen
  quietest first, for the chords a step can already carry, and the default,
  since the catalog says `poly: true` and songs have chords on it.
- **Velocity is a level** (0.45 + 0.55 × vel). The keyboard had none; a
  sequencer step does.
- **Controls** — the four sliders are CUTOFF / EMPH / CONTOUR / DECAY. The
  panel keeps the oscillator bank's old unprefixed keys (`osc1wave`,
  `osc1range`, `osc2freq`, `noise`, `noisetype`...) and adds `ldr` + short
  key -> `ladder_<short>` / `ladder.<short>` from `LADDER_NUM_CTLS` /
  `LADDER_SEL_CTLS` in engineData.js. `ldr`, not `l`: there is no other
  `l`-prefixed panel, but the lancet's is `lnc`. Eight patches via
  `ladderTone(name)`, complete (bank, mixer, panel, sliders); the markup is
  `LADDER_PANEL` in `app/studioMarkup.ts` with the dropdown filled at runtime
  from `LADDER_TONE_NAMES`. The song builder's `PANELS` entry joins the two
  lists under an empty prefix.
- **A song from before the model is migrated** (`migrateLadderFilter`,
  sessionFormat.js). The four sliders used to mean osc 2's detune (harm,
  5..30 cents) and a waveshaper amount (decay); a sound without the `ldrv`
  marker (defaultTrackParams stamps 2 on every new track, the builder's
  `addTrack` on every ladder track it makes) gets the detune folded into
  `osc2freq`, the filter open, no emphasis, no contour and no drift, so it
  plays as it did. Keyed on the marker, not on a panel key being absent as
  the contagion's is, because a sparse builder song written after the change
  leaves the same keys unset and means the new thing. An LFO a song had on
  `harm` now sweeps the cutoff rather than the detune; nothing is done about
  that.
- `test/ladder.test.js` renders the processor in Node: the tables against
  the processor and the markup, pitch through every range and knob, the six
  waves' spectra, the 24dB slope and the tracking switch, the passband loss
  and the whistle's onset, pitch and tracking, the overload, both contours
  and the switch, mono priority and legato, the chord, the wheel to both
  destinations and from both sources, drift, a stop, silence, every patch's
  level, the builder, Strudel and the migration.
- **Loading** — Blob-URL registration from `loadWorklet()`; a failure falls
  back to `buildLadderVoice` (the Tone pool this engine used to be, with a
  24dB Tone lowpass reading the sliders the worklet's way), never a silent
  track.

## Oracle (`dm:oracle`, `public/js/oracle.js`)

The poly analog, modelled on the Prophet-6's signal path where a Tone.js pool
could not go. What it was: two phase-locked Tone oscillators (VCO 2 a
saw/pulse crossfade whose pulse was a thresholded saw, aliasing at -19dB at
E5), a `Tone.Distortion` blended in parallel (measured: full "drive" cut the
level 7dB and moved the spectrum 2dB) and six fixed choruses. The two VCOs at
the default detune summed to exactly 2.00x one of them: one louder saw.

```
VCO 1 (shape, width) ─┐
VCO 2 (shape, width,  ├─ MIXER ─▶ VCA (ADSR) ─┐
       detune)        │                       │  x6 voices
SUB (square, -1 oct)  ┤                       ▼
NOISE ────────────────┘      Σ ─▶ DRIVE (gain, knee, 2x) ─▶ CHORUS (stereo) ─▶ L/R
```

- **Free-running oscillators, with slop.** A note starts each VCO at a random
  phase, and each of the six voice cards carries a fixed tuning offset per VCO
  (the calibration spread, drawn once) plus a slow random walk, both scaled by
  `orcslop` (±12 cents and ±5 at the top). Two VCOs at unison therefore beat,
  a chord is six different voices, and the same note is never sample-identical
  twice. Measured: the sum of the two VCOs at unison averages the uncorrelated
  1.41x, and moves note to note.
- **The shape is a morph on both VCOs**: triangle, saw in the middle, pulse at
  the top (`timb` for VCO 2, `orcshape1` for VCO 1), the pulse's width a knob
  per VCO (`orcpw1` / `orcpw2`, a square to a narrow pulse). polyBLEP on every
  edge: the pulse at E5 aliases under -40dB in the audible band. **The pulse
  falls where the saw falls**, the contagion's rule: drawn the other way up,
  the mix's fundamental half cancelled across the crossfade (measured as the
  2nd harmonic sitting at the saw's own -6dB).
- **The drive is after the VCAs, on the summed voices**: the machine's
  distortion is one circuit post-VCA, so a chord intermodulates through it and
  a release tail falls out of it. A gain (up to 28dB, `10^(1.4 d²)`) with a
  small bias ahead of it for the even harmonics, into a knee that is a wire
  to 0.75 and bends smoothly to 1, 2x oversampled (the driven alias floor is
  under -45dB), normalised by the RMS of one default note so the level holds
  within 3dB across the knob. The RMS, not the peak: driven hard a note is a
  square, whose RMS is its peak, so holding the peak let it come out 6dB
  louder (measured). At zero a note is under the knee and the stage is a
  wire; at the default 0.5 a default note just reaches it.
- **The chorus is a knob** (`orcchorus`, zero is none): one line, two taps
  under a 0.45Hz sine in antiphase, equal-power against the dry, on the sum.
  Two outputs, so the voice is stereo like the vox.
- **The envelope is an ADSR**: the decay slider keeps its old 50ms..2s, and
  `orcatk` (1ms..10s), `orcsus` and `orcrel` (10ms..10s) are the panel's.
  Velocity is the level, linearly, as the pool had it.
- **Six voices stolen quietest first**, each gliding from what it last played,
  which is how the machine glides in poly mode. The noise level (`osc4`) is
  squared, for the contagion's reason.
- **Controls** — the four sliders are DETUNE (VCO 2, ±30 cents) / SHAPE (VCO
  2) / DRIVE / DECAY, the osc-mix row the mixer (vco1 / vco2 / sub / noise).
  The panel is `sq-param-group--oracle`; keys are `orc` + short key ->
  `oracle_<short>` / `oracle.<short>`, from `ORACLE_NUM_CTLS` in
  engineData.js (`orc`, not `o`: the osc-mix keys are unprefixed). Every
  slider and mixer level is an AudioParam on the node, so all of them take an
  LFO. Seven patches via `oracleTone(name)`, complete; the markup is
  `ORACLE_PANEL` in `app/studioMarkup.ts`, the dropdown filled at runtime.
- **A song from before the model is migrated** (`migrateOracleModel`,
  sessionFormat.js, keyed on the `orcv` marker as the ladder's is): `timb`
  folded onto the saw-to-pulse half of the shape knob (0 was a saw and is
  0.5; 1 is still the pulse), `morph` mapped so the old default is no drive
  (it did nothing audible) and full old drive is 0.5, `orcrel` set to the
  release the old decay slider implied (`0.1 + 2.5 × decay` seconds), and
  `orcslop` 0.
- **Simplifications**: no filter inside the voice, so the track's filter
  follows the drive rather than preceding it (its `poly` character is the
  chip ladder the machine's filter is); no hard sync, no poly mod, no unison
  mode; the LFO is the track's matrix. The slop, drive and chorus figures are
  reasoned, not measured against a unit.
- `test/oracle.test.js` renders the processor in Node: the tables against
  the processor and the markup, pitch and detune, the three shapes and their
  alias floors, the free-running phases and the calibration spread, the sub,
  the noise, the drive's level, harmonics, oversampling and the chord, the
  four envelope stages, a chord and voice stealing, a stop and the silence
  after, the chorus, every patch's level, the builder, Strudel and the
  migration.
- **Loading** — Blob-URL registration from `loadWorklet()`; a failure falls
  back to `buildOracleVoice` (the Tone pool this engine used to be, in
  voices.js), never a silent track.

## Hellsine (`dm:hellsine`, `public/js/hellsine.js`)

A sine torn through a pedal chain: the industrial and metal synth sound,
where the source is nothing but sines and every harmonic comes from what
they are run through. Named for what it does; reasoned, not measured
against any pedal or recording.

```
SINE / SUB (-1 oct) / OCT (+1 oct) / NOISE ─ FOLD ─ VCA (ADSR) ─┐  x6, or mono
                                   ▲ DIVE (pitch falls into the note)
Σ ─ + ◀ CHAOS (bandpassed feedback, scaled by the input's envelope)
    └▶ DRIVE (fuzz x2 / clip / rectify, bias, 2x) ─ CRUSH ─ TONE ─ GATE ─ WIDTH ─ L/R
```

- **Clean, it is a sine** (THD under 2%, tested). The four sliders are
  DRIVE / TONE / FOLD / DECAY; the osc-mix row is the sine, the sub, the
  octave and noise (squared, for the contagion's reason).
- **The fold is per voice, before the VCA**, so a chord stays a chord into
  the drive. **The drive is on the sum**, so a chord intermodulates.
- **The level holds across the drive**: the gain is divided by the stage's
  own RMS for a 0.2 sine (`stageRms`, 24 points a block), plus a little so a
  square reads a couple of dB hotter. Measured in the studio, every patch
  sits within 1.2dB (`loudnessData.mjs`).
- **Three stages** (`hsnstage`): two asymmetric fuzzes stacked; a hard
  clipper (a wire until the rail); an octave fuzz that rectifies the INPUT
  and centres it on the input's envelope before clipping, so the octave
  survives being driven to a square (rectifying after the clip left DC).
- **Chaos** is the output bandpassed at 1.1kHz back into the drive, scaled
  by the input's peak envelope, so it can never howl between notes.
- **The gate is keyed on the input**, before the drive, as a gate in front
  of a high-gain amp is: a driven tail stays loud all the way down, the sine
  feeding it does not. -66dB at the bottom of the knob, -20dB at the top,
  with hysteresis.
- **Dive**: a new note starts up to 24 semitones above and falls in over
  5ms..1s. **Mono** (`hsnmode`): last note wins, a note arriving while one
  is held glides there (the track's glide, else it steps) without a new
  envelope or dive; letting go returns to the note still held.
- **Width** is three short allpasses added to L and taken from R: the sum is
  the mono signal exactly (tested).
- Keys are `hsn` + short key -> `hellsine_<short>` / `hellsine.<short>`,
  from `HELLSINE_NUM_CTLS` / `HELLSINE_SEL_CTLS` in engineData.js. Eight
  patches via `hellsineTone(name)`, complete; panel markup `HELLSINE_PANEL`
  in `app/studioMarkup.ts`, the dropdown filled from `HELLSINE_TONE_NAMES`.
  Strudel: `s("hellsine")`; the portable export is `sine`.
- `test/hellsine.test.js` renders the processor in Node.
- **Loading** — Blob-URL registration from `loadWorklet()`; a failure falls
  back to a sine PolySynth into a Tone distortion.

## Silverbox (`dm:silverbox`, `public/js/silverbox.js`)

A model of the machine's circuits, not a saw-through-a-lowpass preset. It runs
as an AudioWorklet because none of it is expressible in native nodes: Web Audio
has no 3-pole filter, no way to put a saturator inside a filter's feedback path,
and no sample-accurate way to run an envelope into a cutoff.

```
VCO ──▶ VCF (3-pole diode ladder, 18 dB/oct) ──▶ VCA ──▶ out
         ▲                                       ▲
         │  MEG × ENV MOD                        │  ACCENT
         └── accent sweep (RC, resonance-fed) ────┘
```

- **Filter** — three one-pole TPT stages with asymmetric (diode) soft clipping
  in the feedback path, 2× oversampled, decimated through a 2-pole Butterworth.
  18 dB/oct, no key tracking, and the passband loses level as resonance climbs
  (only partially compensated — that thinning is the silverbox).
- **Accent** is one circuit doing three things: louder note, MEG decay forced to
  a fixed 200 ms, and a charge into an RC network whose time constant tracks
  RESONANCE — so consecutive accents at high reso stack instead of resetting.
  Driven by **step velocity** (accent ramps in above 0.6).
- **Slide** — a note slides when the step before it was written longer than one
  step and this one lands as that gate ends. Pitch lags ~60 ms (linear in
  pitch, it's a CV lag) and the envelopes are *not* retriggered. Untied steps
  get the machine's short gate (60% of the step), which is why the part reads
  clipped rather than legato. The transport passes the written span in the hit
  `opts` (`{span}`) for this.
- **Controls** — the four timbre sliders are CUTOFF / RESONANCE / ENV MOD /
  DECAY (real `AudioParam`s on the worklet node, so LFO + automation work
  normally). `sq-param-group--silverbox` carries wave, accent depth, and tuning
  (`sbwave` / `sbaccent` / `sbtune` in `t.params`).
- **Mod + automation for those three** — accent and tune are AudioParams too,
  reached under their own keys and gated to `dm:silverbox`: LFO `silverbox_accent` /
  `silverbox_tune` (`LFO_KEYS` + `LFO_LABELS` + `LFO_AMP_SCALE` in constants.js,
  `getModTarget` + `canModulate` in lfo.js, `getAudioParam` in silverbox.js), and
  automation `silverbox.accent` / `silverbox.tune` / `silverbox.wave`. Tune's lane spans
  the slider's own ±50 cents. Wave has no AudioParam — the lane flips it at
  0.5, written to the live voice so the track's select stays put (same
  convention as `gran.*` and `wt.scan.*`).
  Note ACCENT is a *depth*: it scales an accent the step already has from its
  velocity, so it does nothing on unaccented steps — as on the machine.
- **Loading** — the processor source is a string in `silverbox.js`, registered from
  a Blob URL so it travels with the module graph (no extra fetch, no coupling to
  the `public/e/<sha>/` asset versioning). `loadWorklet()` in transport.js
  registers it alongside Plaits; a failure is swallowed and `buildVoiceForEngine`
  falls back to a Tone.MonoSynth so the track is never silent.

## Contagion (`dm:contagion`, `public/js/contagion.js`)

The contagion is a digital synth, so the model is of its architecture, not its
circuits — there aren't any. Four things define it:

```
osc1 ─┐                    ┌─ FILTER 1 (multimode, 2 or 4 pole) ─┐
osc2 ─┤                    │              │                      │
sub  ─┼─ mix ─▶ routing ──▶┤            SAT stage                ├─ bal ─▶ VCA ─▶ L/R
noise─┤                    │              │                      │
ring ─┘                    └─ FILTER 2 (multimode, 2 pole) ──────┘
```

- **Two multimode filters** (LP/HP/BP/BS each) in series, parallel or split
  across the stereo field, with BALANCE crossfading their outputs. Both are TPT
  state-variable filters — one structure, all four responses. Filter 1's 4-pole
  mode cascades two SVF stages; **each carries `sqrt(Q)`, not the full Q**, or
  the peaks multiply and the resonance doubles in dB.
  Each has its own resonance (`timb` is filter 1's, `vreso2` filter 2's), and
  the last tenth of either knob runs the damping past zero so the filter
  self-oscillates, the band-pass integrator soft-clipped to hold it steady
  (`resoK`, `K_OSC`). Below 0.9 the curve is the one it always was.
- **A saturation stage between them** (the hardware's curves: light, soft,
  middle, hard, digital, shaper, rectifier, bit and rate reducers, and the
  one-pole low / high pass, with `follow` versions keyed to the note), which is
  where the hardware puts it: filter 2 tidies up what the saturator did. The
  rectifier is full wave with its DC blocked: `2|x| - 1` put a thump the size of
  the knob under every note. Stored by name, so the indices are free to move.
- **A continuous shape morph per oscillator**, sine → tri → saw → pulse, all four
  derived from one phase accumulator so the crossfades stay coherent. polyBLEP on
  saw/pulse. **The pulse falls where the saw falls.** Drawn the other way up its
  odd harmonics were the saw's negated, and a third of the way across that
  crossfade the fundamental cancelled outright (measured 0.001 at shape 0.778):
  the note jumped an octave. Osc 1's shape is the `morph` slider, osc 2's is
  `vshape2` (with `vpw2`).
- **Osc 1 is the master**, as on the hardware: osc 2 syncs to it AND is
  frequency-modulated by it (it used to be the other way round). The sync restart
  lands at the fractional instant osc 1 wrapped and is band-limited with a
  polyBLEP over the step, which needs the sample before it, so both oscillators
  sound one sample late (`d1` / `d2`). Measured at E5: aliasing -32.6dB, from
  -20dB snapped and uncorrected.
- **Two envelopes, ADSR plus sustain slope** (the hardware's ADSTR): the track's
  `decay` slider is the amp's, `vfatk` / `vfdec` / `vfsus` / `vfrel` the
  filter's, `vslope` / `vfslope` what each does while held (middle holds, right
  falls, left rises). They used to be one envelope. The amp gain is ramped
  across each control block: stepped, a fast attack was a staircase with a 3kHz
  buzz on it.
- **Unison to 8** with detune and stereo spread: the supersaw sound. Not the TI's
  HyperSaw, which is an oscillator model of its own.
- **A chord glides note to note**: the k-th note of a chord from the k-th of the
  chord before (`prevF` / `curF`), not every note from whichever was posted last.
- **The output ceiling is linear to 0.8** and then a knee that never passes 1.5
  (`ceil`). It was a `tanh`, which put a third harmonic 31dB down on a single
  note and squashed every chord.
- **Songs from before the split controls** are migrated by
  `migrateContagionSplit` (sessionFormat.js): `vshape2` from `morph`, `vpw2` from
  `vpw`, `vreso2` from `timb`, the filter envelope from the amp's, each only when
  the new key is absent. A sparse builder song that never sets them gets the same
  answer, which is what it played before. A lane or LFO on `contagion.atk` still
  only moves the amp's.

- **Polyphony lives inside the processor** (8 voices, steal-quietest), not in
  `makePolyPool`. One node with one param set modulates the whole instrument
  (a pool has a param per voice and fans a source out to each, paramHold.js).
- **Control blocks** — envelopes, cutoff and filter coefficients update every 16
  samples, so `tan()` runs at 3 kHz rather than per sample. Note events are
  handled at block boundaries (≤0.33 ms late, never early).
- **Controls** — the four timbre sliders are CUTOFF / RESONANCE / SHAPE 1 / DECAY;
  the shared osc1..osc4 sliders are osc1 / osc2 / sub / noise; the rest live in
  `sq-param-group--contagion` as `CONTAGION_NUM_KEYS` / `CONTAGION_SEL_KEYS` (render.js and
  session.js walk those lists, as they do for granular).
- **Mod + automation** — LFO `contagion_*` and automation `contagion.*`, gated to
  `dm:contagion`, all real AudioParams: every numeric control on the panel is
  reachable, envelope and osc detail included (the k-rate ones take a connection
  and a ramp fine — the value is sampled once per control block). `contagion_cut2` /
  `contagion_envamt` / `contagion_slope` / `contagion_fslope` are bipolar and `contagion_osc2semi` spans ±24 semitones, so their
  automation lanes map through their own range, not 0..1. One key doesn't match
  its param: `contagion_sat` is the saturation *amount*, `vsatamt` on the voice
  (`vsat` is the curve select), aliased in `getModTarget` /
  `applyAutomationAtStep`.
- **Resonance is cubed** (`0.7 + reso³·12`, filter 2 `·9`). `timb` defaults to 0.5 for every
  engine, and a squared curve put that default far too resonant.
- **Noise is squared** for the same reason: `osc4` defaults to 0.4 everywhere,
  and linear noise at 0.4 hisses over the patch.
- Simplifications, stated in the file too: unison copies share their note's
  filter pair; the morph crossfades four classic waves rather than walking the
  contagion's 64 spectral wavetables; no osc 3; one envelope amount for both
  filters; no oversampling, so the saturator aliases (as the hardware's does);
  cutoff keyfollow is fixed at 33%; slope and routing are chosen separately (series
  with a 4-pole filter 1 is the hardware's SER 6, 2-pole its SER 4).
- `test/contagion.test.js` renders the processor in Node and pins each of the
  above: the morph's fundamental, the rectifier's DC, which oscillator FMs
  which, both envelopes, the slope, self-oscillation, the ramped gain, sync
  aliasing, chord glide, the ceiling.

## Hexop (`dm:hexop`, `public/js/hexop.js`)

Six sine operators through one of 32 fixed algorithms. No filter, no sub, no
analogue anything — the instrument *is* the routing plus the levels.

```
op6 ─▶ op5 ─▶ op4 ─▶ op3 ─┐          (alg 1: two stacks, ops 1 and 3 audible)
              op2 ─▶ op1 ─┴─▶ out     feedback: op6 into itself
```

- **The algorithm table is decoded, not remembered.** The 32 wirings come from
  the bit-encoded table in Dexed's `fm_core.cc` (Apache 2.0), decoded once into
  the adjacency list at the top of the processor source: per operator, who
  modulates it; which are carriers; and the feedback path's `[source,
  destination]` (the same operator except algorithms 4 and 6, whose loops span
  three and two operators). Operators always run **6 → 1**: in every algorithm a
  modulator has a higher number than its target, so one pass per sample is
  enough.
- **Output level is exponential** (`2^((lvl-1)*7)`): half the slider is a
  sixteenth of full scale. That law is most of what makes programming an FM
  synth feel like an FM synth, and it's why the useful range is all at the top.
- **Per-operator envelopes** are what make it an instrument rather than a
  spectrum — a modulator decaying under a sustaining carrier is a struck sound.
  Modulator decay/release scale with the `morph` macro, carriers' with `decay`,
  so which macro an operator follows depends on the current algorithm.
- **Key scaling and velocity go to the modulators**, not the amplifier: playing
  harder raises the modulation index (brighter, not just louder) and playing
  higher lowers it (or the top octave screams).
- **Controls** — the four track sliders are BRIGHT (master modulation index) /
  FBK (feedback) / MOD DEC / DECAY. Everything else is `sq-param-group--hexop`:
  three global rows plus a 6×8 operator grid (level, ratio, fine, detune, and an
  ADSR each) with a ratio/fixed select per operator. The osc-mix row is hidden —
  a hexop's six operator levels live in the grid.
- **One list, three namespaces.** Every control is `d` + a short key, and that
  short key spells its LFO target (`hexop_<short>`) and its automation lane
  (`hexop.<short>`) — so `d3lvl` / `hexop_3lvl` / `hexop.3lvl` are one control.
  `HEXOP_MOD_KEYS` in hexop.js generates all 56 of them, and `constants.js`,
  `automation.js` and `paramTargets.js` map over it rather than listing them.
  `HEXOP_MOD_RANGE` gives each its span, so a ratio lane sweeps 0..31 and a detune
  lane ±7. Adding a control is one entry in `HEXOP_OP_CTLS` / `HEXOP_GLOBAL_CTLS`
  plus its markup column.
- **The panel markup is generated** in `app/studioMarkup.ts` (`HEXOP_PANEL`) — 54
  hand-copied inputs differing only by operator number is a typo waiting to
  happen. The algorithm and voice dropdowns ship **empty** and are filled at
  runtime by `renderTrack` from `HEXOP_ALG_LABELS` / `HEXOP_PRESET_NAMES`, so the 32
  diagrams live only in hexop.js. Ranges and defaults in the markup must match
  `HEXOP_DEFAULTS`.
- **`refreshHexopAlgorithm`** (params.js) redraws the carrier / feedback markers on
  the operator rows when the algorithm changes — the panel is the same six rows
  in every wiring, so those markers are the only thing saying what a row means.
  Called from `updatePlaitsControlsVisibility`, so engine switch / session load /
  patch apply all cover it.
- **Presets** (`hexopPreset(name)`) return a *complete* set of panel params plus
  the four track sliders, so nothing of the previous voice survives a load.
  They're in the spirit of the machine's own, not its ROM (which is 155-byte
  sysex of controls this panel doesn't have).
- **Loading** — same Blob-URL registration as the silverbox and the contagion, from
  `loadWorklet()` in transport.js; a failure falls back to a Tone `FMSynth`
  (two operators, one algorithm) so the track is never silent.

## Electric guitar (`dm:guitar`, `public/js/guitar.js`)

Not a pluck through a distortion box — the whole chain, because on a guitar the
chain *is* the instrument:

```
STRING ──▶ PICKUP ──▶ tone pot ──▶ AMP ──▶ CAB ──▶ out
(six)      (position   (on the      (a NAM  (speaker)
            + LC peak)   guitar)     capture)
```

- **The string is a waveguide, in two planes** (`makeString`: lines `a` and
  `b`, each a delay line one period long with a damping filter, a dispersion
  cascade and a fractional-delay allpass, run by `lineStep`). A string
  vibrates in two planes and the bridge and the pickup treat them
  differently: the plane towards the pickup (`a`) is the one it senses and
  the one the bridge gives way in, lost in 0.38 of the sustain time; the
  plane across (`b`) rings the full time, sensed at 0.55, a tenth of a hertz
  sharp of it. That is the two-stage decay every plucked note has and the
  slow swell under a held one; the one line this replaced fell in a dead
  straight line from the first 50ms to the last. The second plane gets a
  rounder pulse from a little further up the string, or the two crossed in
  level with every partial at once and every partial's beat (partial n beats
  at n times the split) went through its null together: a tremolo. Tuned by
  the FUNDAMENTAL, within a cent across four octaves at every stiffness
  (`test/guitar.test.js` reads the fundamental's own peak, since an
  autocorrelation reads a stiff string's stretch as the whole note sharp);
  `tuneLine` subtracts each loop filter's phase delay AT THE NOTE, and
  keeps the fractional delay between a half and one and a half samples,
  where a first-order allpass is a clean delay (allowed down to a tenth, its
  delay at 4kHz was several times its delay at DC, and the attack's pitch
  bend retuning the loop every block scrambled the upper partials).
- **The stiffness is a real inharmonicity coefficient** (`dispCoef`, the
  bass's solve): partial n at `n·f0·sqrt(1 + B·n²)`, B from the string the
  note IS on (see the fretboard below) — the three wound strings around
  1e-4 to 2.5e-4 open, the three plain ones 2.5e-5 to 3.4e-5, scaled by the
  stiff knob (0.25 is a standard set). Measured
  at the default: the low E's 8th partial 15 cents sharp, the high E's under
  2; the two fixed allpasses this replaced left every partial dead harmonic.
- **The losses are times, not a per-lap gain** (`setLosses`). A Karplus-Strong
  loop loses a fixed fraction per period, so one loop gain gave the low E a
  1.6s ring and the E two octaves up 0.08s — the top of the neck plinked and
  the bottom droned, and it was the single most unnatural thing about the
  instrument. Now the sustain slider is a T60 in seconds (1.4s at 0, ~3.8s
  at the 0.4 default, ~17s at 1, shortened by `(82Hz/f)^0.2` up the neck so a
  high note rings a little less, not sixteen times less) for the plane that
  lasts, and the damping one-pole is solved in closed form so the partials
  around 3kHz die in a third of that. (They were a fifth of a ring
  half as long: every note went dark inside a few hundred ms, which through
  a driven amp is a filter closing, a squelch.) Palm mute pulls both times down together.
- **The pluck is the velocity wave a released string has**, not a noise burst.
  A plucked string starts as a triangle; the delay line carries velocity
  (a magnetic pickup reads velocity), and the velocity wave of a released
  triangle is a bipolar rectangle with the pick-position comb already in it
  and a 1/n spectrum. The noise burst it replaced had a FLAT spectrum, so every
  attack was a zap the amp then clipped, and a fresh random harmonic balance
  per note (measured: the same note twice differed by 3dB; E2's second
  harmonic came out 11dB over its fundamental). Noise survives as the pick's
  scrape, a burst of a couple of milliseconds on the pulse's edge at the pick
  point (laid round the whole loop, as it was, it rang as a noise floor under
  every partial: a breathy synth, not a scratch). The rectangle's corners are
  rounded by how fast the pick lets go — a one-pole whose corner runs from
  300Hz (a thumb) to 5kHz (a hard plectrum) with the pick control, and
  velocity has most of the say in it — which is what makes velocity
  brightness and not only level: measured, a hard note is 4-6dB up on a soft
  one above 1kHz. Each note moves the position and hardness by a few
  percent, so a run of equal notes is not one sample eight times. A hard
  pluck also starts up to ~15 cents sharp and settles over 60ms (tension
  modulation, the "boing" of a picked low string); it retunes per block
  while it settles. **The pulse spans the whole period, not the delay
  line**: the dispersion cascade holds a sixth of a stiff low E's period at
  DC, and a pulse written over the line alone was short by that much, with a
  hard step at the gap that no velocity ever rounded — a hard pick came out
  no brighter than a soft one. The cascade's share of the period is fed
  through it first (`lineFilter`), as if already inside, and the line gets
  the rest.
- **The pickup combs the string again** at its own position (a tap `p` of a
  PERIOD back in the line for a pickup `p` of the way along the string — it
  was `2p`, which put a bridge humbucker's first notch on the 4th harmonic
  instead of the 8th and hollowed every pickup out) and adds its own LC
  resonance (single 6.2kHz / humbucker 3.1kHz / p90 4.4kHz — that peak is
  what you hear when you flick the selector, not the coil count). Both ends
  of the comb are read off the LINE: against the dispersion cascade's output
  it was no comb but a different filter for every partial. **The tone pot
  loads the coil**: rolling it down slides the resonance from where the
  pickup put it towards 1-2kHz (`f / (1 + 2.2·(1 - tone)²)`) as well as
  closing a one-pole above it, so the rolled-off sound has the hump the
  "woman tone" is, which a plain lowpass never gave.
- **The amps are NAM captures of our own** (`namAmps.js`, generated by
  `scripts/nam-amps/`; clean / tweed / ac (chime) / brit / lead (hot rod) /
  hi / jazz, plus `di`, no amp: `AMP_DI`, `DI_GAIN`). The guitar's worklet
  carries nam.js's model builders and runs the picked one a render quantum at
  a time (`swapAmp`; the weights and the SIMD kernel arrive in an `amps`
  message once `import("./namAmps.js")` lands). DRIVE is how hard the guitar
  hits the capture (-24 to +16dB), levelled back by the amp's own measured
  `lvl` table so the knob is tone and not volume; bass / mid / treble /
  presence are an eq after it, master a knee that only bites past half way,
  sag 12ms down and 160ms back. The hand-written circuit (`AMPS`: clipper,
  stack, clipper, 2x oversampled) stays as what plays until the captures
  arrive, or if they never do. A capture on the rack's nam stage still
  replaces the amp and cab (`namRig.js`). At a host rate other than 48kHz the
  amp runs at the host's rate, its filters shifted by the ratio.
- **The six voices are six strings, in standard tuning** (`OPEN`, `OPEN_F`,
  `B_OPEN`). A single note goes on the string the hand reaches most easily
  (`placeCost`: open strings cheap, frets inside a four-fret window from
  `hand` free, a string still held or picked in the last 60ms for another
  note expensive, a slide kept on the string it left). One string plays one
  note: a new fret on a ringing string stops the old one (it keeps 12% of
  what was ringing, a re-pick of the same note half). The stiffness is the
  STRING's (`B_OPEN[s]` over the vibrating length squared, capped at 3x), so
  a low string played high up clanks where the same pitch on a thin string
  does not, and the pick and pickup points are fractions of the vibrating
  length (`pickPos / r`, `pkupPos / r`, the pickup held under 0.4: at the
  middle the comb's slope pulled a top-fret E 1.5 cents flat).
- **A chord is a hand shape, strummed.** Notes posted for the same instant
  are gathered (`playGroup`), laid across the strings low to high inside one
  hand position (`placeChord`: every position 1..19, a 6x6 dynamic program
  per position, nearest the current hand winning a tie; more than six notes
  or a shape no hand could make goes one note at a time), then picked in
  string order: a downstroke low to high, or an upstroke high to low when
  the chord follows a downstroke inside 0.4s (lighter, faster, the low
  strings barely caught). 6ms a string at full velocity, 10ms soft. Pending
  picks are `pAt`..`pOff`; a note let go before its string is reached is
  picked and released at once. An open E chord comes out 0 2 2 1 0 0 (tested).
- **The hands** (`gtvib`, `gtsymp`, `gtfnoise`, the panel's `hands` row).
  A velocity at or under `DEAD_VEL` (0.1) is a dead note: struck as hard as
  a played one (0.4 + 4 x vel), its ring time cut to 6% and its highs first,
  so a chk with no pitch. A note tied into the next (the silverbox's rule:
  written longer than a step, the next landing as it ends; the builder posts
  `legato`) onto the string the last note is on, within five frets, is a
  hammer-on (up) or pull-off (down): no pick, the string's energy carried
  over at the new length, a light tap or pluck on top (`legatoOn`,
  measured 14dB under a picked attack). A held fretted note grows a
  vibrato after 0.35s, faded in over half a second, 5.3Hz, ±25 cents at the
  top of `vib`, centred on the written pitch; open strings and dead notes
  have none. The strings not sounding become open strings in sympathy
  (`wakeSympathy`, `v.sym`), fed what the played strings put into the
  bridge (`this.bridge`, `SYM_K`), so only the ones whose partials line up
  build up a ring; they let go on their own when nothing does. Measured
  after a released A3: 35dB under the note at the default, 25 at the top.
  A hand that moved two frets or more since the last gesture, quickly,
  squeaks on the first wound string it frets (`squeak`: a swept resonance,
  about 20dB under the chord at the default). A finger lifting off a note
  the string is not about to play again (6ms later, `relAt`, `fingerOff`)
  thumps (it no longer falls back to the open pitch: under gain every
  release chirped). `gtfnoise` is squared. Each string's two
  planes are rotated into each other a little per lap (`COUPLE_RATE` 0.35
  rad/s over the note's frequency), the bridge's coupling: energy moves,
  none is made. The tests that measure the bare string or amp (tuning,
  decay, fold-back) run with `symp` and `vib` at 0.
- **Cab**: seven biquads, five cabs. It's the biggest filter in the chain:
  the low cut, the cone's own resonance, the presence peak, a ripple in the
  breakup region, a 24dB/oct cliff above 5kHz (two sections; the one
  section it had let a driven amp's fizz through) and the honk notch.
- **BLOOM holds the string up at its own pitch** (`v.hold`, `bloomRate`): a
  rate in dB a second put back into a held note's loop, more with drive,
  easing off as the note comes back up to half of where it started, with a
  leak for the standing offset. It used to be the cab's sound fed back into
  every string 6ms late: a loop through the whole amp, whose gain is highest
  where the amp is brightest, so on a cranked amp a held chord lost 20dB of
  its lows and became a howl at 1kHz (the squeal). Held notes only.
- **Controls** — the four sliders are DRIVE / TONE (the knob on the guitar, a
  passive lowpass 700Hz→open) / BLOOM / SUSTAIN. The rest is
  `sq-param-group--guitar`: string row, amp row, cab row, plus the tone dropdown.
- **One list, three namespaces**, as in hexop.js: every control is `gt` + a short
  key, which spells its LFO target (`gtr_<short>`) and its automation lane
  (`gtr.<short>`). `GUITAR_NUM_CTLS` generates all of them and constants.js /
  automation.js / paramTargets.js map over `GUITAR_MOD_KEYS` rather than listing.
  `GUITAR_MOD_RANGE` gives each its span (pick/pickup position are 0.02..0.5).
- **The famous tones** (`guitarTone(name)`) return a *complete* set of params
  plus the four sliders. Named for what they sound like, with a one-line
  description on each option's tooltip and in the status bar. The panel markup
  is in `app/studioMarkup.ts` (`GUITAR_PANEL`) and the dropdown ships **empty** —
  `renderTrack` fills it from `GUITAR_TONE_NAMES`, so the tones live only here.
- **Loading** — same Blob-URL registration as the silverbox/contagion/hexop from
  `loadWorklet()`; a failure falls back to `buildPluckGuitarVoice` (the old
  PluckSynth voice, still in voices.js) so a track is never silent.

## Electric bass (`dm:bass`, `public/js/bass.js`)

guitar.js's sibling — same waveguide, wound and stiffer — with the four things
that make a bass its own instrument:

```
STRING ──▶ PICKUP ──▶ tone ──┬── clean (lows, kept clean) ──┐
(four)                       ├── dirt (highpassed, clipped) ┼─▶ COMP ─▶ AMP ─▶ CAB
                             └── sub octave (tracked) ──────┘
```

- **The pluck is a pulse, not a noise burst.** The loop is filled with the
  velocity wave of a string pulled aside at the pick position and released (a
  1/n spectrum under the pick comb, rounded by the hand's hardness and by
  velocity, with a few ms of scrape noise on the edge), so the fundamental
  leads and the note starts with a thump. The guitar's Karplus-Strong burst is
  3ms of noise; on a low E it was 24ms, measured as 178 zero crossings in the
  first period and a quarter of a second before a waveform appeared, with the
  fundamental 13-17dB under the 2nd and 3rd harmonics. That was most of what
  read as unnatural. A little jitter in position and hardness per note keeps a
  run of equal notes from being one sample eight times.
- **The losses are times** (`setLosses`, as guitar.js's): sustain is a T60
  (1.6s at 0, 5s at the 0.4 default, 29s at 1, a little less up the neck),
  and the partials at 1.5kHz ring 0.19 of it (0.07 on flats), the loss
  one-pole solved for that. As per-trip numbers a note fell 21-32dB a second
  and everything over 600Hz was gone inside one, which is a filter closing.
- **A pickup by the bridge gets its lows back** (`pkLow`), and a pluck by the
  bridge some of its level: by position alone the picked and slapped tones had
  no bottom, and slap sat 15dB under the rest. The pickup's tap is `p` of a
  period (it was `2p`, a notch on the 5th harmonic instead of the 10th).
- **The stretch is a real inharmonicity coefficient**, `B ≈ 2.25e-4` for a
  roundwound E at the default `stiff`, falling for higher strings: `dispCoef`
  solves the coefficient of an 8-stage first-order allpass cascade per note so
  the 10th partial sits exactly at `n·f0·sqrt(1 + B·n²)` (it is the loop's
  PHASE delay that has to fit, a third of the group delay's quadratic term,
  which is how a first attempt came out at a third of the stretch). The two
  fixed allpasses it replaces measured dead harmonic on a bass.
- **Two polarizations per string** (`makeString`: `a` and `b`), the second
  sensed at 0.55, lost into the bridge faster (`g^2.6`) and tuned 0.28Hz up,
  for the two-stage decay and slow swell of a real note. The fretboard is in
  one plane only.
- **The dirt is parallel and highpassed.** Distorting a bass whole makes the
  fundamental intermodulate with everything above it and the low end vanishes,
  so GRIND only works above XOVER and the clean lows go back underneath.
- **There is always a compressor**, and it gets a track slider (`morph`) rather
  than a corner of the panel: threshold down and makeup up together, so it's one
  "more compression" control.
- **Fret buzz is a one-sided clip inside the string's own loop** (the fretboard
  is only on one side of the string). Wound up with the hand control at the top,
  that *is* slap. Its threshold is set against the pulse's peak, so the default
  `fret` 0.25 is clean and the top of the knob catches most of a hard note.
- **Round vs flat** (`bsstrs`) scales the loop damping, the excitation
  brightness and the dispersion together — flats lose their highs at once and
  have far less clank.
- `test/bass.test.js` pins all of the above by rendering the processor source
  in Node, as `reverb.test.js` does: tuning, the fundamental's level, the
  attack's zero crossings, the decay rates, the stretch (solved from the loop's
  phase response), DC, and velocity.
- The octaver is a tracked oscillator following the string's envelope, not a
  flip-flop divider, so it never glitches (a real one does).
- **The four voices are four strings** (E1 A1 D2 G2, `OPEN_F`), the
  guitar's fretboard model cut down: a note goes on the string the left hand
  reaches most easily (`placeCost`, `pickString`), one string plays one note
  (a new fret on a ringing string stops it), a double stop is laid low to
  high in one hand position (`placeChord`) and raked by the plucking
  fingers 7-12ms a string. The stiffness follows the pitch, as it always
  did, with a touch more for a fretted note (`r^-0.3`, 13% at the seventh
  fret): over the vibrating length squared, as the guitar has it, every
  fretted note's partials ran two to three times sharper and the bass
  twanged. The pluck and pickup points are fractions of the vibrating
  length, so a note high on the E string is rounder than on the G.
- **The fingers** (`bsfnoise`, the `hands` row). A velocity at or under
  `DEAD_VEL` (0.1) is a ghost note: struck as hard as a played one, its ring
  cut to about 60ms, top first. A note tied into the next onto the same
  string, within five frets, is hammered on or pulled off (`tryLegato`, the
  builder posts `legato` by the silverbox's tie rule). A quick hand move of
  two frets or more squeaks on the next fretted string (all four are
  wound), and a finger lifting off a note the string is not about to play
  again thumps (`fingerOff`; it no longer jumps to the open pitch, a chirp on
  every release). No vibrato or sympathy, which the guitar has: a bass player damps the open
  strings, and a bass line rarely wants the wobble.
- **Less twang than it had**: the stiffness at the default is the middle of
  what roundwounds measure (2.25e-4 on the open E, from 2.9e-4), the
  pickup's comb subtracts 0.6 of the tap (at 0.78 its peaks sat 18dB over
  the fundamental), the pluck's edge and scrape are softer and follow
  velocity more (a soft note is round, a hard one bites), the pluck sits at
  0.22 by default (over the pickups, from 0.14 by the bridge), and the tone
  pot's middle is 1.7kHz. Measured on the whole chain, the first 60ms of a
  low note carries 3.5-4dB less above 800Hz.
- **The panel** is one section a row (tone, hands, strings, dirt, amp, cab),
  and on a phone the guitar's layout: cards with bold headings, the selects
  on the heading's line, the knobs in columns that fill each line.
- **Controls** — DRIVE / TONE / COMP / SUSTAIN plus `sq-param-group--bass`
  (hand row, dirt row, amp+cab row). Keys are `bs` + short key → `bas_<short>` /
  `bas.<short>`, generated from `BASS_NUM_CTLS`. Six amps, five cabs, three pickups. Tones via `bassTone(name)`; panel markup is
  `BASS_PANEL` in `app/studioMarkup.ts` with the dropdown filled at runtime.
- **The amps are NAM captures of our own** (`namBassAmps.js`, from
  `scripts/nam-amps/`, the guitar's arrangement): `flip`, `svt` (shown as
  valve stack), `pig` (British head), `gk` (solid state), `grit` (modern
  grit, lows kept clean), and `di`, no amp. Run a render quantum at a time
  after the compressor, DRIVE how hard they are hit, levelled by their `lvl`
  tables, then the panel's four bands (gentler than the circuit's), the low
  cut and the cab. The hand-written circuit plays until they arrive, or if
  they never do. The ids are in songs, so only the labels are free to change.
  A capture on the nam stage still replaces amp and cab (`namRig.js`).
- **Loading** — as above; falls back to `buildPluckBassVoice`.

## Subby — the sub bass (`dm:sub`, `public/js/subbass.js`)

An instrument for the bottom two octaves and nothing else. The 20-80Hz region
has four problems no general-purpose engine solves, and each one is a feature:

```
        PITCH ENV (the 808 drop)
                |
                v
OSC x stack ----+--> clean (the actual sub, kept clean) ------+
(shape morph,   |                                             |
 detuned)       +--> SHAPER -> HPF(xover) -> LPF(tone) -------+--> [split at xover] -> GLUE -> CEILING
                |    (the harmonics that make it audible)     |     below: straight past
SUB OCT --------+---------------------------------------------+     above: RESONATOR
```

- **Most listeners cannot hear it.** A phone speaker starts around 500Hz and a
  laptop around 180Hz, so a 35Hz sine is *literally silent* on the two things
  most people listen on. The fix isn't level, it's **harmonics**: generate them
  and the ear rebuilds the fundamental it cannot hear. That parallel harmonics
  path is the whole reason the engine exists, and it's why DRIVE gets a track
  slider. Measured: at drive 0.9 the >180Hz energy is ~1.7x the fundamental; at
  drive 0 it's -47dB (a genuinely pure sine).
- **The shaping is parallel and highpassed**, for the same reason bass.js's dirt
  is — distort a sub whole and the fundamental intermodulates with everything
  above it and the bottom disappears. `xover` (60Hz..800Hz) is where the shaped
  path starts; nothing below it is ever distorted.
- **EDGE biases the signal BEFORE the drive gain**, which is the only place it
  does anything (past a 50x gain an offset is invisible). Biased first, a
  clipper makes a pulse whose duty cycle is no longer half — and an uneven duty
  cycle *is* the even harmonics. Four shapers: tube / fold / fuzz / **rect**,
  and rect has to rectify the *bounded* signal, because full-wave rectifying an
  already-clipped square gives a constant that the DC blocker then eats.
- **Monophonic, always.** Two notes a third apart at 40Hz beat at a rate you
  feel as lumpiness rather than hear as harmony. Last-note priority plus glide,
  and `subglidem` picks always/legato — legato slides only into a note arriving
  while another sounds, which is the 808 slide and the whole of a drill bassline.
  The glide TIME is the track's own `glide`.
- **Asymmetric shaping at 30Hz makes DC**, and DC is a cone held off-centre with
  the amplifier's headroom spent holding it there. Hence DC blockers after the
  shaper and at the output, a rumble filter (`hpf`), and a ceiling that stays
  **linear until 75% of the limit** — a curve that bent everywhere put harmonics
  on the one patch whose point is having none.
- **The 303 resonator is a band split, not a stage in the chain.** The
  silverbox's filter — 3-pole diode ladder, 18dB/oct, diode-clipped feedback,
  2x oversampled — with its own MEG (`renv` / `rdec`) and its own accent RC
  whose time constant tracks resonance, so consecutive hard-hit steps stack
  into a climb instead of each being an isolated blip (velocity above 0.6,
  same ramp as the silverbox's). It hangs behind a highpass at **the same
  `xover`** the harmonics path uses, and the low band is taken as the
  *complement* of that highpass (`sig - hi`) so the two always sum: below the
  crossover the sub goes past untouched, above it everything goes through the
  ladder. Measured, the fundamental moves under 0.4dB across the whole cutoff
  range while 2-6kHz drops 13dB.
  The obvious wrong version is putting it inside the harmonics path, and it
  looks right until you morph the shape towards saw: the clean path is the RAW
  oscillator, full range, so its harmonics run straight past a filter buried in
  the shaped branch — measured, that cut 3.2kHz by 0.3dB where it should have
  cut 30. `reso` 0 bypasses the whole stage (and resets its state), so every
  patch written before it exists is unchanged and a sub that isn't acid costs
  nothing.
- **The pitch drop is the attack transient.** It's why an 808 has a beater sound
  at all when it is otherwise a sine. `drop` spans 40 semitones and lands exactly
  on the note; `click` adds the band of noise that is often the only part of the
  note a small speaker reproduces at all.
- **A retrigger is crossfaded, because the phase reset is a step.** Every note
  starts at `phase` (that is the control's whole point), but snapping the
  accumulator while the last note is still ringing is a discontinuity scaled by
  whatever that note had got down to — and carrying the envelope across a
  retrigger, which the voice does deliberately, only makes it bigger. The
  interrupted wave is kept as a tail running at the old note's pitch and faded
  out under the new one over 3ms, smoothstepped so neither the value nor its
  slope steps at either end. Measured over 64 patches, the worst jump at a
  retrigger went from 140x the wave's own slope to 4x. Deleting the tail brings
  the click back on any two consecutive notes close enough for the first to
  still be sounding.
- **The shapes share one phase accumulator** (sine -> tri -> saw -> square,
  polyBLEP on saw/square) and are **zero-crossing aligned**, so `phase` means the
  same thing whichever shape is loaded. The detune spread hangs either side of
  the note, so changing `stack` never retunes the track.
- **Controls** — the four sliders are DRIVE / TONE / SHAPE / DECAY; the rest is
  `sq-param-group--sub`. Keys are **`sub`** + short key -> `sub_<short>` /
  `sub.<short>`, generated from `SUB_NUM_CTLS`. **Not `sb`** — that prefix is the
  silverbox's (`sbwave` / `sbaccent` / `sbtune`), and two engines sharing one
  prefix on the same flat `t.params` is a collision waiting for whichever of them
  gains a control the other already has. Patches via `subTone(name)`; panel
  markup is `SUB_PANEL` in `app/studioMarkup.ts` with the dropdown filled at
  runtime from `SUB_TONE_NAMES`.
- **Loading** — same Blob-URL registration as the silverbox/contagion/hexop/
  guitar/bass from `loadWorklet()`; a failure falls back to a plain Tone
  `MonoSynth` sine (no harmonics path, so inaudible on a small speaker, but
  never silent).

## Drone (`dm:drone`, `public/js/drone.js`)

Modelled on the Grone: a drone voice built around an oscillator that
is a counter and a formula rather than a wave. Named for what it does, like
the other emulators.

```
EQUATION OSC x6 ─┐   (16 equations, A0 / A1 / A2, rate)
NOISE ───────────┼─▶ VCF (MS-20 style) ─▶ DELAY (fwd / rev) ─▶ CLOUD (grains, freeze) ─▶ L/R
LFO (8 shapes) ──┴──────▲ MOD1 ──────────────▲ time
```

- **The oscillator is bytebeat.** A counter `t` advances, one of sixteen
  integer formulas of `t`, A0, A1 and A2 is evaluated, and its low eight bits
  are the output, held between ticks like an 8-bit DAC. Terms with a small
  shift are the pitch, terms with a big one change a few times a second, and
  the bitwise operators between them are rhythm and timbre at once.
- **The note is the sample rate**, which is what the hardware's rate knob
  is. The counter runs at `256 f / a`, so every equation's `t*a` term ramps
  once per period of the note and A0 changes how fast the slow terms run
  against the pitch rather than retuning the track. `rate` trims it by up to
  two octaves either way.
- **A0 / A1 / A2 are integers** (A0 1..16 the multiplier, A1 / A2 2..15 the
  shifts), so a sweep steps and an LFO on one is a sequence. They are the
  timb / morph / decay sliders; harm is the cutoff, as on the silverbox.
- **Every note starts its counter at a fixed offset (`T0`), not at zero.**
  From zero, the slow terms are all zeros for seconds and the `&`-masked
  equations were silent until they filled in (measured 30dB down).
- **A level trim per equation** (`EQ_TRIM`), measured across a grid of
  settings and three octaves, so the select changes timbre and not level:
  fifteen sit within 0.2dB, smear 4dB under (an OR holds most bits high, so
  it is mostly DC, and more trim only clips).
- **The filter is the MS-20's character, not a measurement**: a 12dB TPT
  state-variable lowpass with the bandpass state clipped inside the loop, so
  resonance screams and then holds its own level. Oscillator and filter are
  2x oversampled.
- **The LFO is the Grone's eight** (ramp up / down, square, triangle, sine,
  sweep, random levels, random slopes), free-running, into the cutoff (MOD1)
  and, as on the Grone 2, the delay time.
- **The delay reverses** with two heads walking backwards through
  delay-time-long chunks under crossfading triangular windows.
- **The cloud is Clouds' granular mode, simplified**: a 4s buffer, position,
  size, pitch (±2 octaves), density, texture (window shape), spread,
  feedback, blend, and freeze, which stops recording so the grains keep
  sounding with no notes playing. Clouds' other modes and its reverb are not
  modelled (the rack has a reverb).
- **HOLD latches by default.** The step's length is ignored and a note holds
  until a note arrives at a later instant (notes on the same instant are a
  chord and all hold), or the transport stops (`off` releases everything).
  With the track's glide up, the k-th tone of a new chord takes over the k-th
  voice of the old one and slides there; voices nobody claimed are released
  once that instant's events are done (`releasePending`). `gate` is an
  ordinary synth.
- **A pattern with no notes for the track lets it go too**: on the first step
  the transport runs in it (`_heldSlot` / `_seqHeld`, transport.js), only a
  note the sequence played. It used to drone on through every section it was
  left out of.
- **Mute and solo let a latched note go** (`releaseSilencedTracks`,
  signal.js, via the voice's `releaseHeld`). Mute withholds the transport's
  next note, which is the only thing that releases a latch, so a muted drone
  used to drone on. It fades on its own release, as any muted note does.
- **An idle drone costs nothing**: once nothing is held and the output has
  been under -100dB for longer than the cloud's buffer reaches back, the
  block is skipped, unless frozen.
- **Controls** — `drn` + short key → `drone_<short>` / `drone.<short>`, from
  `DRONE_NUM_CTLS` / `DRONE_SEL_CTLS` in engineData.js. `drn`, not `d`: that
  is the hexop's. The equation and LFO-shape selects store NAMES
  (`drneq: "octaves"`). Patches via `droneTone(name)`; panel markup is
  `DRONE_PANEL` in `app/studioMarkup.ts` with the dropdown filled at runtime.
- `test/drone.test.js` renders the processor in Node: pitch at the note, the
  rate knob's octave, every equation audible and bounded, latch / stop /
  glide, freeze, and idle silence.
- **Loading** — Blob-URL registration from `loadWorklet()`; a failure falls
  back to a detuned saw `PolySynth` with a slow envelope.

## Vox (`dm:vox`, `public/js/vox.js`)

A singing voice, built source-filter, which is how a voice works: the folds
make pulses, the throat and mouth are resonances the pulses ring.

```
GLOTTIS x copies ─┐                    ┌─ F1 ─┐
(pulse, vibrato,  ├─ tilt ─┬─ voicing ─┼─ F2 ─┤
 drift, growl)    │        │           ├─ F3 ─┼─ + ─▶ L/R
BREATH (noise, ───┘        │ ASPIRATION   F4 ─┤   ▲
 pulsed by the folds) ─────┘           └─ F5 ─┘   │
CONSONANT (hiss, burst, murmur, formant glide) ───┘
```

- **The source is a Rosenberg glottal pulse**, its derivative (what the mouth
  radiates): one sharp event a period, the closure, band-limited with a
  polyBLEP. `bright` shortens the open phase and quickens the closure;
  velocity pushes it too. A tilt lowpass follows the same effort.
- **Five formants in parallel**, TPT SVF bandpasses at unity peak gain,
  alternating in sign (Klatt's parallel bank: in phase, neighbouring skirts
  cancel into a notch). Frequencies, levels and bandwidths are the classic
  singer tables (`VOX_FORMANTS` in engineData.js, flattened into the
  processor's prelude), bilinear across five vowels (harm, `u o a e i`) and
  four voice types (timb, soprano..bass). Each level is tilted back up by
  `f/500` against the source's -6dB/oct, against a FIXED frequency: relative
  to F1 it made an open a quieter than a closed i. A pitch gain
  `sqrt(262/f0)` takes out the 3dB an octave a lower note loses for having
  fewer closures a second. `focus` scales every bandwidth.
- **F1 never sits under 1.1x the fundamental**: a resonance below the pitch
  rings nothing, so a high note would thin out exactly where it should soar.
  Trained singers tune F1 up the same way.
- **Consonants are scripts** (`VOX_CONSONANTS`): frication through the
  voice's own noise bandpass, a burst, a voice onset time with breath through
  the formants until it (unvoiced plosives, h), a murmur on its own damped
  formants (m n l w y r), and a locus the formants start at and glide from.
  A note message arrives a lookahead early, so **the onset is moved back** by
  as much of the consonant as there is time for (`consLead`): the vowel lands
  on the step, the s before it. Tested. `bite` (consonant level) scales
  the voiced ones too (`deep`): a murmur's level, a voiced plosive's voice
  bar, a nasal's damping, written for its 0.6 default and left as they are
  there, so the knob reaches m, l, b and not only the noisy consonants.
  The `cons` select is greyed out, its title saying why, while the words
  or a lyric are on (`refreshVoxLyric`, params.js): their syllables
  carry their own consonants, and a select that silently did nothing read
  as broken.
- **Words** (`VOX_WORDS`, spelled by `voxSyllables`): the voice builder
  posts a phrase as a flat `[cons, vowel, ...]`; each note instant advances
  it (a chord shares one), resolved when the message ARRIVES so the lead can
  be computed, and an `off` (stop) starts it over. With words off, the
  `cons` select and the vowel slider decide.
- **The lyric** (`sngtext`, a text field in the "sings" row) is typed
  syllables, read by the same `voxSyllables`, and wins over the words select
  while it has a syllable in it (`voxPhrase`). Ordinary spelling is bent onto
  the consonants there are (`VOX_CONS_ALIASES`: ch to sh, j to d, c to k ...);
  see the syllable bullet below for what it reads. It is the engine's one TEXT
  control (`VOX_TEXT_CTLS`), so the song builder's `PANELS` entry carries a
  `text` list beside `num` / `sel`, and setParams, describeEngine and
  strudel's `engineKnobKeys` read it (`.knob('sngtext', 'la di da')`). Sung
  as it is typed, but the builder re-posts the phrase only when a keystroke
  changes a syllable, since a re-post starts it over. A voice preset leaves
  it alone (`voxTone` drops it): it is what the track sings, not its sound.
- **The `phonetic` box reads the lyric as English** (`sngphon`, `"on"` /
  `"off"` like a select, drawn as a checkbox; `voxPhonetic.js`). Each word
  is looked up in CMUdict (`public/js/data/cmudict.txt`, 117k words, one
  character a phone, built by `scripts/make-vox-dict.mjs`, its BSD notice at
  the top) and sung as its syllables, hyphen-joined, one a note:
  `the night is young` is `da nait iz yan`. The phones fold onto what the
  voice has: five vowels plus the glides (AY `ai`, EY `ei`, OW `ou`, AW
  `au`, OY `oi`), ER an e with its r, th as f / d, a cluster keeps its first
  sound (`str` is s), a syllable one consonant after its vowel. Words it
  lacks go through a small letter-to-sound rule set (`letterToSound`), which
  also sings everything until the dictionary arrives. **The dictionary is
  fetched only once the box is ticked** (`loadVoxDict`, ~680KB compressed),
  by the voice builder (which re-posts the phrase when it lands) and by the
  panel's `sung as:` line under the row (`.sq-vox__said`, `refreshVoxLyric`).
  A word with no vowel letter passes through, so `mmm` still hums. A voice
  preset leaves the box alone, as it does the lyric.
  `test/voxPhonetic.test.js` pins the folding, the rules, the file, and that
  every respelling reads back through `voxSyllables` as exactly its syllables.
- **A syllable is `[cons, vowel, vowel2, coda]`** (`VOX_SYL_STRIDE`; the
  `syl` message is a flat list of them). `voxSyllables` reads: a consonant,
  the first vowel, a second vowel letter (or `y` / `w`) straight after it as
  a glide (`ai` eye, `ow` now; `oo` is u and `ee` i), and the first
  consonant after the vowel as the coda (`h` there is silent, anything past
  it dropped). No vowel: `y` is an i, a held consonant (m n l r w y) is a
  HUM (`vowel` -2, the coda spanning the note), anything else an a. The
  note message carries the note's length to the queue (`len`, lead
  included), which is what the processor times both against: the glide runs
  from 30% to 80% of the voiced part (between `consLead` and the coda), and
  the coda starts `codaMs` before the note ends (a murmur, a hiss, or
  `CLOSURE_MS` of closure and a release), never more than 45% of the voiced
  part. The onset and the coda share one script (`consonant()`), which
  writes the locus row and weight the formant code reads. **The level ducks
  with the locus weight** (`duck`, 9dB at the locus): a locus F1 of 250-300Hz
  sits on a middle-C fundamental, and without it every consonant was a bump
  up to 7dB over its vowel. **And a gliding formant is capped at its
  vowel's level** (`formantEnergy`, against the pulse's own harmonics from
  `sourceSpectrum`): F1 rising from the locus crossed a strong low harmonic
  on the way (the 2nd of a middle C under an a) and rang 5dB over the vowel
  it was landing on, the same bump on every consonant. Only F1-F3 while a
  locus is pulling, so it costs nothing on a held vowel. Tested: a coda s hisses at the end and the
  voicing stops under it, a t's closure is silent, an m hums duller than the
  vowel, an `ai` moves F2 from a's to i's, `mmm` has no vowel.
- **A syllable per note** (the pattern's `words`, a string a step, `""`
  meaning none; `normalizeStepWord`, engineData.js): the step editor's
  `sings` field, on a vox track only. The transport hands it to the hit
  (`opts.word`, the arp's first note and every ratchet), the builder reads
  its first syllable (`voxStepSyllable`, respelled when phonetic is on) and
  posts it on the note (`syl1`), and the processor sings it in place of the
  lyric's next syllable WITHOUT moving the lyric on, so the lyric picks up
  where it was at the next note with none. Works with the lyric off too (it
  replaces the consonant select and the vowel slider for that note). The
  grid labels the note with its syllable. Serialized only when a pattern
  has one; code cannot hold it (`lossyOf`). Builder: `setStep`'s `word`
  (MCP `set_step`).
- **Saved lyrics** (`sngbank`, the second TEXT control: the track's lyrics
  joined by `VOX_BANK_SEP`, at most `VOX_BANK_MAX` 16 in `VOX_BANK_CHARS`;
  `voxBankList` / `voxBankText`, engineData.js, pure). The panel's `saved`
  row: a select (`.p-snglyric`, not a param: picking one writes `sngtext`),
  `save lyric` and `remove` for the lyric in the box (`voxBankEdit`,
  `refreshVoxBank`, params.js), and the param itself in a hidden input so
  the generic text wiring carries it. It is in `t.params`, so the song,
  undo, p-lock, a patch and a jam carry it; a voice preset leaves it alone,
  as it does the lyric. The select is what a controller's knob steps
  through (the FM-1's instrument page has it as `saved`).
- **Breath** is noise pulsed by the folds (0.35 + 0.65 x flow), through the
  same formants; above 0.75 the voicing fades out and it whispers.
- **Vibrato after a delay**, faded in over 0.4s; **drift** is a per-copy
  random walk in pitch and level plus a scoop up into each note; **growl**
  alternates each copy's period length and level, a subharmonic.
- **The choir is copies of the source per note** (`voices` 1..8, `detune`,
  `spread`), each with its own vibrato rate trim and drift, through one
  formant bank per side (one bank when there is one copy or no spread).
  Measured in Node, 8 copies on a 4-note chord is ~10% of realtime.
- **`mode` mono** is a lead: one voice, last note wins, a note arriving while
  another is held slides (the track's glide, else a 40ms slur) and keeps the
  envelope and the vibrato going.
- **Keys** are `sng` + short key -> `vox_<short>` / `vox.<short>`, from
  `VOX_NUM_CTLS` / `VOX_SEL_CTLS`. `sng`, not `vox` or `vx`: the contagion's
  prefix is `v`. `voices` is 1..8, so its lane maps through its range. The
  panel is `VOX_PANEL` in studioMarkup.ts; the consonant and words option
  values are spelled there by hand and `test/vox.test.js` holds them to the
  tables. Voices via `voxTone(name)`, dropdown filled from `VOX_TONE_NAMES`.
- `test/vox.test.js` renders the processor in Node: pitch and level across
  the range, formant positions per vowel, brightness, size, the whisper, an s
  before the step and voicing on it, every consonant bounded, words cycling
  and restarting, choir width and level, the mono slide, release, presets,
  and the markup against the tables.
- **Loading** — Blob-URL registration from `loadWorklet()`; a failure falls
  back to a fat-triangle PolySynth through a fixed "ah" bandpass.

## Breath (`dm:breath`, `public/js/breath.js`)

The wind instruments: saxes, clarinets, oboes, bassoons, trumpets, trombones,
horns, tubas, flutes and pipes, and sections of them. Named for what it does,
like the other emulators.

```
BREATH ──▶ EXCITER ──▶ BODY ──▶ SECTION ──▶ L/R
pressure    reed        two        1..4
(attack,    lips        formants,  players
tongue,     jet         a mute
swell)        └─ AIR (noise through the tube)
```

- **Additive, and that is the design.** Up to 48 harmonics of the note, each
  with a level recomputed every 16 samples (`spectrum()`) and ramped per
  sample. A tube locks its partials to exact multiples of the note, so
  nothing is lost, the pitch is the note to the cent with no loop to tune
  (tested, G1 to A6, every exciter), nothing can alias (a harmonic past 0.47
  of the sample rate is not generated; tested under -80dB), and the spectrum
  is a formula the tests read back. Every harmonic of a player is one phase
  rotor through a Chebyshev recurrence, one multiply and one subtract each;
  measured in Node a note is about 1% of realtime.
- **Brightness follows the breath.** The spectrum is `n^-alpha` (alpha from
  `edge`) under a break frequency (the tone slider, 250Hz..8kHz, tracking the
  note by the 0.35 power) with a rolloff above it (`ORDER`: reed 18, lips 12,
  jet 24dB/oct), and the break moves with the pressure by `DYN_OCT x dyn`
  octaves (reed 2.5, lips 5, jet 2). The pressure is `(0.3 + 0.7 vel) x env`,
  so velocity is loudness AND brightness, and every note opens through its
  attack and closes through its release. The level law is `p^1.25` on a
  spectrum normalised to unit power, so a preset's formants never move its
  level.
- **Three exciters** (`brtkind`, a message, live): `reed`, `lips` (a flatter
  spectrum under the break, a pitch blip with the tongue) and `jet` (alpha
  rises by `3.5 x (1.1 - p)`, so a soft flute is near a sine; past p 0.95 the
  fundamental gives way to the octave; the chiff lifts harmonics 2 and 3 for
  30ms). `BREATH_KIND_TIPS` is the status line.
- **The bore is odd / even** (`bore`): at 0 the even harmonics are 0.06 of
  themselves below ~1.8kHz and come back above it (a clarinet, a pan pipe).
- **The body is a gain curve, not filters** (`buildBody`, a 256-point table
  over nine octaves, rebuilt only when `f1` / `f2` / `res` / `mute` move):
  two fixed peaks (`f1` 150Hz..2.5kHz, `f2` 500Hz..6kHz, exponential;
  `breathF1` / `breathF2` in engineData.js turn Hz into knob positions and the
  presets are written in Hz), up to 18dB. The harmonics are read off it, so
  vibrato moves each harmonic across the peaks. `mute` is a highpass, a peak
  at 1.9kHz and a level drop.
- **The air** is noise through three TPT band-passes per note: the body's
  region and 3kHz for a valve, pulsed by the first player's phase (a valve
  lets air through in puffs); the note and its octave (Q 9) plus a broad
  3.5kHz for a jet. It goes as `p^0.6` against the tone's `p^1.25`, so a soft
  note is the breathier one. Measured against the tone at air 0.5 (the
  slider's default on every engine, so it has to be modest): reed about
  -36dB, lips -41, jet -33; `air` squared, 12dB more at the top. It was 10dB
  louder at first and read as hiss.
- **What keeps it from being an organ stop.** A sum of harmonics on a smooth
  curve, in sine phase and dead steady, is a filtered sawtooth however the
  curve is drawn, and that is what the first cut sounded like. So: each
  harmonic has a fixed phase of its own (`PHC` / `PHS`, a cosine recurrence
  beside the sine one; it also takes a quarter off the peaks); each harmonic
  of each NOTE sits up to 3dB off the curve, the same way every time
  (`hash2(n, noteKey)`, `IRR_DB`); each wavers slowly by itself (`shim`);
  the breath's turbulence shakes the tone's level (noise under 200Hz on the
  gain, `turb`, scaled with the air and stronger on a soft note), so every
  harmonic carries a skirt of air; the brightness trails the pressure by
  25..40ms (`v.pb`, `LAG_T`), so the top of the tone arrives last; a note
  starts up to 30 cents x drift off and settles in 60ms (`onErr`), wavers a
  couple of cents while held (`jit`), and its vibrato's depth and speed
  wander. The presets' attacks are 17..55ms, not 10. Everything but the
  phases, the 3dB and the lag is zero at drift 0 / air 0, which is how the
  tests still measure the bare spectrum.
- **The breath**: `atk` 4..400ms (default 0.4, 25ms), `tongue` (pressure overshoot of up to 35%
  and a burst of air), `swell` (a held note falls to 0.35 or grows to 1.35
  over 0.6s), release 20ms..1.5s to -60dB (the decay slider), `growl` (AM
  near 80Hz, wandering, and a brighter tone), `flutter` (AM at 24Hz), and a
  slow waver scaled by `drift`.
- **The pitch**: `scoop` (up to 2.5 semitones under on a reed, gone in
  25..85ms), `fall` (in the release the pitch heads down up to an octave and
  the release is stretched up to 4x to fit it), vibrato after `vdelay`
  (`VIB_CENTS` / `VIB_PRESS`: a reed's is pitch, a jet's mostly breath).
- **A section** (`players` 1..4, `detune`, `spread`): each player has a rotor,
  a fixed tuning offset (`P_TUNE`), a vibrato rate trim, a drift walk, an
  entry up to 22ms late, and an equal-power pan. Normalised by
  `1/sqrt(players)`: four are within 3dB of one (tested). They share the
  note's spectrum.
- **A slur keeps the breath going.** The builder posts `legato` by the
  silverbox's tie rule (as guitar.js does; every note of a chord gets its
  first note's answer), and the processor hands a slurred note to the voice
  nearest in pitch that is held or was let go inside 50ms and has not been
  claimed at this instant (`slurVoice`, so a tied chord slurs voice for
  voice): no attack, the pitch glides (the track's glide, else 35ms).
  `brtmode` mono is one voice, last note wins.
- **Six voices stolen quietest first**; a stolen or retriggered voice keeps
  its phases and its envelope level. Idle is digital silence.
- **Controls** — the four sliders are TONE / AIR / VIBRATO / RELEASE. Keys
  are `brt` + short key -> `breath_<short>` / `breath.<short>`, from
  `BREATH_NUM_CTLS` / `BREATH_SEL_CTLS` in engineData.js (`brt`, not `b` or
  `bs`: the bass's is `bs`). Every numeric control is a k-rate AudioParam.
  `players` is 1..4, so its lane maps through its range. 27 instruments via
  `breathTone(name)`, complete; panel markup `BREATH_PANEL` in
  `app/studioMarkup.ts`, the dropdown filled from `BREATH_TONE_NAMES`.
- **Strudel**: `s("breath")` by name; a wind's name (`gm_trumpet`, `gm_tuba`,
  `sax`, `gm_flute` ..., `WIND_SOUNDS` in strudel.js, tried before the
  melodic rules so a bassoon is not a bass) is the breath with that
  instrument loaded (`voiceFor` returns a `preset`, which `realize` puts in
  the part's native settings unless the code names one). The portable export
  is one name per exciter (`WIND_EXPORT`).
- **Reasoned, not measured**: the formant positions are the published ones
  per family; the rolloffs, the dynamics and the noise levels are honest
  character. No bore, reed or lip is simulated: a waveguide would be the
  "real" model and would have to be tuned per note per exciter.
- `test/breath.test.js` renders the processor in Node and pins all of the
  above, plus the tables against the processor and the markup, every
  instrument's level and tuning, the builder and the Strudel round trip.
- **Loading** — Blob-URL registration from `loadWorklet()`; a failure falls
  back to a filtered saw `PolySynth`.

## Lancet (`dm:lancet`, `public/js/lancet.js`)

A snare drum synthesizer, seven ways: four knobs (DECAY, TIMBRE, COLOR,
PITCH) and an FX amount whose meaning changes under each of seven models,
a velocity amount, and a randomizer that throws the knobs per hit. Named for
what it does, like the other emulators: a lancet is a small sharp cut.

```
TRIG ─▶ randomizer ─▶ MODEL (one of seven) ─▶ that model's FX ─▶ ceiling ─▶ out
         (per hit)     analog · slap · modal · physical · fm · granular · blend
```

- **Each model is its own instrument, and the FX stage is the model's.** An
  effect that suits one snare ruins another, so each carries its own: the
  analog's a soft-to-hard clipper, the slap's a gentle soft clip, the modal's
  a multiband distortion that leaves the lows alone, the physical's a rough
  asymmetric drive, the fm's a fold, the granular's a compressor with
  presence, the blend's an old sampler (a slower clock and fewer bits). The
  first fifth of the fx knob brings the stage in from clean, so 0 is clean on
  every model.
- **The models, and what the two knobs do on each** (`LANCET_MODEL_TIPS`,
  engineData.js, the status line when one is picked): *analog* is two sine
  shells and a noise band (timbre the noise, color the pitch envelope and
  shell balance); *slap* sines through a sine waveshaper over a bright
  clipped noise (color the shaper, timbre body against noise); *modal* a
  fundamental and seven partials at a drum head's own mode ratios plus
  processed noise (color the partials' level and tilt, timbre the noise);
  *physical* a noise exciter through three resonant delay lines with a
  lowpass in each loop and wires riding an envelope of the head (timbre the
  exciter's brightness and the damping, color the mode ratios from harmonic
  to a membrane's and how much the lines couple); *fm* a sine carrier under
  two sine modulators and a noise modulator (timbre the noise modulator's
  level and tone, color the ratios); *granular* a plain snare under a cloud
  of grains read from a source made per hit (timbre crossfades rattle, chain,
  paper, coin and sand, color sets pitch, length and density together);
  *blend* four synthesized high layers crossfaded by timbre over three bodies
  blended by color, band-limited and warmed. The blend's "records" are
  synthesized layers: there are no samples in here. **Reasoned, not
  measured**: each model is what its name says, built honestly, with no
  hardware under test.
- **The knobs are latched per hit.** The model, the randomized knobs and the
  velocity are read when the hit lands and held for its length, so a
  randomizer landing on another model mid-roll does not retune a hit already
  sounding. FX is the one knob read live (a lane on it sweeps the
  distortion), with the hit's random offset added.
- **The note is the pitch knob.** C2, the note every blank step on a drum
  kit gets, is a 180Hz body; each semitone is a semitone; `lnctune` trims
  ±12. `dm:lancet` is `melodic: false`, and `guessIsDrumKit` (meter.js), the
  song builder's copy of that regex and `patchPreview.js`'s all match
  `lancet`, since the name says no drum.
- **Velocity is a level and a little more** (`lncdyn`): a hard hit is a touch
  brighter and longer, a soft one duller and shorter, by as much as the knob
  says. At 0 every hit is the same.
- **The randomizer** is an amount per destination (`lncrdecay`, `lncrtimbre`,
  `lncrcolor`, `lncrpitch`, `lncrfx`, `lncrlevel`, `lncrmodel`), thrown at
  every trigger: a knob anywhere on its travel at full amount, the pitch
  within an octave, the level down to a fifth, and `rmodel` the CHANCE a hit
  picks any model. The stream is a seeded xorshift inside the processor, so a
  render in the tests is a render.
- **Four voices, a roll's worth.** A hit on a voice already sounding fades
  the old one out over 2ms under the new one. One-shot: `release` is a no-op
  (a keyboard key lifted early must not cut a snare), as for the 808 voices;
  the processor's `off` fades everything, for the tests.
- **A hit is not finished before it is 60ms old**: the physical model's lines
  have not come round once inside a control block, and the exciter alone
  read as finished, which silenced the model after its first block.
- **Controls** — the four sliders are TIMBRE / COLOR / FX / DECAY (the pitch
  is the note). The rest is `sq-param-group--lancet`: the strike dropdown
  (filled at runtime from `LANCET_TONE_NAMES`), the model select
  (`lncmodel`, a name from `LANCET_MODELS`), tune and velocity, and the
  randomizer row. Keys are `lnc` + short key → `lancet_<short>` /
  `lancet.<short>`, from `LANCET_NUM_CTLS` / `LANCET_SEL_CTLS`. Strikes via
  `lancetTone(name)`, complete (model, panel, the four sliders); panel markup
  is `LANCET_PANEL` in `app/studioMarkup.ts`.
- **Strudel**: `s("lancet")` by name; `.bank("lancet")` puts `sd` / `cp` /
  `rim` on it and the rest of the kit on the 808. The portable export is
  `sd`.
- `test/lancet.test.js` renders the processor in Node: every model at every
  corner finite, under full scale and ending; the level spread across models;
  pitch at the note and the tune; decay a length on every model; timbre and
  color doing what each model says; fx clean at zero and dense above it;
  velocity and dyn; the randomizer throwing only what it is told to; a roll;
  the strikes; the markup against the tables; the builder; the Strudel round
  trip.
- **Loading** — Blob-URL registration from `loadWorklet()`; a failure falls
  back to the 808 snare (`buildDrumSynthNode("808-snare")`).

## Halo (`dm:halo`, `public/js/halo.js`)

A cymbal synthesizer: hats, rides, crashes, chinas, splashes and a gong from
one voice. Named for what it does, like the other emulators: a halo is a
ring of light, which is what a cymbal is to the ear.

```
TRIG ─▶ vary ─▶ MODEL ─────────▶ AMP ─▶ TONE (hp + lp) ─▶ + ─▶ WIDTH ─▶ L/R
                metal · fm ·      ▲      read live         ▲    (mono-safe side)
                modal · noise     │                        │
                   ▲ BLOOM ───────┘               STICK ───┘
```

- **Four models** (`hlomodel`, `HALO_MODELS`): *metal* is the 808's six
  square oscillators at the circuit's own frequencies (205.3 .. 800Hz,
  polyBLEP) through its 3.44k and 7.1k bandpasses, the low band fading as the
  size goes down so a small one is a hat; *fm* three inharmonic carrier /
  modulator pairs whose index falls with the hit; *modal* forty resonators on
  `(1 + 0.35m)^p` over a 420Hz bottom, each nudged by a fixed hash, each
  decaying as `ratio^-0.4` of the knob, struck at fixed per-partial phases
  (in phase, forty of them summed to one spike four times the cymbal's
  level); *noise* two bandpasses whose width is the spread, the level put
  back as `sqrt(Q)`. SPREAD is each model's own character (the metal's ratio
  exponent, the fm's index, the modal `p` from 1.2 to 2, the noise's Q);
  SIZE scales every partial, an octave and a half either way, bigger lower.
  `HALO_MODEL_TIPS` is the status line. **Reasoned, not measured** beyond
  the 808's oscillator values.
- **Tone is read live, the rest latched per hit.** The hp (150Hz..2.4kHz)
  and lp (1.6kHz..up) after the model, both two-pole, are recomputed every
  control block, so a lane on the tone opens a ringing crash. Size, spread,
  decay, the model and the hit's random offsets are read when it lands.
- **Two-speed envelope**: half the level falls at a seventh of the decay,
  half at the decay (30ms..9s, `0.03·300^decay`). The modal model uses its
  partials' own decays instead.
- **The bloom** (`hlobloom`) is a second envelope that rises over 40..300ms
  and decays at the knob, with the strike turned down under it; on the modal
  model it drives noise into the partials (scaled `sqrt(1 - r²)` per partial,
  so a held partial rings at about its struck level).
- **Choke mode** (`hlochoke` "choke") makes one hi-hat: the note message
  carries the step's length (`dur`), and the hit fades 18ms after it, and a
  new hit fades every hit before it over 8ms. Trig mode ignores both and
  rings up to six hits at once (eight slots, the oldest faded over 3ms past
  six). `release` (a computer-keyboard key let go) closes a choked hat and
  leaves a trig one ringing; the transport's stop goes through a new
  `silence` hook on the builder (`DrumSynthVoice.silence` prefers it to
  `release`) and fades everything over 30ms.
- **The width is mono-safe**: a side signal from three short Schroeder
  allpasses (1.3 / 2.1 / 3.1ms, g 0.45; a longer chain smeared a choked hat
  into a 50ms tail) is added to L and taken from R, so L + R is the cymbal
  exactly (tested sample for sample).
- **Velocity** is a level and a little tone (`hlodyn`); `hlovary` throws the
  tone, pitch, decay, stick and level per hit from a seeded xorshift, so a
  render in the tests is a render. The note is the pitch, C2 the nominal
  cymbal; `hlotune` trims ±12.
- **Controls** — the four sliders are TONE / SIZE / SPREAD / DECAY. The panel
  (`sq-param-group--halo`) is the cymbal dropdown (filled from
  `HALO_TONE_NAMES`), model, choke, tune, velocity, stick, bloom, width,
  vary. Keys are `hlo` + short key → `halo_<short>` / `halo.<short>`, from
  `HALO_NUM_CTLS` / `HALO_SEL_CTLS`. Fourteen cymbals via `haloTone(name)`,
  complete; panel markup `HALO_PANEL` in `app/studioMarkup.ts`.
- **A drum kit by default**: `guessIsDrumKit`, the builder's `DRUM_RE` and
  the patch preview's know `halo` (a halo patch with no other word in its
  name previews as a hat). Strudel: `s("halo")` (it used to fall through to
  the pad rule); the portable export is `hh`, or `cr` when the decay is over
  0.6. There is no `.bank("halo")`: a bank maps roles to engines, and a
  closed and an open hat on one engine would merge into one track.
- `test/halo.test.js` renders the processor in Node: the tables against the
  processor and the markup, every model at every corner, the level spread
  across models, pitch by note / tune / size, tone (live), decay, choke and
  release, bloom, the width's mono sum, velocity and vary, stop and a roll,
  every cymbal's level, the builder and the Strudel round trip.
- **Loading** — Blob-URL registration from `loadWorklet()`; a failure falls
  back to the 808 open hat.

## Siege (`dm:siege`, `public/js/siege.js`)

The bass drum synth, named for what a kick does to a wall: the techno kick as an
instrument of its own rather than an 808 (a filter rung by a pulse) or a 909
(a triangle into a clipper). Five controls and a drive section that is the
point of it.

```
TRIG ─▶ PITCH ENV ──▶ OSC (sine, V/oct) ─▶ AMP ENV ─▶ DRIVE ─▶ HPF ─▶ out
        (click, depth)   (tune, lock)       (decay,     (fold /    (3-pole
                                             gate)       clip)      30Hz)
```

- **The drive comes after the envelope**, and that decides the sound. In
  front of it, a drive distorts the whole note by the same amount; behind
  it, it crushes the loud start and leaves the quiet tail alone, so a driven
  kick is a crushed attack over a clean sub and the harmonics die with the
  envelope. The gain also lifts the tail (12x at the top of the knob), which
  is why a kick module calls it compression: measured with the default decay,
  the body 100-300ms in sits 21dB higher at full drive than clean, while
  the attack rises 6-8dB. A long decay through it is a rumble.
- **Two drives** (`sgemode`). `fold` is a two-stage wavefolder: a reflecting
  fold (it keeps making new harmonics as it is driven instead of settling
  into a square) into a soft knee whose strength rises with the drive, so
  the stage is a wire at drive 0 and squashes the peaks at the top. `clip`
  is a gain into a clipper with a small knee (`|y|^8` under the root):
  odd harmonics, a square almost at once. Neither ever passes full scale.
- **The click is a pitch envelope.** `click` (timb) is how far above the
  note the pitch starts, up to six octaves, squared so half the knob is an
  octave and a half; `depth` (morph) is how long it takes to fall, 1ms to
  250ms, exponential in pitch. At 1ms and six octaves it is a single fast
  cycle: a tick. At 100ms and two octaves it is the 909's sweep.
- **The pitch is the note, V/oct**, with `sgetune` an octave either way.
  `sgelock` is a pitch lock: the tuning stays and a note only
  moves the kick by whole octaves (the nearest octave of C), so a sequence
  that wanders never detunes the drum. Tested across D2, F2, G2, C3, F#1.
- **A trigger ignores the step's length**; `sgegate` "gate" holds the body
  for the step and lets it decay when the step ends, which with notes, ties
  and the track's glide is a bassline. The pitch envelope never holds: it is
  the attack.
- **Velocity is the level**, from `sgefloor` to full, as a drum module's
  velocity input sets it. Floor 1 ignores velocity.
- **The low cut is third-order Butterworth at 30Hz** (`sgehpf`): a one-pole
  and a biquad at Q 1. Off by default. Measured: a C0
  (16Hz) loses 14dB, a C1 under 3dB, a C2 nothing.
- **A retrigger is crossfaded**, subby's way: one sine, so a phase reset on
  top of a sounding one is a step. The interrupted wave runs on 3ms and
  fades under the new hit. Measured: the worst jump at a retrigger is under
  six times the sine's own slope, and the second hit is as loud as the first.
- **A stop lets the drum go** under a 30ms release whichever mode it is in:
  a 4s decay left ringing under the master's cut would still be ringing
  when play came back.
- **2x oversampled** from the oscillator through the drive, decimated by the
  pair of biquads drone.js uses. The decimator rings on a folded corner (a
  lowpassed square overshoots, Gibbs), so the last stage is subby's knee
  ceiling: linear to 0.75, a smooth bend to 1, which a clean kick never
  reaches.
- **Controls** — the four sliders are DRIVE / CLICK / DEPTH / DECAY. The panel (`sq-param-group--siege`) is the rest of the
  front plate: `sgemode`, `sgegate`, `sgehpf`, `sgelock`, `sgetune`,
  `sgefloor`. Keys are `sge` + short key -> `siege_<short>` / `siege.<short>`,
  from `SIEGE_NUM_CTLS` / `SIEGE_SEL_CTLS` in engineData.js. Nine kicks via
  `siegeTone(name)` (808, 909, techno, rumble, tick, gabber, sub drum, hard
  trance, bassline); panel markup is `SIEGE_PANEL` in `app/studioMarkup.ts`
  with the dropdown filled at runtime from `SIEGE_TONE_NAMES`.
- **It is a drum kit by default**: `guessIsDrumKit` (meter.js) and the
  patch preview's `DRUM_RE` both know the word `siege`, so blank steps are C2
  and a patch card plays it a kick pattern. Strudel reaches it as
  `s("siege")`, and `NATIVE_DRUM` counts it as a drum.
- `test/siege.test.js` renders the processor in Node and pins all of the
  above, plus the markup against the tables and the song builder / Strudel
  round trip.
- **Loading** — Blob-URL registration from `loadWorklet()`; a failure falls
  back to a Tone `MembraneSynth` (a sine with a pitch drop: a kick, not the
  kick, never a silent track).

## Granular (`dm:granular`, `GranularVoice` in voices.js)

Every note sprays a cloud of Hann-windowed grains read from `track.uploadBuffer`.
Macros: harm = grain size, timb = density, morph = play position, decay = spray.
The `sq-param-group--granular` row (and the same controls inside the WAV modal)
carries `gplay, gspeed, gpitch, gloop, gwindow, gjitter, gdetune, gpan,
gpattern, gsync, grate` in `t.params`.

- **speed / pitch are independent** — `gspeed` is the play-head rate as a plain
  multiplier (−2…2, 0 freezes, negative scans backwards; only meaningful in
  `gplay: "moving"`, so the slider greys out in fixed mode via
  `updateGranularSpeedEnabled`). `gpitch` transposes every grain ±24 semitones
  without changing how fast the sample plays through.
- **`gspeed` changed format** — it used to be a 0..1 slider meaning 0..2×. New
  ranges overlap the old, so serialized blobs carry a `gspeedV: 2` marker
  (`stampGranularParams` on write, `migrateGranularParams` on read).
- **`gwindow` is a fraction of the sample, not seconds** — `_windowFrac()` is the
  one place that relation lives; 100% spans the whole sample whatever its
  length, and the WAV modal's band + resize drag both invert that same function.
- **Mod + automation** — speed, pitch, window, jitter, detune and pan, as LFO
  `gran_*` (setter-driven, `GRAN_LFO_PARAM` maps key → param) and automation
  `gran.*` (`gran.window` → `gwindow`, mechanically). Both map 0..1 across the
  slider's range via `granFromUnit`/`granToUnit` — `GRAN_MOD_RANGE` holds every
  range, including the plain `[0, 1]` ones so there's one code path — and write
  the live voice only, never `t.params`, so the slider stays the base. Grains
  read them when scheduled, so a sequenced note takes one value per hit; a held
  note re-reads per scheduler tick.

## Euclidean rhythms (`euclid.js`)

Bjorklund's algorithm — N hits spread as evenly as possible over M steps — with
the ring button beside the dice. The dice rolls; this one divides.

**The algorithm is the real recursion**, not the `(i*k)%n < k` shortcut. The
shortcut is maximally even too, but it lands on a *rotation* of the canonical
pattern, so E(5,8) would come out `x.x.xx.x` instead of the `x.xx.xx.` printed
on the box of every drum machine with this feature.

**Two ways to use it, and the split is the whole design:**

- **write to pattern** — print the ring into the step grid, once. Ordinary
  steps afterwards, editable by hand. Destructive and labelled so, like `clear`
  and the dice.
- **live** (`t.euclid.on`) — the transport asks the generator for every step
  instead of reading the written pattern (`stepGateAt`, called from
  transport.js and from `renderStepGrid`). Nothing is ever written, so the
  three counts can take an LFO, an automation lane or a macro pad. Switch it
  off and the pattern you wrote is exactly as you left it.

Modulating the *one-shot* was the alternative, and it would mean rewriting the
pattern under the playhead sixty times a second — an edit, sixty times a second,
with the undo stack to match.

- **Only the step mask is generated.** Pitch, chords, arps, ratchets, nudges
  and the automation lanes all still come from the pattern, so a live euclid
  track is an ordinary track with its rhythm replaced. A generated hit on a
  step the pattern never wrote falls back to C2 on a drum kit, the track's
  last-used note otherwise.
- **The grid shows what is playing** and goes read-only with it
  (`.sq-track.is-euclid`) — it can't be both a picture of a generated rhythm
  and the thing you edit.
- **Modulation writes `t._euclidMod`, never `t.euclid`** — the knobs stay the
  base an LFO swings around, exactly as the granular controls do, and the
  overrides are live-only (never saved). The panel marks a driven control
  (`is-driven`) because a still knob beside a turning ring reads as a bug.
- **One list, three namespaces**: `p-euc<key>` / `euclid_<key>` / `euclid.<key>`
  for pulses, steps and rotate. `canModulate` / `canAutomate` gate all three on
  live mode being on — with the pattern in charge they would say nothing.
  The LFO path is setter-driven (`SETTER_LFO_KEYS`); the generator reads the
  value at step time. Ranges move with the track length, so `euclidRange` is a
  function where the other engines have a constant table.
- **The panel lives on the track**, not in a modal built on demand, for the
  same reason the filter and the rack do: the controls have to be in the DOM
  whether or not anyone has opened it, or the parameter menu, the mod/aut dots
  and the macro pads have nothing to find. The button hosts it in a modal
  (`openPanelAsModal`) like every other panel.
- The plan is cached on the resolved config, and repaints are coalesced onto
  one frame and skipped when the rhythm hasn't moved — the LFO setter loop runs
  at 60Hz while these controls are counts.
- Settings are **outside the p-lock snapshot**, like `t.out` and the macro
  pads: a generator that rearranged itself at every pattern switch would be a
  trap, not a feature.

### The euclid LFO shape (`lfo.js`)

The same ring, as the mod matrix's fifth shape — so any of the ~180 LFO targets
can be tapped in a euclidean rhythm instead of swept by a waveform. One shape
entry buys "euclidean filter gate", "euclidean reverb throw" and "a euclidean
LFO rotating a euclidean track".

- **The rate is the STEP rate**, not the cycle rate: a division of 1/16 is one
  ring step per sixteenth, as on every euclidean module, so the cycle is
  `steps` long. The rate label says `hz/step` when the shape is euclid, because
  1/16 otherwise reads as a very long cycle.
- **It starts unipolar** where the waveforms start bipolar: rests sit at zero
  and taps rise to the full amount. A tap should lift a parameter off its knob
  and let it fall back, not swing it either side. That is now the ± switch's
  default rather than a fixed property of the shape (see `lfoBipolar` in the
  modulation section) — bipolar hangs the same peak-to-peak half either side,
  so rests pull down as far as taps push up. Same peak-to-peak from the same
  amount knob whichever way it is set.
- **`decay` 0 is a gate**, holding the tap for its whole step; above that each
  tap decays exponentially (`setTargetAtTime`), which is the pluck.
- **A rhythm is not an oscillator type**, so the audio path swaps the source: a
  `Tone.Signal` scheduled ahead (`scheduleEuclidTaps`, 250ms lookahead) instead
  of a `Tone.LFO`, summed onto the same param the same way — so the slider is
  still the base and disconnect/dispose/`t.lfos` are unchanged. Scheduling
  ahead is what keeps the tap edges sample-accurate off a 60Hz loop, the same
  bargain the transport strikes. Switching *shape* between euclid and a
  waveform rebuilds rather than retunes.
- **Synced rings hang off `state._transportStartTime`** (`euclidOrigin`), not
  off whenever the LFO was switched on. A sine drifting against the beat is a
  texture; a gate pattern drifting against it is a mistake.
- Setter-path targets (reverb decay, the granular controls, euclid's own
  counts) take the shape too, sampled per frame from the same absolute phase.
- **The four settings are written lazily**, only once the euclid shape is
  picked (`lfoEuclid` reads with defaults). `lfoConfig` serializes all ~180
  entries per track, and four more numbers on each of them, forever, to say
  "this one is a sine" is real weight in a share link.

## Chance — a part from probabilities (`chance.js` + `chanceGen.js`)

A stochastic melody generator in the manner of Vermona's meloDICER, behind the
die button beside the ring. Where euclid divides a cycle evenly, this throws
dice — and unlike euclid it decides the **pitch** as well as the rhythm, which
is the point of it: dicing the rhythm and reading the melody off the grid would
be two unrelated parts stacked on each other.

```
RHYTHM   note value · variation · legato · rest        [dice]  [new throw: hold / every N passes]
MELODY   twelve semitone probabilities · low + high    [dice]  [new throw: hold / every N passes]
WINDOW   first step · last step
```

- **The rhythm is a chain of note values, not a step mask.** From the window's
  first step: draw a length, decide what happens over it (a rest, a tie onto the
  note before, or a note of its own), advance by that length, draw again. That
  is the one structural difference from euclid, which can only say yes or no to
  a step that was already there — and it is why the part has phrasing rather
  than holes.
- **A throw is a SEED**, and every decision is a hash of (seed, step, which
  decision) — never a draw from a running generator. Same bargain as the random
  square LFO (lfo.js), same three payoffs: the transport, the step grid and
  `write to pattern` agree without sharing state; a saved song replays note for
  note with none of the notes in it; and a throw that moves on by itself is one
  number away (mix the throw's index into the seed). Two seeds, because the
  machine has two dice — a rhythm that repeats under a melody that never does
  is what they are for.
- **How long a throw is held is a count of passes** (`rrep` / `mrep`, the `new
  throw` dropdown beside each section's dice, `CHANCE_REPEATS` in
  chanceGen.js): 0 holds it until the dice are rolled, 1 is a fresh throw every
  time the window comes round (what the old `realtime` checkbox did; a song
  carrying `rfree` / `mfree` reads as 1, in `normalizeChance`), and 2 / 4 / 8 /
  16 let a phrase repeat that many times before moving on. The throw's index is
  `chanceThrowIndex(rep, pass)`, the pass count divided by the hold, which the
  panel's plan cache is keyed on so a plan only rebuilds when the throw moves.
  The builder takes `rhythmRepeat` / `melodyRepeat` (and still the two flags).
- **Each section keeps a history of its throws** (`rhist` / `mhist` on the
  track's chance settings, seeds oldest first, `CHANCE_HISTORY_MAX` 32), with
  ‹ › beside its `roll` and a `3/5` readout. A throw is a seed, so going back
  is one number and the part returns note for note. `recordThrow` puts the
  pre-roll seed in first and adds a roll made after going back at the END,
  so nothing rolled is lost; `stepThrow` / `throwPosition` walk it. Saved
  with the song (`cloneChance` copies the arrays), and a step is an edit
  like a roll, so undo and a jam see it.
- **A throw is only accepted if it changes the part.** A seed only matters where
  a decision is left to make with it, so on a fresh track — variation, legato and
  rest all at zero, which is the panel's default — the rhythm dice rolled a new
  number and produced the identical part, and one semitone raised did the same to
  the melody dice. `throwChanceDice` draws until the plan's signature moves
  (the generator is pure and cheap, so it just looks), and `chanceDiceDead` names
  the reason when nothing could: the button is struck through and says which knob
  to turn instead of silently doing nothing.
- **Each decision gets its own hash stream, keyed by STEP.** Deliberately better
  than the machine, which runs one: turning REST up only removes notes and the
  faders only change pitches, instead of reshuffling the part every time a knob
  moves. A part you are half happy with survives being tuned.
- **The triplets and the 1/32s are ratchets.** The transport runs on sixteenths,
  so a 1/8 triplet is not a step length — it is three notes evenly across a
  quarter, which is exactly the `ratchet` the transport already has. Hence the
  ladder's `{span, hits}`: 1/4T is 8 steps × 3, 1/8T is 4 × 3, 1/32 is 1 × 2.
  **A value cut to fit the window loses its ratchet with its length** (a 1/4T
  squeezed into six steps is three notes across a dotted quarter, which is not a
  triplet), and `applyChance` cuts the written one the same way.
- **Only six controls are modulatable**: note value, variation, legato, rest and
  the two range knobs — precisely the ones the hardware puts under CV. The twelve
  probabilities, the window and the dice are knobs and buttons only, which is
  what keeps one generator from adding a seventh of the app's mod targets.
  `chance_*` / `chance.*`, setter-driven, gated on `t.chance.on` (`canModulate` /
  `canAutomate`), overrides in `t._chanceMod` and never saved.
- **The generated pitch bypasses `applyScale`.** Every other note in the app is
  snapped on its way out, but here the twelve faders ARE the scale, and snapping
  would quietly delete whichever faders the session scale disagreed with while
  the panel went on claiming them. `from scale` is where the two meet instead.
- **The window tiles across the track** from `first`, exactly as euclid's cycle
  does, and no note crosses its seam. **An unset `last` (the default, null) is
  the whole track**: `normalizeChance` reads it as the track's last step, so a
  32-step track gets a 32-step window and it follows the length buttons. Turning
  the last-step knob fixes it.
- **Unset `pcs` (null, the default) is the session's scale** when one is on, else
  the pentatonic (`CHANCE_DEFAULT_PCS`). `trackChance` passes `scalePcs()` to
  `normalizeChance` as the fallback, so the faders and the part follow a key
  change (`refreshChanceScale`, from scaleUI.js, `applySet` and `mergeSet`); the
  first touch of a fader, `from scale` or `none` makes them the track's own and
  they stop following. `cloneChance` keeps null as null. The song builder has no
  session scale, so a track it never gave pitches writes the pentatonic out.
- **`chanceGen.js` has no imports** — `constants.js` needs the mod-key tables at
  the top of the module graph, and (the better reason) the generator is then a
  pure function that `node --test` can exercise: `test/chanceGen.test.js` pins
  the properties the panel promises, which for the one part of this app whose
  output is *random* is worth a great deal.
- **Settings are outside the p-lock snapshot**, like euclid's and `t.out`.
  Serialized whole (`cloneChance`, not a spread — `pcs` is an array).
- The twelve probabilities stay **sliders**, in `KNOB_EXCLUDE` beside the
  wavetable's harmonic bars and for the same reason: side by side they are the
  pitch profile, and a row of little dials would say nothing.
- **The panel is laid out in blocks** (studioMarkup.ts, `.sq-chance__block`):
  the head (title, live, write), the throw's picture and summary, then RHYTHM
  and MELODY as cards, each with its name and its dice (‹ roll › and the
  history count, one joined control) in a header row, its controls, and a
  footer of its lesser options on the left and `new throw` on the right. The
  melody card ends with the range and the window, two captioned pairs of
  knobs on one row. On a phone a live generator (chance or euclid) shows no
  card on the track at all (the step grid already shows its part); its lit
  button opens the panel as a modal.
- The panel's picture is **pitch against time**, not a ring: there is no evenness
  to see here, and a rest, a tie and a leap all have to read at a glance.

## Data model (source of truth: `public/js/types.js`)

### Pattern (per track, 32 slots — every field a per-step parallel array)

`steps, lengths, notes, velocities, chords, offsets, arps, arpRates,
arpRanges, arpDirs, strums, complexities, ratchets, probs, conds, words, sampleStarts, sampleEnds,
sampleFadeIns, sampleFadeOuts, sampleLoopModes, extraNotes, extraLengths,
automation`

- `words` — a syllable a vox sings on the step, `""` for none (see the vox
  section). Written to a session only when a pattern has one.
- `probs` / `conds` — whether a written step plays this pass: a probability
  (0..1, 1 the default) and a trig condition (`""`, `a:b`, `fill`, `!fill`,
  `first`, `!first`). See the trig conditions section below.
- `extraNotes`/`extraLengths` — stacked polyphony per step (from the piano
  roll), on top of the chord/root.
- `strums` — ms between a step's stacked notes (chord tones and extras), by
  pitch: positive low to high, negative high to low, 0 a block chord.
  `strumOffsets` (theoryData.js, pure, `test/strum.test.js`) is the one
  answer, shared by the transport and the keyboard; the spread is held inside
  3/4 of the note, and each note ends where the block chord would have. An arp
  plays one note at a time, so it ignores the strum. Chord mode's `strum`
  select (`state.kbdStrum`) plays it live and writes it onto the steps a chord
  lands on (`applyKbdArpToStep`); the step editor (right-click a note, in the
  grid or the roll) has a strum knob for any stacked step.
- `automation` — `{ [targetKey]: {enabled, values: number[]} }` per-step
  parameter automation (see `AUTOMATION_TARGETS` in automation.js).
- `soundLocked` / `sound` — p-lock: whether this track's sound is locked to this
  pattern, and the sound itself if so. Unlocked patterns share the track's
  `baseSound` (see the p-lock section below).

`aliasPattern(t, idx)` rebinds `t.steps`/`t.notes`/etc. to reference
`t.patterns[idx].*` directly, so UI mutations flow straight into the pattern.
Switching patterns = re-aliasing + re-render.

### Track (`state.tracks[]`) — highlights beyond the aliased pattern fields

`id, name, engineKey, length, accents(Set)`, flags `muted/soloed/isDrumKit`,
`out` (`"master"` or an fx bus track's id — where the rack's output goes),
`baseSound` (the sound every unlocked pattern shares),
`glide, swing, density, speed` (`density` is the
dice button's fill level — how full `randomizeMelody` rolls; drag the dice
up/down, painted by `paintDiceDensity`),
`euclid {on, pulses, steps, rotate, gate, accent}` (the euclid generator; `on`
is live mode — see below),
`sampleSpeedMode ("native"|"1xbpm"), sampleDefaults, sampleSource, slices,
sliceOn, sliceBase, slicePlayMode, pitchLock`, sound config
`params/filter/eq/comp/lfoConfig/fxConfig` + live handles
`filterNode/eqNode/compNode/fxRack/lfos/voice/meterAnalyser`,
`midi {outputId, channel}`, `patterns[32]`, `el`, legacy
`uploadAudio/elevenAudio` (base64-persisted sample payloads).

### Global `state`

`tracks, playing, tick, repeatId, nextId, metronome, metronomeLevel (the
metronome button's fill: click volume, dragged like the dice, kept in
localStorage rather than the song), noteColors,
currentSetName, audioCtx, ready, masterGain, masterLimiter, masterAnalyser,
midi, scale {active, root, mode}, activePattern (the SCENE, see the clips
section), patternMode ("repeat"|"chain"|"arrange"), patternSwitchMode
("immediate"|"finish"), queuedPattern, patternRepeats[32], patternMeters[32]
({num,den} time signatures), chainBarCount, arrBar / arrRecord / arrRecBar
(arrange mode's bar and the recorder), view ("groove"|"clips"|"arrange", not
saved)` — plus runtime slots added by the unlock architecture
(`woscLoad, _keepAlive, _outputRunningSince`) and `_arrOrigin` / `_nowTick`
(the arrangement view's playhead).

## Transport

Single `Tone.getTransport().scheduleRepeat` at `"16n"`. Each callback, per track:

1. Accumulate `t.speedAccum += t.speed`; while `≥ 1`, fire a step (per-track
   tempo multiples / polymeter).
2. Every step (even silent ones) runs `runAutomationForStep(t, idx, ...)`.
3. Per firing step: chord tones (with complexity/inversion) + piano-roll
   `extraNotes`, arp expansion, master swing + per-step offset → `hitTime`
   (clamped to `now + 0.002`), filter env, then `voice.hit(...)` per tone.
   A note plays for its written step length. Ratchet
   retriggers 1–8× when no chord. Sampler opts carry region/fade/loop/
   pitchBase/pitchLock/sampleSpeedMode.
4. Visuals: `Tone.Draw.schedule` at `time + visualOutputLatency()` (playhead +
   beat indicator). Metronome fires on quarters when enabled. **The beat
   indicator is a pill** (`#beat-indicator`, a span: `<i>` a fill, `<b>` the
   label over it; it was an SVG ring of dots): `beat.step` over a fill of how
   far through the pattern the playhead is (the first track's length), its
   border lit on a beat and more so on the bar's first step, empty while
   stopped. The pattern bar's own `3 of 8` repeat meter under `rep` is gone:
   the pill carries the count. **It shows the repeat count after the beat**
   (`repeatReadout`, beat.js): `2/4`
   in chain mode or a loop of patterns (the bar of the pattern's repeat
   count), `×3` in repeat mode (how many times the bar has come round since
   the pattern started, from `_countOrigin`), the ruler's bar in arrange mode,
   nothing while stopped. The transport snapshots it with the tick when the
   step is SCHEDULED, before the bar line moves the count, and paints both at
   the audible time, so the number turns over with the bar being heard.
5. Bar boundaries: manual-queue commit (`patternSwitchMode === "finish"`) and
   chain-mode advance honoring `patternRepeats` / `patternMeters` (to
   `nextChainPattern`: the next non-empty pattern, or the next slot of the
   piano view's loop of patterns while that is on). A bar is
   the ACTIVE pattern's meter in sixteenths (`state.barTick` counts into it,
   wrapping at `stepsPerBarForMeter`), never a fixed 16: a fixed 16 cut a
   chained 7/4 pattern off after four beats, so its last 12 steps never
   played. The metronome clicks on the meter's beats from the same count. Either one
   restarts every track's count (`restartTrackCounts`): patterns have lengths
   of their own, so a count carried over landed the next pattern anywhere (a
   32-step pattern after a 16-step one played three times came in on step 16).
   An immediate switch from a click keeps counting, since it lands mid-bar.
   In **arrange mode** the bar line is clips.js's instead: `advanceArrangement`
   moves `state.arrBar` on (wrapping at the arrangement's end) and puts every
   track on the block covering it, or stops it in a gap; the queue commits
   and the chain have no say. Before any switch, an armed recorder writes
   what each track just played (`recordArrangementBar`). Per-track clips
   queued in finish mode commit at the same bar line (`commitQueuedClips`),
   the scene queue winning when both are set. The bar's length is
   `transportMeter()` (meter.js): the scene's meter, or slot 0's in arrange
   mode.

Stop cuts masterGain to 0 over 20ms (Tone's ~100ms lookahead keeps already-
queued native events playing otherwise) and silences all voices. The gain then
**stays down until something asks for it back** — `wakeMasterBus()`, which the
computer keyboard calls on every note. It can't be restored on a timer: silencing
a voice *releases* it, so a long-release patch fades back in over the top of the
silence you just asked for (measured: a pad still audible a second after stop).
And it can't be left down until the next start either, which is what it used to
do — the keyboard plays through the same bus, so every key was silent once you'd
pressed stop. `Tone.getTransport().start(lead, 0)` with the explicit 0 offset
is the canonical rewind (avoids Tone 15's stop/cancel/position bugs).

**The track switcher** (`trackSwitch.js`, the transport's `track` select, on
every device). Picking a track focuses it (`focusTrack`): it becomes the
keyboard's track (`setActiveTrack`, which now announces
`seqbaby:activetrack`; a bus is shown but the keys stay put), and
`seqbaby:focustrack` goes out. In the groove view the page scrolls so the
card sits 8px under the pinned bars (`pinnedBottom`: each sticky bar's offset
plus its height) and flashes; in the other views the open view's detail
(`makeTrackDetail` listens, when its container is on screen) selects it, so
its card is the one in the bottom pane. The options are rebuilt when the
select is about to open (pointerdown / focus / keydown) and on the session
events, grouped by deck while a mix is loaded. Focus is not the song's:
nothing is saved, undone or shared.

## Clips and the arrangement (`clips.js`, `arrangement.js`, `views.js`, `clipView.js`, `arrangeView.js`)

The studio used to have one picture of a song: the track list, every track on
the pattern slot the pattern bar is on. It has three now, of the same tracks —
**groove** (the track list), **clips** (tracks as rows, the 32 slots as
columns, every cell a clip launched on that track alone, a scene row on top)
and **arrange** (a timeline of pattern blocks per track) — switched by the
transport's `groove | clips | arrange` control, Tab (with nothing focused) or
vim's `:view`, and remembered per browser (`seqbaby.view.v1`). Desktop only in
this cut: below 768px the switcher is hidden and the groove view stands.

```
scene   state.activePattern ─── the slot the pattern bar is on, every track joins it
clip    trackSlot(t)        ─── the slot THIS track is on (t._patternIdx), launched alone
block   t.arrangement[i]    ─── { slot, start, bars }: a clip at a bar, for a while
```

- **One architectural move made the clips possible: a track's slot is its
  own.** `t._patternIdx` was always equal to `state.activePattern` — nothing
  ever aliased a track anywhere else — and the alias (`aliasPattern`) meant
  "the slot playing" and "the slot being edited" at once. It still means both,
  per track: `trackSlot(t)` (state.js) is what a track plays AND what its
  step grid edits, and `state.activePattern` is the **scene**: what the pattern
  bar highlights, what `switchPattern` puts every track on, the meter the bar
  line counts in, the slot a new track joins. Every reader that means "this
  track's pattern" asks `trackSlot(t)` and never `state.activePattern` — the
  p-lock flush (`flushAllPatternSounds`, which `serializeSet` calls first, so
  getting it wrong writes the live sound into a pattern the track never
  played), the lock button, the length buttons, the meter resize, the roll's
  beat ruler, `pinAutomated`, the code drawer's highlight, `copyPattern` /
  `movePattern` (which also renumbers every track's slot, its queued clip
  and its blocks through `remapSlots`), the merge's re-alias. With no clip
  ever launched the two never differ and the groove view is exactly what it
  was. `grep activePattern public/js` and every survivor should be scene
  semantics.
- **Where each track is, and whether it is stopped, is performance state**,
  like `activePattern`: `_patternIdx`, `_queuedSlot` and `_clipOff` are never
  serialized, so a load puts every track on the scene and a launch is
  invisible to history, a jam and the unsaved check. `serializeSet` writes a
  track's `length` as the SCENE's pattern length for the same reason: a clip
  on a slot of another length must not read as an edit.
- **`launchClip(t, slot)` is `switchPattern` for one track**: flush the slot
  being left into its p-lock store, alias, recall the one entered, clear the
  stopped flag, repaint — on the deferred one-track-per-task queue
  (`queueTrackPaint`, state.js, the one a chain switch uses) when the
  transport asks, since a bar-line launch runs inside the scheduler
  callback. `requestClipLaunch` honours the pattern bar's switch mode: finish
  queues it (`t._queuedSlot`, committed at the bar line with the count
  restarted, as a scene commit restarts every track), immediate lands it now
  and keeps counting, as a click on the bar does. `requestPatternSwitch`'s
  early return is "the scene AND every track on it", so a scene click brings
  a diverged track back; `switchPattern` flushes each track at ITS slot and
  clears every queue and stop.
- **A stopped clip is mute's rule** (`t._clipOff`, the clip view's ■ or a gap
  in the arrangement): the transport withholds the track where it withholds a
  muted one, before its lanes run, and `releaseSilencedTracks` lets a drone's
  latch go. The groove view shows a `p5` / `off` badge on a track off the
  scene (`paintTrackSlotBadge`, painted with the track's pattern UI); a
  click brings it back.
- **The arrangement is blocks on the track**, `t.arrangement = [{slot, start,
  bars}]`, sorted and never overlapping (the later of two overlapping blocks
  wins, which is what an editor's drag means), serialized per track so they
  travel with duplicate / reorder / remove with no index remapping, applied
  live by an `applyTrackInPlace` branch (plain data: no rebuild key), and so
  undoable, saveable and jam-shared without being told. `arrangement.js` is
  pure for `chanceGen.js`'s reasons and the song builder validates an
  agent's blocks through it (`setBlocks`, MCP `set_blocks`).
- **Arrange mode is the third pattern mode.** `patternMode === "arrange"`
  (the pattern bar's button toggles repeat ↔ chain only, arrange belonging to the arrangement view; `setPatternMode`
  in patternBar.js is the one place the button is drawn, and the three
  places that used to coerce the mode to two values — `applySet`,
  `applyGlobalsInPlace`, the builder — pass it through, since any one of
  them left behind would flatten it to repeat on a save, an undo or a merge).
  The transport keeps one ruler position, `state.arrBar`, in bars of slot 0's
  meter (`transportMeter`: pattern 1 is the song's default meter, which every
  slot not customized follows; a block on a customized slot still loops its
  own length, only its edges fall on the ruler), advanced on every bar line
  and wrapped at the arrangement's end (`arrangementBars`, never under one
  bar). At every bar line each track is put on the block covering it — a
  block's first bar, or a different slot, launches its pattern from step 0 as
  a chain section does; a bar inside a block the track is already on leaves
  it looping — or stopped in a gap. A play press seeds the position from the
  start tick (`seedArrangement`), so a jam's shared beat lands inside the
  right block, mid-way. A pattern-bar click in arrange mode re-aliases every
  track to the scene until the next bar line puts the blocks back: an
  audition. `state._arrOrigin` is the global tick that was ruler bar 0, and
  the transport writes `state._nowTick` at the audible time, so the view's
  playhead is a line placed from the tick being HEARD, as the step playhead
  is. **The ruler's start marker** (`state.arrStartBar`, the view's, never
  saved) is where a play press starts the arrangement from: `seedArrangement`
  adds its bars to the start tick (so `_arrOrigin` goes negative, which is
  fine, it is only ever subtracted from a tick), and a jam's shared beat
  ignores it since the marker is this screen's. Clicked while the arrangement
  plays it is a jump (`_arrJump`), landed at the next bar line by
  `advanceArrangement`, as a queued clip is. **Play plays what the open view
  shows**: `startPlayback` switches to arrange mode in the arrangement view
  and back to the last repeat / chain mode (`_loopMode`) in the clip view;
  the groove view keeps whatever the pattern bar says, since that is where
  the mode button is in sight (`followView`, transport.js). A view opened
  WHILE playing raises `state._viewSwitched` (views.js) and the same rule
  runs at the next bar line, seeding the arrangement from the start marker
  when it lands in arrange mode: a flag rather than a mode write at the
  switch, so a jam peer's mode is never fought over. No view has a play
  button of its own: the transport's is the one for every view, and there
  is no mode toggle in either. The mode is the song's, so a jam hears the
  change as any edit.
- **A loop section** (`state.arrLoop` `{start, end}`, end exclusive, and
  `state.arrLoopOn`; neither saved, like the start marker): dragged across
  the ruler (a click without travel is still the start marker), or the
  `loop` button over a selected block. With it on, `nextArrangeBar`
  (arrangement.js) keeps the ruler bar inside it, a bar outside it (drawn
  mid-play) going to its start at the next bar line, and `seedArrangement`
  starts a play press inside it. The origin a wrap or a jump moves is kept
  with the one before (`_arrPrevOrigin`, `_arrOriginAt`), so the playhead
  reads the tick being heard against the origin that tick belongs to rather
  than a modulo of the arrangement's length.
- **The view keeps its scroll and can follow.** It is rebuilt whole on every
  bar line while playing, so `render` carries `scrollLeft` across the
  rebuild (rebuilding the scroller used to put it back at bar 1). The clip
  view zooms too (its toolbar's − / +, or ctrl/⌘-wheel and a pinch over the
  grid, `ZOOMS` in clipView.js, remembered per browser as
  `seqbaby.clipZoom.v1`): the first level fits all 32 columns to the width,
  the others are fixed column widths with taller rows, scrolling sideways
  under a sticky strip, the column under the pointer held in place. `follow`
  (remembered per browser) turns the page when the head nears the right
  edge; a scroll the view did not make switches it off. The strip column is
  sticky. Each block draws its pattern, one pass of its notes as an SVG mask
  repeated per pass (`patternSvg`, patternPicture.js), in the shade the clip
  view gives that pattern (`clipShadeColor`). A clip cell draws the same
  picture, one pass squeezed into the cell with fatter notes (`fat`), the
  slot number moved to its corner. Under the scene numbers is a row of
  repeat pickers, one per column: `state.patternRepeats`, the bars chain
  mode plays that column for (the pattern bar's `rep`, which only reaches
  the active pattern). The view skips a repaint while one is held open, or
  a chain advance would close it under the pointer. Under those, a row of
  meter pickers, one per column. **Every view sets a pattern's meter through
  `setPatternMeter`** (patternBar.js): the pattern bar's `sig`, the clip
  view's meter row, the piano view's section headers and the arrangement
  toolbar's `sig` (the selected block's pattern, else pattern 1, the
  ruler's). It resizes every track's copy to keep its bars (the slots
  following pattern 1 included) and keeps pattern 1 the default the unset
  slots follow. **A meter belongs to the pattern NUMBER, never to a track,
  and never mixes across tracks**: a clip launched from a column in another
  meter than the scene's takes every track with it (`requestClipLaunch`
  becomes a scene switch); a clip copied into a column in another meter
  (drag, fill, the track head's paste) is fitted to the nearest whole number
  of that column's bars (`fitLength`, `writePatternOnto`'s `fromSlot`); a
  new track gets a bar of each slot's own meter.
- **Recording is a bar-line write into a TAKE** (`recordArrangementBar`):
  with `rec` armed (clip view or arrangement view), every bar line in a
  non-arrange mode writes what each track just played — its slot, or nothing
  if stopped or muted — into `t._take` at `state.arrRecBar` through
  `writeBar`, which extends a block when the same clip is still running and
  starts one otherwise. BEFORE any switch at that bar line, so the slot
  written is the one that sounded. With the recorder armed, play plays the
  CLIPS whichever view is open (the recorder is off in arrange mode), from
  bar 0 when armed before play, else from the bar the transport is in. The
  take lands when the recording ends (`finishTake`: the transport stops, or
  rec is pressed again): straight into an empty arrangement, otherwise after
  a `showChoiceDialog` asking whether it replaces what is there, goes on
  after it (`placeBlock` from `arrangementBars()`), or is discarded. Until
  then it is in no song: the arrangement view draws it as a ghost
  (`is-take`), `applySet` drops it, and the landing is one
  `markExternalEdit` so undo and a jam see one step. A re-launch of the
  same clip on a bar line records as one block rather than two.
- **Both views' detail is the selected track's own card** (`trackDetail.js`,
  one per view). Under the grid or the timeline sits the track's real
  `.sq-track` element — instrument row, inline fx / mod / filter panels, the
  step grid of the pattern it is on — MOVED out of `#tracks` (hidden under
  these views, as the pattern bar is) and put back in order when another
  track is selected or the view closes, the way a panel is reparented into a
  modal. Nothing is copied, so every listener, knob and `data-track-id`
  lookup keeps working, and the grid shows the clip the track is on because
  the alias is the track's: the selected clip IS the one its track is on. In
  the clip view a cell click launches and selects, a double-click mutes the
  clip (the track stops, as its ■ does; stopped, that square is a ▶ that
  plays the clip again through `requestClipLaunch`, so finish mode waits
  for the bar), a name selects alone; in the arrangement a block or a name
  selects. The clip view's toolbar carries the repeat / chain toggle and the now / finish switch
  (drawn with the pattern bar's own icons, `MODE_UI` / `SWITCH_UI` in
  patternBar.js; the switch `.click()`s the bar's button so a queued switch
  commits there too) and `rec`, since the pattern bar is hidden there; a
  scene number starts the transport on that scene when it is stopped (the
  transport's own play button, as the piano view's pattern ▶ does) and
  switches to it now or at the bar line while playing; a double-click plays
  it now whatever the switch setting. The transport announces `seqbaby:transport`
  on start and stop so the views repaint. The selected track is the
  keyboard's (`setActiveTrack`). A view repaints by `innerHTML` on a SIBLING
  of the detail, never on the detail or their parent, which would take the
  card out of the document; `sync` re-seats the card after every paint
  because a merge's `setTrackOrder` appends every card back into `#tracks`.
- **The views are pictures, rebuilt whole.** `clipView.js` and
  `arrangeView.js` draw from engine state (`trackSlot`, `_queuedSlot`,
  `_clipOff`, `patternLocked`, `isPatternNonEmpty`, `t.arrangement`) and are
  rebuilt entire, coalesced on one frame and only while open, on
  `seqbaby:clips` (dispatched by `announceClips` in clips.js after any
  launch, stop, record or arrangement edit, and by state.js's pattern
  repaint, so a switch of any kind reaches them) and the three session
  events the code drawer listens to. Their mute / solo buttons `.click()`
  the track's own, so one piece of code owns what mute means; their hues are
  the track list's eight, on `:nth-child` of the rows (buses are never rows
  and sit last, so the counts line up). In the clip view every DISTINCT clip
  on a track wears a shade of that hue (`clipShades`: a signature of the
  pattern's per-step arrays, numbered by first appearance; `SHADES` is a hue
  nudge within a third of a turn plus a lightness step, written as `--clip-c`
  on the cell), so two copies look the same and a one-note difference does
  not. A clip dragged onto another cell is
  `writePatternOnto` (track.js), the routine the track head's paste uses, so
  lanes the target engine cannot play are dropped the same way. A cell's
  right edge (`.sq-clip__fill`) is a fill handle: dragged across the cells
  beside it, either way, the clip is copied into each of those slots on
  release through the same `writePatternOnto` (so a target's own p-lock
  stays), the targets marked `is-fill-target` while it lasts; SHIFT-dragged
  it changes the clip's LENGTH a bar at a time instead (`is-growing`, the
  cell previewing its width over its neighbours; the release is
  `extendPatternByDuplicate` / `truncatePattern`, the `x2` / `/2` buttons'
  own routines, capped at 128 steps). Both are relative to the grab as a
  knob's drag is: a cell is drawn one column wide whatever its length, so an
  absolute read would snap a 3-bar clip to 1 the moment the handle moved. The
  arrangement's drags preview on the element and write on release through
  arrangement.js, so a drag that comes back where it started changes
  nothing; a pointerup / keyup is what history watches, so every edit is one
  undo step without the view knowing. `from chain` is `chainToBlocks` on
  every track. **An empty arrangement lays itself out**: opening the view by
  hand with no blocks (and no take) runs `seedFromPatterns`, every non-empty
  pattern in order at its repeat count, each track's blocks only where it has
  notes, one undo step with the click; never on a load, which would mark the
  song edited. The empty view's `lay out the patterns` button does the same. A scene number's edges carry a `+` on hover: a new empty
  column there (`insertEmptyPattern`, patternBar.js). The bank is a fixed
  32, so the column is a FREE slot (no steps, no arrangement block) moved in
  with `movePattern`, so slots, queues and blocks renumber: the farthest free
  slot to the right (everything from the column on shifts right), else the
  nearest to the left. It arrives fresh (no lanes or p-lock, the song's
  meter, one repeat). A view opened while playing seeds the arrangement at
  the bar line, and that bar line does not also advance it.
- **Each row has a volume knob** (`.sq-clips__vol`, in the strip before
  mute): a proxy over the track's own `.p-vol`, written through its `input`
  event as the mix view's faders are, read back every 250ms, and the grid is
  not rebuilt while one is held (`holding`). There is no level per clip: a
  vertical drag on a cell was one for a day, and came out for this.
- **A click on a clip queues it for the end of the pattern its track is
  playing; a double-click plays it now** (`requestClipLaunch(t, slot, {when:
  "pattern" | "now"})`, `t._queuePhrase`, `commitPhraseClips` at every bar
  line outside arrange mode: launched when the track's next step is its
  first, or after its own length in bars for a pattern that never comes
  round on a bar line). Stopped, a click lands at once. The row's ■ is the
  way to stop a clip; the double-click no longer mutes.
- **The clip view holds more than one song, and they are its own.** Its
  toolbar's `load a song…` is the mix view's picker
  (`openDeckPicker({clips: true})`), and a song loaded there is a deck in the
  engine (mix.js) flagged `forClips`, with an id of its own kind ("s1",
  "s2"). The two views do not share decks: the clip view draws
  `clipDecks()`, the mix view's desk only `deskDecks()` (its cards, its
  crossfader chips, its tempo picker, `deskMix()` for "is a mix loaded
  here"), and the tempo's deck (`focus`) is always the desk's. A clip song
  is OFF the crossfader (`xf: null`, so at its own fader: a launcher has no
  crossfader to bring it in with) and AWAKE with every clip stopped
  (`wakeDeck`: `d.on` with each track `_clipOff`), so the first clip launched
  on it sounds and nothing else does. That was the bug this replaced: loaded
  on the crossfader's quiet end and never started, a clip song made no
  sound. Under the song's rows each one has a header (its name, ▶ for the
  whole deck on its pattern / ■ for every clip, eject, its OWN row of
  pattern numbers: `data-dscene`, `requestDeckScene`), then a
  `.sq-clips__rows` of its tracks, so the hues restart. A deck track's row
  is the song's row: launch, stop, mute, solo, volume, drag-copy, fill and
  the detail card all go by track id. A header says `silent` when its deck
  sits on the crossfader's quiet end (`deckXfadeGain`), and a click takes it
  off. The song's own header has a × while one is loaded
  (`ejectClipSong`, mix.js): `promoteDeck`, the routine behind the mix
  view's eject on deck A, on the first clip song. The song's tracks go, that
  song becomes the song (its clips as they are, its globals, the tempo
  heard), the other clip songs move up a number, and the desk's decks and
  crossfader are left alone. One undo step. With it the only deck, it is a
  landing. The mix view's `keep` ejects the clip view's songs first; its `land`
  ejects every other deck, theirs included; `eject` on deck A leaves them.
- **Code**: `arrangement()` is the mode (as `chain()` is) and `.blocks([[pattern,
  fromBar, bars], ...])` on a part is a track's timeline, numbered from 1 as
  the pattern bar and the ruler number them; the native export writes both,
  on each track's first part. Portable code writes one `name: arrange([bars,
  part], [bars, silence], ...)` per track, and a LABELLED `arrange` reads back
  as that track's timeline (its distinct parts taking the track's slots from
  the first); the unlabelled `$: arrange(...)` keeps its bank meaning.
- **The song builder and MCP**: `setArrangement` mode `arrange`, `setBlocks(song,
  track, blocks)` (`set_blocks`), `summarize().arrangement.blocks` per track
  and `.bars` in arrange mode, `validate` warning on arrange mode with no
  blocks and on a block whose pattern that track has nothing in. The compose
  skill says when to reach for it over chain.
- **A whole-song bounce** in arrange mode renders `arrangementBars()` bars of
  the ruler's meter and leaves the mode alone.
- Not shared in a jam: which clip each peer has launched, like play / stop and
  the scene. The blocks are the song's and travel.

## The mix: two songs, two decks (`mix.js`, `mixView.js`, `mixPlan.js`)

The fifth view (`groove | clips | arrange | piano | mix`, desktop only). With
one song it is a mixing desk: a strip per track (fader, pan, mute, solo, a
meter) and one per fx bus. `load deck B…` puts a second song beside it, and
the view becomes two desks with a crossfader between them: two songs at once,
held open and put under the hand.

```
song's tracks ─▶ deck A bus ─┐
                             ├─▶ master     the crossfader is the two
deck B tracks ─▶ deck B bus ─┘              buses' output gains
```

- **Any number of decks.** `state.mix` is `{decks, busA, x, curve, fade,
  tempoX, tempoLink, focus, landing}` and a deck (`decks[i]`) is one loaded
  song: its id (a letter from "b"), title, globals, bpm, scale, repeats,
  scene, queue, chain, `on`, `xf`, its bus and its load state. Its tracks
  carry `_deck: id` and its bus `_deckBus: id` too; `deckOf(t)` (state.js)
  is a track's deck. `loadDeckB` always adds a NEW deck (`replace` takes one
  off first); every other call takes an optional deck id and means the
  tempo's deck (`getDeck()`) without one, which is what "deck B" means in
  the compose panel and in what follows. The crossfader has two sides, and
  every deck, A included, is on one or on neither (`xf`: "l" / "r" / null,
  `mix.sideA` for deck A; `deckSide`, `setDeckXfade(side, id)`): deck A
  starts on the left, a loaded deck on the right, and a deck on neither
  plays at its own fader. The crossfader is always in the mix bar across the top, with or without a deck loaded (`xfMix`: with none it is drawn idle, slider and arrows greyed, from the settings mix.js keeps between mixes, `xfadePrefs`: shape, bands and on / off, which a mix starts with), on the
  line the tempo and `follow` are on (`xfadeRow`; ONE line: nothing in the
  bar wraps, the slider is what gives, and a window too narrow for all of it
  scrolls the bar sideways. The bar has no load button once a deck is
  loaded: each deck's own `load…` and the `+ deck` card are the ways in), with a chip per
  deck on each side: a lit chip is attached there, a click attaches a deck
  to that side (off the other), and the `xfade` box switches the whole
  crossfader off (`mix.xfOff`, `setXfadeOn`: every deck at its own fader,
  the sides and the slider kept for when it comes back), a click on a lit one takes it off. The tempo
  slider runs from deck A's tempo to ONE deck's (`focus`, picked beside the
  slider once there are two). Each deck's card has its own start, land and
  eject; landing one takes every other deck off with deck A; `keep` keeps
  them all, each as a bus. Ejecting the last deck ends the mix. A track on
  its way out is `_deck: "~"`. `placeBusesLast` keeps each deck's tracks
  together in load order, the deck buses last.
- **Three kinds of track while a mix is loaded** (`state.mix`, the helpers
  in state.js): the SONG's (no flag), deck B's (`_deck: "b"`, the other
  song's tracks and its own buses) and the two deck buses (`_deckBus: "a" |
  "b"`, the B one `_deck: "b"` too). `inSong(t)` is "the song"; `onDeckA(t)`
  is "what the pattern bar's scene moves" (the song plus deck A's bus).
  **Anything that walks `state.tracks` meaning the song must ask one of
  them**: `serializeSet` (so a save, undo, a jam and the unsaved check never
  see the other deck; `{decks: true}` reads everything), `mergeSet` (it
  neither matches nor removes deck tracks, so an undo under a mix leaves deck
  B playing), `switchPattern` / `restartTrackCounts` / the pattern bar's copy,
  move and meter resize (`onDeckA`), the arrangement and its recorder,
  `isPatternNonEmpty(idx, deck)` and the clip and arrange rows. The song's tracks always come first in
  `state.tracks` (`placeBusesLast`'s ranks), since every serialized index
  counts along them.
- **The deck buses are real `bus` tracks**, so a deck has a fader, eq,
  filter, rack, mod matrix and automation lanes with no code of its own, and
  a lane on a deck's fader belongs to a pattern like any lane. The routing is
  the mix's: `t.out` stays `"master"` and `outputTargetFor` reads "master" as
  the deck's bus (`deckBusFor`, signal.js); `sendOf` follows it too, so
  soloing a deck bus keeps its deck. The crossfader moves the buses'
  `fxRack.output.gain`, leaving the bus fader (`vol`) the deck's own.
- **Each deck has a scene.** A track's slot was already its own (clips.js);
  deck B has `mix.scene`, a queue and a chain (`mix.repeats`, B's own repeat
  counts), committed by `mixStep`, which the transport calls once a step
  before the song's queue and chain. A deck B start waits for the bar line.
  Under each pattern number in a deck's header is how many bars the deck's
  chain plays it for (deck A's is the song's `patternRepeats`, so undo, save
  and a jam see it; deck B's is `setDeckRepeat`, the deck's own), and each
  header has a `chain` box (deck A's is the pattern mode, repeat or chain;
  deck B's `setDeckChain`). The desk waits out a repaint while a picker is
  held open, as the clip view does.
  The bar line, the meter and the swing are the song's: a deck B song in
  another meter loops at its own lengths and the header says `meters differ`.
- **Deck B plays in its own scale** (`mix.scale`, `noteForStep` hands it to
  `applyScale`), not the session's.
- **The tempo is the transport's alone** (`tempoX`, 0 the song's bpm, 1 deck
  B's; `follow fader` ties it to the crossfader): the bpm field, synced LFOs and synced delays stay on the song's tempo until
  the mix ends.
- **Deck B is built a track per task** (`buildNext`, with the lookahead
  stretched, `lookahead.js`), each made with
  `state.activePattern` swapped to the deck's scene for that one synchronous
  task, since `createTrack` and `loadTrackFromData` alias to it. A solo is
  not carried in. Its arrangement is set aside (`_deckArrangement`) until a
  landing: a deck plays its scene, not a timeline.
- **The desk has no `land` button any more.** Moving over to another song is
  `eject` on deck A (`ejectDeckA`, which with one deck loaded is
  `landDeckB`). `landDeckB` stays in the engine and on `window.seqbaby.mix`.
- **Three ways out.** `eject`: deck B and the buses go, the song is as it
  was. `land B`: deck B becomes the song, its tracks as they are playing
  (edits made on the deck included), its scale, repeats, meters and pads, the
  tempo the mix is at; the old tracks go; one undo step brings the old song
  back. `keep both`: each deck's own buses take its letter (`room a`, `room b`), the flags come off, each master-bound track's `out` is
  written as its deck's bus, the crossfader's gain is folded into the bus
  faders (`bakeLevel`), deck B's scene is swapped into the song's scene slot
  in its own bank, and when the two scales differ each deck's notes are
  written as they sounded (`bakeScale`) and the session scale switched off.
- **A landing has no gap.** Re-pointing every deck B track to the master
  would duck them all at once (`softSwitch`). They are connected to a landing
  gain as well, which rises as the deck buses fall (the same signal twice, so
  a linear crossfade holds the level), and that gain is what "master" means
  (`state._landGain`, signal.js) until the transport next stops and
  everything is re-pointed in silence.
- **A click on a deck's pattern number queues it for the PATTERN's end; a
  double-click switches now.** Deck A: `requestSongScene` sets
  `state.queuedPattern` with `state._queueOnPattern`, and the transport holds
  it past bar lines until `patternLine({queue: false})` (the chain's count
  running out, or the longest part back at step 0), then commits and sits
  the chain out that bar. Another deck: `requestDeckScene(slot, id, {when:
  "pattern"})`, `d.queuePhrase`, `deckPatternLine(d)`. Stopped, a click
  switches at once. The pattern bar's own clicks still follow its now /
  finish switch.
- **A double-click on a strip's fader puts it where it was clicked**
  (knob.js's double-tap branch: any control drawn as a vertical slider, the
  mix faders, jumps to the click; a dial
  has no position to click and still resets to its default): a drag is still relative, so this is the way to go
  straight to a level. The crossfader and the tempo are native sliders,
  where a single click already does that.
- **The strips are skins.** A fader is a range input (knob.js's wrapper drawn
  as a vertical bar in style.css) whose `input` writes the track's
  own `.p-vol` and dispatches ITS `input`; pan is `.fx-pan-pos`, a deck bus's
  tone is `.p-eq-high / mid / low` and `.p-cutoff`. Mute and solo `.click()`
  the track's own buttons. The strips read the real controls back on the
  meter's 30Hz tick, and the desk is never rebuilt while a control is held.
- **Loading and landing stay ahead of the scheduler.** Measured at a 3x CPU
  slowdown with eight worklet tracks a deck: `loadDeckB` used to build both
  deck buses (two tracks, ~190ms) before the lookahead was stretched, and a
  landing took the old song's tracks down in one ~130ms task with no stretch
  at all, so steps were scheduled up to 220ms late: the stutter. Now the
  lookahead is stretched FIRST and given `LOOKAHEAD_SETTLE_MS` (160) to fill,
  the buses are built one a task (`buildBuses`) like the tracks after them,
  a landing's bookkeeping waits the same settle after its 45ms crossfade,
  and `sendOff` removes tracks one per task (its `done` runs `settle` and
  restores the lookahead). No late steps at 3x; a handful within 15ms at 6x.
- **The picker stretches the lookahead before it fetches** (`go`,
  mixView.js): a song arrives as megabytes and reading it is main-thread
  work done before `loadDeckB` can stretch anything; a failed load restores
  it. And the track builds are spaced (`BUILD_GAP`, 30ms while playing)
  rather than run back to back, so the clock, the screen and the audio
  thread (each track is several worklet processors made there) get a moment
  between them.
- **Routing a song through deck A's bus is a swap, not a duck**
  (`routeTrackOutput(t, swap)`, `refreshAllTrackOutputs({swap: true})`):
  the bus at unity is the same level by another path, so the new connection
  is made and the old one removed in one task. Under `softSwitch` every
  track of the song dipped ~18ms at once when the first deck loaded and when
  the last was ejected.
- **Every song opens on pattern 1, and every deck comes in on it.**
  `applySet` loads on the pattern a song was saved on (its track-level sound
  is that pattern's) and then `switchPattern(0)`s, so a locked pattern's
  sound goes back to its store; a deck is built on its saved scene
  (`startSlot`) and `finishLoad` puts it on slot 0 (`putDeckOn`).
- **`= bpm` on deck A** writes the tempo playing into the bpm field (an
  edit to the song, so undo and a jam see it) with the slider at deck A's
  end. - **`= bpm` on a deck matches it to the tempo playing** (`matchDeckTempo`):
  the deck's own bpm becomes the transport's, so its header says so, the
  tempo slider stops pulling towards what it was saved at (the slider goes
  to that deck's end when it is the tempo's deck), and landing it keeps the
  tempo being heard. Every deck already plays at the transport's tempo:
  there is one clock.
- **A started deck comes in on the next PATTERN, or on the next bar.** The
  choice is the press's own (`armOn` / `mix.aArmOn`): a click on a deck's ▶
  is `setDeckPlaying(true, id, {when: "pattern"})`, held past bar lines until
  deck A's pattern comes round (`patternLine`, asked in `mixStep` before the
  song's queue and chain run): a queued pattern landing, the chain's repeat
  count running out, or in repeat mode the longest part back at its first
  step. So the phrases line up, not only the bars. A double-click (and any
  other caller: the clip view, `window.seqbaby.mix.play`) is the next bar
  line. Arrange mode has only bar lines to go by. There was a `start:` select
  in the mix bar for this; it said twice what the fade's `at:` says, and is
  gone. An automatic crossfade (`fadeToDeck`) waits (`fade.wait`, its button
  blinking). **An arrow each side of the slider, and one pattern select
  and one bar select after the right side's chips for both** (`◂` slider
  `▸`, then `xfade at [pat] [bar]` and the length and shape selects; `fadeAt`,
  `queueFade` in mixView.js): the pattern is `any` (the next bar line, `at: "bar"`, the bar
  then counting bar lines on from it), `pat (N)` (the pattern the playing
  deck is on, when it comes round, `at: "playing"`, below) or one of that
  deck's patterns by number; the bar is which bar of it. Both name the deck
  they go by (`A pat 3`, `B bar 2`; the bar plain under `any`). A click on the
  arrow queues a fade that way there; a double-click starts it now
  (`{now: true}`), as a double-click on a pattern number switches now. With
  the transport stopped the arrow starts it (the transport's own play
  button) and asks for the fade once it plays. The length select changes a
  fade already queued or running (`setFadeLength`): queued, it is the new
  length; running, the new length counts from where the fade began, and
  what is left runs on from where the crossfader is. Changing the pattern or
  bar while a fade is still waiting queues it again where they now
  say (a running fade is left alone). The
  arrow is lit while its fade waits or runs. A fade
  towards a side also STARTS the decks on it that are not playing
  (`startSide`: armed like their own ▶, so they come in on the line the fade
  waits for; with the transport stopped they start with it), and calls off a
  stop one of them was armed for. **A `pat` fade goes by the patterns of the deck that is
  PLAYING** (`fadeToDeck(side, bars, {at, bar, ref})`). The deck is
  `fadeRefDeck()`: the playing deck on the side the crossfader is nearest,
  which is the deck a fade moves away from (deck A unless it was stopped
  from the desk). With two decks playing and the fader over on A, the selects
  read `A pat`; once it is over on B, `B pat`. Read before the fade starts
  anything. The pattern select lists every playing deck's patterns, grouped
  by deck (that deck first), so with three playing the fade can go by any of
  them: picking `C pat 2` makes C the deck (`fadeAt.deck`, `fadeDeck()` in
  mixView.js) and the bar select follows it. The pick holds while that deck
  plays and until a fade has run, then it is the nearest deck again.
  `at: "playing"` (the default) is whichever pattern that deck is on; a slot
  number is one of its patterns. Either way the fade begins on the bar line
  `refLine(ref)` says that pattern's bar `bar` starts at (0 its first, where
  it comes round: a queued pattern landing, the chain or the loop moving on,
  or the held pattern coming round; a later bar can fall inside the pass
  under way, and wraps on a shorter pattern). A deck holding one pattern is
  queued onto the target (`requestSongScene` for deck A, `requestDeckScene`
  for another) so it gets there; a chain arrives by itself. A deck that is
  not playing, or stops while the fade waits, has no pattern to wait for: the
  next bar line. `at: "bar"` / `"pattern"` (the next bar line, deck A's
  pattern round, then `bar` more bar lines, `fade.left`) remain for other
  callers. The decks the fade started carry `armFade` and come in on the bar
  line the fade begins on, not on their own start line. Deck A in arrange
  mode has no pattern to wait for and ignores the target. **The pattern and bar picked stay picked** (`fadeAt`, kept per browser
  as `seqbaby.xfadeAt.v1`, the deck not): through landings, ejects, songs
  and reloads. A pattern number the deck has nothing in is shown as
  `pat N (empty: pat)` and fades as `pat` (`usablePat`) until a song that
  has it is playing.
- **`auto: playing` / `auto: queued` in the fade's pattern select**
  (`autoFade(side, match)`, mixView.js; values `auto` / `autoq`): out over
  the playing deck's LAST filled pattern, in on the FIRST of the decks
  coming in. Each deck on the side faded to that is not playing yet is put
  on its first filled pattern before it is started. A length is a
  pattern's bars (`patternBars`: the bars its chain plays it for, or its
  own length when longer). `playing` begins where the last pattern starts
  and lasts as long as it. `queued` lasts as long as the first incoming
  deck's first pattern and ENDS where the playing deck's last pattern ends,
  so it begins that many bars back (`at` / `bar`): later in the last
  pattern, or in an earlier pattern of a chaining deck; a deck holding one
  pattern caps it at that pattern's length. The bar and length selects
  are greyed while either is picked. It is `fadeToDeck` with a slot and a
  computed length, so everything above still holds.
- **The crossfader has six shapes** (`XFADE_CURVES` / `XFADE_CURVE_TIPS`,
  mixPlan.js, the select after the arrows): `blend` (equal power), `smooth`
  (equal power over an eased travel), `linear`, `full` (each side full on its
  own half, both full in the middle), `dip` (squared, a gap between) and
  `cut`. Every one is exactly 1 / 0 at its ends, never rises on the way out
  and mirrors (tested), which the eject-of-deck-A mirror relies on.
  Changing the shape changes a fade waiting or under way too: a fade reads
  `m.curve` every step.
- **The bands can move separately** (`m.bands`, the select after the shape;
  `XFADE_BANDS` / `xfadeBandGains`, mixPlan.js): `together` (the plain
  crossfader), `bass swap` (mids and highs over the travel, the bass swapped
  in the middle), `staggered` (highs over the travel, mids over its middle
  half, bass swapped in the middle) and `highs swap`. Each band crossfades
  over its own window centred on the middle, through the shape, so every one
  is exact at the ends and mirrors (tested). The sound side is a three-band
  split on each deck bus (`FXRack.setBands`, built the first time a band
  leaves unity): two 250Hz lowpasses and two 4kHz highpasses, the mids what
  is left, wired as `mid · in + (lo - mid) · L + (hi - mid) · H`, so equal
  gains are exactly that gain whatever the filters' phase. With the bands
  split the bus's output gain stays at unity; `together` puts the split back
  to unity and moves the output gain as before, and `keep both` resets it.
- **A click on a playing deck's ■ stops it at its pattern's end; a
  double-click stops it now** (`setDeckPlaying(false, id, {when:
  "pattern"})`: `d.arm = false`, the button reading `■…`, and `deckBar`
  stops the deck on the bar line `deckPatternLine(d)` names; a second click
  calls the stop off). Stopped transport, or the clip view's deck ■: at once.
  **Every deck's ▶ and ■ are two buttons** (`playStop`, mixView.js): ▶ is
  lit while the deck plays, and a click on it lets a deck stopping at its
  pattern's end play on; ■ is greyed while the deck is stopped, and calls
  off a start it is armed for.
- **Deck A has the same ▶ / ■ while a deck is loaded** (`setDeckAPlaying`,
  `mix.aOff` / `mix.aArm`, `deckABar`): stopped, the song's tracks are
  withheld as a stopped deck's are (`deckSilent`) while the transport and the
  other decks play on; a start waits as any deck's does (click: the pattern's round, double-click:
  the next bar) and comes in from step 0. Stopped, its chain holds (the
  transport's chain count does not run, and the deck's `3 of 8` hides), so it
  starts from the first bar of the pattern it is on. Started by a fade
  towards its side it waits for the bar line the fade begins on
  (`aArmFade`), as the other decks do. The flags are the mix's, so they go when it ends, and an eject of
  deck A clears them.
- **A chain's progress is on the deck** (`chainProgress`, painted on the
  meters' 30Hz tick, never a rebuild): beside a deck's `chain` box, `3 of 8`
  over a fill, the bar of the playing pattern's repeat count and how far
  through them it is (`chainBarCount` / `patternRepeats` for deck A, the
  deck's `barCount` / `repeats` otherwise). Hidden when the deck is not
  chaining or not playing: a pattern on repeat has no count.
- **With decks loaded the desk is two decks a row**, each half the width,
  deck A first; a deck's strips scroll sideways inside its own card.
- **With no other deck loaded the desk is a grid** (`grid`): the tracks
  that go straight to the master, wrapping, then a block per bus with the
  tracks feeding it beside it. Decks kept as one song are buses, so each is
  its own block, and nothing scrolls sideways.
- **Deck A can be ejected, and the others move back a letter**
  (`ejectDeckA`, the `eject` in deck A's header). The song's tracks go; deck
  B becomes deck A, which is the song (its tracks as playing, its globals and
  the tempo being heard, written as a landing writes them), C becomes B, and
  so on (`d.id`, every track's `_deck` / `_deckBus`, the default bus names).
  Nothing sounding is re-pointed: the deck's own bus BECOMES `mix.busA`,
  and the crossfader follows the shift: when that deck was on the right, the
  crossfader is mirrored (`x` to `1 - x`, and every deck that is PLAYING to
  the other side), so deck A is on the left again and everything heard stays
  put (the two sides' curves mirror each other), while a deck not yet
  started keeps its side, opposite deck A, as the next one to bring in;
  the old bus leaves with the old tracks. One deck loaded: it is a landing.
  One undo step brings the old song back.
- **Every deck has a `load…` beside its eject** (`load-deck`, the picker
  with a heading naming the deck). On a loaded deck it is `loadDeckB` with
  `replace`: the old deck goes and the new one takes its place in the row,
  its letter, its side of the crossfader and its view (desk or clips),
  stopped; when it was the only deck, the mix is started again with the
  crossfader, its curve and deck A's side where they were. On deck A it is
  `loadDeckA` (`window.seqbaby.mix.loadA`): the song is loaded as a deck on
  deck A's side and, once built, takes deck A's place through `promoteDeck`,
  so the old song goes, the other decks keep their letters and one undo step
  brings the old song back.
- **A strip moves along its own deck** (`moveTrack`, mix.js): dragged by
  its name onto another strip of the same deck (before it on the left half,
  after it on the right), or alt + ← / → on a focused name. Never into
  another deck, never a bus past the tracks, never the deck bus.
  `state.tracks` and the groove view's cards move together; a deck's load
  order (`d.made`, which a merge onto it restores and its macro pads index)
  moves too, the pads' track indices remapped with it. A song track's move
  changes the saved order, so it is an edit (undo, a jam); a deck's is not.
  The desk is held still while a drag is under way.
- **A strip's × ejects that one track.** A deck's track just goes
  (`ejectDeckTrack`: faded, not in the undo stack, the deck's last track
  taking the deck with it); a track of the song's own goes through its own
  `remove` button, which asks first and is an edit undo takes back.
- **The selected track's clips sit over its card** (trackDetail.js's
  `{clips: true}`, the mix view only, which has no clip grid): every pattern
  the track has notes in, drawn as a clip cell (`clipShades`, `patternSvg`).
  A click launches that clip on that track alone (`requestClipLaunch`), so
  the step grid below shows it, and FREEZES the track on it (`t._frozen`,
  performance state like `_clipOff`, never saved): `switchPattern`, a deck's
  `putDeckOn` and the arrangement's bar line all pass a frozen track by, so
  it stays on its clip while the others change pattern, by hand or by the
  chain. The row's `❄ frozen on N · unfreeze` (and the groove view's slot
  badge, and the ❄ on its strip) puts it back on the pattern its deck is on.
  So does a second click on the frozen clip.
- **The detail is the selected strip's own card** (trackDetail.js, with
  `{buses: true}`): a deck B track's step grid shows the pattern that deck is
  on, and a deck bus's card is where its rack, mod and lanes are. Deck B's
  cards are hidden in `#tracks` (`is-deck-b`, `is-deck-bus`); the view
  switch's `mix` carries a dot while a second song is loaded.
- **Where a second song comes from**: the shell hands the engine a song
  list (`app/MixSongs.tsx`, `setMixSource`, PatchBay's arrangement), for
  the mix view and the clip view alike and for every visitor: mounted
  outside the account bar's signed-in branch, so signed out the list is
  everybody's published songs and a pasted `?open=` link of a public song
  loads too. Signed in: the account's songs, then everybody's published ones (`listPublicSongs`,
  the explorer's cached feed, never `data`; `loadSong` reads any public
  song). The picker says `looking for songs…` while it waits, shows why and
  offers `try again` when the list fails or takes over 20s, shows each
  song's tempo, key and tags (the `bpm`, `song_key` and `tags` columns:
  `listSongs` and `listPublicSongs` carry all three; the key is `songKey`,
  lib/data/songs.js, written by `songColumns` only while the scale is on, so
  a song with no scale shows none, and a song not saved since the column
  was added shows none until it is; a local session's is read off its
  `scale`) and searches titles, who made them, tags, tempo and key; the picker also lists this browser's saved sessions, and
  takes a file or a pasted `?s=` / `?open=` link. On `seqbaby:mixlanded` the
  shell moves the open-song slot: onto the landed song when it is the
  account's own (a save is its next version), else to nothing (a save asks
  for a name). An edit to deck B is never written back to that song by the
  mix itself.
- **Compose reaches any deck** (the `for` chips under the compose box,
  `app/ComposeChat.tsx`, desktop only: `A`, a chip per loaded deck from
  `mix.decks()`, and `+ new deck`; a target whose deck goes falls back to A).
  What follows says "deck B" for whichever deck is picked: the id rides on
  the proposal (`deck`) and goes to `mix.serialize(id)` / `mix.merge(session,
  id)`, and `+ new deck` is the fresh-song path.
  `for: this song` is compose as it always was, and deck B plays on under it.
  `for: deck B` with a song loaded there sends THAT song (`serializeDeckB`:
  the song's serializer over deck B's tracks alone, on the deck's scene, with
  the deck's own tempo, scale, repeats, meters and pads) and writes the turn
  back with `mergeDeckB`, which is `mergeSet(session, scope)`: the same merge
  with deck B standing in for the song (`serialize`, `tracks`, `globals`,
  `create`, `done`), so unchanged tracks keep their voices and deck A is not
  touched. With nothing on deck B the turn is sent an EMPTY session at the
  open song's tempo (and a line saying it is a new song to be mixed with one
  in that key), and the review bar's one button is `load to B` (`loadDeckB`).
  A deck B turn is not in the undo stack (deck B is not in the format; `stop` puts
  back the session taken at `audition`), and is never saved from the panel:
  `keep` leaves it on the deck, and it is saved by landing it or keeping both.
  A proposal whose deck has gone is dropped with a note.
- **The master fx bus** (the mix bar's `master fx`; `addMasterBus` /
  `removeMasterBus` / `masterBus`, mix.js). One bus everything goes through
  on the way to the master: every track of the song, and every deck's bus
  while decks are loaded. A real `bus` track flagged `_masterBus`
  (`masterBusTrack`, state.js), so it has a fader, filter, eq, rack, mod
  matrix and lanes with no code of its own; signal.js reads "master" as its
  input (`mixOutNode`, used by `outputTargetFor` and the landing gain), and
  `sendOf` follows it, so solo and the noise beds see the chain. Drawn as a
  full-width sheet from the bottom holding the bus's OWN track card (`seatMaster`,
  mixView.js: the `.sq-track` moved into `.sq-mix__master-card` after every
  paint and put back when the sheet hides or the view closes, as the detail's
  is), so it is a whole fx bus track there: the fx picker, filter, eq, comp,
  mod and aut as on a bus in the groove view, plus `remove`. It is never the
  detail's selection (`makeTrackDetail`'s `ok`); its card is hidden
  in the track list (`is-master-bus`) and it is never an `out` or send
  target. **It is the desk's, not the song's**: `inSong` is false, so it is
  not saved, undone, shared in a jam or in a mute scene; `applySet` leaves
  it standing, so it stays through a landing, an eject and another song
  being opened; a reload starts without one. Its lanes follow the pattern
  bar's scene (`onDeckA`). Adding it is a swap (an empty bus at unity is the
  same signal), taking it off goes under each rack's fade.
- **Each deck has a wet / dry into the master fx bus**, and it is a control:
  `.p-mfx` (`mst fx`, in the volume row) on the track that owns the feed, a
  deck's bus or, for the song when no deck is loaded, the master fx bus
  itself (`feedKeyOf`, signal.js). Shown only while there is a master fx bus
  (`paintMasterFeedUI`, from `refreshOutputSelects`); the mix view's `mst
  fx` knobs are proxies over it. What leaves for the master goes through a
  FEED (`feedFor`): one node in, a wet gain into the bus and a dry gain
  straight to the master gain, a linear pair moved by ONE AudioParam
  (`amt.offset`, a ConstantSource through a 0..1 clamp: wet is it, dry one
  minus it). One feed per deck bus, keyed by the bus TRACK (`_mfxWet`, so a
  deck that moves up a letter keeps its own), plus `"song"` (also the
  landing gain's); deck A's bus and the song share one amount (`wetSong`).
  `pruneFeeds` (from `refreshAllTrackOutputs`) lets go of a gone deck's, and
  of all of them once the bus has gone. A deck all the way dry is not
  reached by the bus's fader or mute.
- **It takes an LFO, a lane and a pad**: key `mfx` in both namespaces
  (`LFO_KEYS`, `AUTOMATION_TARGETS`, `def("p-mfx", "mfx", "mfx")`), gated on
  `hasMasterFeed(t)` through the `live.mfx` flag of `canModulateKey` /
  `canAutomateKey`, so only a feed's owner offers it and the song builder
  never does. `getModTarget` and the lane ramp `masterFeedParam(t)`; a lane
  writes nothing stored, so it is handed back to the knob like an eq band
  (`releaseEqLane` → `releaseMasterFeed`).
- **A live set records all of it** (setRecorder.js). The bus's presence
  (`perf.master`) and each feed's amount (`perf.tracks[ref].fx`, the bus's
  ref is `master`) are sampled per step; the bus's sound is in the start
  (`start.master`, `serializeTrackPatch`) and its edits are `patch` events
  flagged `m` (whole when the bus arrives, jamSync's diff after), written
  back with `applyTrackPatch` only when they differ from what is there
  (`restoreMaster`). A set recorded before this has no `master` keys: its
  start takes the bus off, and its perf leaves it alone. A deck bus's own
  LFO and lane settings are still not in a set (its knobs are, as `ctl`).
- **The instrument and the master fx bus are sheets over the desk**
  (`sheets`, mixView.js, `seqbaby.mixSheets.v1` per browser). The desk has
  the whole view (`#mix.is-overlay`: the split's top pane is full height);
  the selected track's card is the split's bottom pane drawn as a sheet from
  the bottom (`has-inst`), its top edge the split's own handle, so it is
  resized by the same drag (viewSplit.js's `topPx` reads the fraction there,
  since the top pane's height is no longer the handle's place). The
  footer drawer's `instrument` toggles it, selecting a strip opens it, its × closes
  it. The master fx bus's card is a sheet in the same place
  (`.sq-mix__master`, a sibling of the desk made in `installMixView`, since
  the desk is repainted by innerHTML; `has-mfx` shows the split's handle over
  it, so the same drag resizes it), and the two are one at a time (`setSheet`):
  the footer's `master fx` makes the bus the first time and
  shows / hides the sheet after that (the bus stays in the path hidden; the
  sheet's `remove` takes it off).
  The toggles live in a FOOTER DRAWER (`.sq-mix__foot`, made once in
  `installMixView`, repainted by `render`): a bar pinned under the desk and
  over both sheets, with `instrument`, `master fx`, `+ add track` (the page's own
  `#add-track`, whose row is hidden in the mix view), `playlist` and
  `+ load a deck…`.
- A whole session arriving (`applySet`, `new`) drops the mix. Not shared in a
  jam: peers get the landed or kept session.
- `window.seqbaby.mix` (`load`, `eject`, `land`, `keepBoth`, `masterFx`, `masterFxOff`, `play`, `scene`,
  `xfade`, `fadeTo`, `tempo`, `loaded`, `serialize`, `merge`) drives it
  without the view.
- Known limits: one bar line and one swing for both decks; synced delays and
  LFOs stay on the song's tempo while mixing; deck B plays scenes, not its
  arrangement. (A headphone cue: see the cue section.)

## The playlist and automix (`automix.js`)

Songs in an order, and automix, which plays the song open, loads the next
song onto a mix deck while it plays, fades over to it as the song ends and
lands it as the song. Then the next. Built on the mix (mix.js) and nothing
else: no new audio path.

- **The panel is the mix view's** (`playlist` in its footer drawer, a panel
  under the decks, `playlistPanel` in mixView.js): automix on / off (on loads the next song, and over an empty deck A lands it
  as the song open; neither it nor `mix next now` presses play), `mix next now`, the tempo (glides or held), `loop`, `+ add
  songs…` (the deck picker in add mode: `openPicker({onPick})` stays open and
  marks what it added), and a row per song, in a list
  (its steps, intro / outro, `next`, ↑ ↓, ×).
- **A song's length** is `automixSongBars` (mixPlan.js, pure, tested in
  `test/automix.test.js`), always "song" (the `each` select is gone and a
  stored length is not read; `pl.length` stays "song"): its arrangement
  in arrange mode, one pass of its chain (16 bars at least) in chain mode, 32
  bars of a song looping one pattern. The fade ENDS there (`automixFadeAt`,
  never before bar 4).
- **Opening a saved playlist only shows it**: its songs replace the list,
  automix is switched off and nothing is loaded or played. **Switching
  automix on starts from the next song**: with deck A empty (no notes in
  the song open, or a starting point nobody has edited since it arrived:
  the starter tracks, `new`, or a template, which the shell marks through
  `setOpenSong`'s `isTemplate` and `playlist.markStarter`; `deckAEmpty`,
  `starter`), it lands as the song open as soon as it has loaded
  (`run.cue`; at its own tempo unless the tempo is held; one undo step
  brings the old song back), and the song after it loads onto a deck
  behind it. Otherwise it goes onto the next free deck and comes in after
  the song open. Neither presses play.
  **It starts from the row selected in the list**, or from the first song
  when none is: a click on a row (not on its controls) selects it, again
  lets it go (`selectPlaylistItem`, `selUid`, this page's only, never
  saved; `playlist().sel`).
  Switching it on sets the fade length to `intro` (`pl.fade`), so each
  fade lasts as long as the next song's intro until the length select says
  otherwise.
- **A row's `▶ cue` plays that song in the cue output alone** (shown only
  while a cue output is on, `cueActive`; `cuePreview` / `stopCuePreview`,
  automix.js). The song is loaded onto a deck of its own, off the crossfader
  (`d.cueOnly`, titled `cue · <song>`), whose bus is cued and flagged
  `_cueOnly`, which cue.js's `syncCue` reads as never audible, so the gate
  shuts it out of the mix while the tap before the gate feeds the cue. With
  the transport running it starts on the next bar; stopped, deck A and any
  playing deck are held (`setDeckAPlaying(false)`) and the transport starts
  for the cue alone, and `■ cue` stops it again and puts them back. `■ cue`,
  another row's `▶ cue`, a landing or an eject ends it. Automix waits while
  one is loading.
- **Each row draws the song's steps** (`songThumb.js`, a copy of
  app/songs/songPreview.js held to it by `test/songThumb.test.js`, since
  the engine cannot import app/; `playlistThumb`, this page's only, never
  saved): an account's or published song's `preview` from the shell's song
  list (`fillPlaylistThumbs`, asked once a page), a session in this browser
  read in place, any other song once automix has loaded it.
  The row shows the song's tags under its name too (`playlistTags`, kept
  the same way: from the picker's entry, or the song list for an account's
  or published song; a song saved in this browser has none).
- **The crossfader's selects plan automix's fades too** (`setFadePlanner`,
  registered by mixView.js). Shape, bands and length always apply. While
  the pattern select says `auto: playing` / `auto: queued` (planned by
  `autoFade` against the song open), or a pattern number the song open has
  (with the bar select), each next song's fade is queued as soon as it is on
  its deck and waits for that pattern; the song length setting is not used.
  With `any` or `pat (N)`, or a number the song lacks, the fade begins where
  the song's outro does.
- **With the song's own length, where the song IS is the count**
  (`songPosition`): in chain mode the bars of every filled pattern before the
  one playing plus the bars of it played, in arrange mode the ruler's bar, so
  a skip to a later pattern brings the fade closer. A fixed length (or repeat
  mode) counts the bar lines since the song started.
- **Counted on the transport's bar lines**: `automixStep` runs every step
  before `mixStep` (transport.js), so `fadeToDeck(side, bars, {at: "bar"})`
  asked for on a bar line begins on it, and the deck comes in with it
  (`startSide`). Loading and landing go to their own tasks. With `tempo
  glides` the deck is the tempo deck and the tempo follows the crossfader
  (`setTempoLink`), so each song lands at its own bpm.
- **Landing is `promoteDeckById`**, run once the crossfader is at the next
  song's side and no fade is running, so a hand that takes the crossfader
  there lands it too. A crossfader left still short of it (a stop cleared the
  fade) fades on from where it is at the next bar line. A deck ejected by
  hand is loaded again; a song opened by hand starts its count over.
- **Past the last song** that song plays on with automix still on
  (`run.atEnd`), unless `loop`: the next song added (`addToPlaylist`), a
  card's `next`, or switching `loop` on is what comes in next, loaded at
  once and faded in by the usual rules. A song that fails to load is
  skipped.
- **A card's `next` queues it** (`queuePlaylistNext`): the song is moved to
  come straight after the song playing (after the one on its way in, when
  one is) and is the next, so the songs after it keep their order.
- **One fade length, the mix bar's** (`pl.fade`, `fadeSetting()`): the
  length select beside the crossfader's shape and bands is the one automix
  uses too. Bars
  (`AUTOMIX_FADES`), `outro` or `intro` (`normalizeFade`, which reads the
  old `end` / `start`). By hand (`fadeLengthBars`, mixView.js) the outro is
  the last pattern of the deck faded away from and the intro the first
  pattern of the first deck on the side faded to; in automix they are the
  songs' own. Shape and bands are the crossfader's, as before.
- **Each song has an intro and an outro** (`intro` / `outro` on a playlist
  entry, `AUTOMIX_SPANS`: "auto" or bars; `setPlaylistSpan`, the card's two
  selects, `window.seqbaby.playlist.span`). The fade out of a song begins
  where its outro does (`run.at = len - outro`, never before bar 4); auto
  is its last pattern. With the fade length `intro`, it lasts as long as
  the next song's intro (auto: its first pattern once on its deck, 8 until
  then); with `outro`, as long as the outro. Saved with the playlist.
- **Tempo** (`tempo`, the panel's `tempo` select): `glide` makes the next
  song's deck the tempo deck and ties the tempo to the crossfader
  (`setTempoLink`), so each song lands at its own bpm. `hold` keeps the
  tempo playing: the crossfader stops pulling it (`setTempoLink(false)`)
  and the next song's deck is matched to it (`matchDeckTempo`) once it has
  loaded and again as its fade begins, and the tempo slider is put at deck
  A's end (`setMixTempo(0)`), so the bpm field drives the tempo mid-song and
  mid-fade, and a landing keeps it. Replaces the `ride` and `lock` flags (`readOptions` reads
  them as `hold` when ride was off or lock on).
- **Saved playlists** (`seqbaby.playlists.v1`, `{name: {items, loop, length,
  fade, tempo}}`): the panel's top row opens one in place of the list
  (refused while a song is on its way in), saves over it, saves it as a new
  name, or deletes it. `pl.name` is the one open; `changed` compares the list
  with it. A song from a file is left out of a saved one. **Signed in, they
  are the account's** (`playlists` table, migration 0013,
  `lib/data/playlists.js`, owner-only both ways, no public read, held by
  `test/data.test.js`; `app/api/playlists`): `app/PlaylistBay.tsx`, mounted
  with PatchBay, hands them over with `setPlaylistBackend(backend, saved)`
  and again when the tab comes back into view. The engine keeps them in
  memory and writes through the backend; the ones saved in this browser
  are moved into the account once (a name taken with other songs gets
  ` 2`) and removed here. Signed out (`setBackend(null)`), this browser's.
  Stored as `cleanPlaylist` makes them: entries naming a song (never its
  session), at most 500, 64KB, 200 an account. `clear` starts an
  unsaved list. `window.seqbaby.playlist` adds `saved`, `save`, `open`, `delete`.
- **A saved playlist is shared by a link** (the saved row's `share`, signed
  in only; `sharePlaylistNow` in mixView.js, `sharePlaylistLink` in
  automix.js, the backend's `share`, `POST /api/playlists/share`). The link
  is `/studio?pl=<id>` (`/` with `?pl=` redirects there). The id is
  `playlists.share_id` (migration 0014), made the first time and kept, so
  the link always shows the playlist as last SAVED (a changed list is
  offered a save first). `getSharedPlaylist` reads by that id and is the one
  public read of the table, tested beside the owner-only rules; nothing
  lists shared playlists. `unsharePlaylist` (`DELETE`) exists with no button
  yet; deleting the playlist kills the link. Entries of kind `local` (the
  sharer's browser) are left out, and an `account` entry plays for a visitor
  only if that song is public (`loadSong`'s rule): a song that does not load
  is skipped, as ever. The status line says both when the link is copied.
- **Opening the link shows a modal** (`app/SharedPlaylistOnLoad.tsx` fetches
  it once the engine is ready and the preloader has gone, then
  `window.seqbaby.playlist.offerShared`, `offerSharedPlaylist` in
  mixView.js): who shared it, its name and songs, and `▶ play automixed`,
  `open the list only` or `not now`. Either yes is `openSharedPlaylist`: the
  list replaces the visitor's, unsaved, and on desktop the mix view and its
  playlist panel open. `play automixed` is `playAutomixed`: automix on, and
  play pressed without a second click, once the first song has landed over
  an empty deck A (`autoplay`, cleared when automix goes off), or at once
  over a song with notes. `unlock` is called inside the click so the audio
  may start later. The `pl` leaves the address bar once answered;
  `DefaultTemplate` skips a `?pl=` load.
- **This browser's** (`seqbaby.playlist.v1`): entries name where a song comes
  from (`loadEntry`: local, account, share; the picker's own reader), never
  the song's data. A song added from a file is kept for the page only. Not
  saved with a song, not undone, not in a jam or a recorded set.
- `window.seqbaby.playlist` (`state`, `add`, `remove`, `move`, `clear`,
  `next`, `option`, `automix`, `now`).
- Known limits: the song open is not itself a playlist entry; a fade's shape
  and bands are the crossfader's own settings; desktop only, as the mix is.

## The piano roll (`pianoEditor.js` + `pianoView.js` + `pianoRoll.js` + `rollNotes.js`)

One editor, two homes. `pianoEditor.js` is a piano roll in the manner of
FL Studio's, made by `createPianoEditor(opts)` into any root: `track()` is
the track it shows, `isOpen()` whether it is on screen (nothing paints
while it is not), `scope` whether every pattern is laid end to end or the
track's slot alone, and `chrome` which toolbar pieces it carries. The
**piano view** (`pianoView.js`, the fourth view, `groove | clips | arrange
| piano`, Tab cycles all four, desktop only like the other two) is the
instance in `#piano` on the keyboard track with every pattern. The
**groove view's `roll` button** (`pianoRoll.js`, `openRollEditor` from
stepEditor.js's `openRollAsModal`) is an instance made into the track's
roll panel when its modal opens and destroyed when it closes (so a shut
roll holds no listeners), scoped to that track's current slot, with no
track picker, sound button or loop button and an `in key` button where the
view has the scale row's box. It replaced a cell grid of its own (two
octaves of rows, its own gestures, its own CSS): one editor, so a gesture
learnt in one place is the gesture in the other, and the groove view is the
only view on a phone, so this is the piano roll there. `refreshRollIfOpen(t)`
is how the rest of the engine asks the modal to redraw; a commit in either
instance repaints the other (`repaintOthers`). The preferences (tool,
snap, zoom, ghosts, fold, follow, hear: `seqbaby.piano.v1`), the length a
new note takes and the scroll are shared across instances, per track where
they are per track; the zoom is a pair, desktop and phone (`zx` / `zxm`),
since the same columns are narrower there and a finger wants taller rows.

- **Touch**: a `pan` tool (a finger scrolls natively through
  `touch-action: pan-x pan-y` on the field, a pointer drags the scroller),
  two fingers on the scroller pan by their midpoint and pinch to zoom across
  in every tool (`startPinch` / `movePinch`, dropping any one-finger
  gesture under way and redrawing from the pattern, so nothing half-dragged
  is written), a finger held on a note for `LONG_PRESS_MS` opens its step
  editor (the right-click), a note's resize edge is a finger wide
  (`edgeW`), the drag threshold is wider, a `delete` button on the
  toolbar stands in for the key, and `‹ › ▲ ▼` scroll buttons
  (`navScroll`, most of a page at a time, shown under the touch query
  only) move about where there is no scrollbar and one finger draws. The
  bar is two groups (`.sq-pr__bar-main` / `.sq-pr__bar-more`, inline on
  desktop through `display: contents`): on a phone the first is two rows
  of same-height buttons, the tools and `⋯`, then scroll and delete, and
  the rest (snap, nudge, follow, hear, ghosts, in key, zoom, the view's
  sound and loop) is a panel `⋯` opens under them (`moreOpen`, kept
  across repaints, toggled without one so a switch inside leaves it open). The keys and the ruler are
  `touch-action: none`, since both are gestures. The modal fills the
  window's height and the scroller takes what the toolbar leaves (flex,
  style.css); on a phone the tools show their glyphs alone.

The view lays out every pattern the song uses end to
end (`sections`: slot 1 up to the last slot any track has notes in, or the
one this track is on, plus one empty to draw into), each with a header in
the ruler (▶ launches it on this track, its length, − / + a bar, x2), its own
meter's grid, and the other tracks' notes for the SAME pattern as ghosts.
Notes are held at global steps (`start` plus the section's `off`); `commit`
puts each back in the pattern its start falls in, cut at that pattern's end,
and a note that crossed a section line brings its step's fields as a `snap`
(`stepSnapshot`, rollNotes.js, taken before any pattern is written). The
playhead runs in the section of the pattern being HEARD (`t._nowSlot`,
written with `_nowIdx` by paintTrackNow from the slot the step was scheduled
in): a bar line switches a lookahead early, and the new slot with the old
index drew the head at the next pattern's end for a step.

- **The patterns are the sequencer's: switching one switches the scene.** A
  header's ▶ starts the transport on that pattern when it is stopped (the
  transport's own play button) and is `requestPatternSwitch` while playing
  (every track, now or at the bar line by the switch setting), as the pattern bar and the clip view's scene row
  are, so the four views always show and play the same pattern. A
  right-click on a note in another pattern `switchPattern`s there at once,
  since the step editor edits the track's own slot.
- **Loop is repeat mode, in every view.** The piano view's loop / chain
  toggle (the pattern bar's own icons, `MODE_UI`, and the mode's name) is
  the pattern mode: lit is `repeat`, off is `chain` (through every pattern),
  so it, the pattern bar's mode button and the clip view's toggle always say
  the same thing (the mode is the song's). The range (`state.patLoop`
  `{start, end}`, end exclusive, not saved) is dragged across the headers;
  repeat mode plays it round (`loopRange` / `nextChainPattern`, state.js:
  the slot after the scene inside it, wrapping, every slot in it empty or
  not) while the scene is inside it, and a scene picked outside it by hand
  just repeats. Turning the loop on with the scene outside takes it in. The
  slots going round are marked `is-looped` on the pattern bar and the clip
  view's scene row (`inLoop`). Chain mode counts a pattern's repeat in BARS, so a
  header's − / + / x2 moves `patternRepeats[slot]` with the length when the
  two agreed, or a two-bar pattern would play its first bar only.
- **`hear`** (per browser, on by default): placing, moving and painting
  notes sound them; off, edits are silent. The keyboard down the left always
  sounds (`audition`'s `force`), since hearing the track is all it is for.
- **`follow`** (per browser, on by default) turns the page when the playhead
  nears the right edge; a sideways scroll the view did not make, while
  playing, switches it off (`autoScroll`), as the arrangement's does. A sticky keyboard down the left (click or
drag down it to hear the track, a band on it marking what the computer keys
q..] play, named in the corner, moved by z / x through `seqbaby:kbdoctave`), a bar ruler across the top, the notes as
bars, the other melodic tracks' notes faint behind them (ghosts, tiled as each
loops, scaled by speed), a root's chord tones dashed under it, and velocity
stalks underneath. The keyboard track's card sits under it past the
split's handle (viewSplit.js), as in clips and arrange, with its step grid
hidden (the roll is the step editor) and the toolbar's `sound` window off,
since the card it opened is on screen.

- **The track is `state.activeTrackId`**, so the computer keys play what is
  shown. A right-click on a note in a pattern the track is not on launches
  that pattern first, since the step editor edits the track's own slot.
- **Every edit is read, change, fold.** `readNotes` flattens the steps
  (roots and extras) into `{start, len, pitch, vel, root, src, chord}`; the
  view changes the list; `writeNotes` folds it back in place (a track's arrays
  are its pattern's), under the step model's rules: notes starting on one step
  stack (root = the chord carrier, else the longest), extras clamp to the
  root, notes may overlap (a long note keeps its length under a later one:
  the transport plays each step's own length, and the step grid only DRAWS
  it to the next note, no longer writing the clamp back into `lengths`),
  velocity is per step, and a step's per-step fields travel with its root
  from `src`, so a moved note keeps its chord, arp, ratchet and nudge.
- **Committed on release**: a drag previews on the elements and writes once,
  so it is one undo step (history.js hears the pointerup) and the view is
  rebuilt from the pattern afterwards. Repaints never land mid-drag. Every
  drag holds pointer capture on the view, so a double-click is timed in
  pointerdown (a dblclick would be retargeted).
- **Tools are toolbar buttons, not letters**: FL's P / E / B are the computer
  keyboard's piano keys here. pan, draw (click places a note of the last length
  used and drags it into place; drag moves, the right edge resizes, shift
  copies), paint, erase, select
  (box, shift adds; ctrl/⌘-drag boxes in any tool). Double-click a note:
  delete it; right-click a note: the step editor. With a selection: delete
  (the key or the toolbar's button), ↑ ↓ (shift an octave), ← → (by the
  snap, shift a bar), ctrl/⌘-B duplicate after itself; ctrl/⌘-A all,
  escape lets go. Skipped while vim is in insert or command mode, and only
  in the instance last pointed at or opened (`active`), since the view and a
  track's modal can both be open.
- **scale only** (`pref.fold`, needs the scale on) folds the roll to the
  scale's rows, FL's fold: the rows are `rowPitches`, rebuilt per render, so
  every y and every vertical move goes through `rowOf` / `shiftRows`, and a
  drag or ↑ ↓ moves a scale degree (shift is still an octave). A note
  already off the scale sits on the row below it, outlined.
- **Chords come from the top bar's chord mode** (`state.kbdChordType` /
  `kbdChordCpx`, through `chordSelectionFor`, keyboard.js), the one the
  computer keyboard and a step click use: with it on, a click or a paint
  stroke draws the chord, diatonic when the scale is on. A chord type is the
  root's `chord` and voicing (`cpx`, which `writeNotes` writes for a root
  that carries it), drawn as dashed tones that ride along with the root; an
  in-key voicing that is no chord type is root plus extras. An
  inverted root's bar is drawn faint, since it sounds an octave up. Drum
  kits sit it out.
- **Nudge** (the `nudge ‹ 0 ›` buttons, alt + ← →): the selected notes' steps
  move off the grid by 1/24 of a step (shift: a quarter), clamped to half a
  step, vim's and the step editor's unit. It is the step's `offsets` entry
  (`off` on every note read from the step, written back by the root), and
  notes are drawn where they play (`xOf`: step plus offset).
- **A pattern's length is its header's**, not the notes': a note is cut at
  its pattern's end. The snap (step / ½ beat / beat / bar, on each pattern's own grid),
  zoom, ghosts, tool, fold and follow are per browser (`seqbaby.piano.v1`), the scroll per
  track per page.
- **The transport paints no playhead into the roll**: each instance's
  `headLoop` reads `t._nowIdx` / `t._nowSlot` (written by paintTrackNow) on
  its own frame while it is open.

## Knobs (`knob.js`) — a skin over the range inputs

Every parameter is a native `<input type=range>` — ~180 in the markup, and
`#track-template` is cloned per track, so a six-track session has **1063** of
them live. They were wired in a hundred places, read back by class, resolved
from the DOM by the right-click menu, and written to directly with no event. So
they stay. `upgradeKnobs(root)` wraps each one, hides it, and draws a knob over
it; the input is still the value, the focus target and the pointer target.

- **Nothing else knows.** `setParam` / `setFilter` / `setEQ` and the fx
  `applyX()` closures still hear their own `input` events (the knob dispatches
  one, the `attachBpmDrag` idiom); `targetsForControl` still matches the
  input's class; `refreshParamIndicators` still finds the same `.sq-field`
  wrapper; the parameter menu still walks from a right-click down to the input.
- **The `value` accessor is shadowed per element**, and that is the
  load-bearing bit. `syncTrackSoundUI`, `refreshFxPanelUI`, the hexop / guitar /
  bass panel syncs, `applyPatternSound` and `applySet` all assign straight to
  `.value` without dispatching, because until now nothing was listening.
  Shadowing means none of those call sites changed and none can be forgotten.
- **The drag is what makes it playable**, not the shape: grab anywhere on the
  body, the value doesn't move until the pointer does (a native range jumps to
  your click — fatal on a control you play), travel is unbounded at 140px for
  the full range, and resolution falls off with horizontal distance so one
  gesture does both the sweep and the trim. No modifier needed, so fine mode
  works on touch too; Shift also forces it.
- Wheel, double-click-to-default, and — on touch — **long-press opens the
  parameter menu**, re-raised as a `contextmenu` event so `paramMenu.js` does
  the work unchanged. That is the only route to LFO / automation / macro
  assignment on a phone.
- **A finger is not a small mouse**, and three things are decided by which is
  driving (`drag.touchLike`). All three are why a phone knob used to hand back
  the value it had before you touched it:
  - **The value stays still inside the long-press slop on touch.** A finger
    resting on a control is never still, and the phone skin puts the whole
    range in 72px, so two pixels of hold were already a couple of steps — a
    press meant as a long press had retuned the parameter by the time the menu
    opened. The drag re-anchors on the crossing, so nothing jumps when it comes
    alive and the whole range is still reachable.
  - **Double-tap-to-default is a mouse gesture only.** Two brief taps on a 44px
    control in a dense panel are something that happens to you on a phone, and
    what it did was discard whatever you had just dialled in. The reset lives in
    the long-press parameter menu instead (`reset to default`, paramMenu.js),
    written through the control's own `input` event so it is indistinguishable
    from turning the knob back by hand — undo included. The mouse path also
    checks whether the gesture WROTE anything (`drag.changed`), not just whether
    it travelled: a sub-slop drag that moved the value is an adjustment, never
    half a double-click.
  - **One pointer drives a knob at a time.** A second finger landing mid-drag
    used to replace the drag outright, after which the first finger's release
    was ignored (wrong pointerId) and the second's, having moved nowhere, read
    as the second of two taps.
- **JS writes two custom properties and knows nothing about circles**:
  `--knob-v` (0..1) and `--knob-a` (the same as an angle). All the shape is in
  `style.css`, so a rack that reads badly as dials becomes bars by overriding
  one selector. Paints are rAF-batched through a dirty set, so a macro pad
  sweeping twenty parameters costs one frame, not twenty. All four are
  **registered with `@property`**, and written to the dial as well as the
  wrapper: the arc is a stop in a cached background-image and the pointer is a
  pseudo-element inheriting from its ancestor, which are the two cases WebKit
  does not re-resolve when an untyped custom property changes — on iOS the
  value moved and the dial went on drawing where the parameter used to be.
- **`setKnobMotion` writes two more** — `--knob-m` / `--knob-ma` plus a
  `data-moving` flag — for the second needle a driven parameter gets
  (modMotion.js). It paints from `--motion-dot`, the same property the dot
  beside the label reads, so the needle and the dot can't disagree about which
  of the two is driving the control. The needle is `.sq-knob`'s own `::after`
  rather than a third element: a span each, hidden or not, is a thousand nodes
  bought to draw a handful of needles.
- **Sizing is `--knob-size` per context** (44px volume, 36px timbre, 26px in the
  hexop operator grid), and `--knob-hit` guarantees a **≥44px target wherever the
  layout has gone mobile** even when the dial is drawn smaller — keyed on
  `(any-pointer: coarse), (max-width: 768px)`, because a touchscreen laptop and
  a phone-width layout both need fingers' room.
- **On a phone every knob is a dial, as on desktop**, the track's vol and
  the transport's bpm (`#bpm-dial`, phone only, mirroring the hidden `#bpm`
  field through a shadowed value accessor in main.js) and swing included.
  They were vertical sliders while the knobs were packed into the track card;
  with the sound panels in modals there is room for a dial, whose 140px of
  drag travel is finer than a 72px bar's. Only the mix view's faders are
  drawn as bars, and `travelFor` takes a taller-than-wide dial's height as its
  travel for them.
- `KNOB_EXCLUDE` keeps the wavetable's 16 harmonic bars as sliders: side by side
  they *are* the waveform, and a row of little dials would say nothing.
- Called from `renderTrack`, from every modal that builds controls
  (`stepEditor.js`, `wavetableEditor.js`), from `buildLfoRow`, and once over the
  document in `init()`. Idempotent.

## Modulation: LFO vs automation vs macro (three systems)

- **LFO** (`lfo.js`, mod panel): audio-rate, targets real `AudioParam`s /
  Tone Signals via `getModTarget(t, key)`. `LFO_KEYS` covers voice params,
  cutoff/reson, and every FX wet + sub-param; FX sub-params without an
  AudioParam handle are driven by a rAF setter loop (`SETTER_LFO_KEYS`).
  **Three of those setter keys still have a real AudioParam** —
  `CURVED_LFO_KEYS` (constants.js): cutoff, ring_freq, shaper_preamp. Their
  knob maps to the param through an exponential curve (`cutoffToHz` and
  its two siblings, duplicated as `CURVED_LFO_CURVES` since constants.js
  has to stay Node-importable), so a fixed native-unit swing summed onto the
  param can't be made to reach the knob's ceiling from an arbitrary base —
  the same 3kHz sweep is most of the dial at 200Hz and a nudge at 15k. The
  setter loop computes a target KNOB position exactly like any other setter
  key (base + depth-scaled shape, so depth 100% + base 50% reaches both 0
  and 1), then `applySetterLfoValue` runs both that and the current base
  through the curve and sums only the DIFFERENCE onto a persistent
  `Tone.Signal` (built once in `syncLFO`'s curved branch, which has to run
  and return before the generic `SETTER_LFO_KEYS` branch, since that one
  unconditionally tears down whatever's sitting in `t.lfos[key]`). Same
  `connectMod` summation every other AudioParam LFO uses — only the source
  and the value computation differ — traded for frame-rate rather than
  audio-rate resolution. `canModulate(t, key)` gates the picker per engine.
  Shapes are sine /
  triangle / saw / square, **rnd square** and **euclid**. The last two aren't
  waveforms — they hold a value for a whole step and then jump, so neither is a
  Tone.LFO oscillator type and both take the scheduled-signal path
  (`isSteppedShape`, `makeStepGate`, `scheduleSteppedTaps`); what differs
  between them is only where step *n*'s value comes from, the ring or the hash.
  See the euclid section, and:
  - **rnd square** is sample-and-hold: a fresh random value each cycle, held
    flat until the next. Step *n*'s value is a **hash** of (track id, target,
    *n*) rather than a draw from a running generator, because three paths have
    to agree on it — the taps scheduled into the graph, the rAF setter loop and
    the needle on the knob — and a hash gives all three the same answer from
    the step index alone, with no shared state and nothing extra in the saved
    song. The track id is in the seed so two tracks with a random square on the
    same parameter don't move together; ids are handed out afresh on load, so a
    song replays with a different sequence than it was written with (a random
    modulation that came back identical every time would be a sequence).
  - The row's **phase** knob (`cfg.phase`, 0..1 turns, read through `lfoPhase`,
    shown in degrees) is where in its cycle a shape starts — a quarter turn
    between two LFOs at the same rate is a circular pan. It's applied in one
    place for the value paths (`evalLfoShape` adds it, so the setter loop and
    modMotion's needle get it for free), as degrees on the oscillator for a
    Tone.LFO, and as a shift of the ring's origin for the scheduled shapes,
    which is the only way a scheduled edge can express it. On the euclid ring
    the cycle is one ring STEP — that's what its rate counts — so the knob
    nudges taps off the grid where `rotate` moves whole steps.
    Written lazily, like the euclid fields and for the same reason.
  - The row's two numbers are **amount** and **length**. Amount is the
    peak-to-peak; the **± switch** beside it (`cfg.bipolar`, `lfoBipolar`)
    decides where that hangs — half either side of the slider, or all of it
    above. Unset means the shape's default (a waveform swings, a euclid ring
    taps upward), which is what both did before the switch existed, so no
    saved song changes; it's written only when the switch is touched, for the
    same reason the euclid fields are. One formula covers all three paths
    (Tone.LFO min/max, the scheduled euclid gate, the rAF setter loop):
    normalize the shape to a 0..1 lift, then `(u - 0.5) * amt` or `u * amt`.
  - **Length** is a knob indexing `LFO_DIVS` (constants.js) — the synced
    `cfg.div` in beats, named directly in beats (1/8 beat … 64 beats),
    shortest first so a rightward turn lengthens the cycle. The knob rounds
    an off-list value (a hand-edited song) to the nearest entry but nothing
    snaps `cfg.div`, so `lfoDivLabel` prints the true beat count rather than
    the nearest name.
    `lfoRateLabel` is the one place the reading beside it is written — the bpm
    field repaints it too. Unsynced, the same slot shows the hz knob and the
    field's label says "rate"; `setKnobReadout` (knob.js) is what makes the
    length knob's drag bubble say "16 steps" instead of "5".
- **Automation** (`automation.js`, aut panel): per-step value lanes stored in
  the pattern (`automation` field), applied at step time via `setParam`-style
  setters. `canAutomate` is broader than `canModulate` since it doesn't need
  an AudioParam. A lane writes the stored field it automates (the cutoff, a
  voice param with no AudioParam, an fx stage's config, which the rack reads to
  decide whether a stage is wired in) and leaves the knob's slider alone, so
  the slider is the base: `serializeTrack` writes the slider's value for a
  lane-owned field while playing (`laneBases`), and `stopPlayback` puts the
  field back on it (`restoreLaneBases`). Before, the lane's last value was what
  a save kept.
- **Recording knob moves** (`knobRecord.js`): record armed (the transport's
  record button or vim insert) with the transport playing, turning any knob
  writes that track's lane for the parameter on the current pattern, creating
  and enabling it (a new lane is filled with where the knob was at
  pointerdown). "Touch" mode: while a knob is held, `t._autRec[key]` holds its
  0..1 value and `runAutomationForStep` writes it into each step it passes
  instead of playing the lane, so holding still overwrites too; letting go
  (pointerup, or 300ms idle for the wheel / vim keys) hands the lane back.
  It listens to the `input` event every control already sends, capture phase,
  so nothing about the knobs changed. A parameter with an LFO or a havoc pad
  on it is refused with a status line (one owner per parameter). The step
  written is the one being scheduled, so a recording lands about one lookahead
  early. Desktop only, like the record button.
- **Macro pads** (`macro.js`): an XY surface you play, driving a list of
  parameters per axis that may span tracks. See the macro-pads section below.

**One owner per parameter.** A parameter takes an LFO, an automation lane or a
macro axis — never two — because they write the same `AudioParam` from
different schedules and whichever ran last wins until it lets go, which reads
as one of them randomly dropping out. The namespaces don't share a spelling
(the delay wet slider is `delay` to the LFO and `fx.delay` to automation and
the macro), so the pairing lives in `paramTargets.js` (`CONTROL_TARGETS` →
derived `AUTO_FOR_LFO` / `LFO_FOR_AUTO` / `CLASS_FOR_AUTO`, plus `autoOwns` /
`modOwns` / `hasMacroOn`). Every picker filters on it, and the parameter menu
says which side holds the control.

**The knob shows where the modulation has got to** (`modMotion.js`). An LFO and
a lane both write around the slider and leave it as the base, which is right —
but it also meant a parameter being swept four times a bar drew exactly the same
knob as one sitting still. One rAF loop resolves each driven parameter's current
value and hands it to `setKnobMotion`, which draws a second needle in the same
colour as the label's dot. Nothing here writes a value: the slider, the stored
sound and a save are all untouched, and a macro pad is left out because a pad
moves the real knob already.

- **The list of what to draw is built by `refreshParamIndicators`**
  (`t._motionCtls`), not by modMotion: that walk already resolves every
  control's owner and works out which side is driving it, and everything that
  changes the answer already calls it.
- **Automation and the setter-driven LFOs are exact.** `runAutomationForStep`
  records the segment it just scheduled (`t._autoLive`) and the loop
  interpolates it at the audio time being heard, so the needle steps with the
  part rather than with the scheduler's lookahead; the setter LFO loop records
  the value it wrote (`t._modLive`), already in the slider's own 0..1.
- **AudioParam LFOs are computed from the shape** (`lfoLiftNow` in lfo.js),
  because a Tone.LFO free-runs inside the graph with nothing to read back — a
  param with a signal connected still reports only its intrinsic value. Rate,
  depth and shape are right; the phase is the display's own.
- **A depth is in the TARGET's units, a needle is in the knob's.** For most
  keys those are the same — every hexop / guitar / bass / contagion control,
  and every linear fx sub-param (fuzz tone, delay time, chorus/phaser/flanger
  rate, ...), has `LFO_AMP_SCALE` set to its knob's own full range, so depth
  100% is peak-to-peak of the whole knob and its own min..max is the divisor.
  `PARAM_SPAN` in modMotion.js holds the two that still differ — a silverbox
  tune knob reading cents into a param in semitones, a vinyl warmth swing that
  turns the top DOWN instead of up. The three whose knob is exponential
  (cutoff, ring_freq, shaper_preamp — `CURVED_LFO_KEYS`) don't reach this
  needle code at all any more: they're setter-driven now (see the LFO
  paragraph above), so `_modLive` already holds their knob-space value
  exactly, the same way every other setter key's needle does.

**What is on shows on the track** (`refreshPanelBadges`, paramTargets.js).
Every sound-shaping panel opens as a modal, so a track with a delay on it, an
LFO on the cutoff and a sidechain ducking it used to look exactly like one with
nothing on it until all seven buttons had been pressed in turn. Now each panel
button carries a dot (`data-on`, a count, in the panel's own colour) and a
tooltip naming what is on, and the panel itself is shown INLINE on the track
with only the rows that are on: the rack's engaged stages (by the same level the
rack wires a stage into the chain on, `FX_STAGE_LEVEL_KEY` in constants.js), the
enabled LFO rows, the filter row once it has been closed at all or given
resonance, the env row above zero, the eq when a band moved, the compressor when
its switch is on. Nothing is moved or copied — the panel stays where the markup
put it with `is-live` on it and on its rows, and style.css hides the rest scoped
to `.sq-track`, so the same element opened as a modal is the whole panel again
and every `panel.querySelector` in the app keeps finding its controls. The
lanes stay a badge only: a per-step grid is not a row of knobs. Called from
`refreshParamIndicators` (which already runs after anything that touches the
matrix or the lanes), from `syncTrackSoundUI` (session load, patch load, p-lock
recall), from the value panels' own `input`/`change` events, and from
`openPanelAsModal`'s close, which is what puts the inline view back.

**A rack stage is taken off the track by saying so, not by reaching zero**
(`fxShown` in paramTargets.js, the `×` built in `wireFxPanel`). The stage's
level decides whether it is ON — the badge count, the tooltip, and whether the
rack wires it into the chain, all still `FX_STAGE_LEVEL_KEY` — but it no longer
decides whether its row is SHOWN, because a wet knob passes through 0 in the
middle of a gesture and the row vanishing there took the knob being dragged with
it. So a stage stays on the track once it has been engaged, at whatever level,
until the `×` at the end of its row says otherwise. That button zeroes the level
through the control's own `input` event — indistinguishable from dragging it
there, so the rack, the p-lock snapshot, a save and undo all see it — and drops
the stage from the shown set in the same move. The set is live UI state and is
never serialized: `syncTrackSoundUI` clears it, so a sound arriving from a
session, a patch or a p-lock recall brings its own answer rather than inheriting
the last one's. The `×` is inline-only (style.css). glide and amp rows get one
too: they have no level, so theirs puts them back to neutral (glide 0, amp
unity), and they show on the track once they are off neutral.

**The fx button opens a picker, not the rack** (`openFxAsModal`,
stepEditor.js). Every stage by name, alphabetical, the ones on the track lit in
their own colour (read off the row title's colour) with a `×N` when there is
more than one. No controls in it: picking a stage puts its row on the track at
the END of the chain, at whatever level it has (nothing is engaged; a stage at
0 stays bypassed until its wet is turned up there); picking it again adds
another copy. glide and amp are not in the chain and toggle. Both are
`fxStageAdd` / `fxStageOff` (render.js).

**The fx chain is the track's** (`fxConfig.order`, constants.js
`fxChainOrder`). It runs in the order stages were put on the track, and a
stage's ‹ › buttons or a drag of its name rearrange it (`fxStageMove` /
`fxStageMoveTo`); the rows are drawn in that order. A stage added again is an
INSTANCE, `"<stage>#<n>"` (n from 2), with a config of the stage's shape under
that key in `fxConfig`, its own row (the stage's markup cloned from
`#track-template` with its classes renamed `fxi-`, so nothing that finds a
control by class finds it; `fxRowFields` reads and writes it off those
classes) and its own sub-rack: a whole `FXRack` built with `{sub: true}` and
spliced into the parent's chain (`_extra`, `syncChain`, `applyInstance`), of
which only that stage is ever engaged. Both live in `fxConfig`, so a save,
undo, p-lock, a patch and a jam carry them with no plumbing of their own;
`applyPatternSound` is where a sound without them takes them away again. An
`order` that is absent plays `FX_STAGE_KEYS` order, so every older song sounds
as it did; it is written the first time something is added or moved.

**A copy takes every target its stage does**, spelled as the stage's own key
with the copy's number after a `#`: LFO `delay_time#2` / `verb#2`, lane and
pad `fx.delay.time#2`. One rule for both namespaces (`splitFxInstanceKey`,
`baseModKey`, `fxStageOfModKey`, constants.js), so no table grows per copy:
every gate (`canModulate`, `canAutomate`, which also need the copy on the
track), label (`lfoLabel`, `autoLabel`: "delay wet (2)") and pairing
(`autoForLfo` / `lfoForAuto`) asks the stage's key, and every lookup that
reaches the graph (`getModTarget`, `setterLfoBase`, `applySetterLfoValue`,
`applyAutomationAtStep`) is handed a VIEW of the track whose `fxRack` is the
copy's sub-rack (`fxCopyView`, lfo.js), so the stage's own code finds the
copy's nodes. A copy's controls resolve through `targetsForControl` (an
`fxi-` class plus its row's `data-fx-id`) and `controlForKey`, which is what
the right-click menu, the dots, knob recording, the pads, the needle and vim
use. `trackLfoKeys` / `fxInstanceAutoKeys` add a track's copies to the
pickers. The sub-rack is held wired at a level of 0 by whatever holds the
copy (its `isStageHeld` asks the parent's for the copy's id). Taking a copy
off takes its LFOs, its lanes in every pattern and its pad assignments with
it (`dropFxCopyMods`). vim names one `:fx delay2`; code writes
`.fx('delay#2.wet', 0.6)` (naming a copy makes it; a run that stops naming
it removes it) and `.fxchain('gain delay#2 reverb')`; the song builder's
`setFx(song, i, "delay#2", {...})` / `setFx(..., null)` and `setFxChain`
(MCP `set_fx`, `set_fx_chain`). The rack panel itself never leaves the track, so its badge entry
has no `modal` and the inline view follows each pick behind the overlay. Vim's
`:k` on a stage that is not shown adds it to the shown set (without engaging it)
and picks the knob on the track; `f` opens the picker.

**The inline panels share one wrapper** (`.sq-track__live`, studioMarkup.ts:
filter, env, eq, comp, the rack, then the mod panel) and on desktop it is a
grid of cards, three across at most (`auto-fill` with a minimum of a third of
the wrapper, 250px at least). The rack's panel goes `display: contents` so each
engaged STAGE is a card beside the filter's, name and `×` on the card's top
line with the knobs wrapping under; the mod panel spans the row, since an LFO
row is an eight-column grid too wide for a third of a track. The wrapper is
invisible to everything else: `gap: inherit` keeps the track's own spacing, it
hides itself when nothing in it is live, and the modals reparent a panel
through an anchor at its own position. Below 768px the six sound panels are
not inline at all: each is a modal from its button (see the phone section),
and neither generator's card shows on the track.

**Right-click a parameter** opens `paramMenu.js`: what the control does, its
LFO row, its automation lane and its macro assignment — the same widgets the panels use
(`buildLfoRow` / `buildAutomationLane` in render.js), over the same track state
— plus a way to attach whichever side is free. One delegated `contextmenu`
listener installed from `init()` covers every track; it resolves the control
with `controlFromEventTarget` and the owning track with `trackForControl`
(both in paramTargets.js, shared with the macro pads' learn mode so the two
agree on what counts as touching a parameter), walking up to a
`data-track-id` (stamped on the track node, every
panel, every synth group, and the granular / wavetable / sample modals — panels
get reparented into modals, so track ancestry isn't reliable).

Which controls get it: any range/select/checkbox that's either in
`CONTROL_TARGETS` or inside `PARAM_SCOPE_SELECTOR` — the synth groups, the
filter/env/fx/eq/comp panels, and the engine modals' own control rows. That
whitelist keeps it off the sequencer's widgets (step editor, piano roll, the
mod/aut rows themselves) and off text/number fields, which keep the browser's
own menu. A control with no target still opens the menu as a **setting** — one
line saying so, plus the description, because "what does this do" is worth a
right-click on its own.

**The dot beside a label** — `refreshParamIndicators(t)` (paramTargets.js)
stamps `data-motion="mod" | "aut" | "off"` on each control's field wrapper, and
style.css paints a dot from it (accent / accent-2 / dim). It walks the DOM under
every `[data-track-id]` root rather than a fixed control list, so a parameter
that appears twice (the granular row and the wav modal both have speed) lights
up in both. Call it after anything that changes `lfoConfig` or `automation` —
renderTrack, both panels' add/remove/toggle paths, the parameter menu's `draw`,
and `switchPattern` (lanes belong to the pattern, so the dots change with it).

Adding a control to the menu: a `CONTROL_TARGETS` entry keyed by the class the
markup already uses (or nothing at all, if it's inside a scope and has no
target), plus `PARAM_DESCRIPTIONS` / `CONTROL_LABELS` lines where the DOM has
nothing to read. Lookup order for both is class entry → markup `title` →
target-key entry, so the per-engine tooltips (rewritten by
`updatePlaitsControlsVisibility`) win over anything generic.

## Fx buses (`bus` engine — `BusVoice` in voices.js, routing in signal.js)

Everything that shapes a sound in this app belongs to one track: the rack and
the mod matrix are the track's, the automation lanes are the track's pattern's.
An **fx bus** is how several tracks come to share them — a track with no
instrument in it, that other tracks are routed through on the way to the master.

```
bass  ─┐
lead  ─┼─▶ BusVoice.input ─▶ filter ─▶ eq ─▶ comp ─▶ fxRack ─▶ masterGain
drums ─┘   (fader, vol)      one filter, one rack, one mod matrix, one set of lanes
```

- **It is an engine, not a fourth kind of node**, and that is the whole design:
  the summing gain is the only new part, and everything downstream of it is the
  ordinary per-track chain. p-lock, the mod panel, the automation lanes, the
  macro pads, the meter, save/load and the parameter menu all work on a bus
  without knowing it exists.
- **The tap is `fxRack.output`** — a track keeps its own sound on the way to the
  bus, exactly as a mixer's output assignment works. `routeTrackOutput(t)`
  points it at `outputTargetFor(t)`; `refreshAllTrackOutputs()` re-points every
  track, and has to run after anything that rebuilds a voice (a bus's summing
  gain is a new node, and the feeders are still on the old one): `ensureAudio`,
  `setEngineKey`, `applySet`, `applyTrackPatch`, create/duplicate/remove track.
- **`t.out` is `"master"` or a bus track's id**, and it is deliberately outside
  the p-lock snapshot — a send that rewired itself at every pattern switch would
  be a trap. Serialized as `outIndex`, a track INDEX, because `createTrack`
  hands out fresh ids on every load (same reason the macro pads store indices).
- **Cycles are refused.** `wouldFeedback(t, busId)` walks the send chain;
  `setTrackOutput` leaves the track on the master and says so, the dropdowns
  never offer a bus that would loop, and `applySet` drops any loop a
  hand-edited song describes. Web Audio would build that graph quite happily.
- **What a bus can modulate falls out of the existing gates.** `canModulate`
  already answers true for `vol` / `cutoff` / `reson` / every fx key and false
  for the voice params of an unknown engine type; `voiceAutoKeysForEngine`
  already returns `["vol"]` by default. 39 mod targets and 39 lanes, no voice
  keys, without a line of bus-specific gating. `vol` is a real AudioParam on the
  summing gain, so the fader is modulatable too.
- **Mute cuts the audio** (`BusVoice.setMuted`, via `applyBusMute`). Everywhere
  else mute is the transport withholding triggers, and a bus has none — the
  literal reading would do nothing at all. Hence two gains: `input` carries the
  fader (the modulation target), `muteGain` the mute.
- **Solo follows the chain.** `soloAudibleTracks()` (signal.js) keeps whatever
  feeds a soloed bus, because a bus makes no sound of its own and the literal
  reading would leave the session silent.
- The transport skips a bus after `runAutomationForStep` — mute/solo can't gate
  it there (its lanes have to keep running for the tracks feeding it), and
  everything below that line fires a note.
- **A bus always sits at the bottom of the track list** (`placeBusesLast` in
  render.js, which moves `state.tracks` and the DOM together): it is the end of
  a chain, so the tracks feeding it read as a group above it. Called from
  `createTrack`, `duplicateTrack`, `setEngineKey` and `applyTrackPatch` (a patch
  carries an engine, so a track can become one), and once at the end of
  `applySet`. Once, at the end — not per track — because every cross-track
  reference in a song is an INDEX INTO THE SERIALIZED ORDER (`outIndex`,
  `compSourceIndex`, the macro pads' `track`), so `applySet` resolves those
  against the order it created the tracks in (`made`, and `applyMacroPads`'s
  second argument) and reorders only once they are ids.
- UI: `+ add fx bus` under the track list, an `out` select per track (hidden
  until a bus exists), a `◂ what feeds me` line on the bus, and `is-bus` on the
  track node, which style.css uses to hide the step grid, the roll, the dice,
  the octave shifts, the patch buttons and the envelope — a bus plays no notes.

### Sends — a share of a track into a bus, beside its output

`t.out` MOVES a track into a bus. A send copies some of it there and leaves
the track where it was, which is what a shared reverb is: three tracks at
three amounts into one tank, dry signals untouched.

- **`t.sends = [{bus: <bus track id>, amt: 0..1}]`**, live. The tap is the
  one the output uses (`fxRack.output`, so after the fader), through a gain
  per send into the bus's summing input. The level is squared (`sendGain`):
  the top of the knob is unity, half is 12dB down.
- **`syncTrackSends(t)` makes the graph agree**, called at the top of
  `routeTrackOutput` (so after anything that rebuilds a voice or a rack, and
  on every merge). A send appearing starts at gain 0 and rises; one going
  falls and is disconnected after. The records are on the track
  (`_sendRecs`, keyed by bus id, with the node each was connected FROM and
  TO): a rebuilt rack (`_sendRack`) or a rebuilt bus input drops and remakes
  them. `routeTrackOutput`'s re-point does `output.disconnect()`, which takes
  the sends off too, so it reconnects them in the same task.
- **Serialized as `sends: [{busIndex, amt}]`**, a track INDEX for `outIndex`'s
  reason, written only when a track has one (`serializeSends`), so a song
  without sends is byte for byte what it was. Resolved wherever `outIndex`
  is: `applySet`, `mergeSet`'s third pass (for kept and fresh tracks alike,
  so an undo puts a send back with no branch in `applyTrackInPlace`), a mix
  deck's `finishLoad` (`refs`), and `duplicateTrack` copies them by id.
- **A loop is refused through either kind of edge.** `wouldFeedback` is a
  search over every way out of a track (its `out` and each send), not a walk
  down one chain; `setTrackSend` refuses and says so, `dropFeedbackSends`
  cleans a hand-edited song, and the builder's `reaches` is the same search.
- **Solo follows sends too** (`feedsOf`): soloing a shared reverb keeps what
  is sent to it, as soloing a bus keeps what is routed into it.
- **Outside p-lock**, like `out`. **Not a mod target**: a send amount takes no
  LFO, lane or pad yet (a reverb throw is still a lane on the bus's own wet).
- UI: a small knob per bus a track could send to, in `.sq-track__sends`
  beside the `out` select (both after vol in `.sq-track__volrow`, one unit
  of the head so the three wrap together; `display: contents` on a phone), built by `paintSendKnobs` from
  `refreshOutputSelects` (which also prunes a send whose bus has gone). The
  row is rebuilt only when the list of buses or a name moved, since that
  function runs after every merge and a knob under the pointer must not be
  replaced. Not offered for the bus the track's whole output is already on.
  On a phone the knobs are not in the head: they are in the track's "more"
  menu, in its routing section beside `out` (`openTrackMenu`). The bus's `◂` line
  lists senders with their amounts.
- Builder: `setSend(song, track, bus, amount)` (MCP `set_send`),
  `summarizeTrack().sends`, `validate` counting a send as something reaching
  a bus.

## Trig conditions and step probability (`trigCond.js`)

A written step always played. Now it carries two more per-step fields,
`probs[i]` (0..1) and `conds[i]`, and the transport asks `stepFires` before
firing it. That is what lets a one-bar loop evolve: a hat at 70%, a ghost
snare on every other pass, a turnaround on the fourth.

```
""        always
a:b       the a-th of every b passes of the pattern (1:2, 4:4 ... to 8:8)
fill      only while the fill button is held        !fill   only while it is not
first     only the first pass                       !first  every pass but it
```

- **The condition is asked first, the dice only for a step it lets through**,
  so a `1:2` step at 50% never plays on the second pass.
- **A pass is `floor(trackTick / length)`**, the track's own count since it
  last started: a play press, or a bar-line switch (`restartTrackCounts`).
  So in chain mode a pattern's conditions count within its repeats and start
  over when it comes round again, and a polymetric track counts its own
  passes.
- **The dice are a hash of (track id, step, pass)** (`trigRoll`), never
  `Math.random()`: chanceGen.js's bargain. A step differs pass to pass, the
  same play from the top repeats, and the picks go through Murmur3's
  finalizer so the low bits of step and pass do not line up into a period.
  Track ids are handed out afresh on load, so a reloaded song rolls a
  different sequence (the random square LFO's rule).
- **Only written steps.** A live generator's steps are its own decisions:
  the transport skips the check under `liveGeneratorOf(t)` and the grid draws
  no mark. Lanes and the playhead run on a withheld step as on any step.
- **The fields travel wherever a step's fields do**: `emptyPattern` /
  `aliasPattern` (`t.probs`, `t.conds`), `clonePattern` (generic), the
  serializer and loader (`normalizeProb` / `normalizeCond` on the way in),
  resize / truncate / extend / shift (track.js), `NOTE_STEP_KEYS` so a note
  moved in the piano roll keeps them, the clip view's signature, the
  builder's `emptyPatternBlob` and the patch preview's copy of it. `removeNote`
  and the three generators' writes reset them, or the next note written on a
  step would inherit a 30% nobody set.
- **UI**: the step editor's `chance` knob and `when` select; the grid hatches
  a step that has either and prints what decides it in the corner (`50%`,
  `1:2`, `F`: `markTrig`, a span of its own since the cell's pseudo-elements
  are the accent's and the held note's).
- **Code cannot hold them**: `lossyOf` (strudel.js) lists "step chances and
  conditions", so a track that has any is written as a comment and a run
  leaves it alone, as with arps and nudges.
- Builder: `setStep`'s `prob` / `cond` (MCP `set_step`), read back in
  `describePattern`'s `detail`.
- **A `setStep` past the pattern's end extends it by repeating it**
  (`repeatedPattern`, songBuilder.js; `resizePattern` pads with silence and is
  `set_track`'s): doubled until the step is there, 64 at most, and only as far
  as the section plays (`stepsPlayed`), else refused with why. A pass of the
  longer pattern is several of the old one, so conditions are rewritten per
  copy (`condForCopy`) and it sounds as it did. Nothing is changed when the
  edit itself is refused. `planGaps` reads such a pattern as the planned part.

## Fill and mute scenes (`perform.js`)

The performance cluster (`#perf`: fill and `mutes 1 2 3 4`), on every device.
On desktop it sits on the note row (`.sq-transport__kbd-row`, the scale bar)
between havoc and code, which moved there with it: the transport's
first line is play, record, tempo, `master` and the view switch. On a phone
the rows dissolve (`display: contents`), so havoc keeps its place in the icon
row by `order`; `master`, `cue`, the track switcher, fill, the mutes and the `fm-1`
button are hidden in the transport there and sit behind a seventh icon button, `live`
(`#perf-menu-btn`, `openPerformMenu` in perform.js): one modal they are
MOVED into and back out of, as `openChordMenu` moves the scale row, so
master.js, cue.js and trackSwitch.js find their elements by id as ever. A
tap on master or cue, or a track picked, closes it first (panels drill
down, they do not stack). The button is lit while any of them is on
(`syncPerformMenuBtn`). Code is hidden there as before.

- **The track menu is the desktop's overflow too** (`openTrackMenu`,
  stepEditor.js; the `more` button after the panel buttons). On desktop the
  head hides copy / paste / dup / remove and the oct / semi cluster, and the
  menu holds only those (pitch, pattern, track); the sound, length, routing
  and patch sections are the phone's (`isPhoneLayout()` decides).
- **Compact tracks** (trackBar.js, the track bar's `compact` button, desktop,
  ON by default, `seqbaby.compact.v1`): `body.sq-compact`, and every card but
  the open one (`.sq-track.is-open`) is a single row: a fold button, the name,
  solo, mute, vol and the step grid at 30px. All the shape is style.css's. The
  open track is the last one gone to (`seqbaby:focustrack`: a chip, the track
  select) or the row whose fold button (`.sq-track__fold`, made by trackBar.js
  as the card's first child) was pressed; the open card's fold shuts it, so
  none may be open. Scoped to `#tracks >`, so a card moved into another view's
  detail is whole. Not saved, not an edit. A card that is the keyboard's track
  but not open has its controls hidden, so vim's `:k` cannot pick a knob on it
  until it is opened.
- **The pattern bar is one row on desktop**: sixteen slots at a time
  (`#pattern-grid[data-bank]`, the `1-16` / `17-32` button beside it,
  patternBar.js). The bank follows the scene and the queue, the button carries
  a dot when the other half has notes, and hovering it with a pattern in the
  hand turns the bank so a drag can cross. In the phone's session modal all 32
  show.
- **On a phone the track bar shows too** (chips only; `#perf` stays in the
  live menu), sticky under the transport, scrolling sideways. And the
  transport folds to one row (play, set, tempo, swing) once the page has
  scrolled (`body.sq-scrolled`, trackBar.js's `watchScroll`, thresholds 140 /
  24 apart because folding shortens the page). The status line shows on a
  phone only when it is an error.
- **In the groove view on desktop the cluster is in the track bar**
  (`trackBar.js`, `#track-bar`, pinned under the pattern bar at
  `--sq-patbar-h`, which it measures): fill and the mute scenes at its left,
  then a chip per track of the song, buses included: its name (a click is
  `focusTrack`), `m` and `s`. The chip's buttons `.click()` the track's own,
  so mute and solo mean what they do on the card, and the chips are repainted
  when a signature of names, mutes, solos and the keyboard's track moves
  (events, plus a look every 200ms). A chip flashes in its track's colour when
  the track plays a note (`t._hitAt`, stamped by the transport at the
  audible time; `flash`, a frame loop, lights it for 110ms). `#perf` is MOVED: into the bar while it
  shows, back to its place on the note row in the other views and on a phone
  (`seatPerf`), never while the live menu holds it.
- **Fill is `state.fill`**, which only trig conditions read. Hold the button
  for as long as the fill lasts; a press shorter than 260ms latches it until
  the next tap. Pointer-captured, so a finger sliding off does not end it.
  Performance state: not saved, not in undo, not shared in a jam. A
  recorded live set does carry it: `capturePerf` (setRecorder.js) samples
  `fill` with the rest of the performance state at the top of every step,
  which is when the transport reads it, and replay writes it back through
  `setFill`, so the button lights as the fill plays. A set recorded before
  this has no `fill` key and leaves the button alone.
- **A mute scene is a stored set of muted tracks** (`state.muteScenes`, four
  slots of track ids or null). A tap on an empty slot stores the mutes as
  they stand; a tap on a stored one applies it at once (`applyMutes`, which
  does everything a mute button does, and clears solo on a track it mutes);
  a second tap puts back the mutes from before (`_muteBefore`, kept across a
  move from scene to scene), so a drop is two taps. Shift-click or a long
  press stores over a slot, alt-click or a right-click clears it.
- **Scenes are the song's, which one is in force is not.** Serialized as
  `muteScenes`, by track INDEX as the macro pads are, only when a slot is
  filled; applied by `applySet`, `applyGlobalsInPlace` and `mergeSet` where
  the pads are (after the tracks exist). Mutes themselves were always in the
  session, so a scene tap is an ordinary edit to undo and a jam.
- `window.seqbaby.perform` (`fill`, `muteScene`, `pattern`, `tick`) drives
  the cluster without its buttons. `setMuteScene(i)` is the idempotent form of
  a tap (-1 puts back the mutes from before). Its caller is a game that runs
  the engine in a hidden frame and scores itself with the song
  (mjoslyn/harbor-of-small-hours, on a Worker and an address of its own,
  which fetches `/studio?embed` and the engine's files from here; it is not
  served from this domain).
- The song's own tracks only (`inSong`): a mix deck's are not in a scene.
- Builder: `setMuteScene(song, scene, tracks)` (MCP `set_mute_scene`).

## The master chain (`master.js`)

```
masterGain ─▶ [EQ low · mid · high] ─▶ [GLUE + trim] ─▶ [DRIVE] ─▶ masterLimiter ─▶ out
```

The master was a gain into a safety limiter, so every song left the app as
the bare sum of its tracks. This is the stage a mix bus has, opened from the
transport's `master` button (lit while anything is on).

- **`state.master = {low, mid, high, glue, drive}`** (`MASTER_DEFAULTS`,
  soundDefaults.js): three bands in dB (±12: a shelf at 120Hz, a bell at 1kHz
  Q 0.7, a shelf at 6kHz), glue and drive 0..1. All zero is neutral.
- **A neutral stage is out of the circuit, not set to do nothing.** A
  DynamicsCompressorNode delays its signal by its lookahead and adds makeup
  gain whatever its ratio, and an oversampled waveshaper filters, so a "glue
  0" left in the path would have changed every old song. `wire()` connects
  only the stages that are on, in one task: the links that come are made
  before the links that go are taken away. Crossing zero on glue or drive is
  therefore a few milliseconds of path change; inside the range every write
  is a `setTargetAtTime`.
- **Glue** (`glueSettings`): threshold −4 to −18dB, ratio 1.5 to 3, a 30ms
  attack that lets drums through, knee 10. The node's own makeup (0.6 of
  what it takes off full scale, in dB) is far more than a bus compressor
  should add, so a trim after it takes that back and leaves 0.6 of the cut a
  −6dBFS peak gets. The panel reads the node's `reduction` live.
- **Drive** (`driveSettings`, `driveCurve`): a fixed tanh curve, 4x
  oversampled, between an input gain that walks the signal up it and an
  output gain that takes most of the level back (a small signal keeps its
  level within a quarter dB at the bottom and gains under 3dB at the top).
- **Saved as `master`, only when something is on** (`serializeMaster`), so it
  is undoable, shared in a jam and versioned like any global;
  `applySet` / `applyGlobalsInPlace` write it through `setMaster`. Outside
  p-lock. A song with no `master` loads neutral, so a landed mix deck brings
  its own.
- **Not a mod target**, and the analyser that feeds the master meter and the
  clip indicator still taps `masterGain`, before the chain. Bounce and the
  compose panel's listen take the limiter's output, so both hear it.
- **Reasoned, not measured** against any hardware: the ranges are what a mix
  bus usually wants. The limiter after it is still the plain safety
  compressor, not a lookahead limiter. `test/master.test.js` pins the
  arithmetic; the nodes are the browser's.
- Builder: `setMaster(song, {...})` (MCP `set_master`), `summarize().master`.

## Cue: monitoring a track apart from the mix (`cue.js`)

A DJ's headphone cue. The transport's `cue` button opens its panel; with an
output switched on, every track, bus and mix strip shows a `cue` button
(`body.sq-cue-on`), and a cued track is heard in the cue output.

```
track ─▶ rack.switchGain ─┬─▶ rack.gate ─▶ rack.output ─▶ mix
                          └─▶ cue tap ─▶ cue bus ─▶ the cue's output
```

- **Two outputs** (`cueConfig().mode`). `split`: the mix summed to mono on
  the left, the cue summed to mono on the right, so a splitter cable or one
  ear each is the whole rig. `multi`: the destination is opened to the
  interface's channels (`maxChannelCount`, discrete), the mix on 1/2 and the
  cue on a chosen pair (3/4, 5/6...). It needs the interface to be the
  system's output; under four channels the mode is refused with a status
  line. `device`: the mix in stereo on the system's output and the cue on
  ANOTHER output device (a second pair of headphones, Bluetooth or not). The
  cue bus goes into a MediaStreamDestination played by an `<audio>` element
  whose sink is the chosen device (`startSink`, `setSinkId`); the element is
  MUTED until the device has taken it, since unpointed it would play on the
  system's output, the room the cue is kept out of, and a device that has
  gone leaves it paused with a note rather than falling back. Offered where
  `canPickDevice()` (desktop Chrome, Edge, Firefox). The panel's `find
  devices` lists outputs (`findOutputs`): a browser names them only after
  its own output picker (`selectAudioOutput`) or a microphone prompt, whose
  stream is closed at once. The pick is `cue.sink` / `sinkLabel`, kept per
  browser with the rest. Two devices are two clocks, and Bluetooth is a
  couple of hundred ms behind: it is for hearing a sound, not for timing.
  `off` is plain stereo, exactly the graph it always was.
- **`wireOutput()` is the one place the master's last node meets the
  device.** transport.js calls it where it used to connect the limiter, and
  a silent render (bounce.js, measure.js) calls `speakersOff()` /
  `speakersOn()` instead of disconnecting the destination itself, since in a
  cue mode the limiter is not connected to it directly.
- **The tap is `rack.switchGain`**, before the rack's output gain: that gain
  is the crossfader on a mix deck's bus, so a deck (cue its bus) is heard
  before it is brought in. After the track's fader.
- **A cued track that is muted or soloed out still plays, in the cue only.**
  The transport fires it (`cuePlays(t)` beside the mute test) and
  `rack.gate`, a gain between `switchGain` and `output`, shuts it out of the
  mix, its sends and its meter. The band split of a deck bus hangs off the
  gate too. A stopped clip or a stopped deck stays stopped.
- **`syncCue(soloAudible)`** makes every tap and gate agree; signal.js calls
  it from `refreshNoiseBeds` (which already runs after every mute, solo,
  load and undo) and from `routeTrackOutput` for a cued track (a rebuilt
  rack has a new tap point).
- **`level` and `cue / mix`** (`cueGains`): the blend puts the mix into the
  cue output too, from the cued tracks alone to the mix alone.
- **This browser's, not the song's.** Which tracks are cued (`t._cue`) is
  never saved, undone, recorded in a live set or shared in a jam; the mode,
  pair, level and blend are remembered per browser (`seqbaby.cue.v1`).
- cue.js is imported by signal.js and so can run before state.js: it keeps
  its settings module-local and reads `state` only inside functions.
- `window.seqbaby.cue` (`set`, `toggle`, `clear`, `state`).
- Known limits: the metronome goes to outputs 1/2 (both ears in split mono);
  the MIX has no output device picker (the system's output is used; only the
  cue can be sent elsewhere); the `device` mode is checked in a headless
  browser only, not with two real devices; no cue button in the clip view's
  rows.

## Macro pads (`macro.js`) — a Kaoss pad for the whole session

Several XY pads, each axis driving a list of parameters that **may span
tracks**. That crossing is the point: one thumb opening the bass filter while
ducking the lead's reverb is a move neither the mod matrix nor the automation
lanes can make, because both of those belong to a single track.

```
pad "sweep"   X -> bass · filter cutoff      Y -> lead · reverb wet
                   drums · crush                  pad  · delay fbk
```

- **Assignments speak the automation namespace** (`AUTOMATION_TARGETS`), which
  is the superset — `canAutomate` is broader than `canModulate` because it
  doesn't need an AudioParam — and `applyAutomationAtStep` already knows how to
  write every one of those keys with a short ramp, which is exactly what a pad
  wants. A pad move is one call per assignment into code that already existed.
- **The knobs move.** An LFO deliberately writes around the slider and leaves it
  as the base, because you aren't looking at an LFO. A pad is a control you
  stare at while playing it, so the assigned knobs sweep — the pad writes
  `input.value` (repainting via the knob's shadowed accessor) without
  dispatching, so a momentary move never reaches the stored sound.
- **Momentary is non-destructive by snapshot, not by avoidance.** Rather than
  route around the branches of `applyAutomationAtStep` that write `t.params` /
  `t.filter`, the pad records where every assigned parameter was on
  `pointerdown` and ramps back on release. **Latch** instead commits, by
  dispatching each control's ordinary `input` event — which is precisely "as if
  you had moved the knobs", so the patch, the p-lock snapshot and a save all
  see it.
- **Two ways to assign**: the right-click parameter menu (a third section
  beside the LFO and the lane), and **learn** — arm an axis, then touch any
  control. Learn puts `is-learning` on the overlay so the backdrop stops eating
  pointers and the panel drops out of the middle of the screen; without that
  there is no way to reach the control you're assigning.
- **Persistence**: `state.macroPads`, serialized beside `bpm` / `scale` /
  `patternMeters`. Assignments are stored **by track index**, not `t.id` —
  `createTrack` hands out fresh ids on every load, so ids don't survive. Live
  state keeps the id, so removing a track can't silently repoint an assignment.
- **Dice** (`diceMacroPad`) replaces the open pad's assignments with 2-3
  random parameters per axis and a random range each: tracks dealt
  round-robin from a shuffle so picks spread across the session, half from the
  instrument/filter and half from the rack (thirteen wets would crowd it
  otherwise). Muted tracks, `vol`, knobs owned by an LFO or lane, and an fx
  stage's sub-controls while the stage is bypassed are skipped.
- **`+ random`** beside it is the same deal without the clearing
  (`diceMacroPad(pad, {add: true})`): one more random parameter onto each
  axis, keeping what is there, so a pad can be grown a pick at a time.
- **A pad holds an fx stage wired in** (`stageHeldByMacro`, signal.js), as an
  LFO does: a momentary pad writes the wet without the control's handler, so a
  bypassed stage would otherwise move its knob and nothing you can hear.
- Pads are **global and not p-locked** on purpose: a performance macro that
  rearranged itself at every pattern switch would be unplayable.
- `CLASS_FOR_AUTO` (paramTargets.js) is the automation key → control class map
  the pad uses to find the slider behind a parameter, both to read the base it
  returns to and to move the knob. All 191 automation keys resolve.

## p-lock — a sound per pattern (`patternSound.js`)

Normally a track has one sound and 32 patterns of notes: move the cutoff and it
moves in all of them. **p-lock is per track AND per pattern** — the button lives
on the track, its state lives on the pattern you're on. So the bass can have its
own sound in the chorus while the verse and the middle eight go on sharing the
track's.

```
bass   pattern 1  unlocked -> t.baseSound   \ these two move together
       pattern 3  unlocked -> t.baseSound   /
       pattern 2  LOCKED   -> t.patterns[1].sound
```

- **Two stores, one live state.** `t.params` / `t.filter` / `t.eq` / `t.comp` /
  `t.fxConfig` / `t.lfoConfig` stay the one truth every other module reads.
  `switchPattern` writes the live sound back to whichever store owns the pattern
  being left (`p.sound` if `p.soundLocked`, else `t.baseSound`) and reads
  whichever owns the one being entered. Editing on an unlocked pattern is
  therefore editing the shared sound — that's what makes them move together.
- **The recall is diffed, and that's load-bearing.** Chain mode advances patterns
  at bar boundaries *inside the transport's scheduler callback*. Applying every
  parameter each time would re-register ~130 LFOs and regenerate the reverb IR
  every bar. Only what differs is touched: measured at +0.2ms over the unlocked
  baseline when two patterns share a sound, +2.5ms when they differ. The reverb
  decay only reaches `applyReverb` when it really moved (it rebuilds the IR).
- **Only enabled LFO entries are stored.** The mod matrix has an entry per target
  whether used or not; keeping all of them made a snapshot 12.9KB, so 32 patterns
  of one track was 0.4MB of a session that has to fit in a share link. Pruned
  it's 2.3KB. A key absent from a snapshot means *not modulated*, so
  `applyPatternSound` walks the **live** matrix and falls back to
  `defaultLFOConfig()` — otherwise an LFO from the outgoing pattern would keep
  running under the incoming one.
- **The toggle round-trips.** Locking keeps the sound you can hear, or restores
  what this pattern had if it was locked before. Unlocking hands the pattern back
  to `baseSound` but *keeps* its snapshot. Neither direction destroys anything,
  so a lock flipped by accident costs nothing even without reaching for undo.
- **The button state belongs to the pattern**, so it changes under you on a
  switch — `switchPattern` calls `refreshAllPatternLockUI()`.
- `serializeSet` calls `flushAllPatternSounds()` first: a sound is only written
  back when you *leave* a pattern, so without the flush the sound you can
  currently hear is the one thing a save would miss.
- **Loading recalls a LOCKED pattern's sound and nothing else**
  (`recallLoadedPatternSound`, the one call `applySet` and `mergeSet` share).
  The flush above is what makes that right: it leaves the track-level fields
  and `baseSound` agreeing, so re-applying `baseSound` on the way back in is a
  no-op for every session this app writes — and for a blob assembled some other
  way it silently undoes what the blob said. It did: the song builder writes
  `t.params` and has never heard of `baseSound`, so a sound edit from the
  compose panel was discarded on the active pattern (measured: cutoff 700 asked
  for, 1 loaded). On a pattern SWITCH the unlocked branch is still the whole
  point, so `recallPatternSound` keeps it.
- `clonePattern` copies `soundLocked` and deep-copies `sound`, so duplicating a
  locked pattern (button or drag) gives a locked duplicate that sounds the same
  and then diverges.

## Keyboard performance mode (`keyboard.js`)

Always live on desktop (≥769px; text inputs swallow keys). Ableton-style:
`q w e r t y u i o p [ ]` = white keys, `2 3 5 6 7 9 0 =` = black keys, `z/x` octave.
The piano is on the top two rows so the home row stays free: vim insert
moves with hjkl.
Scale-aware mapping when a scale is active; chord mode (off/root).
**fits song** (`#scale-fit`, scaleUI.js, shown only while the scale is off)
narrows the root and mode pickers to the scales holding every pitch class the
melodic tracks write (`songPitchClasses`, `scalesFitting` in theoryData.js;
the chromatic fills only when nothing else fits). A refresh (after every
`seqbaby:songedited`) only narrows the lists and keeps the current pick, marked
`(doesn't fit)`; only ticking the box or picking a root moves the song's root /
mode. UI state, not saved. Live
record onto the playing pattern, plus retroactive **Capture** (32s rolling
buffer, slices back to the last 1.5s silence gap and writes a clip).

**Step input.** Record armed (vim's insert, or the button) with the transport STOPPED:
a note key writes at the step cursor (`state.kbdCursor`, one index wrapped to
each track's length) instead of the playhead. Keys held together are one
entry, a chord in chord mode or root + extras otherwise; → while they are down
ties the note one step longer; letting go of every key moves the cursor past
it. Enter toggles the cursor's step with the track's usual note (C2 on a kit),
backspace / delete clear (those keys are vim insert's, `insertKey`). A click
on a step moves the cursor there. The cursor
is `is-cursor` on the active track's cell (`paintStepCursor`, stepGrid.js),
drawn only under `body.kbd-recording:not(.sq-playing)`; transport.js keeps
`sq-playing` on the body.

**The panel / knob navigator** (`knobNav.js`) is vim's: `f` / `c` open the
keyboard track's fx / filter panel (the filter starting on cutoff), and in any
sound panel open as a modal, however it was opened, hjkl pick a control while
trackpad scroll (or `-` / `=`, 1% a key, a count multiplying it) turns it.
`:k <name> [0..1]` picks any knob of the track by name: its label as drawn
(`cutoff` is the silverbox's own macro on a silverbox), its stage and label
(`reverb decay`), or its automation key (`fx.delay.time`), exact first, then
prefix, then substring, the first in the track winning a tie. A knob on screen
is picked where it is (hjkl then walk the track's own knobs, esc lets go); one
in a closed panel opens that panel first. Arrows move SPATIALLY, to the
nearest control in that direction as drawn, since the rack is a grid of cards
on desktop and a column on a phone. A turn is `writeKnobValue` (knob.js), the
knob's own write, so it is an edit and one swipe is one undo step. Scroll is
read as distance (300px a full range, shift five times finer, capped per event
so a mouse-wheel notch does not jump a third of it), with the unquantised value
carried between events, or a trackpad's small deltas each round back to where
they began. The wheel over a knob is left to that knob, and outside vim mode
the wheel is never taken.

**Vim mode** (`vim.js`) is a toggle (`` ` ``, the backquote; no button), off by default and remembered per
browser (`seqbaby.vim.v1`). NORMAL makes the letters commands: `hjkl` (count
first, `4l`), `w b 0 $ ^ gg G`, `x o r > < + - dd yy p .`, `H L` (shift the
whole pattern a step, `shiftPattern`; lowercase h / l stay the cursor), `u U ctrl-r`,
`m s f c`, `N|` a step, space play / stop. INSERT (`i`) is recording armed, so step input stopped and live
record playing; PLAY (`a`) only sounds the keys; VISUAL (`v`) is a step range
on the track for `y d p > <`; `:` is a command line (`:k :bpm :p :len :cut
:res :fx :N :w :q :h`). The cursor IS the step-input cursor (`state.kbdCursor`), and
the selection is `state.vimSel`, painted by `paintStepCursor` beside it.
`[` / `]` nudge the note under the cursor (or every note in a visual range)
by a microstep, 1/24 of a step, the drum machines' unit and one on which
triplets land exactly (8/24); `:nudge N` sets it outright, clamped to ±12,
the step editor's own ±0.5. It writes the pattern's `offsets` lane, which the
transport already plays. Any note off the grid, however it got there (vim,
the step editor's offset slider, a Strudel triplet), gets a tick where it
lands: `markNudge` (stepGrid.js) puts `is-nudged` and `--nudge` on the note's
first cell in the step grid AND the piano roll (both its full build and its
per-column repaint), and the step editor's slider calls `repaintNudge` so the
tick follows it live. The middle of a cell is on the grid.
The command line completes (`completionsFor`): the commands on an empty line,
the stages after `:fx`, and the track's own knobs after `:k` (`knobNames`,
knobNav.js, the same candidates `:k` matches, named as drawn, with their
current value). Prefix matches first, then substring, and one letter matches
only a start. Tab / ↓ and shift-Tab / ↑ take a match into the line, a click
too (on mousedown, kept from blurring the line, since a blur closes it); what
runs is always the line, so a match is only ever a way of typing it.
- **alt + , / . shifts the keyboard track's pattern** a step earlier / later
  (shift: a beat), vim on or off (`patternShiftKey`, keyboard.js, matched on
  `e.code` since the Mac option layer remaps , and .). Alt keeps it clear of
  the piano, which ignores modified keys, and of vim, whose commands are bare.
  One undo step a press (`shiftPatternEdit`, track.js, which the track head's
  ◂ ▸ also use).
- **It is the only keyboard layer, and it goes first.** There were global
  shortcuts before it (space, arrows for tracks, fx throws on the numbers,
  opt + number steps, shift-F / C); they were removed so that with vim off the
  keyboard is exactly the piano it always was. vim.js listens on WINDOW
  capture and keyboard.js on document bubble; a key vim takes is
  `preventDefault`ed and keyboard.js skips it. keyboard.js also refuses notes
  unless the mode is insert or play, so a stray normal-mode letter can never
  play. A bare modifier keydown is ignored, or the shift of `5|` would spend
  the count typed before it.
- **Every command is one undo step.** history.js's 420ms settle would fold
  `o o x` typed quickly into one entry, so each vim edit calls
  `flushHistory()` (history.js, new) before it and `markExternalEdit` after.
  An insert session is one step for the same reason vim's is: it settles as
  one gesture.
- A yank copies every per-step array of the pattern (`STEP_FIELDS`, read off
  `emptyPattern`), so a paste carries chords, arps, ratchets and sample regions.
  The register is in memory, per page.
- Escape leaving insert / visual is stopped at the window, so it does not also
  close the panel it was pressed over; in normal mode it passes through.

**Chord mode is not only a keyboard feature**, which is why it has a way in on a
phone. `state.kbdChordType` / `kbdChordCpx` / `kbdArp*` also decide what a
*tapped step* writes (`startNote` in track.js builds the chord on whatever root
the step would have taken, and `applyKbdArpToStep` stamps the arp settings onto
it) — so hiding the cluster below 768px, as the rest of the keyboard controls
are hidden, took a sequencing feature away rather than a keyboard one.
`#chord-menu-btn` (`sq-mobile-only`, placed right after redo in the transport)
hosts the same panel in a modal together with the scale row (`openChordMenu`,
scaleUI.js, titled `scale & chord`), both moved rather than rebuilt in the
manner of the pattern bar's mobile menu, so main.js's and scaleUI's listeners
and `refreshChordTypeSelect`'s option rebuilding go on working on the one set
of controls. Hence two things: the mobile hide rules are scoped
`.sq-transport #kbd-chord` and `.sq-transport .sq-scale__field`, or they would
reach the panels inside the modal too; and the per-control labels
(`.sq-kbd-chord__sub`) ship in the markup hidden, appearing only in the sheet,
where the row is stacked and "chord" alone no longer names six controls.
`syncChordUI()` is the one function every chord/arp change calls — it syncs the
arp group's visibility AND the button (`syncChordMenuBtn`, also called on a
scale root/mode change). The button is drawn like the track's dice / euclid /
chance and like undo / redo / the metronome beside it (icon over a
`data-label` caption, 50px),
and its caption is the current setting in one short line (`C min`, a `+` when a
chord is on too, `min7` for a chord alone, `scale` with both off; the whole
setting is in its title and accessible name), because on a phone the button is
all of either you can see.
On a phone those buttons (undo, redo, scale, the metronome, the session
menu's `#pattern-menu-btn` and `#macro-pads`, ordered last) break onto a line
together with `live` after them, on one line at any phone width (their width is
`clamp(38px, (100vw - 52px) / 7, 50px)`, since a flex item wraps at its full
size before it would shrink): they sit in two
different transport clusters on desktop, so rather than a wrapper that would
drag the metronome along, `.sq-transport::before` is a line break ordered in
front of them, the `.sq-track__head::before` trick. The session button lives in
the transport's right cluster for that reason (`sq-mobile-only`, invisible on
desktop); macro (havoc) is on the note row with fill, the mutes and
code, text on desktop and icon over its
`.sq-btn__label` caption on a phone, as clear and roll are, and the pattern bar it opens as a modal is hidden outright below
768px, since everything in it was already only reachable through that modal.

## The FM-1 as a controller (`fm1.js` + `fm1Proto.js` + `firmware/fm1`)

An M-VAVE FM-1 (a pocket FM synth: 27 keys, 14 buttons, 7 encoders, 41 LEDs, a
240x240 screen) flashed with the firmware in `firmware/fm1` is the studio's
controller over USB. The transport's `fm-1 alpha` button (note row, desktop)
connects it. On a phone the button is in the `live` menu
(`openPerformMenu`, its `controller` row), where the emulator opens in a tab
of its own.

- **Alpha: the emulator only** (`REAL_DEVICE = false`, fm1.js). The firmware
  has not been run on a real FM-1, so the button never asks for MIDI and
  `findPorts` takes emulated ports alone. A click connects to an emulator
  already open, or opens one in a window (`openEmulator`) and waits for its
  `Switch on`; at load only an emulator already open is taken. Flip the flag
  and the USB path below is back as written.

- **The firmware is a thin panel, both ways.** Every control is sent as its
  own MIDI event (fm1-ctrl's map: notes 53..79, encoders CC 20..26 relative,
  buttons CC 40..53), and the lights and the screen show what the studio last
  sent as SysEx (`F0 7D 53 51 cmd ...`: LEDS, TEXT by slot, KNOBS, STEPS, and
  a HELLO heartbeat the firmware answers). So what a control means is
  `fm1.js`'s, and a new mode is no reflash. `firmware/fm1/app/proto.h` and
  `fm1Proto.js` are the two ends; the test reads the header's numbers.
- **The map** (the comment at the top of fm1.js is the list): keys play the
  keyboard's track; SEQ makes the 16 white keys the track's steps (OCT pages
  them) and the black keys tracks; SEL is shift (white keys patterns, black
  keys tracks, the first three encoders pan / pattern / presets, the others
  fine; pan is the rack's `.fx-pan-pos`, `panOf`). SELECT is the pager
  (`turnPage`: two detents a page, clamped; a turn leaves the MOD, ARP,
  CHORD or SCALE page) and the screen's first cell is named for the page
  (the fx stage on a stage's page) over which page it is (`3/19`). **The
  controls do what is printed on them where that is possible**: FX is the
  effects (`IS_FX`: each stage's pages in turn, then ADD FX; SEL + FX
  straight to ADD FX), HOME the SOUND page, SAVE the studio's own save
  (`saveSong`, the `[data-sq-save]` button vim's `:w` presses), ENV the
  envelope, LFO the lfo, GLO the song's scale, ARP the arp, and on SOUND
  ALGORITHM is which instrument the track plays (`instrumentCell`,
  `setInstrument`: every kind ADD TRACK offers but the bus, shown at once
  and loaded 350ms after the turning stops through the engine select's own
  change event, a sampler or granular track taking the first sample of its
  list with no source modal; one undo step) and PRESETS which track the panel is on
  (`trackCell`, two detents a track; SEL + a black key too). Both hold on an
  instrument panel page that leaves them free; a bus keeps the cutoff on
  ALGORITHM. SEL + PRESETS is that engine's preset dropdown
  (`presetSelect`), and SEL + OCT- / OCT+ the tempo, a bpm a press
  (`nudgeTempo`). SEL + SELECT's pan
  moves a twentieth a detent. The other
  six encoders (`NCELL`) are a page of knobs: SOUND (those two, the four
  sliders; the volume is MASTER's), then the instrument's own panel (`instrumentPages`:
  every visible `.sq-param-group` of the synth row but the timbre one, a
  page per row of it, a row over six controls dealt out evenly; range
  inputs, selects and checkboxes, a select or checkbox turned one choice a
  detent through its own `change` event, `turnPick`, so a preset select
  loads each preset it passes; read off the DOM, so a new engine's panel
  needs nothing here), then the filter and the eq (`shapePages`: FILTER,
  FILTER ENV, EQ, EQ FREQ, EQ Q, picked by class with `pickedPage`; a
  `data-scale="log"` input is turned in octaves through `controlUnit` /
  `unitToControl`), then the fx stages on the track, each stage's range inputs six a page and its visible selects and checkboxes on a page after them (the live rows
  of `t._fxPanelEl`, their range inputs in order on KNOB 1..4 first, then
  the top row: `FX_ENC`), then ADD FX (`fxStageAdd`), then the generators
  (`generatorPages`, not on a bus: DICE, EUCLID, EUCLID b, CHANCE, CHANCE
  b, CHANCE c). A cell
  there can be a BUTTON (`isAct`: roll, write; a turn to the right clicks
  the track's own button, one undo step, a disabled one reads `-`) or a
  value with no input behind it (`virt`: the dice's density, `densityCell`);
  `CELL_NAMES` names a cell its markup does not. A knob of a few whole steps
  moves a step every two detents. (A CUE page sits after ROUTE while a cue
  output is on, below.) Then ROUTE once the
  song has a bus (`routeControls`: the track's `.sq-track__out` select and
  its `.p-send` knobs), then ADD TRACK (`addKinds`, `addTrack`: ALGO picks
  an fx bus or any engine but midi and the saved patches; a turn of PRESET to
  the right is `createTrack`, one undo step, and the panel goes to the new
  track. A sampler or granular track is given the first sample of its list,
  with no source modal, and the panel lands on its SAMPLE page).
- **A sampler or granular track has a SAMPLE page after SOUND**
  (`sampleList`, `sampleAt`, `stepSample`): ALGO steps through
  `BUNDLED_SAMPLES` (or `GRANULAR_SAMPLES`), PRESET jumps to the next kit's
  first sample. The pick is shown at once and loaded 300ms after the turning
  stops (`ctl.samplePick`), through `loadBundledSample` /
  `loadGranularTexture`, the routines the studio's pickers use, as one undo
  step. A track playing a file of its own shows `own file`; the panel
  cannot upload one. `fm1.state()` has `adding` and `sample` for tests.
- **The panel can be on a bus** (`ctl.busId`): `tracks()` lists the song's
  buses after its tracks, and `activeTrack()` is that bus while one is
  picked from the panel, else the keyboard's track (`setActiveTrack` leaves
  the keys where they were for a bus, so the panel keeps its own). Picking
  the keyboard's track anywhere clears it. A bus has no steps.
- **MASTER is the track's volume, SEL + MASTER the output volume**
  (`onMaster`). A pot is absolute, so it takes hold only once it reaches or
  passes the value it is about to move (`ctl.pot`), and lets go when the
  target changes or the value moved from elsewhere; until then the screen
  says which way to turn. The track's is its `.p-vol` through
  `writeKnobValue`. The output volume is `setOutputVolume` (cue.js): one
  gain after the limiter (`volumeOut`, what `wireOutput` now wires from),
  squared, this browser's (`cue.vol` in `seqbaby.cue.v1`), never saved,
  undone or shared, and not in a bounce or a compose listen, which tap the
  limiter. Its knob on screen is `volume` in the master panel
  (`.p-output-volume`), which `reset` leaves alone.
  PLAY, REC; ENV, EDIT and GLO are page shortcuts
  (`JUMPS`, `jumpPage`: ENV to FILTER ENV, again FILTER, again EQ; EDIT to
  DICE, EUCLID, CHANCE; GLO the SCALE page), lit on their pages (FX and
  HOME too), and with
  SEL they are mute scene 1, the fill (held, `ctl.fillHeld`) and mute scene
  2, whose state their lights show while SEL is down (scenes are stored in
  the studio); SEL + HOME / SAVE (undo / redo), SEL + ARP (mute), SEL +
  SEQ (solo); a muted track's name on the screen starts `(m)`.
- **SEL + PLAY cues the track** (`cueTrack`, cue.js's `toggleCue`): heard in
  the cue output alone, its name on the screen starting `(c)`, PLAY lit
  while SEL is held and it is cued. The cue's output is picked in the
  studio's cue panel (device pickers and permissions are the browser's);
  with none on the panel says `cue is off`. While one is on, a CUE page
  (`cueCells`, virt cells over `cueConfig` / `setCue`) follows ROUTE: level,
  cue / mix, this track in or out, and clear (a turn to the right,
  `clearCues`). This browser's, so never an edit. `fm1.state().cued`.
- **ARP opens the ARP page, again the CHORD page, again closes; GLO opens
  and closes the SCALE page** (`ctl.arp`: false / "arp" / "chord" /
  "scale"; FX closes any). SCALE is the scale row's own controls by id (`#scale-on`,
  `#scale-root`, `#scale-mode`, `#scale-fit`), so it is the song's scale.
  With the scale on, the panel's white keys play its degrees in order
  (`noteForPanelKey`, `scaleDegreeOf`: the root nearest C4 on middle C's
  key, moved by OCT), the black keys play nothing, the keys that play the
  root are lit dim and the screen's keys line names the scale; the
  computer keyboard's rule. `fm1.state().keyNotes` is the note per key. CHORD is chord
  mode on / off as one switch (`chordSwitch`, a `virt` cell that remembers
  the chord it switched off, `ctl.lastChord`), type, voicing and strum; the
  keys line of the screen names the chord while it is on. The ARP page
  (`arpPage`):
  chord mode's own controls by id (`#kbd-chord-type`, `#kbd-arp-on`, rate,
  range, direction, voicing; strum is on CHORD), turned through `turnPick`, so it is
  the arp the computer keyboard and a tapped step use. A control chord mode
  is hiding (no chord picked, arp off) reads `-`. Not the song's, like
  chord mode.
- **LFO opens the MOD page of the knob turned last** (`ctl.mod`, `modInfo`,
  `modTurn`, `modCells`): that knob's lfo on six encoders, SELECT leaving it (shape on ALGO with
  off as the stop before the first shape, then
  amount, length or rate, phase, sync, polarity), written to `t.lfoConfig`
  as the mod row writes it, then `syncLFO`; the mod panel is redrawn and the
  edit marked once the turning stops (`modSettle`). A knob an automation
  lane owns shows the lane instead (on / off, remove), a havoc pad's says so,
  as one owner per parameter has it. A knob's name on the screen starts `~`
  with an lfo on it and `*` with a lane (`knobMark`). Lanes are written by
  knob recording, which hears the encoders as any knob.
- **Every edit goes the way a hand's does**: a knob through `writeKnobValue`
  (its own `input` event), a step through `startNote` / `removeNote` plus
  `markExternalEdit` (history watches DOM events, and a MIDI message is not
  one), play / record / mute through the buttons' own clicks. Notes go
  through `kbdNoteDown(id, midi, vel)` / `kbdNoteUp(id)` (keyboard.js), the
  computer keyboard's own path with a velocity, so record, step input, chord
  mode and capture work the same.
- **Painting is a diff**: every 33ms the LEDs and each screen slot are built
  from engine state and sent only when they changed. The header is the
  track's name, its engine (`SLOT.ENGINE`, the catalog's label, cut to what
  the name and the pattern / tempo leave), the pattern and the tempo. The firmware forgets the
  studio after 3s without a HELLO and shows itself again, so after a long gap
  between paints (a throttled tab) everything is sent again.
- **MIDI with SysEx is its own permission** (with `REAL_DEVICE` on), asked on the button's click and
  never at load: a reconnect at boot happens only when the permission is
  already granted (`seqbaby.fm1.v1`). The engine's MIDI out
  (`requestMidiIfNeeded`) is a separate access without SysEx.
- This screen's only: the mode, the page and the octave are not saved, undone
  or shared. Not built in the `?embed` frame. `window.seqbaby.fm1`.
- **The firmware** is C on fm1-base (MPL-2.0), fetched by
  `firmware/fm1/setup.sh` at a pinned commit (not a submodule: deploys clone
  this repository). `firmware/fm1/test.sh` runs the real `app.c` in fm1-base's
  host simulator; the device build needs JieLi's toolchain and runs in the
  `fm-1 firmware` GitHub Action. Not in `npm test`.
- **The emulator** (`public/fm1/`, served at `/fm1/index.html`): the same
  `app.c` in WebAssembly on fm1-base's emulator page, built and copied there
  by `firmware/fm1/emu.sh` (needs Emscripten; committed, since a deploy does
  not build it; rebuild it after changing `firmware/fm1/app`). `fm1.toml`'s
  `emu = ["midi", "port"]` gives it fm1-base's `port` part: its USB MIDI on a
  BroadcastChannel (`fm1-emu`: `here` / `who` / `gone` / `from` / `to`), same
  origin, no permission. `emuAccess` in fm1.js is the other end, and
  `findPorts` takes an emulated FM-1 when no real one is on USB.
  `connectFm1` looks for one first (350ms) and asks for MIDI only when there
  is none (with `REAL_DEVICE` off it opens the emulator instead);
  `{ask: false}` (at load) never prompts or opens anything. A right-click on
  the `fm-1` button opens the emulator in a window. Its files are fm1-base's
  (MPL-2.0, their headers kept).
- **The emulator's page explains itself** (`firmware/fm1/emu-help.html`,
  put in front of the page's `</main>` by `emu.sh`, so a rebuild keeps it):
  what each control does in the studio drawn over the panel (`.sqmap`, laid
  out in the panel's own 1000 x 640 units; the bar's `Mapping` button shows
  and hides it, remembered per browser; the captions under the seven
  encoders are the names the studio sends to the screen, read off the same
  BroadcastChannel, so they follow the track and the knob page, and go back
  to the SOUND page's after 4s without the studio), then how to connect, how to work
  the panel with a mouse (shift-click or right-click latches SEL), and the
  keys, buttons and knob pages as tables. It is a second copy of the map in
  fm1.js: change both. `firmware/fm1/mapping.png` (the README's diagram) is
  a screenshot of that panel connected to the studio.
- **Emulator windows mirror the panel** (`ctl.mirrors`, `findPorts`, `out`):
  every emulator open besides the one that is the panel is sent each frame
  the panel is sent (and told everything when it arrives), and its controls
  work as the panel's do (`onMirrorMessage`, its hello ignored). A second
  emulator window follows the first today; with `REAL_DEVICE` on, an
  emulator beside a device on USB is a second screen whose mapping overlay
  names the knobs. `fm1.state().mirrors` is the count.
- **The FM-1 is a sound card too, for the cue** (`fm1.toml`'s
  `usb_audio_in` / `usb_audio_out`, the input being the platform's condition
  for the output; `APP_USB_ROUTE`). The computer's audio comes to
  `app_render` (`plat_usb_audio_route(1)`, `plat_usb_audio_in`) and goes to
  the headphones as sent, not at MASTER, since the pot is the studio's
  track volume. Picked in the cue panel as the `device` output, it is where
  SEL + PLAY is heard. `firmware/fm1/app/tests/usb_cue.py` (from `test.sh`)
  holds that in the host simulator at three MASTER positions. A real FM-1
  only: the emulator has no audio device. Its USB input carries the same
  audio back to the computer, unused.
- Known limits: USB only (the firmware's SysEx hook is USB's, so no
  Bluetooth); the vox's lyric is switched from its saved lyrics, not typed; fx copies and removal are the
  studio's; mix decks are not reachable; not yet run on a real FM-1.

## Server / data surface

| surface | what |
|---|---|
| `POST/GET app/api/share/route.ts` | anonymous `?s=<slug>` share links (public `songs` rows, then `lib/data/shares.js`) |
| `POST app/api/compose/route.ts` | starts one compose turn → `{jobId, jobToken}`; the turn runs in a `ComposeJob` Durable Object (`workers/composeJob.ts`) |
| `GET app/api/compose/status/route.ts` | what the browser polls while one runs — activity, then the song |
| `/api/jam/<room>` (WebSocket) | a jam room, routed by `worker.ts` to its `JamRoom` Durable Object before Next sees it |
| `GET/POST app/api/bay`, `GET/DELETE app/api/bay/[id]` | the studio's patch bay (`app/patches/bay.ts`) |
| `GET app/api/me` | who is signed in (`{id, handle}`), for islands on cached pages |
| `app/api/auth/[...all]` | Better Auth: email verification, magic link, reset links land here |
| `app/songs/actions.ts` | `saveSong` / `saveNamedSong` (both append a version), `listSongs`, `loadSong`, `remixSong`, `listVersions`, `loadVersion`, `labelVersion`, `deleteVersion`, `setSongTemplate`, `setDefaultTemplate`, `getDefaultTemplate`, `setLike`, `likedSongIds` |
| `app/patches/actions.ts` | `savePatchToBay`, `setPatchPublic`, `listMyPatches`, `deletePatch`, `setPatchLike`, `likedPatchIds`, `patchesInMyBay` |
| `app/profile/actions.ts` | `getMyProfile`, `updateProfile`, `getPublicProfile` (+ that user's public songs/patches) |
| `app/auth/actions.ts` | `signIn`, `signUp`, `signInWithMagicLink`, `requestPasswordReset`, `setNewPassword`, `signOut` |
| `app/account/actions.ts` | `updateEmail`, `updatePassword`, `deleteAccount` (R2 by prefix, then the user row, which cascades) |

Every action is a thin wrapper: resolve the caller (`currentUserId()`), get
the bindings (`cfEnv()`), call `lib/data/*.js`. The rules live in lib/data.

`/u/<username>` is the public profile page with remix buttons. The engine side
of save/share lives in `session.js` (`serializeSet`/`applySet`) and is bridged
through `window.seqbaby`.

## Cloudflare: D1, R2, Durable Objects, Better Auth

The shell moved off Supabase and Netlify. What each piece is now:

| was | is |
|---|---|
| Postgres + RLS (24 migrations) | D1, one schema (`db/migrations/0001_init.sql`); the rules are WHERE clauses in `lib/data/*.js` |
| computed fields (`preview`, `engines`, `likes`, `from_template`, `data->bpm`) | `preview` / `engines` / `bpm` are columns written with the song (`songColumns`); `likes` and `from_template` are subqueries |
| `profile_cards` (attribution view) | `profileCards()` and the feeds select `username, display_name, avatar_grid` only, never `bio` |
| Supabase Auth | Better Auth (`lib/auth/`), its tables in the same D1 |
| Supabase Realtime (jam) | `JamRoom` Durable Object, hibernating WebSockets |
| Netlify background function + Blobs (compose) | `ComposeJob` Durable Object running the turn in its alarm; `ComposeLimits` per usage bucket |
| Netlify Blobs (quick shares) | `shares` table + R2 `shares/<id>.json` |
| `song_samples` table | R2 `songs/<songId>/samples/<sha256>` |
| `netlify.toml` headers | `public/_headers` |

- **No Row Level Security, so no query is safe by default.** Every read of a
  song, version, chat or patch says whose it may be (`owner_id = ?` or
  `is_public = 1`), and every write says `owner_id = ?`. A new query that
  forgets is a data leak, not a denied request. `test/data.test.js` is where
  each rule the old RLS tests checked is held; a new table or reader needs a
  case there.
- **D1's limits shape the code.** A row is at most 2MB, so `packJson`
  (`lib/data/blob.js`) puts any JSON value over `INLINE_MAX` (1M chars) in R2
  and leaves `{"$r2": key}` in the column, and `unpackJson` reads it back;
  every reader of `songs.data`, `song_versions.data`, `patches.config` and
  `song_chats.messages` must go through `unpackJson`. A query takes at most
  100 bound parameters, so a list is ONE parameter, a JSON array unpacked
  with `json_each` (`idList`). Booleans come back 0 / 1 (`bool`).
- **R2 is laid out by owner object**: everything of a song's under
  `songs/<id>/`, of a patch's under `patches/<id>/`, so deleting one is
  `dropPrefix`. D1's cascades do not reach R2: `deleteSong`, `deletePatch`
  and `deleteAccount` drop the prefixes themselves.
- **`updated_at` triggers fire on `update of` every other column**, so a
  write of `updated_at` alone (the importer putting an old date back) sticks.
- **Bindings come from `cfEnv()`** (`lib/cf.ts`, `getCloudflareContext({async:
  true})`), which also answers during a build-time prerender (from wrangler's
  local stand-ins, empty: a prerendered feed is empty until it revalidates).
- **`worker.ts` is the entry**, wrapping `.open-next/worker.js`: it routes
  `/api/jam/<room>` upgrades to the room's object and exports the Durable
  Object classes (OpenNext's `DOQueueHandler` included). The objects are
  bundled by wrangler, outside Next, so they import plain JS only; the
  compose guide comes in as text (wrangler's `Text` rule, `setComposeGuide`).
- **Auth** (`lib/auth/config.js`): email + password with required
  confirmation, magic link, reset, email change confirmed from the old
  address, 6-character minimum (Supabase's). Ids are uuids. A user's profile
  is made by a database hook on create (`createProfile`, the username from
  the email the way Supabase's `name_base` made it). The base URL is
  `BETTER_AUTH_URL`, else the request's own `Host` (so previews and localhost
  each work), never `X-Forwarded-Host`, which a client can set and which would
  put its host in reset and sign-in links. Sessions last 60 days, extended by use; the cookie cache
  saves a D1 read per page for five minutes. A bcrypt hash (an account
  brought over from Supabase) is verified as such; new ones are scrypt.
- **Email** goes through Cloudflare Email Service (`send_email` binding
  `EMAIL`); the domain has to be onboarded. Locally wrangler simulates it.
- **The move from Supabase** is `scripts/migrate-from-supabase.mjs`: reads
  Postgres directly (the password hashes are only there) and posts each kind
  of row, in foreign-key order, to `/api/admin/import`, which writes them with
  `lib/data/importer.js` (idempotent; samples and big values to R2; list
  columns computed). The endpoint is off unless the `MIGRATION_TOKEN` secret
  is set; delete it after.

## Admin, plans and suspensions (`app/admin`, `lib/plans.js`, `lib/data/admin.js`)

`/admin` lists every account (search, filter by plan or suspension, 50 a
page) with its songs, compose turns in the last 30 days and last session,
and lets an admin change its plan, suspend it, sign it out everywhere or
delete it. Every change goes in `admin_log` (migration 0007), shown on the
page.

- **Admins are the emails on `ADMIN_EMAILS`**, a secret, never a column:
  nothing on any page can make someone one. Anyone else gets a 404 at
  `/admin`, and every server action in `app/admin/actions.ts` checks again.
  `lib/data/admin.js` checks nothing itself (it reads across accounts) and
  refuses to suspend or delete the acting admin's own account.
- **A plan is `profiles.plan` (+ `plan_until`)**, a name from `PLANS` in
  `lib/plans.js` (free, pro), validated in code so a new level needs no
  migration. `effectivePlan` lapses a plan past its `plan_until` back to free.
  No payment flow yet: plans are granted by hand. What a plan unlocks is its
  entry in `PLANS`: `free` is `turns: 50` a rolling 30 days (`PLAN_WINDOW_MS`)
  on `model: HAIKU`, counted in the account's own `ComposeLimits` object
  (`users/<id>`, `takeFree`, beside its in-flight record) by the compose
  route, which answers `pro: true` when they run out; `pro` has no monthly cap
  and adds sonnet, opus and fable to the compose menu (passed to `allowedModels` as
  an unlock does). The panel shows a free account its turns left with a link
  to `/pro`. Admins and accounts on `COMPOSE_MODEL_PICKERS` are exempt from a
  plan's model and allowance and get every model on `COMPOSE_MODELS`. A
  visitor with no account is not a plan: lib/freeCompose.js, 10 a month.
- **Asking for pro** (`/pro`, `app/pro/`, `lib/data/proRequests.js`,
  migration 0008): a signed-in free account sends one optional line about
  what it makes; at most one request waits per account (a partial unique
  index). The admins on `ADMIN_EMAILS` are emailed (best effort). `/admin`
  lists the waiting requests: approve (pro until a date, or for good, through
  `setPlan`) or decline (logged as `pro declined`), each emailing the
  account. An account reads only its own request; the list is the admin's.
- **Suspended** (`profiles.suspended`) deletes the account's sessions, and
  the auth config's `session.create.before` hook refuses a new one
  (`isSuspended`, lib/data/admin.js). A cookie-cached session lasts at most
  the cache's five minutes. A plan or a suspension on an account whose
  profile was never made makes it first (`createProfile`,
  lib/auth/profile.js), or the write would do nothing.
- Deleting from `/admin` is `deleteUserData` (lib/data/accounts.js), the
  same routine as an account deleting itself, R2 prefixes first.
- **What compose costs, per account**: every turn's tokens (in, out, cache
  read, cache write, the planner's included) and its price in dollars are on
  its `compose_turns` row (migration 0009), priced when it ends by
  `lib/composePricing.js` (`PRICES`, first-party rates; update it when prices
  change, old rows are never repriced). A turn that fails partway still
  records what it spent: the job hands `runComposeTurn` the `usage` object.
  `/admin` shows the 30-day cost per account (sortable, `?sort=cost`) and in
  total, with the signed-out share; `composeReport` sums it by model, genre
  or kind.
- Tests: `test/admin.test.js`, and the readers' rules in `test/data.test.js`.

## The homepage (`/`) and the studio (`/studio`)

The studio used to be `/`. It is `/studio` now, and `/` is a homepage: a toy
sequencer (raw Web Audio, not the engine: a front door should not boot 1.7MB
to say hello), the songs people have published, and who made them.

- **Every old link still works.** `next.config.mjs` redirects `/` carrying
  `?s=`, `?open=` or `?jam=` to `/studio` with the query intact, so share
  links, deep links and jam invites already sent out land on the song they
  named. The homescreen app's WebView (`SeqbabyApp/` in the user agent) is
  sent to the studio from a bare `/` too, and the manifest's `start_url` is
  `/studio`.
- **Everything that writes a studio URL names `/studio`**: the save UIs'
  share links, the profile page's open and remix links, the MCP server's
  `share_song`, sign in / sign up / sign out, the email confirm fallback.
  The engine's own URLs (`onShareSet`, the jam invite, `syncSongUrl`) are
  built from `location.pathname`, so they needed nothing.
- **The homepage is cached** (`revalidate = 60`, OpenNext's R2 incremental
  cache). `app/home/feed.ts` reads published songs and their owners without
  reading the session, because reading cookies makes a page dynamic and
  everything it reads is public anyway. It selects the `bpm` column, never
  `data`: a song's data is the whole session. It never throws: no database
  or a dead network is an empty feed with a joke in it.
- **The people are every public profile with at least one public song**:
  the list starts from the owners of the newest 1000 public songs, so an
  account with nothing to hear never appears, then reads their `profiles`
  filtered on `is_public`. Busiest first, then whoever published most
  recently. `bio` is read only for public profiles; attribution elsewhere
  never selects it.
- **Who is looking is a client island** (`Who.tsx`): one `/api/me` request,
  which reads the session cookie. A cached page cannot know.
- **Four of each**: songs, people, patches (`FEED_SIZE` / `HOME_PATCHES` in
  feed.ts); /songs, /people and /patches hold the rest.
- **Patches are laid out like the songs** (`app/home/PatchCard.tsx`): the
  newest four in the public gallery, each with a play button on the same
  hidden engine the song cards use. A patch is a sound with no notes, so
  `patchPreview.js` (pure, tested) writes it a phrase by what the engine is
  for: a drum voice a rhythm that suits the drum (from the engine key, or a
  sampler's sample id and the patch name), a bass engine a line with accents
  and a slide, a pad held chords, anything else a melody. The card draws that
  same phrase (`app/home/PatchRoll.tsx`, no playhead), and so does a patch
  row on a profile page, with the same play button and heart. Patches are
  ranked like the songs (see "Likes" below). The player's key for
  a patch is `patch:<id>` (`patchKey`, in patchPreview.js so a server
  component can call it); its session is fetched from `/api/patch/<id>` only when
  pressed (the id in the path, never `?id=`: the response is CDN-cached, and
  a cache keyed on the path alone once served one patch to every card),
  because the feed never selects `config` (a sampler patch carries
  its sample as base64), only the few fields inside it the picture needs. A
  legacy custom-Tone patch is drawn without a play button (`canPreview`): the
  studio plays one only as a `saved:` engine from the patch bay.
- **The disk beside a patch's heart** (`app/SavePatchButton.tsx`, homepage
  card and profile row) saves it into your patch bay: `savePatchToBay`, a
  private copy in your account with `saved_from` naming the original, so a
  second save finds the first. Whether a card's patch is already yours is one
  batched request per page (`patchesInMyBay`), LikeButton's trick. See the patch bay section.
- **The remix beside a song's heart** (`app/RemixButton.tsx`, the studio byline
  and profile rows) is `remixSong`: a private copy in your songs. On a profile
  that is all, and it turns into a link to open the remix. In the studio (the
  byline, the songs menu, the version tree) the studio moves onto the remix
  (`app/songs/adoptRemix.ts`): the open-song slot and `?open=` name it, so the
  next save is its v2. The engine keeps what it holds when that is what was
  remixed (hand edits included), and loads the remix otherwise.
- **A card's step picture is the song's own** (see "Song previews" below).
  `fingerprint` (hashed from the id) is only the fallback for a song with no
  preview.
- `mcp/audition.mjs` points a bare site URL at `/studio` (`studioUrl`), so
  `SEQBABY_URL=http://localhost:3000` keeps working.

## The songs explorer (`/songs`)

Every published song, searchable by title, person and instrument, sortable
(on repeat / newest / most liked / slowest / fastest / a to z) and filtered by
a bpm range and by the instruments it is made of. Linked from the homepage's
nav, footer and the `on repeat` heading.

- **Loaded once, filtered in the browser.** `exploreFeed.ts` reads the newest
  `EXPLORE_WINDOW` (600) public songs the homepage's way (no session read,
  cached, `revalidate = 60`, never throws), each with `bpm`, `likes`,
  `preview` and `engines`, never `data`. `explore.js` (pure, tested in
  `test/explore.test.js`) does the rest: a search, a sort or a chip is a
  re-render, not a request. `on repeat` is rank.js's order, the homepage's own.
- **`engines` is a column written with the song** (`songEngines` in
  lib/data/songs.js), like `preview`: the distinct engine keys in the
  session, buses left out, as a JSON array. The raw keys, not names: `instrumentOf`
  (explore.js) folds them into what a person would say (every 808 voice is
  `808`, every Plaits model `plaits`, `dm:303` is `silverbox`). Its copy of
  the emulator rename is held to `LEGACY_ENGINE_KEYS` (sessionFormat.js,
  exported for this) by the test.
- **Picked instruments must ALL be in a song**, and each chip's count is how
  many songs picking it too would leave, so a chip at 0 is disabled (unless it
  is already picked, so it can be unpicked). A bpm bound leaves out a song
  with no bpm; the bpm sorts put those last either way.
- **The query is in the URL** (`?q=&sort=&bpm=120-135&with=silverbox,808&page=2`),
  read after mount and written with `replaceState`, so a filtered view is a
  link. Not read on the server: that would make the cached page dynamic.
- **Paged, 24 a page** (`PAGE_SIZE`, `paginate`, `pageNumbers` in
  explore.js): first, last, and the current page with a neighbour either
  side. Any change but a page turn goes back to page 1, and a page past the
  end (an old link to a list that has since shrunk) shows the last one.
- **The cards are the homepage's** (`app/home/SongCard.tsx`, pulled out of
  page.tsx), with the instruments as tags. `ago()` takes the server's `now`,
  because the list renders on the server and again in the browser and two
  clocks would draw two different cards.

## The people explorer (`/people`)

The songs explorer with people in it: everyone with a public page who has
published a song or a patch, searchable by handle, bio and instrument,
sorted (busiest / recently active / most liked / a to z), filtered by the
tempo they work at, the instruments they use and what they make (songs,
patches). Linked from the homepage's nav, footer and the `people making
noise` heading, and from /songs.

- **Built from the published work, not the profiles** (`peopleFeed.ts`), for
  the homepage people list's reason: an account with nothing to hear never
  appears. The newest `PEOPLE_WINDOW` (1000) public songs and public patches,
  never `data` or `config` (only the `bpm`, `engines` and `engine_key`
  columns and the like counts), then `profiles` filtered on `is_public`. No
  session read, cached, `revalidate = 60`, never throws, like every other
  feed.
- **`people.js` is pure and tested** (`test/people.test.js`), explore.js's
  twin: `gatherPeople` folds the rows into one record per person (counts,
  hearts across songs and patches, last published, instruments through
  explore.js's `instrumentOf`), `matches` / `explorePeople` /
  `instrumentCounts` / `parseQuery` / `queryString` as on /songs. The tempo
  bands and `paginate` are explore.js's own, re-exported.
- **A person's tempo is the median bpm of their songs** (`medianBpm`), so one
  174bpm experiment does not move a house producer. Nobody with no bpm'd song
  passes a tempo filter.
- **The query is in the URL** (`?q=&sort=&bpm=&with=&makes=&page=`), read
  after mount, as on /songs. The pager is `app/songs/Pager.tsx`, shared.

## Playing a song where it is listed (`app/enginePlayer.ts` + `app/PlayButton.tsx`)

Homepage cards and profile rows carry a play button that plays the song with
the real engine. The engine is DEFERRED, not bundled: the pages ship none of
it, and it loads on its own once they have.

- **One hidden, same-origin frame** on `/studio?embed`, driven through
  `window.seqbaby` (`applySet`, `play`, `stop`, `unlock`) the way
  `mcp/audition.mjs` drives it. The next song is an `applySet` into the same
  engine, not a second one. A frame rather than the engine in the page's own
  document because the engine owns its document (keyboard, undo, ~1000
  controls).
- **`scheduleWarm`** loads the frame after the page's `load` event, in an idle
  callback, so a press usually finds it ready (measured: 309ms from click to
  sound with the session prefetched). Skipped on Save-Data and 2g, where the
  first press loads it instead. The session is prefetched when the pointer
  reaches a button or it gets focus.
- **`?embed`** drops the account bar, `OpenSongOnLoad` and `DefaultTemplate`
  (the template would race the song the page hands in), and main.js skips
  the audio gate dialog.
- **Audio unlock.** The click calls the warm engine's `unlock` synchronously,
  inside the gesture, which is what Safari needs. If the press beat the
  warm-up, Chrome still lets a same-origin frame start audio after the parent
  was clicked; Safari does not, so if the context is not running 2.5s after
  `play`, the button says `tap` and the next press unlocks inside that. `play`
  is raced, never awaited: Tone.start's resume does not settle without a
  gesture.

## Song previews (`preview`)

Every song card (homepage feed, a profile page, the studio's songs menu)
draws the song's own steps: one row per track, one cell per step of the
pattern it was saved on.

- **Computed when the song is written** (`previewFromSession`, called by
  `songColumns` in lib/data/songs.js; a line-for-line port of the Postgres
  function it used to be), and kept in the `preview` column as a few hundred
  bytes of JSON. `data` is the whole session, so pulling it out to draw a
  thumbnail would move megabytes to throw away. The Supabase import computes
  it for every song it brings over.
- **The shape**: `{p, t: [{s: "9..5-.."}, {n, g: {...}}, {n, c: {...}}]}`.
  Written steps are a string (1-9 a hit's velocity, `-` held by the hit
  before, `.` a rest); a live euclid track sends its settings and the client
  expands them with Bjorklund (`app/songs/songPreview.js`, tested against
  euclid.js's own function lifted out of its source); a live chance track
  sends only its window, since its notes come from a generator the page does
  not run. Buses are skipped, at most 8 tracks, the active pattern unless it
  is empty.
- **Drawn by `app/SongPreview.tsx`**, no hooks, so server pages and the
  songs menu share it. Shorter tracks are tiled across the longest, because
  that is what they play.

## The patch bay — saved patches in the account

Saved patches live in `patches`, one row each, private until published, and
nowhere else: the browser keeps none. Publishing flips `is_public` on the row
(`setPatchPublic`); unpublishing keeps it.

- **The engine holds the list in memory** (catalog.js) and reaches the
  account through a backend the shell hands it: `setPatchBackend(backend,
  list)` from `app/PatchBay.tsx`, mounted in the signed-in account bar only.
  No backend means signed out: the list is empty, the track's save button
  says to sign in, and the load picker says why it is empty.
- **The list carries no track-patch configs.** A sampler patch carries its
  sample as base64, so `getPatchConfig(name)` fetches one when it is loaded
  (`backend.fetch`) and caches it. A legacy custom-Tone patch is an ENGINE
  (`saved:<name>`), built synchronously, so its (small) config comes with the
  list.
- **Reads and writes go through `/api/bay`** (`app/patches/bay.ts` in the
  browser, `lib/data/patches.js` behind it), routes rather than server
  actions because a sampler patch's body can be megabytes. Saving is by name,
  as it always was: the patch of that name is replaced. The few fields a card
  or the bay index needs (`engine_key`, `kind`, `drum`, `sample`) are columns
  written beside `config`, so a list never pulls a config.
- **What a patch holds is the saver's choice** (`showPatchSaveDialog`,
  dialogs.js: the name and two boxes; `serializeTrackPatch(t, {sound,
  pattern})` and `patchHas`, session.js). `sound`, ticked to start, is the
  patch as it always was (engine, knobs, filter, eq, comp, fx chain, mods,
  the sample) plus the automation lanes of the pattern the track is on
  (`automation`): a lane is part of how a sound moves. `pattern` alone is
  that pattern's notes (`pattern`: every per-step array, probability and
  condition included, no lanes, no p-lock) and no sound. Both is the sound
  and that one pattern with its lanes, never the track's other patterns.
  Neither is refused (the save button greys). The dialog says in a line what
  the ticked boxes will do on load.
- **Loading follows what is in it** (`applyTrackPatch`). A sound replaces the
  track's sound, and its lanes replace the current pattern's, tiled to that
  pattern's length and kept only where the engine can play them
  (`applyPatchLanes`); the notes are left alone. A pattern goes through
  `writePatternOnto` (the track head's paste), so the track keeps its sound
  and its p-lock. Both does one then the other. A patch saved before the
  boxes has no `has` and no `automation`: it is a sound, and leaves the
  lanes alone. A patch card's preview plays the sound only
  (`patchSession` drops `has` / `automation` / `pattern`); a pattern-only
  patch still writes `engineKey`, so the bay's list and a card know what the
  part was written for.
- The list is re-read when the tab comes back into view (`setPatchList`), so
  a patch saved from a card elsewhere shows up.
- **Off localStorage**: `migrateLocalPatches()` (bay.ts), run by the studio
  and the settings page for a signed-in account, moves `seqbaby.patches.v1`
  into the account once and removes it. Same name and same patch is skipped;
  same name and a different patch is saved beside it as `name 2`. Whatever
  fails to upload stays for next time.
- Settings (`app/settings/PatchManager.tsx`) lists the bay with publish /
  unpublish / delete.

## Likes, and the homepage's order

- **`song_likes`** is one row per (song, person), a table of its own because
  every write to `songs` bumps `updated_at`, which is what freshness reads.
  The count is a subquery wherever a list shows one; who liked what is only
  ever read for the caller (`likedSongs`). Only a public song can be liked:
  the insert selects from `songs where is_public = 1` (`setLike`), and
  test/data.test.js covers it.
- **`patch_likes`** is the same thing for patches (`setPatchLike`).
- **The heart** is `app/LikeButton.tsx`, on homepage cards, profile rows and
  the studio byline. The count comes from the server; "did I" is one batched
  request per page and per kind (`likedSongIds` / `likedPatchIds`; the
  homepage is cached), writes go through `setLike` (app/songs/actions.ts) or,
  with `kind="patch"`, `setPatchLike` (app/patches/actions.ts).
- **The order** is `app/home/rank.js` (pure, tested): `(likes + 1) /
  (days since updated_at + 1) ^ 1.5` over the newest 200 public songs, then
  the cards are fetched for the winners only. Patches go through the same
  `rankSongs`, with `created_at` as their freshness (the clock their card's
  age reads).
- **The studio byline** (`app/SongByline.tsx`): a `?s=` / `?open=` link to
  someone else's song shows "title by @owner" and a heart at the left of the
  top bar, resolved server-side by `linkedSongCard` (the same cached lookup
  as the tab title). It hides on `new`, when the open-song slot gets an id
  (your own song opened or saved), or when a second session arrives
  (`window.__seqbabySetsApplied`, counted in `applySet`, because the byline
  streams in behind Suspense and may miss the first).
- **Your own open song is named in the same place** (`app/OpenSongLabel.tsx`):
  its title and version (`cold squelch v4`), read from the open-song slot, so
  it follows a load, a save, a remix and a version switch. The number is
  looked up from the version id (`getVersionSeq`), since that is what most
  writers of the slot hold. It shows only once the slot has an id, which is
  exactly when the byline goes, so the two never share the bar.

## One name, and a step grid for a face

- **The username is the name.** It used to be a display name (set at
  signup from the email) plus a username (the `/u/` URL, set only in
  settings), and most accounts never set the second, so they had no page and
  never appeared in the homepage's people list. Every profile has a
  username, made at signup from the email (`createProfile` in
  lib/auth/config.js with `nameBase`: lowercased, accents folded, `-2` on a
  clash, retried on the unique index), and `display_name` is kept equal to it
  for any reader still on that column. Settings has one `name` field.
- **An avatar is a 16x16 step grid** in the studio's own colours
  (`app/profile/avatarGrid.js`, `profiles.avatar_grid`): 256 characters, one
  per cell, `0` unlit, `1`..`d` a `PALETTE` entry (every colour is one the
  stylesheets already use; a test checks). A CHECK constraint in the D1
  schema holds the same rule as `AVATAR_GRID_RE`, as a length and a GLOB
  (another test holds the two together).
- **Nobody is without one**: null means "the one my name makes"
  (`defaultGrid`, the generator seeded by the name), which follows a rename.
  The generator is the arcade method: a mirrored 7x7 silhouette doubled to
  14x14, an outline in a second colour half the time, eyes where they fit.
- **The editor** (`app/settings/AvatarEditor.tsx`): draw / fill / erase,
  the palette, twelve drawn shapes plus computed ones (wave, arp, ring),
  shift / mirror / invert / clear, generate, and play: rows are pitches,
  the playhead walks the columns.
- `app/Avatar.tsx` draws one anywhere; under 40px the gaps between cells go.
- **The songs menu's eye** (`IconEye`, SongsMenu.tsx) says and sets whether
  a song is public: on your page, in the homepage feed, reachable by its
  link. It replaced the dot before the title; the link button still
  publishes AND copies.
- Attribution reads (`profileCards`, the feeds' `owners`) carry
  `avatar_grid`, a display field like the handle. `avatar_url` stays unused.

## The share card (`app/shareCard.ts` + `app/shareCopy.js`)

A share link points at the studio with the song in the query, so the link
preview was the studio's own card however specific the thing being shared —
twelve people posting twelve songs all got "seqbaby". A URL that names a
song (`?s=<slug>` or `?open=<id>`) now gets a card that says who shared
what — `mike has shared "cold squelch" with you` — and a jam invite
(`?jam=<room>`) gets the same shape: `mike has shared a jam with you`.

- **One card, built in one place.** og/twitter metadata does NOT inherit field
  by field between segments: a page that sets `openGraph` replaces the
  layout's whole object, so the image, the url and the type would have gone
  missing from the song card if it were written out separately.
  `shareCard(title, desc)` returns both blocks; layout.tsx passes the site's
  own title, studio/page.tsx the sentence. The sentences themselves are
  `songShareTitle` / `jamShareTitle` in `shareCopy.js` — pure, no imports,
  for songName.js's reason: `node --test` pins them
  (`test/shareCopy.test.js`), and they are on the metadata path, where a
  throw is a page that fails to render. Nobody to name reads as `Someone`.
- **The lookup only happens when the URL carries one.** Metadata is resolved
  before the document flushes, so a database round trip on every visit would
  hold back the engine's preload hints for everyone — the same reason the
  account bar sits behind `<Suspense>`. A plain `/studio` does no work in
  `generateMetadata` at all; a `?s=` visit is already waiting on a fetch of
  the session itself.
- **`linkedSong`** (`app/songs/linkedSongTitle.ts`) is the song lookup, and it
  is deliberately not a server action — nothing on the client should be able
  to ask the server to resolve arbitrary slugs to titles. `?s=` filters
  `is_public` exactly as the share route does; `?open=` reads a public song,
  or the caller's own, so a crawler sees only published songs while the
  owner following their own link gets the real title in the tab. The owner's
  name is a second read, of the attribution fields only (so a public song by
  someone whose page is private is still theirs), and a failure there costs
  the name, not the card: the title is enough for one.
- **A jam has no owner anywhere to look up.** A room is a Durable Object
  holding WebSockets and nothing else, so the invite link carries the sharer's handle
  (`&by=<handle>`, written by `JamPanel.tsx` for a signed-in member — whoever
  copies the link, not whoever started the room). Anyone can type a URL, so
  `jamHostName` puts a handle on a card only once it has been found among
  the profiles; a made-up one names nobody and the card says `Someone`. A
  guest's typed name is never put on the link for the same reason. `leave`
  strips `by` with the room. Written to both the invite link's `copy link`
  button and the address bar itself (`writeRoomToUrl`) — a room that only the
  button attributed still lost the sharer's name the moment someone grabbed
  the link from the address bar or a native share sheet instead.
- **The studio's own quick `share` button is anonymous, and still gets a
  title and (when signed in) an owner.** It's the top-bar `share`
  (`onShareSet`, session.js), not the account-side publish flow
  (SaveButton/SongsMenu) — no account needed, nothing typed, a bare session
  in R2 (`shares/<id>.json`, `lib/data/shares.js`), never a row in `songs`.
  `putShare` tags it anyway, in a `shares` row: a title from
  `generateSongName` (songName.js, already pure and deterministic for exactly
  this reuse) always, and the signed-in sharer's id when `POST /api/share`
  resolved one. `linkedSong` falls back to it (`getShareMeta`) only once the
  `songs` table has no published row for the slug, and reads the row only — a
  link preview must not pull down a whole session, base64 samples included,
  to learn its name. The owner id resolves to a name the same way a published
  song's does (`ownerName`), so both paths share one function.
- **The card's picture is the song's own steps** (`app/api/og/route.tsx`,
  a PNG through `next/og`'s ImageResponse, since link-preview crawlers do
  not render SVG). `generateMetadata` points `og:image` at `/api/og` with the
  same `s` / `open` / `jam` + `by` the page URL carries, on the host that
  served the page (so a deploy preview's card is that deploy's). A published
  song's steps are its `preview` column; a quick anonymous share never was
  in the songs table, so its preview is computed from the session in R2 by
  `previewFromSession` (songPreview.js), the same function the `preview`
  column is written with. A jam has no song to look up, so its card is the
  host's grid avatar over four euclid rings seeded by the room. Responses
  are cached an hour.
- **The homepage has a card of its own** (`app/api/og/home/route.tsx`): the
  hero line over the three latest published songs, each drawn from its
  `preview` with its owner, read through the homepage's own `loadFeed`. An
  empty feed (nothing published, no env) draws a beat of its own instead.
  `app/page.tsx` pins `og:image` to `SITE_URL` rather than the request's host,
  because reading headers would make the cached homepage dynamic. The drawing
  parts both og routes share are `app/api/og/parts.tsx` (a route file may
  export only its handlers).
- **`/superbugs` has a card of its own** (`app/api/og/superbugs/route.tsx`):
  a pixel bug over the riff the page's toy plays (`app/superbugs/riff.ts`,
  shared by both), the melody as a piano roll above the drum lanes. Static,
  no reads. It passes its own `og:url` (`shareCard`'s fourth argument, the
  site root by default), since a crawler that follows og:url would otherwise
  draw the homepage's card.
- **`untitled` counts as no title**, along with an unreadable song and no
  database to ask. Every one of those falls back to the site card rather
  than failing the page: a link preview is not worth a 500.

## Installing it (`public/sw.js` + `app/InstallApp.tsx` + `app/installApp.ts`)

seqbaby installs as an app from the browser (its own window and icon, the
studio as its start page) and, once it has loaded on a device, starts there
without a network.

- **The manifest** (`public/manifest.webmanifest`) is what makes it
  installable: `id` and `start_url` `/studio`, standalone, the PNG icons, two
  shortcuts. Chrome and Edge offer the install from the address bar on their
  own; Safari on a Mac has `Add to Dock`, iOS `Add to Home Screen`.
- **The offer in the app is the help menu's `install app`** (`HelpMenu.tsx`),
  shown only when there is something to do: `installApp.ts` holds the
  browser's `beforeinstallprompt` (fired once, early, so it is a module store
  and not a component's state) and raises it on the click; on iOS, which has
  no dialog, the item opens a line saying which two taps to make; running as
  the installed app, or in a browser with no install, there is no item.
- **The service worker is three rules** (`sw.js`): cache first for what is
  addressed by deploy or by content (`/e/<sha>/`, `/_next/static/`), the
  cached copy now and a refresh behind it for the other static files
  (samples, wavetables, icons, the bare engine paths), and the NETWORK for
  `/studio` and `/`, with the last plain copy of the page as the fallback
  when there is none. Everything else is not touched: `/api/`, POSTs (server
  actions), RSC payloads (`?_rsc`), range requests, other origins. So nothing
  about an account or a song is ever answered from a cache while online, and
  a link that names a song (`?s=`, `?open=`, `?jam=`) is never what is kept.
- **The page tells the worker what it loaded** (`warm`, from `InstallApp`
  three seconds after `load`): on a first visit the worker arrives after the
  engine did, and without this the app would work offline only from its
  second visit. The same message names this deploy's `/e/<sha>` prefix, and
  the engines of earlier deploys are dropped (plus a cap of 700 entries).
- **Production only.** In dev the worker would hand the edit-and-reload loop
  a cached module, so `InstallApp` registers nothing there and unregisters
  one a production build left on localhost. `/sw.js` is served `no-cache`
  (`public/_headers`), or a browser would keep an old app.
- Offline, the studio is the engine and whatever is in this browser: saving
  to the account, opening a cloud song, compose, jam and share need the
  network and fail as any request does. Sample and instrument files are kept
  as they are used, not ahead of time.

## The studio on a phone (the mobile block in `style.css`)

Three media queries decide what "a phone" means here, and they are deliberately
different tests:

- **`(max-width: 768px), (max-height: 500px) and (pointer: coarse)`** — the
  layout (`PHONE_QUERY`, dom.js). The track head's rows, the track menu, the
  session menu, the step grid's tall cells. The second clause is a phone on its
  side: wide, but with 390px of height the desktop's pinned bars filled the
  screen. Every "768px" below means this query; its complement in the
  stylesheets is `(min-width: 769px) and (min-height: 501px), (min-width:
  769px) and (not (pointer: coarse))`. The step grid's column count
  (`stepGridCols`) is still by width, so landscape gets sixteen across.
- **`(pointer: coarse), (max-width: 768px)`** — the knobs drawn as vertical
  sliders (see the Knobs section). The PRIMARY pointer, so a touchscreen laptop
  keeps its dials.
- **`(any-pointer: coarse), (max-width: 768px)`** — `--knob-hit`, the 44px
  target under a knob drawn smaller. A touchscreen laptop wants the room even
  though it kept the dial.
- **`(pointer: coarse) and (min-width: 769px)`** — a touch device too wide for
  the phone layout, which is what a phone in landscape is (844px). It keeps the
  desktop arrangement, which is right — every pattern slot and every track
  control on screen at once — but it was also keeping the desktop's 24-30px
  buttons under a finger while the knobs beside them already had their 44px. A
  34px floor only: 44 everywhere would wrap the transport onto four lines.

**Icon buttons name themselves.** A `title` is a hover and a finger cannot
hover, so the dice, the ring, the die, the sample editor, `clear`, `roll` and
the "more" toggle were seven unlabelled glyphs in a row with no way to find out
what any of them did — and the generators behind three of them are most of what
the app can do. Each carries its name under its icon, from `data-label` on the
button (studioMarkup.ts, plus render.js for the two it builds and main.js for
the session menu's mode / switch pair, whose captions track their state). Under
rather than beside: a caption beside the glyph doubles the button's width and
six of those do not fit across a phone, where icon-over-caption is 44px wide —
which is the target size they needed anyway. `clear` and `roll` already carried
a `.sq-btn__label` span for their desktop text, so they use that instead of a
second attribute. The `::after` that prints it is inside the 768px block, so
desktop is untouched. The six on that line (clear, dice, euclid, chance, roll,
more) are the quick row's square exactly (56px tall, `flex: 1 1 44px`, the
head's 4px gap), so a track's three lines of buttons are one grid. `remove`
(in the "more" menu on a phone) asks first through `showConfirmDialog`
everywhere: undo brings a track back, but one tap is not where to learn that.

**`.sq-track__head::before` is a line break.** A flex container's own
pseudo-element IS a flex item, so a zero-height one with a 100% basis breaks the
line — which is the only way to put a break at a chosen point in a wrapping row
without adding a wrapper to the markup, and the track head's children are
queried from a dozen places by their position in it. `order` places it, and the
head's children carry explicit orders around it: name / engine / len, then vol
beside solo / mute / p-lock and speed, then the synth row, then the generator
buttons.
Vol used to hold a line of its own — one 44px control centred in 374px of
nothing — with those three buttons pushed underneath it.

**Panels drill down, they do not stack.** The sound-shaping buttons are
physically moved into the track menu (`openTrackMenu`), which is itself a modal,
so a panel opened from there landed on top of it with two `done` buttons on
screen. `bindModalOpen` closes the track menu first — before `openFn`, because
closing it moves that very button back into the track head, which is where the
panel's own close looks for it to unpress it.

**The fx rack is fifteen stages deep**, and each one was a name on a line of its
own with its controls tucked under the left end: ~120px of height carrying
~140px of controls across a 374px row, so reaching the reverb was a 1900px
scroll that was mostly empty. The name sits on the stage's own line now, in a
fixed column the eye runs down, with the controls in the space they were
leaving. Measured, the panel went from ~2400px to ~1200px.

**What the keyboard cluster leaves behind.** `#kbd-octave` is hidden outright
with `#kbd-label` / `#kbd-record` / `#kbd-capture` / `#kbd-icon`: it reads the
base octave that `z` and `x` shift, and with the keys gone it was a bare "C4" in
the middle of the transport that nothing on a phone could change or act on. It
is the opposite case to the chord cluster beside it (see "Chord mode is not only
a keyboard feature" above), which had to be rehomed rather than hidden because
it decides what a tapped step writes — hence that one's hide rule is scoped
`.sq-transport` and this one's is not. `#kbd-octave` is a sibling of
`#kbd-chord` rather than inside it, so `openChordMenu` does not carry it into
the modal and the flat rule is safe.

**The track card on a phone is the head, a quick row and the step grid.**
The instrument's controls (the synth row), the rack's engaged stages and the
mod matrix's enabled rows are inline on the track on desktop (the live
panels, above) and NOT on a phone: a track with a contagion panel, three
stages and two LFOs was a screen and a half between one step grid and the
next. Each is a modal there, opened from the quick row `applyQuickRow`
(render.js) builds under the head: `inst` (`openInstrumentAsModal`,
stepEditor.js: the synth row MOVED into a modal through `openPanelAsModal`,
titled with the track and its engine, so every listener and
`updatePlaitsControlsVisibility`'s stashed group refs keep working), `fx`
(`openFxAsModal`'s phone branch: the rack panel moved into a modal, filtered
to the stages on the track exactly as the inline view is, × and ‹ › included,
with the picker behind an `+ add an effect` button opened over it), `filter`,
`eq`, `mod` and `aut` (their own modals; eq, mod and aut moved here from the
"more" menu, which keeps env / comp). It is one joined line of six segments,
44px tall. The pattern's semi / shift / +1 / /2 buttons were a second line of
it; they are in the "more" menu with the rest of the oct and len-extend
clusters, so the step grid starts a row higher. The speed field stays in the head, on the vol
line after p-lock at a fixed width, so that line never wraps. The
`inst` button is the one node the row makes itself, since it has no desktop
home. The quick row's buttons
carry the `data-on` dot with `::before`, because on a phone `::after` is the
caption. What is hidden is decided by the stylesheet's mobile block (the
head's synth row, and the whole of `.sq-track__live`: the six sound panels
and the two generators' cards, whose lit buttons open them), and
what is opened by `isPhoneLayout()` (dom.js, the same `(max-width: 768px)`
query, `PHONE_MQ`), so the two cannot disagree about what a phone is. Any
write that reaches a control by class rather than through a stashed element
goes through `trackControl(t, sel)` (paramTargets.js), which looks in the
track and then in anything reparented out of it, so a p-lock recall or a
session load lands while the instrument modal is open. `openPanelAsModal`
puts a panel's `hidden` back as it found it, not `true`: the synth row is
never hidden on the track.

**Copy that names a gesture has to name the right one.** The mod panel's hint
goes through `isMobileDevice()` (`long-press` / `right-click`); the preloader's
tips and `HELP_TIPS` are already scoped `any` / `touch` / `desktop` for the same
reason, and a new one belongs in whichever of those three it is true for.

## The account bar on a phone (`AccountBar.tsx` + `ui.module.css`)

The bar is one right-aligned row that does not wrap, so on a 390px phone the
items past the left edge were not squeezed — they were gone, with no way to
scroll to them, `sign out` and `settings` first. Below 768px it collapses:
the help menu (a `?` icon, `app/HelpMenu.tsx`: the manual and `report a bug`
→ `/superbugs`, both in a new tab; last in the row so at the far right on
desktop, moved to the left edge by `order` on a phone) stays in the bar, everything else moves behind one `menu` button and opens as a
sheet under it.

- **The items are rendered ONCE and moved by CSS**, not duplicated into a
  separate mobile menu. `SaveButton` and `SongsMenu` each hold their own open
  state, the name they have offered and a list fetched from the server; two
  live copies of that are two answers to "what is this song called".
- **A tap in the sheet closes it, except on `save` and `songs`**, whose whole
  job is to open a panel of their own. Both are `songsWrap` wrappers, so one
  `closest()` on the way up covers them and neither has to be told the sheet
  exists.
- **The dropdown panels stop being dropdowns.** A 300px panel hung off a button
  near the right edge is cut off by the viewport whatever the bar does, so
  under 768px `.panel` is a fixed sheet at the bottom of the screen — which is
  also where a thumb is. `fixed` is against the viewport, so it lands in the
  same place whether the button is in the bar or in the menu sheet.
- **The bar is raised to 250 while the sheet is open** (`topBarMenuOpen`), over
  an engine modal (z-index 200) — the sheet is what the tap is aimed at, so for
  as long as one is open it wins. It only raises the z-index: overriding
  `position` here would unpin the bar (see the pinning section below) for
  exactly as long as the menu was up. Inside that stacking context the backdrop
  is a positioned child, so the manual and the `menu` button need a layer of
  their own or the backdrop swallows the tap that closes the sheet.
- **Your avatar and name are the way into settings** (the grid avatar at
  20px, then the name, one link to `/settings`); there is no separate
  `settings` button, and your public page is a link from settings.
- **The transport's master meter and beat dial sit beside `menu`**
  (`beatSlot`), so both stay in view in the pinned bar however far down the
  tracks you are. They are the engine's own `.sq-meter--master` and
  `#beat-indicator` MOVED there by an effect in `AccountBar.tsx` (meters.js
  finds the meter by class and beat.js the dial by id, so each paints wherever
  it is), not copies, and they go back to the transport when the layout widens
  past 768px and when the bar unmounts, before React removes the slot with
  them.
- Rows are 44px minimum, and above phone width (481px+) the sheet and the
  panels cap at 340 / 420px and hang off the right — a 700px-wide row of seven
  buttons reads as a mistake.

### The bar is pinned, and so is the transport under it

Both are `position: sticky`, and they are siblings in the document — the bar is
rendered by `studio/page.tsx` ahead of the engine's markup, the transport is inside it
— so there is no one element to pin. The bar takes `top: 0` and the transport
takes the bar's height as its own offset, `--sq-topbar-h`. Without that they
would both stick at 0 and pile onto the same line the moment the page scrolled.

- **The height is measured, not written down.** A ResizeObserver in
  `AccountBar.tsx` writes `--sq-topbar-h` onto `<html>`; the fallback in
  `public/style.css` is `0px`, which is what the legacy static server and any
  page with no bar want. A constant that was a pixel out would show as a seam
  or a clipped border for every visitor, and the bar's height is whatever 12px
  monospace and a row of bordered buttons come out at.
- **The bar's permanent z-index is 50**: above the studio's ordinary content,
  below an engine modal (200), which is where a pinned bar belongs. Under the
  preloader the point is moot — `html.sq-preloading` sets `overflow: hidden`,
  which suspends sticky along with the scrolling it exists for.
- **A z-index makes the bar a stacking context**, and the compose drawer is a
  child of it that is meant to sit OVER a modal (z-index 300). Clamped to the
  bar's 50 it would have gone under one. So `.topBar:has(.chatPanel)` lifts the
  bar to 300 for as long as the drawer is open — the same bargain
  `topBarMenuOpen` strikes on a phone, with `:has()` meaning the drawer does
  not have to tell the bar anything.

## Song versions — a tree, not a blob (`song_versions`)

Saving an existing song used to overwrite `songs.data`, so the state before that
save was gone. Every save now also appends a row to `song_versions`, pointing at
the version it was saved FROM — which is what makes the history a tree rather
than a list:

```
v1 ──▶ v2 ──▶ v3 ──▶ v5      (kept editing)
        └───▶ v4              (opened v2, saved: a branch)
```

- **`songs.data` is untouched by all this** and still holds the song's current
  state. Share links, `/u/<username>`, `loadSong` and the anonymous `?s=` route
  read it and none of them learned anything about versions. It mirrors whatever
  `songs.current_version_id` names.
- **The parent is the client's**, not the server's: `saveSong` /
  `saveNamedSong` take `parentVersionId`, defaulting to the song's tip. Open v2
  and the next save names v2, so it branches instead of burying it. That is the
  entire mechanism.
- **The top-bar `save` asks nothing once a song of your own is open**
  (`app/SaveButton.tsx`): it saves the next version by id (`saveSong`, off
  `openSong.versionId`) and says so on the button (`saved v5`). Its name +
  public popup is only for a session with no song yet, or a template.
  **`save new` sits beside it** while a song of yours is open: a name field
  (a freshly generated name, selected, never the open song's:
  `suggestNewSongName`, which draws `generateSongName(data, salt)` again
  until it differs) and `saveSong` with no id and no parent,
  always `titleGenerated`, so the name goes through `freeTitle` and keeping
  it gives `cold squelch 2` rather than landing on the song it came from
  (the songs menu's `new` does the same). The new song is what the studio
  holds afterwards, so the next save is its v2. Renaming and publishing are
  the songs menu's.
- **Which version is open is shared module state** (`app/songs/openSong.ts`),
  because two islands need the same answer — the songs menu opens versions and
  the top-bar save is what people press afterwards. Both are mounted separately
  by a server component, so there is no React parent to hang a context on.
- **A save identical to its parent returns the parent.** These blobs are whole
  sessions, base64 sample payloads included; pressing save twice must not put a
  duplicate copy in the tree.
- **`seq` is the version's name** (`v4`), unique per song, and stable when a
  sibling branch appears later. `max()+1` is not atomic, so the writer retries on
  the unique violation the way `publishSong` retries a slug.
- **No public read, deliberately** — every version read in lib/data/songs.js
  says `owner_id = ?`, where song reads also allow `is_public = 1`. Publishing
  a song publishes the state you chose to publish, not every draft behind it.
  `test/data.test.js` asserts it, because letting versions "match" songs is
  exactly the plausible-looking mistake.
- **Deleting a version is refused for the tip and for any version with children**
  — `parent_id` cascades, so pruning a version with a branch under it would take
  the branch too, and undo does not reach the server. Deleting the SONG still takes its
  whole history (`song_id` cascades).
- **A remix starts a fresh tree** rooted at the copied state. The source's history
  belongs to the source's owner and isn't readable anyway; `songs.forked_from`
  still records the ancestry between songs. `remix` in the version tree is the
  same thing from one version — a way to turn a branch into its own song, and it
  is deliberately spelled the same as the songs-menu and profile buttons because
  it is the same operation with a different starting point. `branch` stays the
  word for the in-tree move (saving from an older version); `remix` always means
  leaving the tree.
- **Uploaded samples are stored once per song, not once per version**
  (in R2, `songs/<songId>/samples/<sha-256>`). A session carries a sample as base64 on
  its track, and every save writes the session twice (`songs.data` and a new
  version), so thirty saves of a song with a 3MB sample was 90MB of it. The
  save actions lift each payload out (`extractSamples`,
  `app/songs/sampleStore.js`, pure and tested) and leave `@sample:<sha-256>`
  in its place; every read of stored song data puts it back (`withSamples`,
  `lib/data/blob.js`): `loadSong`, `loadVersion`, `getDefaultTemplate`,
  `remixSong` and the share route's GET. **A new reader of `songs.data` or
  `song_versions.data` has to call `unpackJson` and then `withSamples`**, or
  its sampler tracks load empty. The engine and the session format know
  nothing about it. Keyed by song, so samples go with their song and are
  readable exactly when it is; a remix gets copies.

## Song tags (`songs.tags`, `lib/songTags.js`, `app/TagInput.tsx`)

A song carries tags: a genre from the compose panel's list, or anything its
owner types. They are the song's, not a version's.

- **Stored as a JSON array on the row** (`songs.tags`, default `[]`), like
  `engines`, and read with the lists (`LIST_COLS`), never from `data`.
- **One spelling per tag** (`normalizeTag`, pure and tested): lowercase,
  single spaces, no `#` or comma, 32 characters; a list is distinct, in the
  order given, at most eight (`normalizeTags`). The data layer normalizes on
  every write, so nothing a client sends is stored as sent.
- **Who writes them** (lib/data/songs.js, owner only, held by
  `test/data.test.js`): a first save (`saveSong` / `saveNamedSong` take
  `tags`), `setSongTags` (replace: the songs menu) and `addSongTags` (merge,
  never removing: a kept compose turn). **A save that names no tags leaves
  them alone**: the quick save and the compose autosave send none, and
  `tags: []` is the only way a save clears them. A remix copies its source's.
- **The field is `TagInput`**: chips and an input whose suggestions are the
  184 genre names (a native `datalist`, so no popup inside a popup). Enter
  or a comma ends a tag, backspace in an empty field takes the last back,
  and what is typed when the field loses focus becomes a tag. In the save
  box (both the first save and `save new`), and under a songs-menu row
  behind its `#` button, where each change is written at once.
- **A composed song tags itself.** A turn's genre is the picker's own when
  the genre tab built the prompt (`meta.genre`), else what the model said:
  `name_song` takes an optional `genre`, resolved to the picker's name for
  it when it is a listed genre (`genreTag`, tools.mjs) and handed back as
  the job's `genre`. It rides on the review bar's proposal (`tags`) and
  lands on `keep`: added to the open song's tags when one of the account's
  own is open, else kept for the save box to offer (`addComposedTags` /
  `suggestSongTags`, suggestName.ts, cleared when another session arrives).
  A turn on a mix deck tags nothing.
- **The songs explorer searches, shows and filters by them**
  (`exploreFeed.ts` selects the column; `matches` adds them to the haystack;
  a card draws them dashed, before its instruments). A `tagged` chip row
  works as the instruments' does (`tagCounts`, explore.js): every picked tag
  must be on a song, a chip's count is what picking it too would leave, and
  the picks are in the URL (`?tag=dub+techno,acid`, `Query.tagged`). Tags
  are free text, so only the commonest `TAG_CHIPS` (30) are offered, a
  picked one always among them. The homepage feed and profile rows do not
  show tags.

## Templates — a song you start from (`songs.is_template`)

A template is an ordinary song with a flag on it. What the flag changes is one
thing: **the first save while a template is open makes a NEW song** instead of
another version of the template. So a starting point stays a starting point,
and the twelve songs written from it are twelve songs.

```
techno starter  (template, default)
      │  open it, write something, save
      ▼
cold squelch  v1 ──▶ v2 ──▶ v3     its own song, its own tree
```

- **Two booleans, no new table**. `is_template`, and
  `is_default_template` for the one a new session starts from. Templates are
  listed apart in the songs menu, but everything else you can do to a song you
  can still do to one — publish it, remix it, walk its version tree.
- **Where a save goes is the writer's rule, not the database's.** The schema
  does not stop a version being appended to a template; opening one, unmarking
  it and saving is a perfectly reasonable way to *edit* the template. What
  detaches the save is the studio saying it is holding one.
- **`openSong.isTemplate` is that saying**, and it is cleared by the save that
  used it, so only the FIRST save detaches and everything after it is an
  ordinary new version of the song just made. It lives in the shared store
  (`app/songs/openSong.ts`) for the reason `versionId` does — both save UIs have
  to agree — and because the studio can hold a template nobody opened, since
  `new` starts from the default one.
- **`saveNamedSong` upserts BY TITLE, so dropping the id is not enough**: a save
  under the template's own name would land on the template. On the template path
  that lookup is skipped entirely, the title always goes through `freeTitle`
  (two songs sharing a title would leave the *next* save upserting onto whichever
  sorted first), and both save UIs offer a generated name rather than the
  template's — "techno starter 2" is a poor name for a song and a confusing
  neighbour for the template in the list.
- **`forked_from` records where it came from**, the same column a remix uses, and
  the new song's first version is labelled `from template`. A song made from a
  template is never itself one.
- **At most one default per account, enforced by a partial unique index**
  (`songs_one_default_template`), because `setDefaultTemplate` clears then sets
  and a second tab racing it would otherwise leave an account with two defaults
  and no way to say which is meant. A CHECK keeps a default a template: the
  toggle is only drawn on templates, and a default that was not one would be
  invisible and still be what `new` loads.
- **The engine learns nothing.** `newSet()` still means the five starter tracks;
  `app/DefaultTemplate.tsx` applies a session over the top afterwards. So the
  legacy static server, a signed-out visitor and an account with no default all
  get the blank editor they always did. It answers to `seqbaby:newset` (the top
  bar's `new`) and to a fresh load of `/studio` — skipped when the URL
  carries `?s=` or `?open=`, which load asynchronously too and would otherwise
  race it. The fetch is caught, not just awaited: a failed lookup must not
  take the studio with it.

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
  bipolar)` (length in beats or `"2hz"`, shape `euclid(p,s,r,decay)` for the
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

## Compose chat — and whose key it runs on

The same tools the MCP server hands an external agent, offered in the studio as
a panel: say what you want, and the song open in front of you changes. The
song's state is never kept here — the studio's session is the truth and each
message resends it, so an edit made by hand between messages is what the next
one edits. The reply is not written back on its own: a turn that changed the
song lands in a review bar, to be auditioned into what is playing or kept (see
the audition section below).

```
panel ──▶ POST /api/compose ──▶ ComposeLimits.take ──▶ ComposeJob.start(input, apiKey?)
   │                              (one object per        (one object per job; the
   │                               usage bucket)          turn runs in its alarm)
   └── polls /api/compose/status?id=&t= ◀── ComposeJob.progress() ◀── runComposeTurn
```

- **A turn is a job, not a request.** Writing a whole song is dozens of model
  rounds over minutes, longer than a request may run. So the route starts a
  `ComposeJob` Durable Object (`workers/composeJob.ts`, one per job) and
  answers immediately, and the browser polls. The object runs the turn in its
  ALARM, which may run for fifteen minutes with nobody waiting on it; the
  session going in and the song coming out are in R2 (`compose/<id>/`), since
  a session can be bigger than a Durable Object value, and an hour after the
  turn a second alarm deletes all of it. An alarm that is retried after the
  turn began reports an interruption rather than spending the tokens twice.
  Locally it needs `npm run preview`: `next dev` has no Durable Objects.
- **A turn runs on the deploy's key and needs an account** (the spend is
  the site's). The bring-your-own-key path is gone: the panel has no key
  field, the route refuses a turn without a signed-in account (401) or with
  no `ANTHROPIC_API_KEY` on the deploy, and a key an earlier version left in
  localStorage (`seqbaby.anthropicKey.v1`) is cleared on the next visit.
  `compose` sends a signed-out visitor to the sign-up tab
  (`signupHref`, lib/safeNext.js, `next` the studio URL, which the
  confirmation email carries back). `ComposeJob.start` still takes an
  optional key and `lib/composeKey.js` its shape check; nothing passes one.
- **An unlock code lets a visitor compose without an account** (`lib/unlock.js`,
  the `COMPOSE_UNLOCK_CODE` secret). The link is `/studio?unlock=<code>` (or
  `/?unlock=`): next.config.mjs redirects it to `/api/unlock`, which checks
  the code, sets the `sq_unlock` cookie (httpOnly, a year) and lands on
  `/studio` with the code out of the address bar; a wrong code just lands.
  The cookie never holds the code: it is a random visitor id and an HMAC of
  it keyed by the code (`mintUnlock` / `readUnlock`), so each unlocked visitor
  has limits of their own (`bucketFor`'s `unlock/<id>`) and **rotating the
  secret cuts off every link and cookie at once**. The compose route accepts
  an account or a valid cookie; the studio page reads the same cookie to
  enable the panel. An unlock also gets a model menu of the deploy's model
  plus sonnet and opus (`allowedModels`, composeModels.js; an account on
  `COMPOSE_MODEL_PICKERS` still gets every model), and the route honours a
  pick only from that list. Signed out there is no song to save into, so a
  kept turn says to press save. `test/unlock.test.js`.
- **Free compose: a few turns with no account** (`lib/freeCompose.js`, on
  wherever a signing secret AND `TURNSTILE_SECRET_KEY` exist, since without
  the robot check a new visitor cookie is free for the asking;
  `COMPOSE_FREE_NO_CHECK=1` runs it without one for local dev;
  `COMPOSE_FREE_TURNS=0` turns it off). A
  signed-out visitor without an unlock gets `COMPOSE_FREE_TURNS` (5) turns per
  `COMPOSE_FREE_WINDOW_DAYS` (30), always on `FREE_MODEL` (Haiku), whatever
  the browser asks for. Three limits, each a `ComposeLimits` object, taken in
  order and given back if a later one refuses: the visitor (`free/<id>`, a
  signed cookie `sq_free` minted by the compose route, after Turnstile when
  `TURNSTILE_SECRET_KEY` is set: `lib/turnstile.js`, `app/turnstile.ts`), the
  address (`freeip/<hmac of the IP>`, an IPv6 address counted as its /64 by
  `ipNetwork`, `COMPOSE_FREE_IP_PER_DAY`), and the site
  (`free-site`, `COMPOSE_FREE_SITE_PER_DAY`), which bounds the worst case. A
  refusal answers `signup: true`; the panel's `FreeStrip` says how many are
  left and links to sign up. `test/freeCompose.test.js`.
- **The view token is how a browser proves a job is its own** to poll: a job
  holds somebody's song. An account still reaches its own jobs without one. The
  status route tries the token first and only then resolves a session: this
  is polled every couple of seconds for as long as a whole song takes. Only
  the route can reach a job object, so there is no worker token any more.
- **The limits ration the WORKER, not the bill.** `MAX_IN_FLIGHT` /
  `MAX_PER_HOUR` are per account (`users/<id>`), because a turn holds a
  15-minute alarm.
  A bucket is a `ComposeLimits` Durable Object, single-threaded, so ten
  requests sent together are taken one at a time and only as many as the
  limit get a slot (`takeSlot` / `releaseSlot`, lib/composeJobs.js).
- **The model is the deploy's, unless the account may pick**
  (`lib/composeModels.js`). A turn runs on `ANTHROPIC_MODEL`, else
  `DEFAULT_COMPOSE_MODEL`, because the site is billed. An account whose email
  is on `COMPOSE_MODEL_PICKERS` (a secret, comma or space separated, so no
  address is committed) gets a model menu in the compose panel, over both its
  tabs (`COMPOSE_MODELS`, `app/composeModelPref.ts`, remembered per browser as
  `seqbaby.composeModel.v1`),
  and the route honours the `model` it sends only after checking the same
  list (`canPickModel`, `pickedModel`); anything else runs on the deploy's.
  The job carries it in its input (`ComposeJobInput.model`).
  `test/composeModels.test.js`.
- **Other models, through OpenRouter** (`lib/openRouter.js`, the
  `OPENROUTER_API_KEY` secret). Compose reaches a model through one call
  shape, the Anthropic SDK's `client.messages.stream(params).finalMessage()`
  (the turn, the planner). `openRouterClient` is a client of that
  shape that posts to OpenRouter's chat completions endpoint (streamed) and
  hands the reply back as an Anthropic message: system and messages
  translated (`toChatRequest`: a `tool_use` block is a `tool_calls` entry, a
  `tool_result` a `tool` message, the effort is `reasoning.effort`, the cache
  breakpoints are dropped), the stream folded back (`takeLine`, `fromChat`:
  `length` is `max_tokens`, so the cut-off handling works; a reply's
  `reasoning_details` are kept as an `openrouter_reasoning` block and sent
  back with the next request, since some models refuse a tool result without
  them). **Which side a request goes to is its model id's**: one with a
  vendor in front of a slash (`openai/gpt-5`) is OpenRouter's
  (`isOpenRouterModel`), and `routedClient` picks per request, so
  `ANTHROPIC_MODEL`, `COMPOSE_PLANNER` and
  `compose:eval --model / --planner` can each name either kind. A planner
  whose side has no key is done without (`reach`, composeTurn.mjs: no plan). `COMPOSE_OPENROUTER_MODELS` (ids,
  comma or space separated) adds models to the menu of the pickers and
  admins only (`allowedModels`'s `openRouter`); a pick from it does the WHOLE
  turn itself, with no plan (the route sends `planner: off`), since it was
  picked to see what it does. Cost: OpenRouter reports each request's price
  (`usage.cost`), summed as `usage.usd` and used by `turnCost` for a model
  with no entry in `PRICES`. Its errors start `OpenRouter`
  (`isOpenRouterError`), and one for want of credit does not set the site's
  out-of-budget flag. Either key is enough to run compose. **Not run against
  the live API**: `test/openRouter.test.js` holds the translation and a whole
  turn against a scripted endpoint.
- **One model choice.** The menu's pick is the only one: it plans a whole
  song and does an edit or a question itself, and `PLAN_BUILDER` (haiku)
  builds from the plan. Admins used to get a `plan` / `build` / `review`
  row under the compose head (`stepModels`); it is gone, and the job stores
  no `builder`. `runComposeTurn` still takes `builder`, for the tests and
  `compose:eval`.
- **The site's key running dry switches compose off.** A turn on the deploy's
  key that fails for want of credit (or the console's spend limit) sets a flag
  in D1's `site_flags` (`markSiteOutOfBudget`, lib/composeJobs.js); the studio
  reads it when drawing the bar, and the route refuses site-key turns while it
  holds. The compose button is disabled while it holds, titled `SITE_OUT_OF_BUDGET`
  (lib/composeKey.js), which is also the error that turn reports. The flag
  expires after 30 minutes (`COMPOSE_BUDGET_RETRY_MS`), because topping up
  happens on Anthropic's console where nothing here can see it; the next turn
  after that either succeeds and clears it or sets it again.
- **A turn names a song that has none** (`name_song`). The panel sends
  `unnamed` when no song of the account's is open (or a template is, whose
  first save makes a song), the turn's message asks for a name, and the name
  comes back as the job's `title`. A planned turn takes the plan's `title`
  and genre instead, and the builder is not asked. The planner is told to
  name the song specifically, never by its genre; a title made only of the
  genre's words and generic ones (song, track, beat, untitled...) is dropped
  (`specificTitle`, planner.mjs) and the builder names it. It rides on the review bar's proposal and
  is handed to `setComposedTitle` (app/songs/suggestName.ts) on `keep` (at
  once when the turn changed nothing else), and `suggestSongName` offers it
  in both save boxes before the generated name. A session arriving (opened,
  shared, `new`) clears it, so it never names another song.
- **The conversation follows the song** (`song_chats`). **A transcript is its author's alone.** `song_chats` is owner-only
  both ways with no public read (held by `test/data.test.js`), `loadSongChat`
  filters on `owner_id` as well, and the panel is keyed by the signed-in
  account in `AccountBar` (`key={userId}`): sign out is a soft navigation back
  to `/studio`, which used to leave the last person's conversation on screen
  and send it as history on the next person's turn.

### What a turn gets besides the model: checks, polish, a listen, a record

The model writes blind and from a description, so the things around it are
code. In the order a turn meets them (`runComposeTurn`, when the model stops
calling tools):

```
model stops ─▶ unfinished? ─▶ polish ─▶ production check ─▶ listen ─▶ rebalance ─▶ (fix-up) ─▶ listen ─▶ polish ─▶ done
               (nudge, ≤3)    (code)    (once, advisory)    (the job's  (code)        (only what    (to check)          └▶ compose_turns
                                                            browser)                  code cannot fix)
```

- **Levels are code's, from a measured table** (`mcp/loudness.mjs`,
  `mcp/loudnessData.mjs`). A fader position means nothing by itself (at 0.8 a
  909 kick reads -6dB and a closed hat -31), and the listen found a level
  problem in nearly every turn. `scripts/make-loudness.mjs` plays every
  engine, preset and bundled sample in the real studio (Playwright, a running
  studio, `--url`, `--only`) with one phrase at the default fader and writes
  `LOUDNESS` (`[loud, peak]` per sound, `loud` the 90th percentile of
  per-window RMS). `tableVol(t)` is the fader that puts a track at its role's
  level (`ROLE_TARGET`, kick -13 down to texture -30, reasoned), corrected for
  chords, with a `vol` the model set read as a half-size trim (-5..+2dB)
  around it, since the model was guessing at an absolute. `presetOf(t)`
  (songBuilder.js) names the preset a track is still mostly on. A sound the
  table lacks falls back to `ROLE_LEVEL`. **Rerun make-loudness after adding
  an engine or preset, or changing one's level**; the test holds every engine
  key to the table. Not yet measured (their files were unreachable where the
  table was made): the Tone.js CDN kits and the granular textures; a sampler
  kit borrows the same piece of the measured kits.
- **The polish also wires what a mix needs and the model forgets**
  (`polishSong`, on what the turn added or wrote): a sidechain from the kick
  on a bass that plays on its hits and has no compressor of its own
  (`kickClashes`, `DUCK`), and one `room` reverb bus with sends by role
  (`ROOM_SEND`) when the turn added two or more tracks and nothing in the
  song has reverb or delay (not for a mechanical request, or one that says
  dry). Each once per song per turn (`DONE`).
- **The listen is off** unless the deploy sets `COMPOSE_LISTEN=on`
  (workers/composeJob.ts): songs came back well mixed from the loudness
  table and the polish alone, and each listen cost most of a minute plus,
  often, a revision round. With it off no `listen` is handed to the turn,
  the system prompt says nothing about a playback, and the record's
  `hear_why` is `off`. What follows is how it works when it is on.
- **The listen runs in the job's own browser, twice.** `ComposeJob.listen`
  tries `listenServer` first: Cloudflare Browser Run (`BROWSER` binding,
  `@cloudflare/puppeteer`) opens `<origin>/studio?embed` (the origin the
  compose route was called on, never localhost), clicks once for the
  AudioContext and calls `window.seqbaby.measure`. One browser a turn, kept
  for the second listen, closed when the turn ends. The visitor's panel is
  the fallback when it cannot (`canHear`). The report says who (`by`).
  **The server listen has not been run on a deploy**: the same sequence was
  checked in a local headless Chromium only.
- **A listen is acted on in code first** (`balanceFromReport`): each part the
  turn levelled is moved toward its role's place by what its meter read (the
  median deviation is the reference, 3dB deadband, 12dB at most), and a
  master past the limiter brings them all down together. The model is told
  only what a fader cannot fix. The song is played once more
  (`MAX_LISTENS` 2) only when code moved a fader on the first listen
  (`faderMoved`); a revision the model made from the notes alone is not
  played back again, since each listen is most of a minute.
- **The meters read the spectrum** (`measure.js`: `loudDb` and six `bands`
  per track and for the master, cut at `BAND_EDGES` 60 / 200 / 500 / 2k / 6k,
  each the share of power in dB). `hearingNotes` adds: boxy (over half the
  power in 200-500Hz), harsh, dull in every full section, a thin bottom under
  a kick or bass, and a bass or sub with nothing above 200Hz.
- **Every turn runs at medium effort**, whatever the model (`effortFor`).
  A whole song (`wantsSong`: the genre picker's prompt, or a song asked for
  whole or by sections) ran at high for a while, which doubled a Haiku
  build's output tokens and took it from ~3.5 to as long as 9 minutes.
  `ANTHROPIC_EFFORT` sets the ordinary level, `COMPOSE_SONG_EFFORT` a whole
  song's (`high` puts that back).
- **A settings call is taken key by key when it is refused** (`lenient`,
  mcp/tools.mjs: `set_params`, `set_filter`, `set_eq`, `set_comp`,
  `set_fx`): a number past its range goes to the nearest end, a key that
  cannot be set is skipped, and the result says which (`adjusted`,
  `skipped`). Only a call where nothing could be set is an error. An unknown
  tool name is answered with the near ones.
- Tests: `test/composeEars.test.js`.

- **A reply cut off at the length limit is not the turn finishing.** A reply
  has a ceiling (`MAX_REPLY_TOKENS`, 32000, `COMPOSE_MAX_REPLY_TOKENS`), and
  one that reaches it stops mid-block with `stop_reason: "max_tokens"`. At
  8192, Haiku asked for a whole song called `new_song` and then spent the
  next reply before its first tool call; the loop read no tool calls as done
  and handed back a song with no tracks. Now the cut block is dropped (a tool
  call cut in half is answered with an error, not run), the model is told
  and goes again (`MAX_CUTOFFS` 3, `stats.cutoffs`). `unfinished` also sends
  back a make-request whose song has no tracks (`leftEmpty`), and a turn that
  still ends that way hands back the song it was given, unchanged, and says
  so. `test/composeTurn.test.js` runs the loop on a scripted client
  (`runComposeTurn`'s `client`).
- **The production check is `productionNotes`** (songBuilder.js, also
  `validate().production` for an MCP agent). Besides the per-track habits
  (flat velocity, one-step notes, no rests, a bare oscillator, a toy register)
  it reads the song as a mix and an arrangement: a bass on the kick's steps
  with no sidechain from it (`mixNotes`), subby with no drive, notes the
  session scale will snap, chained sections that are identical or all have the
  same parts playing, and no fill at any section's end (`arrangementNotes`).
  Two more read the song for sameness inside a section: nothing moving (no
  lane and no LFO on any track of four or more) and every pattern one bar
  with no step that plays only some passes (a `cond` or a `prob` under 1),
  which stands in for the fill note and counts as a fill once there is one.
  Advice, sent back once. `trackRole(t)` (kick, snare, hat, cymbal, perc,
  bass, sub, pad, keys, lead, vox, texture, part) is the one reading of what a
  track is, from its engine and name, shared with the two below.
- **The polish pass** (`mcp/polish.mjs`, `polishSong(song, before, {feel,
  groove})`) fills in what the turn left unset on what the turn wrote, and
  nothing else: a level on a track it ADDED (from the loudness table, above;
  `ROLE_LEVEL` only for a sound the table lacks), and the song's groove
  (below). A request that reads as
  mechanical (`wantsMechanical`: chiptune, 8-bit, robotic...) gets levels
  only, unless the turn called `set_groove` itself. Each rule switches itself
  off once applied, so the second pass at the end of the turn only touches
  what was written after the listen. The system prompt tells the model it
  happens.
- **Groove is one map every part shares** (`mcp/groove.mjs`). Songs sounded
  patched together because each track was humanised on its own (a hash per
  track), so no two leaned the same way. A feel (`GROOVES`: straight, pocket,
  laidback, pushed, shuffle, swung) is a table by place in the beat (the
  beat, e, and, a): how late it lands in 24ths of a sixteenth for the
  timekeepers (`keep`), the backbeat (`back`), the bass (`low`) and
  everything above (`top`), how far its velocity falls (`acc`), and the
  song swing it wants. `grooveOffset` / `grooveFall` are functions of the
  POSITION and the role, never the track, and the small unevenness on top is
  a hash of the position too, so every track is soft on the same sixteenth.
  The kick is the clock and never moves; live generators are left alone; a
  track at another speed is read at its sixteenth (offsets in its own
  steps). Fill-only: timing on a pattern with nothing off the grid, accents
  on one written at a single velocity (not a two-hit backbeat; ghost notes
  and the 0.6 accent line kept). `set_groove(feel, amount)` (tools.mjs)
  records the choice on the ctx; in a compose turn (`ctx.deferGroove`) the
  polish puts it on what the turn wrote, and on the stdio server, which has
  no polish, `grooveSong` puts it on the whole song at once. A swung feel
  sets the song's swing only when it has none. With no choice the polish
  uses `DEFAULT_GROOVE` (pocket, 0.6). A planned song names its groove in
  the plan; the guide's "one groove for the whole song" says the same for
  an ordinary ask. `productionNotes` adds one note: three pitched
  parts that each play on three quarters of a pattern's steps are loops
  stacked up. Reasoned feels, not measurements of any machine. Tests in
  `test/composePolish.test.js`.
- **A silverbox that would hurt is taken down** (`silverboxWhistle`,
  songBuilder.js; `tameSilverbox`, polish.mjs). The acid box has no key
  tracking, so its resonance whistles at the filter's corner whatever the
  note, and the envelope sweeps that corner up 4.2 octaves x env mod
  (`silverboxPeakHz`, silverbox.js's own formula): timb high with harm and
  morph both up is a squeal at 5-12kHz. `productionNotes` says so (resonance
  over `SILVERBOX_MAX_RESO` 0.82, or `SILVERBOX_SAFE_RESO` 0.7 and up over a
  sweep past `SILVERBOX_SAFE_HZ` 4kHz, a lane's top counted; and a line above
  C5), and the polish pass, on a silverbox the turn added or wrote, caps the
  resonance, pulls the env mod (then the cutoff) back until the sweep tops
  out at 4kHz, lanes included, and brings the patterns it wrote down by
  octaves until the top note is C5 or under. It is the one thing the polish
  takes down instead of filling in; an in-range line is left as written
  (tested). The guide and the turn's prompt give the same ranges.
- **The planner** (`mcp/planner.mjs`). A whole-song turn (`wantsSong`) is
  planned on one model before the loop starts, then built on `PLAN_BUILDER`
  (haiku). A plan that fails leaves the
  song to the turn's own model. **Who gets what** (`lib/composeModels.js`,
  `lib/plans.js`): without a menu (free accounts, free visitors) sonnet plans
  (`FREE_PLANNER`),
  the deploy's `COMPOSE_PLANNER` able to override it (`off`, or a model id;
  `plannerSetting`). `COMPOSE_PLANNER=off` is the site's switch: nobody's
  song is planned, menu or not.
  A turn's `ms` starts before the plan, and `stats.planMs` is the plan's
  share (in the kept run, not a column): measured once on fable at high
  effort, the plan took 290s of a 539s song. With a menu (pro: haiku, sonnet, opus, fable; the
  pickers; an unlock) there is ONE choice, the select at the right of the
  compose head: the pick plans a whole song, and does an edit or a
  question itself. Opus to start (`menuDefault`, studio/page.tsx); haiku
  picked plans nothing. One request,
  no tools: the compose guide, the engine catalog and the request in, a JSON
  plan out (title, tempo, scale, groove, hook, harmony, each track's engine,
  preset and sound in knob terms, each section's pattern, bars and every
  part). `checkPlan` holds it to the engine's tables (engines, presets,
  slots, part names) and a plan with errors goes back once; one that still
  fails, or a failed request, leaves the turn unplanned. **A part is not
  prose**: it is `{steps, notes, detail}`, a step string and a note list read
  by the builder's own `parseSteps` / `toMidi` (a string that does not fit
  the section's length, or a note that is not one, is an error), or `"same
  as <earlier section>"`. The builder is shown each part as the tool call to
  make (`set_steps track 1 pattern 2 steps "..." notes [...]`, or
  `copy_pattern`), so it pastes rather than translates. The plan is sent
  inside the request (`plannedMessage`), `planGaps` sends the builder back
  (twice at most, `planChecks`) for planned tracks or sections it left out,
  and for written parts whose steps or notes are not the plan's. **Code writes
  what the plan spells out** (`scaffoldPlan`): the tempo, the scale, each
  track with its engine and preset, every part's steps and notes ("same as"
  written out), each section's length and the chain, before the builder's
  first request. The builder is then asked only for the sounds and each
  part's `detail` (`scaffoldedMessage`), and a `new_song` from it is refused.
  Before, it typed all of that in: one measured build was 238 tool calls, 15
  failed, sent back twice. Only for a song that starts with no notes or a
  request that replaces it (`REPLACES`: the genre tab's "from scratch"); a
  plan that builds on the open song is typed in by the model as before
  (`plannedMessage`). A track code cannot make (a sampler or granular track:
  the plan names no sample) is left for the model, listed with its parts as
  tool calls. The plan's groove is set on the ctx. `stats.scaffolded`;
  `COMPOSE_PLAN_SCAFFOLD=off` or `runComposeTurn`'s `scaffold: false` puts
  the old build back. **Not measured on a real turn yet.** A turn
  already on the planner's model gets no plan. **Made fresh every turn, never
  cached**: a plan is the song, not the genre. Its tokens are
  `usage.planner`, priced at its own model (`turnSpend`'s `plannerUsd`);
  `composeReport(db, {by: "planner"})` compares composer / planner pairs and
  `compose:eval --planner on` runs a set with it. `COMPOSE_PLANNER_EFFORT`
  (medium; it was high, and one plan took 290s). `test/composePlanner.test.js`.
- **Variety is decided in code** (`mcp/variety.mjs`, `test/composeVariety.test.js`).
  Each turn starts from nothing, so the same ask gave nearly the same song
  (measured on 51 techno songs: the lancet on 94%, the halo 86%, the siege
  84%, the drone 69%). A whole song started fresh (`wantsSong` and
  `startsFresh`) is sent up to three things after its request, in the planner's
  brief or in the turn's own message when unplanned: MEMORY, the last five
  songs (title, genre, tempo and key; never their engines), to write a
  different title, root, riff, kick pattern and form from; one SPARK, an idea
  about the hook, the rhythm or the form (`SPARKS`), to take or leave; and one
  REFERENCE from the genre's list (`mcp/references.mjs`: all 184 genres, five
  or more artists, labels or scenes each, with what to take from them), drawn
  at random, not one the remembered songs had while there is another. An
  approach, never a tune, and the name stays out of what is written. Three
  draws in four weight the house's favourites (`HOUSE_MOST` 3, `HOUSE_MORE`
  2), except in the broad genres (`BROAD`: plain techno, house, jazz ...),
  which should come back as themselves. **None of it may argue with the genre's instruments or harmony.** The
  first version named the engines used most as habits to leave out, asked for
  other modes and for drums out of character, and added a house style: the
  next three techno songs had 0, 1 and 2 of the guide's techno engines where
  the ones before had 6 to 9, and were plainly worse. Vary what is written,
  not the kit.  is made, never which genre. The request wins over all of it. The memory is `built` in the bucket's `ComposeLimits` object
  (every song a turn built, kept or not, so building again differs; free and
  unlocked visitors have one too), then the account's saved songs
  (`recentSongFacts`, owner only, no presets). The run record keeps what a
  turn was sent (`review.variety`). `compose:eval --vary` does the same.
- **`basedOn`** (`ENGINE_CHARACTER`, engineData.js) names the instrument an
  engine is modelled on and where ours differs, for the planner's catalog,
  `list_engines` and `describe_engine`. Only engines with a real source have
  one. The hardware's names stay out of titles, track names and replies.
- **There is no review step.** A second model call used to read the
  finished song against the request and send notes back (`mcp/critic.mjs`,
  the admin row's `review`); it was taken out. The `critic`, `critic_notes`,
  `critic_model` and `critic_usd` columns of `compose_turns` stay for the
  turns that had one and are null on new rows.
- **The panel's listen** (the fallback, `ComposeJob.listenPanel`). The panel
  sends `canHear` (`app/composeHear.ts`: not on a phone, not on Save-Data).
  When the job's own browser could not listen, the job puts the song at
  `compose/<id>/hear.json`, sets `progress.hear = seq` and WAITS in its alarm
  (75s at most) on a promise that `heard(seq, report)` resolves; a Durable
  Object takes other calls while one awaits. The panel's poll sees `hear`,
  fetches the song once (`status?hear=<seq>`), plays it in the hidden engine
  with the output disconnected (`measureInFrame` in enginePlayer.ts,
  `measureSet` in public/js/measure.js: each chained section looping on its
  own, 2-5s each, six at most) and posts the meters to `/api/compose/heard`.
  The report is untrusted input: `sanitizeReport` keeps numbers only, clamped,
  with indices checked against the song, and `hearingNotes` turns it into
  sentences (a part with notes that made no sound, one 12dB over the middle of
  the mix or 22 under it, a master well into the limiter). Anything found is
  one more user message with the readings; nothing found, or nobody able to
  listen, and the turn ends. The frame is removed afterwards (a second engine
  is not left in memory), and the studio's lookahead is stretched while the
  frame builds the song if the studio is playing. Safari may refuse to start
  the frame's audio without a gesture; that is a null report, not an error.
- **The record** (`compose_turns`, `lib/data/composeTurns.js`). The job writes
  a row when a turn ends: model, the genre picker's id and seed when it built
  the prompt (`meta`, cut down by `turnMeta`), time, rounds, tool calls and
  errors, nudges, production notes at first stop and at the end, whether it
  was heard and how many things that found, what the polish did. Two more say why (0010): `hear_why`
  is how the listen went, a short code (`ok`; `phone` / `savedata` /
  `noaudio` from the browser's `hearOff()`, sent with the turn; `unreached`
  when the turn never asked; `timeout` when nothing came back in the job's
  75s; `fetch` / `engine` / `locked` / `empty` / `error` posted by
  `hearForJob` with its null report, `:hidden` after it when the tab was in
  the background; `bad` for a report that did not fit the song), and
  `tool_fails` is a JSON object of tool name to failed calls (`cutoff`,
  `unknown`), names and counts only. 0011 adds `effort`, `critic_model`,
  `critic_usd` (the critic's share of `cost_usd`, which like the token
  columns now includes it), `listens`, `hear_left` (what the second listen
  still found), `balanced` (parts code moved) and `hear_by` (`server` or
  `panel`); `hear_why` may carry two codes when both listeners came to
  nothing (`server:error+timeout`). `composeDiagnostics(db)` groups both by
  model. The panel
  answers it through `/api/compose/outcome` when the review bar is
  (`reportOutcome`: kept, discarded, superseded by the next ask, dropped when
  another song arrived; a decision replaces the absence of one, then stands).
  Only the turn's starter may: the row's account, or the job's view token (its
  hash is on the row). **Never the words of a turn**, for `song_chats`'s
  reason: those are in the run record below, admin-only and for 30 days. Nothing serves it to a browser; `composeReport(db, {by})` is the
  query, and so is `wrangler d1 execute seqbaby --remote --command "select
  model, count(*), avg(outcome = 'kept') from compose_turns group by 1"`.
- **The run kept whole for review** (`lib/data/composeRuns.js`). Beside
  the record's numbers, the job writes each turn to R2 at
  `compose-runs/<YYYY-MM-DD>/<turn id>.json` (`keepRun`, composeJob.ts): the
  request and the history sent, the plan, the production notes at first stop
  and at the end, what the polish did, every tool call
  with its input (`review.trace`, each input cut at 2KB, 600 calls at most),
  the activity events, the reply, the stats and usage, and the song before
  and after; a failed turn keeps its error. Kept `RETENTION_DAYS` (30): each
  write prunes the days past it. Read only by admins, through
  `GET /api/admin/compose-runs` (the list, newest first, `?days=&limit=`) and
  `GET /api/admin/compose-runs/<id>` (`?song=0` without the two songs); 404
  for anyone else. This is the one place a turn's words are kept outside
  `song_chats`, and there is no opt-in: it is a personal project for now.
  `COMPOSE_RECORD=off` stops it. `test/composeRuns.test.js`.
- **`npm run compose:eval`** (`scripts/compose-eval.mjs`) runs a fixed set of
  turns (fifteen genres with pinned seeds, four asks) through the same loop
  from an empty song and prints what the code can score: seconds, rounds,
  production notes before and after, and with `--audition` which tracks are
  silent. Real tokens; run it before and after a change to the guide, a plan
  or the model.

### The drawer: what was asked, and what came back (`app/ComposeChat.tsx`)

The drawer is laid out around the turn's RESULT, not around a chat log:

- **A reply is a result block**, the width of the drawer: the model's words
  at reading size, then **what changed** (`app/songs/sessionDiff.js`, pure,
  `test/sessionDiff.test.js`: the session sent against the one that came
  back, tracks matched by engine + name as the merge matches them, `+` added,
  `−` removed, `~` changed with which patterns were written / edited /
  cleared and whether the sound, filter, eq, fx, modulation, lanes or routing
  moved, plus the tempo, scale, mode and pattern count), then the turn's
  warnings as a block of their own, then a foot: model, how long, and `N
  steps` opening the work log. The diff is stored on the message
  (`changes`), so a transcript read back a week later still says what each
  turn did. Key order is ignored (`canon`): the builder and the engine write
  the same object in different orders.
- **The work log is every tool call** (`log: {t, ok}[]`, from the job's
  events), runs of the same call folded (`set params ×6`), a failed call
  (one the model then retried) marked. `activity: string[]` is what a
  transcript saved before it carries, and still reads.
- **A turn in flight is the same block**, with a clock, a step count and the
  last seven calls, and a line saying it carries on with the drawer shut and
  that hand edits made meanwhile are not in what comes back.
- **A finished turn is scrolled to its top**, not its last line.
- **Nothing in the log shrinks** (`.chatLog > * { flex-shrink: 0 }`): the log
  is a flex column that scrolls, and the ask bubble scrolls too (a genre's
  brief is capped at 9.5em), so it had no minimum height and a full log
  squeezed it to a sliver.
- **The review card** (pinned under the log) is headed by its state
  (`changes ready` / `auditioning`), the name
  the turn gave the song and the diff's headline (`diffHeadline`), over the
  buttons. `keep` reads `keep + save` when it will save a version.
- **The box** is five lines to start and grows to a third of the window;
  under it `for: this song | deck B` (desktop, while the mix API is there)
  and `send`. An empty conversation offers starters (`STARTERS`) that fill
  the box rather than send.
- None of this changes what a turn is SENT: the history is still the plain
  text of each side.

### Groove — a whole song from a genre (`app/GroovePicker.tsx` + `app/songs/genres.js`)

Groove is a TAB of the compose drawer (`ask | genre` in its head; the tab
says `genre` because `groove` is already the name of the track-list view), not a
button of its own. The tab holds the picker: a search box with autocomplete
over 184 genres (by name, alias, then family: `searchGenres`), family filter
chips (`GENRE_FAMILIES`), the picked genre's name and usual tempo, an
optional "anything else" box, `surprise me` and `build`.

- **A genre is a name, nothing more**: `{id, name, family, bpm, tags}`.
  Nothing sent to the model describes one. The list shows a short line under
  each name (`GENRE_BLURBS` / `genreBlurb`, genres.js), for the eye only: the
  request never carries it and the search does not read it; the test holds
  one to every genre. `genreAsk` sends "build a complete <genre>
  song from scratch", that the tempo, key, form, instruments and parts are
  the model's to decide, and the note as `Also: ...`. The planner
  (mcp/planner.mjs) then decides the song from its own knowledge of the
  genre. The log shows `build a <genre> song` (`shown`) in place of the
  request. (There used to be a brief per genre, a plan per genre and dice
  that rolled each build; all gone, with the MCP's `list_genres` and
  `genre_brief`.)
- **Building does not call the route itself**: `GroovePicker` hands the
  request to ComposeChat (`onBuild`), which switches back to the `ask` tab
  and sends it as an ordinary turn, so the model, the limits, the transcript
  and the review bar are compose's. The picker is mounted only while its tab
  is up and keeps its state in localStorage (`seqbaby.groove.v1`: the
  search, the family, the pick, the note, and a `recent` row of the last
  eight builds, genre and note, one tap putting both back). The review bar
  shows under either tab. The picker's foot (the pick, the note, `surprise
  me` and `build <genre>`) is pinned and the LIST scrolls (`.grooveBody` /
  `.grooveFoot`).
- `test/genres.test.js` holds the table (ids unique, families known, tempos
  sane), the search, and the request.

## A session onto a RUNNING engine (`liveSet.js`) — and the audition

`applySet` is how a song arrives: it stops the transport, tears down every
track and voice, and builds the whole session again. That is right for opening
a song and wrong for every case where the session you are holding is *nearly*
the one that is playing — an undo, and the compose panel asking for a bassline
while you are listening to the drums. Writing a turn straight in with
`applySet` is what used to silence the track you were playing.

```
mergeSet(s)   validate  ->  globals  ->  tracks gone  ->  tracks made / kept
              (first,       (each        (removeTrack)    (loadTrackFromData,
               nothing       guarded                       or updated in place)
               torn down     on having
               on a throw)   moved)      ->  the sends and sidechains  ->  order
```

- **Three pieces, and two of them were already written.**
  `applyGlobalsInPlace` and `applyTrackInPlace` are history.js's in-place
  restore, moved here: an undo and an audition want the identical thing, and a
  second copy is how the two would come to disagree about what putting a track
  back means. history.js still owns *when* a session is written; this owns
  *how*. `mergeSet` is the new part — the tracks that appeared, the ones that
  went, and the ones whose engine changed under them.
- **Undo goes through it too.** Stepping back across an added track used to
  fall back to `applySet` and stop the transport; it doesn't now. The old split
  was never about undo, it was about not having a merge (see the undo section).
- **A track that needs its voice rebuilt is removed and re-made**, through
  `loadTrackFromData` — session.js's own per-track reader, the one `applySet`
  uses, exported for this. Rebuilding a voice in place would be a third loader.
  `MERGE_REBUILD_KEYS` is `TRACK_REBUILD_KEYS` minus `outIndex` /
  `compSourceIndex`: history falls back to `applySet` for a re-routed send
  because the track it now points at may itself be being rebuilt, but a merge
  resolves every send in a pass of its own, and `routeTrackOutput` re-points a
  live output under a fade. Re-pointing is not rebuilding.
- **Which live track an incoming track IS, is `alignTracks`.** Identity is
  `engineKey` plus `name` — what the compose tools address a track by and what
  a person reads down the left of the studio — matched in three passes: same
  slot, then anywhere, then whatever is left in order. The first pass is the
  case that matters: a session that went to the model and came back with a
  track appended matches straight down the line, so **nothing that was already
  playing is touched at all** (measured: the other six tracks keep the same
  `voice` and `fxRack` objects). The third is what makes a rename or an engine
  change an edit to a track rather than one track going and another arriving.
- **Three passes over the tracks, and the order is forced.** Nothing can be
  updated in place until every track exists, because a sidechain source is an
  INDEX into the incoming session and may name a track made a moment ago; the
  sends are resolved after that for the same reason; and only once every
  cross-track reference is an id may the list be reordered (`setTrackOrder`,
  then `placeBusesLast`). Exactly `applySet`'s rule.
- **The transport is not in the format, and neither is the view.** `applySet`
  stops the transport as a consequence of tearing down, never as a decision, so
  a merge simply doesn't. `activePattern` is left alone too, the call history.js
  already makes: moving the playhead to another pattern mid-bar is not a change
  to the song.
- **A pattern slot past the end of an incoming track's list is empty**
  (`applyTrackInPlace`), as `applySet` would leave it: a sparse song writes
  only the slots it uses, and a slot the live track had filled used to keep
  its notes through the merge.
- **A blob's own fields win over its `baseSound`**, and both loaders now say so
  — `recallLoadedPatternSound` (patternSound.js) is the one call they share.
  Only a LOCKED pattern's sound is recalled on a load; an unlocked one shares
  the track's, and the track-level fields the blob just wrote ARE that sound.
  `applySet` used to re-apply `baseSound` over them, which for every session
  this app writes is a no-op (`serializeSet` flushes, so the two agree) and for
  a blob assembled another way silently undid it. The song builder writes
  `t.params` and has never heard of `baseSound`, so that was every sound edit
  the compose panel made: measured, asking it to open the filter moved
  `t.filter.cutoff` to 700 and the load put it back to 1.
- A track that appears joins on the step everyone else is on — `createTrack`
  has set `trackTick` from `state.tick` since long before this, for exactly
  this case. Measured: merging a track into a playing session leaves `playing`
  true and the tick monotonic throughout, and the new track's meter comes up at
  the level its steps deserve.
- Exposed as `window.seqbaby.mergeSet` (appApi.js), beside `applySet`.

### The compose panel's audition (`app/ComposeChat.tsx`)

A turn that changed the song no longer lands in the studio. It lands in a
**review bar** between the log and the input, with three buttons:

```
audition   merge it into what is playing, keeping the session it replaced
stop       write that session back — the changes are still on offer
keep       they are the song now — and a version of it is saved
discard    throw them away (putting back the pre-audition session first)
```

- **Both directions are one call.** Auditioning merges the turn's session;
  stopping merges the one captured on the way in. `before` on the proposal is
  that session, and `null` means the changes are not in the engine at all yet.
- **Keeping mid-audition writes nothing.** The engine is already playing them,
  hand edits since included — which is the right answer to "keep what I am
  hearing". Stopping takes those hand edits back with it; undo reaches them,
  which is why it is a button and not a confirm dialog.
- **Nothing had to be told about undo.** history.js watches the events an
  interaction ends in, so the click on `audition` banks the merge as one
  labelled step (the label comes off the button's own text) — and `keep`
  mid-audition changes nothing, so it leaves no second entry. Undoing across it
  does fall back to `applySet` and stops the transport, which is what the
  `stop` button is for.
- **Keeping autosaves a version**, because nobody presses the top bar's `save`
  in the middle of a conversation — a kept turn used to live only in the tab it
  was asked for in, one reload from being a transcript about a song that never
  got the changes it describes. The rule is the top bar's exactly (`saveSong`,
  the open song, branching off `openSong.versionId`), so a conversation started
  from an older version still branches rather than burying it, and the store is
  moved on to the version just written so the next save — from here or the top
  bar — hangs off it. What is saved is the ENGINE's session, not the turn's:
  mid-audition that is the changes plus anything moved by hand since, which is
  the same thing `keep` means. The version is labelled `compose` (`label` on
  `saveSong`), so the tree says which saves nobody pressed. Deliberately NOT
  with what was asked for: that copied the transcript into `song_versions`,
  a second table its privacy then depended on.
  **Nothing is saved when there is no song to save into** — signed out, a
  session nobody has named, or a template, whose first save MAKES a song and is
  therefore a decision with a name attached. Inventing one here would put a row
  in somebody's list under a name they never saw, so the line where the review
  bar was says `press save to keep it for good` instead. It says what happened
  either way: a `keep` that kept nothing anywhere is the thing worth knowing.
- **A new song written over the open one asks where it is saved.** A
  proposal is `newSong` when the genre tab built it, or when nothing the
  session had written survives in what came back (`replacesAll`, by engine +
  name). With a song of the account's open, the review card then has two
  keeps: `keep + save new song` (`autosaveKept({title, tags})`: `saveSong`
  with no id, `titleGenerated`, the turn's name or `suggestNewSongName`, the
  open-song slot moved onto it, the transcript adopted by it) and `keep +
  save as its next version` (the ordinary autosave). An ordinary edit keeps
  its one `keep + save`.
- **A genre build asks about unsaved changes first** (`buildGroove`,
  `pendingBuild`): with a song of the account's open and
  `hasUnsavedChanges()`, a card in the drawer (not an engine dialog, which
  would sit under the drawer) offers `save, then build` (the open song's
  next version), `build without saving` or `cancel`. Only the genre tab:
  a typed ask is not known to be a new song until it comes back.
- **Sending the next message settles the last proposal.** The session being
  serialized is what the model is being asked about, so whatever is in the
  engine — an audition included — is what that turn builds on, and there is
  nothing left to put back to.
- **A closed drawer hides the bar but not the audition**, so the `compose`
  button carries a dot and says which state it is in. An extra track playing
  with nothing on screen explaining it would be a bug report.
- **Every write is at once**: audition, stop, keep and discard each merge
  their session the moment they are pressed. There used to be a picker for
  landing them on a bar line with a sweep, a fade or a written bridge
  (`transition.js`); it was taken out.
- `new`, and opening a different song, drop the proposal: `before` describes a
  session that is no longer there, and putting it back would undo the `new`.
- `applySet` is still the fallback in `writeLive`, for an engine cached from
  before `mergeSet` shipped. It costs the transport, which is the thing the
  merge exists to avoid, but it is never silence.

## Jam — several studios, one song (`jam.js` + `jamSync.js` + `app/JamPanel.tsx`)

A jam is a room whose members all hold the same session and hear about each
other's edits as they happen. Anyone with the link (`?jam=<id>`) can join, no
account needed — the same trust model as a share link, because the point of
the link is to send it to someone.

```
studio A ──edit──▶ jam.js ──diff──▶ JamPanel ──▶ WebSocket ──▶ JamRoom (Durable Object)
                     ▲                                                     │
studio B ◀──mergeSet── jam.js ◀──patch── JamPanel ◀── WebSocket ◀──────────┘   (presence: who is here)
```

- **Nothing is instrumented, for history.js's reason.** The engine half
  watches the same interaction events the undo stack does, waits the same
  420ms, and asks `serializeSet` whether the session changed. Whatever changed
  it is sent — the step grid, a knob, a generator, a compose turn kept, an
  undo. A feature added later reaches the room without knowing jam.js exists.
- **Opening a different song, or pressing `new`, leaves the jam instead of
  broadcasting it** (`onSessionArrived`, on `seqbaby:setapplied` /
  `seqbaby:newset`): a whole session arriving locally is a different song, not
  an edit to the one the room is on, and handing everyone else in the room a
  song they never asked for is not what "open" means here. The song stays open
  on this screen exactly as pressing `leave` promises — jam.js just calls the
  `leave` it was handed by `startJam` instead of scheduling a flush. The one
  exception is still the room's own session landing (`applying`, e.g. a
  newcomer's first sync or a resync): that is what the room already knows, so
  there is nothing to leave over.
- **What goes on the wire is a diff** (`diffSession`, jamSync.js) against the
  session the room last agreed on: per key for objects, per index for arrays
  of objects, whole replacement for a step lane. A knob turn is a few hundred
  bytes (measured: 363 for a step toggle on a 397KB session); a sample is sent
  once, when it arrives, never on the knob turns after it. Concurrent edits to
  different subtrees compose without a conflict to resolve; two people on one
  knob is a race the later message wins.
- **A peer's patch lands through `mergeSet`**, so nothing that was playing
  stops (measured: the transport stays running under incoming edits). A
  newcomer's first session is the one exception: `applySet`, because a song
  arriving whole is what a teardown is for.
- **Two guards, then a resync.** A patch carries the track count it was made
  from and the identity (engine + name) of every track it touches. A receiver
  whose copy disagrees — a track removed under it — refuses the patch
  (`ok: false`) and the shell asks that peer for the whole session
  (`need-state`). A refused patch costs one full sync; a misapplied one would
  land on the wrong track. One outstanding ask at a time.
- **A peer's edit is an undo step here**, in their name
  (`markExternalEdit`, coalesced per peer), because left OUT of the stack the
  next local edit's entry would carry it, and undoing that would take theirs
  back silently. On the stack it is a step with a name on it; undoing it is an
  edit like any other and goes back out. There is one song.
- **A peer's edit also draws a colour-coded border** (`jamActivity.js`) — on
  the track, the specific knob, and the pattern slot their patch reached
  into — so player 2 turning up the fuzz wet is a purple ring around that
  exact knob, not just a number that moved. The colour is player 2's own,
  recomputed from their id with the identical hash JamPanel.tsx's presence
  dots use (`peerColor`), so nothing has to be threaded through the wire to
  agree on it. It reads the same diff `mergeSet` just applied — which track,
  which field — rather than diffing before/after DOM. **The ring stays**: it
  answers "who last changed this", not "something just changed", so it holds
  the colour until either another peer's patch reaches the same control or
  this screen changes that exact control by hand, which takes it back off —
  a peer's write never dispatches `input`/`change` (it assigns `.value`
  straight through knob.js's shadowed accessor), so the same listener that
  clears a local edit never fires from one. Track and pattern borders have no
  one control to tie an edit to, so those hold the last peer's colour until
  another peer's patch touches them again. A whole-tracks-array replace (a
  track added or removed under a patch) has no fine-grained path to read a
  border from and is left alone; the track list repainting is activity
  enough to see.
- **Joining takes the room's session.** A newcomer asks the longest-present
  member (`hello`, by presence `joinedAt`) and sends nothing until it arrives;
  nobody answering within 8s leaves them with what they have, which then IS
  the room's song. Whoever started the jam is only the first member: the room
  outlives them. `DefaultTemplate` skips a `?jam=` load for `?s=`'s reason.
- **Play and stop stay each person's own decision; where a start LANDS is
  shared.** Pressing play while in a jam calls `jamTogglePlay()` (jam.js)
  instead of `togglePlay()` — nobody else's screen is asked to do anything —
  but a start no longer always begins at step 0. `phase` is a virtual beat
  that keeps going whether or not anyone is actually playing: the wall-clock
  instant (`originMs`) that would be its step 0, at the bpm it was set at.
  Pressing play computes the step that beat is on right now
  (`currentPhaseTick`), starts there, and re-broadcasts the same origin
  unchanged (`{type:"playhead", originMs, bpm}`) so a later joiner still
  lands on the beat rather than on whenever they last heard about it. The
  first press in a room has no `phase` yet and starts at step 0 like solo
  play always has, which is what seeds it for everyone after. `startPlayback`
  / `stopPlayback` (transport.js) are the two idempotent halves `togglePlay`
  used to do as one toggle, and `startPlayback` now takes an optional `tick`
  to start counting from instead of 0 — a track's own `trackTick` lands at
  `tick * speed`, so a 2x track still starts at its own equivalent position.
  There is still no shared clock: each browser renders the sequence on its
  own AudioContext from the moment IT presses play, at its own sample
  rate — this lines up which STEP plays, never the audio samples, and two
  browsers across a network sharing a sample clock is exactly as impossible
  as it always was. A `phase` that's gone stale (the room went quiet an hour
  ago) still answers "which step" — that's fine, the point is that two
  presses land in the same place in the pattern, not that a press summons a
  beat nobody asked for. Nothing here touches the euclid ring's or a synced
  LFO's own phase (`_transportStartTime`, `euclidOrigin` in lfo.js) — those
  still start fresh from whatever moment this screen pressed play, exactly as
  solo play always has; only the pattern's own step count (`state.tick`,
  `t.trackTick`) is aligned.
- **Not shared**: the view (`activePattern` is stripped, as history.js strips
  it). Automated fields are pinned as history pins them (`pinAutomated`,
  exported for this), so a lane rewriting the cutoff every step is not
  traffic.
- **The engine knows nothing about the transport, the panel nothing about
  sessions.** jam.js takes a `send` and is handed what comes back
  (`window.seqbaby.jam`); JamPanel.tsx owns the socket, presence, the invite
  link, and the message envelope. Cutting a message into parts a frame will
  carry is `lib/jamWire.js` — the shell's, not the engine's, because
  public/js is kept out of the Next graph. A dropped socket keeps the room
  and reconnects with backoff (1s doubling to 15s), keeping `leave` on offer.
- **The room is a relay with a guest list** (`workers/jamRoom.ts`): one
  Durable Object per room id (`idFromName`), reached at `/api/jam/<room>`,
  which `worker.ts` routes before Next sees it (a route handler cannot hand
  on an upgrade). A member's first frame is `{t: "join", id, name, color,
  joinedAt}`, kept as the socket's attachment (hibernation-safe); every
  `{t: "msg", part}` goes to every other member as is; the object sends
  `{t: "presence", peers}` to everyone whenever the list changes (a join, a
  rename, a socket closing). The same member id connecting again replaces
  the older socket. `ping` is answered without waking the object. At most 32
  members, 256KB a frame.

## Undo / redo (`history.js` + `historyStore.js`)

A stack of whole-session snapshots, not a log of inverse commands, and nothing
had to be instrumented to fill it.

```
edit ──▶ (420ms of quiet) ──▶ serializeSet() ──▶ fold onto the last snapshot
                                                        │
                            identical? ─ yes ─▶ no entry, nothing changed
                                       └─ no ──▶ push it (sharing everything
                                                  that did not move)
```

- **The stack is fed by watching, not by being told.** The alternative was a
  `markEdit()` call at every mutation site — the step grid, the roll, both
  generators, the dice, clear, every track button, the pattern bar, all 1063
  parameter controls — and the first one anybody forgot would be an edit you
  cannot undo. Instead one delegated capture-phase listener watches the events a
  human interaction ends in (`pointerup` / `keyup` / `change` / `input` /
  `drop`), waits for the gesture to settle, and asks the session whether it
  changed. Whatever produced the change is undoable without knowing history.js
  exists. Capture phase because the step grid and the roll stop their events
  from bubbling.
- **`serializeSet` is the snapshot**, which is what makes "cannot be forgotten"
  true: a field it missed would already be a field a *save* loses. 4ms on a full
  six-track, 32-pattern session (389KB), taken once per settled gesture.
- **Structural sharing is what makes it affordable** (`shareStructure`). Each new
  snapshot is walked against the previous one and every subtree that did not
  change is replaced by the OLD one's object, so toggling a step costs one
  pattern object and the other 191 in the session are shared with every earlier
  entry. Memory is proportional to what changed, not to the depth of the stack.
  The same pass answers three questions at once: what to store, **whether
  anything changed at all** (`shareStructure(last, fresh) === last`), and — since
  adjacent snapshots are then `===` everywhere they agree — what the restore has
  to touch.
- **Restoring never stops the transport.** A snapshot goes back through
  **`mergeSet`** (liveSet.js) — the session format written onto a running
  engine, tracks appearing and going included — so stepping back across an
  added track, an engine change or a re-routed send costs what stepping back
  across a step toggle costs. history.js decides WHEN a session is written;
  liveSet.js is the whole of HOW, shared with the compose panel's audition,
  which needs the same thing for the same reason.
  It used to split — an in-place diff for the cheap cases, `applySet` wholesale
  for anything needing a voice or the graph rebuilt — and the split was never
  about undo, it was about not having a merge. `applySet` survives as the last
  resort if one ever throws partway: the merge writes as it goes, so a throw
  leaves a session that is half of each, and a rebuild from nothing is the only
  way back to a state anybody can name. An undo that half lands is worse than
  one that costs a beat.
  Measured: every field of the format mutated one at a time, written and then
  stepped back, comes back byte for byte — with `playing` true and the tick
  monotonic throughout, a track added and a track removed included.
- **A parameter under an automation lane is pinned** (`pinAutomated`). While the
  transport runs, an enabled lane rewrites the field it automates on every step
  (`t.filter.cutoff`, `t.params[k]` for a voice with no AudioParam behind
  that key, and the fx stage's config field, `fxLanePath` in constants.js,
  which the rack reads to decide whether a stage is wired in), and that is not
  a value anybody can hold — the lane overwrites it a sixteenth later. Left
  alone it would fill the stack with entries nobody made and hand an undo back
  whatever the lane happened to be at. So those fields are pinned to the
  previous snapshot's, in `baseSound` and the locked pattern's `sound` as well,
  because `serializeSet` flushes the live sound into those on its way out. For
  as long as the lane is on, playing or not: stopping leaves each field where
  its lane last put it, and pinned only while playing, the stop click itself
  was an undo entry and the song read as unsaved.
- **Which pattern you are LOOKING at is not in the history.** Chain mode advances
  it from inside the transport's scheduler and a queued switch commits a bar
  after the click asking for it — neither is an edit, and both would otherwise
  leave an entry whose undo, having nothing else to put back, did visibly
  nothing. An undo changes the song, never the view.
- **A drag is one entry.** `input` and `change` events coalesce by their control
  element inside a 1.2s window, so a knob dragged in three goes steps back in
  one. A step painted across eight cells is one gesture and therefore one entry
  already. An edit made after an undo never coalesces — it is a new branch, and
  the redo in front of it is dropped.
- **A whole session arriving is one step, not an edit inside one.**
  `applySet` and `newSet` announce themselves (`seqbaby:setapplied` /
  `seqbaby:newset`) rather than calling in, so session.js knows nothing about the
  stack. The first to land before anything has been edited *replaces* the
  baseline — a `?s=` share link loads a beat after boot, and undoing back to the
  starter tracks nobody asked for would be nonsense — and after that it is a step
  like any other, which is what makes an accidental `new` recoverable.
- Ctrl/⌘-Z and ⌘-shift-Z (and ctrl-Y), plus the two buttons in the transport.
  Text fields keep the browser's own undo: retyping a track name is the field's
  history, not the song's.
- `historyStore.js` has **no imports**, for `chanceGen.js`'s reason: the stack
  and the fold are pure functions over plain objects, so `node --test` exercises
  them (`test/history.test.js`) — including the sharing claim, measured by
  counting distinct pattern objects across a 200-entry stack.
- The stack is **in memory and per page**, capped at 100 states. `new` still
  confirms before it blanks a session with work in it: undo can bring it back,
  but only until the tab goes.
- **It also knows what is unsaved** (`hasUnsavedChanges`, `markSaved`). A save
  point is a snapshot: the session as it arrived (boot, a song opened, a share
  link, `new`) or as it was last saved, shared or exported, compared with the
  stack's own `live` by `sameTree`, so an edit undone back counts as none and a
  lane rewriting a knob counts as nothing. The shell marks its saves
  (SaveButton, SongsMenu, the compose autosave) with the blob it sent, so an
  edit made while a save was in flight is still unsaved. `hasUnsavedWork`
  (session.js) adds "and there are notes in it", and that is what asks:
  `new`, the logo (`onLeaveStudio`), opening a song, version or remix over
  this one (`window.seqbaby.confirmDiscard`, via app/songs/confirmDiscard.ts),
  and the browser's own `beforeunload` prompt for a reload, a closed tab or any
  other link (`installLeaveGuard`, skipped under `?embed`).

## Naming a song nobody named (`app/songs/songName.js`)

Saving with the name field blank used to produce `untitled`, and an account's
songs menu is unscannable once four rows say it. A counter would not help --
`untitled 12` is as anonymous as `untitled`. So a blank field gets a name
derived from the session itself: `<adjective> <noun>`, e.g. `basement squelch`,
`soft vapour`, `feral fretwork`.

- **Both halves mean something.** The adjective comes from the tempo band (five,
  `drift` .. `rush`) crossed with the scale's mood (bright / dark, or -- with no
  scale switched on, which is most sessions -- a seeded pick, since there is
  nothing to read). The noun comes from the engine the song is mostly made of:
  engine key -> family -> a word pool -- or, a third of the time, from the
  song's second family (`nounFamily`), so an account of silverbox songs over
  hexop chords is not an account of "squelch", "acid" and "ladder". Drums are
  never that runner-up. Two songs with different names really are different
  songs.
- **The pools are wide, and every word in them is reachable.** Fourteen
  adjectives a mood and twelve nouns a family, about a thousand names per tempo
  band and pair of families; with six and five, forty songs on one account were
  already numbering themselves. The picks go through Murmur3's finalizer
  (`mix32`): the low bits of an FNV hash are a function of the low bits of its
  input alone, so `% list.length` straight off it moved the adjective, the noun
  and the family pick together and stranded half the names (measured: 504 of
  1008 reachable before, all 1008 after). `SONG_NAME_WORDS` exports the tables
  for the tests.
- **Drums lose ties.** Nearly every session has a kit in it, so the kit is the
  least distinguishing thing about any of them; it names the song only when it is
  all there is. A bus is never what a song is named for, and a session with
  nothing written in it gets told so (`shadow blank`).
- **Deterministic on the session's content**, so saving one session twice cannot
  invent two songs. The seed is a digest of tempo, swing, scale and each track's
  engine key, name, length and written steps (note, length and velocity per
  hit, not the mask alone: every song written over one template's drums seeded
  the same name) -- deliberately NOT a hash of the whole blob, which carries
  base64 sample payloads and would rename a song for re-uploading the same
  drum hit.
- **Offered in the field, not sprung at save.** Both save UIs prefill the name
  box when they open (`app/songs/suggestName.ts`), so the generated name is
  something you read and edit before pressing save. Once per opening, tracked by
  a ref rather than by depending on the field's value -- re-offering the moment
  it goes empty would make it unclearable. A name typed over the offer is the
  user's own and upserts by title like any other; the offer left as it stood, or
  an empty field, is what counts as generated.
- **Only when nothing else names it.** A song already open keeps its name even if
  the field was cleared: clearing it means "save this again", not "rename it".
  `new` clears the open song, and the top-bar field clears with it
  -- otherwise the next save files a blank session under the old song's name.
- **The server disambiguates, because only it knows the account.** Two different
  sessions can still land on the same two common words, and `saveNamedSong`
  upserts by title -- right for a name you typed, silent data loss for one the
  app picked. Hence `titleGenerated` on both save actions and `freeTitle`
  (`cold squelch`, `cold squelch 2`), and both return the final `title` so the
  save UI can show what the song actually got called.
- No imports, for `versionTree.js`'s reason: pure, so `node --test` exercises it
  (`test/songName.test.js`) without a browser or a React renderer. Never throws
  and never returns empty -- it is on the save path, and losing work to a name
  generator choking on a hand-edited blob would be absurd.

## Live sets (`setRecorder.js` + `setFormat.js` + `app/set/[id]`)

The transport's `set` button records a performance: from play (or now, if
armed while playing) to stop. A set is a starting picture of the studio (the
song, every mix deck's song, the mix runtime, which clip each track is on,
every transport counter) plus a timeline of events stamped with the STEP they
were in place for and a `frac` of the step before. `setFormat.js` says what the
events are.

- **The clock is the step.** The transport calls one hook at the top of every
  step (`setStepHook`, transport.js). Recording samples the performance state
  there and diffs it (`perf`: clip slots, stopped / frozen / queued, mute,
  solo, scene, queue, mode, view, the fill button, the mix runtime and every deck,
  `captureMixRuntime`); replaying writes those diffs back at the same step.
  Sampling instead of logging means every way of launching a clip or moving
  the crossfader is caught without instrumenting it.
- **Logged**: `ctl` (a control's own input / change event, located by track
  ref `deck:n` plus its most specific class, replayed through the same event),
  `patch` (the song or a deck's song as jamSync's diff, on the interactions an
  edit ends in, written with `mergeSet` / `mergeDeckB`), `macro` (a havoc pad
  gesture, `onMacroGesture` / `playMacroGesture` in macro.js), `deck` /
  `eject` / `mix` (from `onMixEvent` in mix.js, emitted from the outermost
  call only). A replayed deck asks for the id it had (`loadDeckB`'s
  `info.id`), so refs and ids line up without a map.
- **Replay** (`window.seqbaby.sets`): `load` restores the start
  (`restoreStart`, transport stopped), `play`, `pause` (stops the transport,
  keeps the counters for the next play: `pendingCounters`), `seek` (restore,
  then the events up to a step with only each control's last value),
  `forkPoint` (the studio as it stands, as a new start).
- **Fork is an overdub.** `forkPoint()` is the studio as it stands plus
  `rest`: the events the set has not laid down yet (numbered as they were,
  with the set's own tick in the counters), its length and its sampled state.
  The player puts it in IndexedDB (`app/set/forkStore.ts`, it is megabytes
  with samples) and opens `/studio?fork=1`; `app/SetRecordPanel.tsx` takes
  it and calls `openFork`, which restores the studio, arms the recorder and,
  when there is a `rest`, makes a replay flagged `overdub`. The transport's
  own play press starts both (`onTransport`); each step runs the set's step
  and then the recorder's (`step`), so the sample holds whoever moved it,
  and every logged event the set plays is logged again in the new recording
  (`carryOver`: a control, pad or deck move pushed where it landed, an edit
  taken as the diff against the recorder's own base). The set's writes are
  diffs, so a clip launched or a knob turned on top stays until the set
  moves the same thing. One take: stop ends both, and when the set runs out
  the transport and the recorder go on alone. The saved set carries
  `forked_from` / `fork_step` and plays back as both. A fork from the end of
  a set has no `rest` and is a plain fork.
- **The player's frame is open while it plays** (scroll, views, panels):
  what is touched there is the frame's alone, the replay goes on over it and
  a seek puts the set back. It is covered only while the studio is set up.
- **Storage**: a `sets` row (0003_sets.sql) for the lists, the recording in R2
  at `sets/<id>/set.json`, at most `SET_MAX_BYTES` (48MB of JSON) each and
  `SET_MAX_PER_ACCOUNT` (200) an account (lib/setRecording.js; the route
  refuses an oversized body before parsing it). `lib/data/sets.js`, its rules in
  `test/data.test.js`; routes `app/api/sets` (bodies are megabytes). The
  server's reading of the format is `lib/setRecording.js`, held to the
  engine's by `test/setFormat.test.js`, since public/js stays out of the Next
  graph. Sets show on the owner's profile (private ones to the owner only) and in settings (`app/settings/SetManager.tsx`: play, rename, publish, delete).
- **The player** (`/set/<id>`) is the real studio in a visible same-origin
  frame on `/studio?embed`, as tall as the window leaves.
- Known limits: computer-keyboard notes are not recorded; a step edit lands
  on the interaction that ends it (a long paint arrives at pointerup); the
  crossfader by hand is sampled per step.

## Bounce (`bounce.js`)

Pattern or whole-session render: taps the post-limiter master into a
`MediaStreamDestination` (disconnecting the speakers so it renders silent),
records via `MediaRecorder` (webm/mp4), decodes, re-encodes 16-bit PCM WAV by
hand (`audioBufferToWav`); falls back to the raw recording if WAV encode
fails. Real-time capture — see Known limitations.

## Engines catalog (`buildEngineCatalog`)

Groups in order: `plaits` (16) · `drum / synth` (808/909 kit + poly-saw /
fm-bell / pad) · `Emulators` (silverbox + contagion + hexop + guitar + bass + subby + drone + vox + breath + lancet + halo + siege + ladder + oracle + hellsine + 3 analog-mono) · `texture` (`dm:granular`) ·
`wavetable` (`wt:akwf`) · `sampler` (single unified entry) · `saved patches`
(`saved:<name>`) · `midi` · `bus` (the fx bus — not an instrument, see below).
The engine key string is the source of truth.
Bundled drum kits are no longer separate engines — they live in
`BUNDLED_SAMPLES` and are picked *inside* the sampler's source picker
(legacy `smp:Kit/part` keys migrate on load).

**The sampled instruments** (`INSTRUMENTS` in engineData.js, group
`instruments`, type `instrument`, keys `inst:guitar-acoustic`,
`inst:guitar-nylon`, `inst:guitar-electric`, `inst:bass-electric`): a real
recording every few notes from nbrosowsky/tonejs-instruments (code MIT; the
acoustic from the University of Iowa's free-for-any-use samples, the
electric guitar and bass from Karoryfer, CC0, the nylon from a Freesound pack
by quartertone, CC BY, credited with its link). Rendered smaller by
`scripts/make-instruments.mjs` (cut to 4-5s with a fade, 96kbps mono, 4.8MB
for the four) and served from `public/samples/inst/<id>/<note>.mp3`, a sharp
spelled `s`. `InstrumentVoice` (voices.js) fetches every note of its
instrument when built and plays each step from the nearest sampled note,
resampled, so nothing moves more than a couple of semitones. Two sliders:
`timb` a lowpass after it (300Hz at 0, open from 0.6), `decay` the release
past the step (50ms to 3s); both take lanes, neither an LFO (no linear
AudioParam behind them). No panel, no presets. Strudel reaches them as
`gm_acoustic_guitar_steel` / `gm_acoustic_guitar_nylon` /
`gm_electric_guitar_jazz` / `gm_electric_bass_pick`, plus `nylon` and
`acoustic_guitar` by rule; a label is spelled into code, so it must not hold
parentheses (mini-notation reads them as euclid). `test/instruments.test.js`.

**The acoustic kits** (`ACOUSTIC_KITS` in engineData.js): Salamander (CC BY-SA
3.0), Virtuosity (CC0) and DRSKit (CC BY 4.0), the same nine pieces each
(`KIT_PARTS`: kick snare rim hihat openhat tom1 tom2 ride crash), ids
`<kit>/<part>`. Unlike the Tone.js kits they are served from the site,
`public/samples/<kit>/<part>.mp3`, so every loader goes through
`bundledSampleUrl(id)`, never `SAMPLE_BASE` directly. The mp3s are rendered by
`scripts/make-drum-kits.mjs` from the libraries' GitHub sources (one firm hit,
the library's own mics summed into stereo, -2dBFS), and that script is the
record of which file each one is. The picker groups by kit
(`SAMPLE_KIT_LABELS`) and credits all three, as do the manual's credits;
Strudel reaches them with `.bank("salamander" | "virtuosity" | "drskit")`;
`describe_engine sampler` lists every bundled sample, because the compose
panel has the MCP tools but not its resources.

**The sampler's trigger / gate switch** (`sampleDefaults.play`, two buttons
in the sample editor beside `loop`). `trigger`: a note plays the whole
sample or region whatever the step's length. `gate`: it stops when the step
ends, a drum kit included. Unset is the rule there always was (a drum kit
rings half a second past its step, anything else stops with its note), so
no saved song changes; the buttons light the nearer of the two
(`samplePlayMode`, buffers.js) and a click makes it the track's own. The
rule itself is one branch in `startSampleSource` (`opts.playMode`, passed by
the transport and `hitOptsFor`). A looped sample has no end of its own and
still stops with its note; a slice plays through unless set to gate; a
computer-keyboard key let go leaves a triggered one-shot to play out. It
rides in `sampleDefaults`, so save, undo, a patch and a jam carry it. The
builder: `setTrack`'s `samplePlay` (MCP `set_track`). `test/samplePlay.test.js`.

**The sampler's pitch select** (`.sq-samp__pitchlock`, the sample editor;
`samplePitchMode`, buffers.js). `pitch lock`: a step's note is ignored
(`t.pitchLock`, the checkbox this was). `follow notes: speed`: the note
resamples the sample, so higher is shorter (`pitchLock` false). `follow
notes: keep length` (`sampleDefaults.pitch: "shift"`, with `pitchLock`
false, so it rides where `play` does and an older reader hears `speed`): the
note changes the pitch and the length stays. The hit's opts carry
`pitchShift`, and `SamplerVoice._hitShifted` plays the region as overlapping
grains (`SHIFT_GRAIN` 70ms, one every `SHIFT_HOP` 35ms, Hann windows, the
first starting full so the attack is kept), each resampled by fit x ratio
while the place they are read from moves at the fit speed. Each grain's start
is searched 12ms either side for the waveform that best matches where the
last grain has got to (`makeShiftPlanner`, WSOLA, pure and tested: a held
sine keeps its level), since plain overlap-add flutters at the hop rate.
Grains are built a quarter second ahead off a timer the hit owns, as the
granular voice's are. A note at the sample's own pitch takes the ordinary
path. Limits: it is a granular shifter, so drums smear a little and a big
shift sounds grainy; slices are not shifted; ping-pong loops forward. The
builder: `setTrack`'s `samplePitch` (MCP `set_track`).
`test/samplePitch.test.js`.

**The sample editor's search** (the magnifier beside its file select;
`openSampleFinder`, main.js): one box over the bundled samples (matched as
you type, by name and kit, ▶ to hear) and freesound.org (on enter,
`attachSoundSearch`). A pick loads through `loadBundledSample` /
`putAudioOnTrack` and the editor resets its region and slices, as its
select does.

**Sounds from freesound.org** (`lib/freesound.js`, the `FREESOUND_API_KEY`
secret; without it nothing below is offered). CC0 only: the search asks for
the licence and every result's own licence is checked again (`soundFromApi`,
`isCc0`), so a song made here never carries a sound that needs credit or has
terms. The audio is freesound's mp3 PREVIEW (a token reads those; an
original file needs a person's OAuth), capped at 10s for a sampler and 30s
for a granular track (`SOUND_MAX_SECONDS`) and 900KB. A loaded sound is the
track's OWN audio, exactly as a picked file is (`uploadAudio` base64,
`sampleSource {kind: "upload", name, from: "freesound", soundId, by, license,
url}`), so save, the per-song sample store in R2, undo, a jam and a patch
carry it with no code of their own. Two ways in:

- **The source pickers** (`attachSoundSearch`, main.js, in the sampler's and
  the granular engine's source modal): a search box under the bundled list,
  each result with ▶ (an `<audio>` on freesound's own preview URL) and its
  name, which loads it through `putAudioOnTrack`, the routine a picked file
  uses. It asks `GET /api/sounds?q=&max=` (search, the browser's cache only,
  since the query is in the query string) and `GET /api/sounds/<id>` (the
  bytes, same-origin so they can be decoded and kept; the licence checked
  again). No account needed; 503 without a key, which the picker says.
- **Compose** (`search_sounds`, `add_sound_track` in mcp/tools.mjs, flagged
  `needs: "sounds"`): offered only where there is a key (`anthropicTools({sounds})`,
  the job passes `soundsKey`; the stdio server reads the env var), at most
  `SOUND_SEARCHES_PER_TURN` (8) searches and `SOUNDS_PER_TURN` (6) sounds a
  turn, counted on the ctx. The model cannot hear a result, so it picks by
  name, tags and length; the guide says to keep the kit on the bundled
  samples and use this for the sound nothing here makes. They are the only
  ASYNC handlers: `runTool` returns a promise for those and a plain result
  for the rest, and the turn awaits it. The builder's `addTrack` takes
  `upload: {name, audio, mime, source}` and stays pure; nothing the model
  reads back carries the audio (`summarizeTrack().sound` names it, and the
  shared `export_song` leaves it out).
- Freesound's default quota is about 2000 requests a day for the whole
  site, so `/api/sounds` and `/api/sounds/<id>` are counted per connection
  (an IPv4 address or an IPv6 /64), `SOUNDS_PER_DAY` (200) a day in a
  `ComposeLimits` object of its own (`lib/soundLimit.ts`), 429 past it. `test/freesound.test.js` runs all of it against a fetch of its own;
  nothing here has been run against the live API.

Adding a new engine: catalog entry + voice class dispatch in
`buildVoiceForEngine` (or a `buildDrumSynthGraph` case + builder fn for
analog-mono style) + `updatePlaitsControlsVisibility` labels + tips +
`canModulate`/`voiceAutoKeysForEngine` entries + serialize/apply if it has
unique state.

**Slider tips per engine.** harm / timb / morph / decay (and the osc-mix and
osc-mod rows) are one set of controls wired to every engine, so what they do is
explained per engine as a tooltip, applied by `updatePlaitsControlsVisibility`
alongside the relabelling: `PLAITS_MACRO_TIPS` (by Plaits model index) and
`ENGINE_MACRO_TIPS` (by engine key, with `osc` / `oscMod` sub-objects) in
catalog.js, plus the silverbox / contagion / granular / 808 / 909 tips written inline next
to their labels. Each entry only needs the controls its engine actually shows.
The right-click parameter menu reads these from the DOM, so the generic lines in
`PARAM_DESCRIPTIONS` are a fallback for anything not covered.

## Drum-kit flag (`t.isDrumKit`)

Auto-detected at creation (`guessIsDrumKit`), per-track toggle. Blank steps
default to C2 (MIDI 36); the sampler pitches from `pitchBase: 36` (C2
natural) instead of 60; toggling on rewrites active steps to C2 across
patterns.

## Clicks and timing — the rules that keep the transport in time

Measured headless (Chromium, 6 tracks, every step on, chords, contagion + hexop
worklets, cutoff + delay lanes, a reson LFO per track) the `16n` callback runs
at ~1.5ms p50. Everything below is what was found to break that, or to click,
and the rule that now holds. `paramHold.js` (no imports) carries the two
helpers: `holdParamAt` (cancel-and-hold, so a ramp starts from the value being
HEARD, never from the previous ramp's target) and `fadeStop` (a source stopped
through a 6ms fade on its gain).

- **The reverb decay is a coefficient now, and that was the whole fix**
  (`reverb.js` — see its section below). It used to be an impulse response, and
  regenerating one was the single most expensive thing a parameter could do: an
  offline render of `decay` seconds of noise plus the convolver's FFT
  partitioning, reached from the `fx.reverb.decay` lane every step and the
  `reverb_decay` setter LFO every frame. That took the callback to 16ms and the
  main thread to 180ms frames, and needed a throttle — one render per rack per
  400ms, one in flight for the whole app, changes under 12% dropped — which
  made the knob lag and step. All of it is gone: a tail length is one write to
  one AudioParam. Measured in Chrome with six racks each running a
  reverb-decay LFO **and** a per-step decay lane, the exact case the throttle
  existed for: frames p50 16.7ms / p95 17.5ms / max 19.1ms, none over 50ms.
  600 decay writes in a row take 1ms. Modulation still goes through
  `setReverbDecayLive`, which leaves the stored knob alone. The throttle
  survives in `FXRack._requestReverb` for the **fallback** path only — the
  Tone.Reverb the rack builds if the worklet will not register.
- **`switchPattern` does only the audio half inside the transport.** Chain
  mode and a queued switch call it from the scheduler callback on the bar line
  with `{ deferUi: true }`; re-aliasing and the p-lock recall stay synchronous
  (the next step must read the new pattern), and the whole UI repaint
  (`paintPatternUI`: grids, roll, lanes, mod panel, pattern bar) goes to its
  own task straight after — a `setTimeout`, not rAF, which stops in an occluded
  window while the transport runs on. It measured 11ms empty and 23ms on a
  full session. A click paints synchronously, as it always did. **One track
  per task**: Tone's clock ticks off a worker message, which only runs between
  tasks, so the whole paint in one task held the scheduler, and on a slow CPU
  (4x throttle, eight tracks) it ran past the lookahead and the first steps of
  the new bar played up to 200ms late, a stutter on the 1 in chain mode.
  `refreshParamIndicators` was most of it: it found a track's roots with
  `document.querySelectorAll('[data-track-id=…]')`, a walk of the whole
  studio per track; `trackRoots` takes `t.el` plus the body-level overlays.
- **The history snapshot waits for idle time while playing**
  (`history.js` `settle`, `requestIdleCallback` with a 1.5s deadline). And only
  the first event of a gesture resolves a label; the sixty `input` events a
  knob drag sends after it do not walk the DOM.
- **`fireFilterEnv` never steps the cutoff.** The filter is the track's, shared
  by every note, so the previous note is usually still ringing through it when
  the next one snapped the frequency to `closed` (six octaves down at env 1,
  through a biquad at Q 20). It holds and ramps into `closed` over 3ms instead,
  writes Q only if something left it wrong and never under a reson lane, and
  leaves the frequency to the cutoff lane when there is no envelope.
- **A stolen worklet voice keeps its state.** The contagion and the hexop
  retrigger their envelopes from the current level (they integrate towards a
  target, so that is free), keep their phases and — the contagion — its filter
  state; the guitar and bass no longer zero a ringing delay line (`pluck` mixes
  over it); the silverbox no longer resets its VCA to silence on a fresh gate.
  Only a voice that has FINISHED starts from zero. Subby already did this with
  its crossfaded tail, and it is the model.
- **Graph edits go under a fade** (`FXRack.softSwitch`): engaging or bypassing a
  stage, and `routeTrackOutput` re-pointing a live output, duck a dedicated
  `switchGain` for 4ms, edit 8ms later, and come back over 6ms. Edits queued
  during the fade join it. `routeTrackOutput` does nothing when the track already goes where it
  should (`rack._routedTo` / `_routedMeter`): every merge re-points every
  track, and re-pointing ones that were not moving ducked the whole mix
  ~18ms on every undo, jam patch and code run.
- **`silence()` fades**: the sampler, the granular grains and the wavetable
  notes keep their gain on the source (`src._g`, `rec.amp`) and stop through
  `fadeStop`. The stop button already hid the hard cut behind the master ramp; a
  session load did not.
- **Plaits `hit` cancels the slot's previous events** (`noteOn` always did): a
  round-robin slot re-taken while its old gate-off was still pending had that
  gate-off land on the new note. Glide, there and in the four analog pools,
  holds and ramps rather than restarting from the old target.
- **Nothing per hit allocates a curve or a buffer.** `makeShaperCurve` /
  `makeCassetteSatCurve` / the 808 `saturator` memoise per 1/128th of their
  amount; every `noiseBurst` reads one shared 2s noise buffer at a random
  offset instead of filling its own (60,000 randoms for a 909 open hat).
- **The worklets' event queues do not allocate** (`EventQueue` in contagion.js /
  hexop.js / guitar.js / bass.js / subbass.js / drone.js, `NoteQueue` in silverbox.js).
  They were plain arrays, so every note cost two object literals, a `sort()`
  with a fresh comparator closure, and — on a stop — a `filter()` building a
  whole new array. That is garbage generated **on the audio thread**, where a
  GC pause is not a slow frame but a dropout. They are parallel typed arrays
  now, with one scratch event object reused by every `shift()` (the consumers
  copy primitives straight out of it and keep no reference), and they stay in
  order by **inserting from the back** rather than by re-sorting: the transport
  schedules ahead in time order, so the common case moves nothing and an
  out-of-order arrival walks past a handful of pending note-offs. The walk
  stops on a tie, which is what preserves the stable sort's guarantee that a
  note-on and the previous step's note-off land in the right order.
  Two things are load-bearing and were found by measuring, not by reading:
  **the fields are f64, not f32** — an f32 round trip moves a frequency by a
  part in ten million, which is inaudible alone and still enough to
  decorrelate an oscillator's phase inside a few hundred samples, so a song
  would stop rendering the same; and **the callers' `> 128` cap is soft** —
  it drops one event and then pushes two, so a burst grows by one event per
  note. That quirk is preserved deliberately, with `QCAP` a hard backstop far
  above it. Verified by rendering both versions against one message stream
  (in-order notes, chords on the same instant, out-of-order arrivals, stops
  with notes queued past them, notes posted after a stop, a 200-note
  overflow): all six engines come back **bit-identical**.
- **Granular grains are built ahead, not at trigger time** (`_enqueueGrains`):
  a long dense note is hundreds of grains × three nodes, and building them all
  inside the callback made the OTHER tracks' notes late. Slices of a quarter
  second, off a timer the note owns; `silence()` drops what is left.
- **`paintTrackNow` caches the cells** on the track (`t._stepCells`,
  invalidated by `renderStepGrid`) and toggles only what changed — it runs per
  track per step.
- **The meters and the beat pill's fill are scaled, not resized**
  (`transform: scaleX`, meters.js / beat.js): a width is a layout, and nine
  meters at 30Hz with a width transition measured ~70 layouts a second while
  playing, plus a transition event per meter per repaint for React's root
  listener to look at. The meter has no transition now.
- **The racks' vinyl and hiss beds share one buffer a context**
  (`vinylCrackleBuffer` / `tapeHissBuffer`, curves.js), each rack's loop
  started at a random offset so two tracks' beds are not the same sound.
- **`syncNamRig` returns early** unless the track owns its rig or was painted
  as owning it (`t._namRigPainted`): it runs per track on every re-route and
  panel edit, and its walk searched the whole document.
- **A rack's bypassed AudioWorklet stages cost nothing** (measured: building
  them lazily changed neither the audio thread's load nor the build time).
  Chrome force-processes a worklet node only when it has NO output
  connection; the rack's are wired to a dead-end gain. Keep that wiring.
- **Measured, 8 tracks stopped, the audio thread still uses a large share of
  a core**: a worklet voice's zeros are not flagged silent, so each track's
  native chain (filter, eq, compressor, rack) runs in full, and an engaged
  delay or reverb and every LFO add to it. Nothing is done about that yet.
- Still on the list: `soloAudibleTracks` allocates per 16th; the keyboard arp
  and the granular sustain run on 25/50ms timers with a 120ms lookahead.

## Gotchas + conventions

- **Audio init is lazy** — voices are built in `ensureAudio()` on first play
  (or the touch gate dialog). Before that `t.voice === null`; most code
  tolerates it. Everything in "Audio start / unlock" above is load-bearing.
- **Plaits `modLevelPatched=1, modLevel=0` at init** — without the zero,
  empty tracks emit a continuous tone.
- **Modulation reaches every voice of a pool.** A pooled voice
  (`PlaitsVoice`'s four oscillators, `makePolyPool`'s copies) has one copy of
  each parameter per voice, and `getAudioParam` can return one object. It
  returns voice 0's with the others tied to it (`tieParams`, paramHold.js, a
  WeakMap re-tied on every call), and the two places that act on a voice
  param act on each copy (`fanOf`): `connectMod` in lfo.js connects the mod
  source to every one, and automation.js's `ramp` ramps every one. Before,
  both reached voice 0 only: a modulated chord had one moving note, and a
  round-robin line was modulated every fourth note. Anything new that
  connects to or schedules a param from `getAudioParam` should go through
  `fanOf` too. `test/paramFan.test.js`.
- **A new voice is routed before the old one is disposed** (session.js's two
  loaders, `setEngineKey`). Disposed first, the track's filter had no input
  for a moment and Chrome sometimes left it switched off: a silent track, its
  voice playing, about 1 load in 20. `test/voiceSwap.test.js` holds the order;
  only a real browser shows the fault.
- **`canModulate` gates the mod picker** — new mod targets need `LFO_KEYS` +
  `getModTarget` + `LFO_AMP_SCALE` + `canModulate`, and a `getAudioParam(key)`
  on the voice/builder for voice-internal params.
- **Sample audio persists as base64** on the track; decoded on load with
  `normalizeAudioBuffer` (RMS+peak normalize, optional silence trim).
- **Chord key `"7"` renamed `"dom7"`** — integer-looking keys hoist to the
  top of JS object iteration; `canonicalChord()` aliases legacy `"7"`.
- **Hidden attribute vs display** — panels/groups with `display: grid|flex`
  need the explicit `[hidden] { display: none !important }` rules in
  style.css.
- **Sidechain compressor sources** survive voice rebuilds via
  `refreshCompSourceDropdowns()`, which is also the one place a source that has
  stopped resolving falls back to `"self"` — in `t.comp.source`, in the select
  and in the compressor (it re-runs `applyCompressorConfig`). Leaving a dead id
  there is worse than it looks: `applyCompressorConfig` finds no source node and
  takes the `!sourceNode` branch, so the track quietly self-compresses while the
  panel still claims a sidechain.
- **`comp.source` serializes as `compSourceIndex`**, a track INDEX, for the same
  reason `t.out` does — `createTrack` hands out fresh ids on every load, so the
  id in a saved song names nothing. (`comp.source` itself is still written, for
  older readers; load ignores it. A session saved before the index existed has
  no way back to the track it meant, so it falls back to `"self"`.)
- **Never `signal.connect(param)` to modulate something.** Tone routes every
  signal→param connection through `connectSignal`, which hands the signal the
  param outright: it cancels the param's schedule and pins it at 0, and a
  Tone.Param is also marked `overridden`, after which every write to it lands
  as 0 for the life of the node (`Param._fromType`). Attaching an LFO
  therefore zeroed what it was modulating — a cutoff slammed shut, a delay
  gone dry — with a native AudioParam coming back only when the slider was next
  moved and a Tone.Param (`delay.wet`, `crusher.bits`, …) never coming back at
  all. Every LFO here is summed ON TOP of the slider, so both mod sources go
  through `connectMod` (lfo.js) and `Tone.connect`, the raw graph connect with
  no override step. The rack's own internal LFOs (vinyl wow, cassette flutter) connect Tone's way on purpose: there the LFO's min/max ARE the
  delay time and there is no base to keep.
- **A track has one rhythm source.** The euclid ring and the chance generator
  both answer "what does this step play", so `stepSource.js` keeps them
  exclusive and both live checkboxes go through `setLiveGenerator`. It also owns
  `stepGateAt`, which used to live in euclid.js — a generator must not be the
  place the dispatch lives, or the second one has to import the first.
- **`engineData.js`, `soundDefaults.js`, `theoryData.js`, `constants.js`,
  `chanceGen.js`, `sessionFormat.js`, `historyStore.js`, `songBuilder.js`,
  `miniNotation.js`, `strudel.js`, `arrangement.js`, `mixPlan.js`, `songThumb.js`, `patternPicture.js`, `rollNotes.js`, `eqDraw.js` and `voxPhonetic.js` must stay importable from Node** — no DOM, no Tone, no `window`. The tests
  and the MCP server run them; an import of state.js or catalog.js in any of
  them breaks `npm test` at load, which is the guard.
- **React must never re-set the studio's `innerHTML`** (`app/StudioBody.tsx`).
  React 19 rewrites `innerHTML` whenever `dangerouslySetInnerHTML` is a new
  object, string unchanged or not, and a server action that writes a cookie
  (Better Auth extending a signed-in session) re-renders the page from a fresh
  payload. Inline in the page, that put the bare skeleton back under a running
  engine: tracks gone from the screen, `state.tracks` intact, first seen as
  opening the songs menu wiping the song. StudioBody holds the first `{__html}`
  in a ref. Don't inline it back into studio/page.tsx.
- **`tsconfig.json` excludes `public/js/`** — the engine is plain JS with
  JSDoc types; don't rename it to TS or import it into the Next graph.
- **Don't use `Tone.Time(...)` for the step duration.** Until the transport
  moved to `Tone.getTransport()`, the sequence ran on the default context's
  transport while Tone's time helpers read the studio context's, so `Tone.Time("16n").toSeconds()`
  answers 0.125s — the 120bpm value — at *every* tempo, while
  the sequence's transport read correctly. That silently scaled note lengths,
  swing, per-step micro-timing, automation ramps and arp spans to a fixed
  120bpm (notes half the length of their step at 60bpm, overlapping the next
  one at 180). `baseStepDur` in transport.js derives it arithmetically from
  `Tone.getTransport().bpm.value` instead. Anything else needing musical time should
  do the same, or use `currentBpm()` (lfo.js) as the sync helpers do.
- **Worklet processor sources are template literals** (`silverbox.js`,
  `contagion.js`, `hexop.js`, `guitar.js`, `bass.js`, `subbass.js`,
  `drone.js`, `vox.js`, `breath.js`, `lancet.js`, `halo.js`, `siege.js`, `ladder.js`, `oracle.js`, `hellsine.js`, `crusher.js`, `reverb.js`, `prism.js`, `repeat.js`, `fuzzgun.js`, `stageSources.js`,
  `filterModels.js`),
  so a stray backtick or `${` inside one — including in a comment — truncates
  the string. The module still parses, `node --check` still passes, and the
  failure only shows up as a SyntaxError at engine boot. When editing inside a
  processor source, extract it and syntax-check the extracted text:
  `node -e 'const s=require("fs").readFileSync("public/js/contagion.js","utf8");
  require("fs").writeFileSync("/tmp/p.js",s.match(/SOURCE = \`([\s\S]*?)\n\`;/)[1])'
  && node --check /tmp/p.js`
- **No query is safe by default.** D1 has no Row Level Security: a read
  without an `owner_id = ?` or `is_public = 1` in it returns everybody's rows
  to whoever called the action. Keep every query in `lib/data/` and every
  rule tested in `test/data.test.js`.
- **The Durable Objects are bundled by wrangler, not Next** (`worker.ts`,
  `workers/`): they can import plain JS from the repo, not `@/` aliases or
  anything that needs Next. After changing a binding in `wrangler.jsonc`, run
  `npm run cf-typegen`.

## Adding a feature — quick map

- New FX → extend `FXRack` + `defaultFxConfig` + apply/refresh/wire fns in
  signal.js/render.js, and (optionally) `LFO_KEYS`/`AUTOMATION_TARGETS`.
- New LFO target → see canModulate gotcha above, + a `CONTROL_TARGETS` entry
  (paramTargets.js) so its control's right-click menu finds it. Set
  `LFO_AMP_SCALE` to the control's own full native-unit span so depth 100%
  reaches its ceiling; if the knob maps to that span through a curve rather
  than linearly, it belongs in `CURVED_LFO_KEYS`/`CURVED_LFO_CURVES`
  (constants.js) and the setter-LFO path instead of a plain `LFO_AMP_SCALE`
  entry. Either way, if the needle's units still don't match the knob's (a
  cents-vs-semitones knob, a slope that flips sign), it needs a `PARAM_SPAN`
  entry too (modMotion.js) or the live needle swings by the wrong amount.
- New automation target → `AUTOMATION_TARGETS` + a setter path in
  `applyAutomationAtStep`, + the same `CONTROL_TARGETS` entry.
- New per-step control → array on `emptyPattern()` + `aliasPattern()` field +
  step-editor UI + consume in the transport loop + serialize/apply, and the
  field lists that copy a step by name: track.js (resize, truncate, extend),
  `NOTE_STEP_KEYS` / `BLANK_STEP` (rollNotes.js), `EUCLID_FIELDS`, the clip
  view's `SIG_FIELDS`, `emptyPatternBlob` (songBuilder.js) and
  `app/home/patchPreview.js`. `probs` / `conds` are the latest worked example.
- New per-track sound setting → if it should follow p-lock, add it to
  `capturePatternSound` / `applyPatternSound` (patternSound.js) too, or a locked
  pattern will leave it behind on a switch.
- New engine → see Engines catalog above. Its catalog entry, panel table,
  defaults and presets go in `engineData.js` (re-exported from its module),
  or the song builder and the MCP resources will not know it.
- New rhythm/melody generator → a module beside `euclid.js` / `chance.js`, a
  `<gen>GateAt` for it, and a branch in `stepSource.js` (which also owns the
  one-source-at-a-time rule). The transport and the step grid learn nothing.
- New cross-track routing → `t.out` + signal.js's routing block; anything that
  rebuilds a voice must call `refreshAllTrackOutputs()`.
- New view of the tracks → a section after `#tracks` in studioMarkup.ts, a
  name in `views.js`'s `VIEWS`, a module that rebuilds it from engine state on
  `seqbaby:clips` + the session events while open (clipView.js is the model).
  Anything that names a pattern slot by number in the session (as blocks do)
  needs renumbering in `movePattern` (patternBar.js).
- Nothing has to be told about undo: it watches the session rather than the
  call sites (see below). A new field is undoable the moment `serializeSet` /
  `applySet` carry it — and putting it back is liveSet.js's: a field a track can
  hold without a rebuild wants a branch in `applyTrackInPlace` beside the
  others, and one that needs the voice, the graph or the DOM rebuilt goes in
  `TRACK_REBUILD_KEYS` so the merge remakes the track instead of half-restoring
  it. Miss both and an undo — and an audition — will leave that field behind.
- New macro-pad behaviour → `macro.js`; assignment targets come from
  `AUTOMATION_TARGETS` for free, so a new automation target is macro-assignable
  the moment it has a `CONTROL_TARGETS` entry.
- New server data → a D1 migration in `db/migrations/` (`000N_name.sql`, then
  `npm run db:migrate:local` / `db:migrate`), the reads and writes in
  `lib/data/*.js` with their owner / public rules and a case in
  `test/data.test.js`, and a server action in `app/*/actions.ts`
  + UI in the relevant `app/*.tsx`; keep the engine side behind
  `window.seqbaby`.

## Known limitations / TODO breadcrumbs

- Undo is in memory and per page: a reload starts a fresh stack, and it is
  capped at 100 states.
- A send amount and the master chain take no LFO, lane or macro pad.
- The fill button has no key.
- Bounce is real-time capture (offline rendering would need rebuilding voices
  under an OfflineAudioContext, which the Plaits WASM voice doesn't support).
- Keyboard performance mode is desktop-only.
- Safari can't report output latency — visuals use the 0.18s estimate
  (`?vlat=` to calibrate).

## Deployment

Cloudflare Workers, Workers Paid plan (a Next build is past the free plan's
3MB bundle, and server rendering past its 10ms CPU). Repo:
https://github.com/mjoslyn/seqbaby.

`npm run deploy` builds (`scripts/cf-build.mjs` sets the engine version from
`WORKERS_CI_COMMIT_SHA` or the checkout's HEAD, then `opennextjs-cloudflare
build`) and deploys. With Workers Builds connected to the repo, set the build
command to `npm run cf:build` and the deploy command to `npm run cf:deploy`;
pushes to `main` deploy and other branches get preview URLs. `cf:deploy`
applies the D1 migrations (`wrangler d1 migrations apply --remote`, only the
new ones) before it deploys, after the build has succeeded, so a schema change
lands with the code that needs it and a failed migration stops the deploy.
`npm run db:migrate` still runs them on their own.

First deploy, once:

```
npx wrangler d1 create seqbaby                  # paste the id into wrangler.jsonc
npx wrangler r2 bucket create seqbaby-blobs
npx wrangler r2 bucket create seqbaby-next-cache
npm run db:migrate
npx wrangler email sending enable <domain>      # for auth email
npx wrangler secret put BETTER_AUTH_SECRET      # + BETTER_AUTH_URL, EMAIL_FROM, ANTHROPIC_API_KEY ...
npm run deploy
```

### Engine asset loading (load-bearing — see also "Audio start / unlock")

- `app/EngineScripts.tsx` server-renders the Tone → woscillators → main.js
  script tags into the document so the parser starts them immediately, rather
  than injecting them after React hydrates. It uses `dangerouslySetInnerHTML`
  **deliberately**: the parser executes those scripts on a fresh page load
  (`defer` + document order honoured), while React's innerHTML assignment on a
  client-side navigation never does — so React can't insert them unordered.
  An inline marker (`window.__seqbabyServerBoot`) tells the paths apart, and
  `ScriptLoader.tsx` keeps its onload-chained injection for the soft-nav case
  (e.g. arriving from `/login`).
- `app/EnginePreload.tsx` emits `modulepreload` for all 120 modules listed in
  `app/engineAssets.ts` (at `engineAsset("/js/<name>")`; the hints used to
  point at the site root and 404). The graph is 8 levels deep, so without it the browser
  needs up to eight sequential round trips just to discover the code.
  **Adding or removing a module in `public/js/` means updating that list** —
  there's a regeneration one-liner in the file's comment, and it prints the
  count the module tallies above quote. Recount with it rather than guessing:
  every one of those tallies had drifted before.
- The account bar is behind `<Suspense>` in `app/studio/page.tsx`. Don't await
  the session or the database in the page body: it blocks the whole document,
  including the preload hints, on two sequential round trips.
- **The preloader** (`app/Preloader.tsx` + `app/preloaderMarkup.ts`) covers the gap
  between first paint and a booted engine — the studio's DOM is server-rendered,
  so without it the visitor gets a complete-looking sequencer with empty engine
  dropdowns and no tracks for as long as ~1.7MB of Tone + woscillators + 61
  modules takes to arrive. Load-bearing details:
  - **Raw markup plus an inline `<script>`, not a React component.** The engine's
    deferred scripts run before React hydrates, so a hydrated overlay would
    appear after the wait it exists to hide. It lands in the first ~14KB of the
    document, ahead of the studio markup.
  - **It ships `display:none` and the driver reveals it**, so a page whose
    scripts never run shows the bare skeleton rather than a screen that never
    leaves. Same reasoning behind the stall watchdog: the escape hatch (6s) and
    the last-resort dismissal (25s) key off progress having STOPPED, never off
    the wall clock — a phone legitimately takes half a minute, and tearing the
    overlay off a boot that is still running is worse than the wait.
  - **Progress is measured, not faked**: a PerformanceObserver counts the
    engine's own resources (weighted by size — the two big files are most of the
    wait, so counting files froze the bar at 70% for eight seconds), and the boot
    milestones raise a floor under that. Milestones come from `onload` attributes
    in EngineScripts and `window.__sqPreload?.step("engine")` / `.done()` in
    main.js's `init()`; every call site is guarded, so the engine never depends
    on the overlay existing (the legacy static server has none).
  - `PRELOADER_SCRIPT` is a source *string* because both boot paths need it: the
    server path inlines it, and ScriptLoader injects the same text on the
    soft-navigation path (scripts parsed out of innerHTML never execute).
  - The tips it rotates are scoped `any` / `touch` / `desktop` — a right-click
    hint on a phone is an instruction the reader can't follow. Related to but
    deliberately separate from `HELP_TIPS` (icons.js), which the audio gate
    rotates after this overlay clears.
- **Asset versioning**: `scripts/cf-build.mjs` exports
  `NEXT_PUBLIC_ENGINE_VERSION` (the commit SHA), and
  `scripts/stamp-engine-assets.mjs` publishes `public/js`, `woscillators.js`
  and `style.css` under `public/e/<sha>/` (gitignored). `engineAsset()` in
  `app/engineAssets.ts` points every URL at that prefix, and the prefix
  propagates through the module graph for free because relative specifiers
  resolve against the importing module's URL. That's why the version is a path
  and not a `?query` — a query is dropped during that resolution and would
  reach only `main.js`. Per-deploy URLs are what make the `immutable`
  cache-control in `public/_headers` safe on an unbundled 61-module engine.
  Unset locally, so `npm run dev` and a plain `next build` keep the bare paths
  and the edit-and-reload loop.
