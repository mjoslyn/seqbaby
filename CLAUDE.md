# seqbaby

Multi-engine browser step sequencer. A hand-written vanilla Web Audio engine
(Mutable Instruments Plaits via `@vectorsize/woscillators`, Tone.js drum/synth
recipes, worklet models of the silverbox / contagion / hexop plus seventeen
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

## The notes, by area (`docs/claude/`)

This file is the map and the rules that apply everywhere. How each part
works, and why it is the way it is, is in `docs/claude/`, one file per area.
**Read the area's file before changing code in it** (grep it for the module's
name), and when a change makes a note wrong or adds something a later reader
needs, update that file in the same commit. Notes go in the area file, not
here: this file is loaded into every session, so it stays short. Where a
note says "see the X section", X is a heading in one of these files.

| file | read it before touching |
|---|---|
| `docs/claude/fx.md` | the per-track chain, the rack's order, and every rack stage: bitcrush, reverb, prism, vocoder, repeat, fuzz gun, the worklet stages, NAM, the analog filter models |
| `docs/claude/instruments.md` | voice types, the engines catalog, and every engine: ladder, oracle, aurora, hellsine, cartridge, gloss, creature, manifold, foundry, leviathan, trellis, silverbox, contagion, hexop, guitar, bass, subby, drone, vox, breath, lancet, halo, siege, squall, granular, the sampler, the sampled instruments, freesound |
| `docs/claude/generators.md` | euclid, chance, weave, trig conditions and step probability |
| `docs/claude/transport-views.md` | the transport loop, the song's chords (the conductor), clips and the arrangement, the piano roll |
| `docs/claude/mix.md` | mix decks and the crossfader, the playlist and automix, the headphone cue |
| `docs/claude/modulation.md` | the knob layer, LFOs / automation / macro pads, fx buses and sends, the master chain, p-lock |
| `docs/claude/performance.md` | fill and mute scenes, the computer keyboard and vim mode, the FM-1 controller |
| `docs/claude/phone.md` | the mobile layout, the phone clip launcher, the account bar on a phone |
| `docs/claude/sessions.md` | liveSet / mergeSet and the audition, jam, undo / redo, recorded live sets, bounce |
| `docs/claude/timing.md` | the rules that keep the transport in time and click-free |
| `docs/claude/code.md` | Strudel (the code drawer), songBuilder.js and the MCP server |
| `docs/claude/compose.md` | the compose panel, jobs, limits, models, the planner, polish, the listen, the record, the genre picker |
| `docs/claude/shell.md` | the server surface, Cloudflare (D1, R2, Durable Objects, auth), admin and plans, the homepage and explorers, the song player, previews, the patch bay, likes, avatars, the share card, installing, song versions, tags, templates, song names |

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
│   ├── prompts/               saved prompts: the chips over both compose boxes, and the one list they and the FM-1 read
│   ├── JamPanel.tsx           the jam room: who is in it, the connection (a WebSocket to workers/jamRoom.ts), the invite link. The engine half is public/js/jam.js
│   ├── shareCard.ts + shareCopy.js  the link preview, and its sentences (who shared what)
│   ├── api/share/route.ts     anonymous ?s=<slug> share endpoint
│   ├── api/patch/[id]/route.ts  a public patch's config, for a homepage patch card to play
│   ├── api/bounce/route.ts    starts a server render of a song; api/bounce/status polls one
│   │                          (its file goes in and out through worker.ts)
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
│   ├── bounceJobs.js          a server render's limits and request checks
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
                             0014_playlist_share.sql: a saved playlist's share id;
                             0015_prompts.sql: saved prompts)
├── worker.ts                  the Worker's entry: OpenNext's handler + the jam socket route + the Durable Objects
├── workers/                   jamRoom.ts (a jam room), composeJob.ts (a compose turn, and the usage limits),
│                              bounceJob.ts (a song rendered on the server to a file behind a link)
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
├── mobile/                    the iOS/Android app (Flutter): the studio in a WebView, plus
│                              native share sheet, downloads, audio session, app links, Web MIDI.
│                              lib/bridge.dart is the injected seam; see mobile/README.md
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
- `throws.js` — the FM-1's momentary effects (stutter, chop, sweeps, mute): one
  AudioWorklet spliced into every rack only while its throws page is open. No
  config, never the song's. See the FM-1 section.
- `fuzzgun.js` — the fuzz gun: the track fired as shots of octave fuzz on
  the transport's grid, each with a falling zap, one AudioWorklet rack
  stage clocked as repeat.js is. See the fuzz gun section below.
- `fxStageSpecs.js` / `stageSources.js` / `workletStages.js` — thirteen rack
  stages on one path: distortion, overdrive, tape stop, pump, resonator, harmonizer, ott, flanger,
  granulator, rotary, tape echo, shimmer, talk box. `fxStageSpecs.js` is what each one is, as data (knobs,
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
- `lfoTrig.js` — the note times a retriggered LFO counts from. Pure; tested in
  `test/lfoTrig.test.js`.
- `automation.js` — per-step parameter automation (`AUTOMATION_TARGETS`).
- `trackSleep.js` — a track that has gone silent is taken out of the audio
  graph until its next note. **No imports**; tested in
  `test/trackSleep.test.js`. See the clicks and timing section.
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
- `keyTail.js` — a live key let go waits for the sound's decay before its
  release, a note at a time. Pure; tested in `test/keyTail.test.js`.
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
  Engines with a preset table (hexop voices, guitar / bass / subby tones, the
  analog patches in `ANALOG_PATCHES`, from engineData.js) get a section of preset cards (the `presets` chip, and a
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
  track, with fill and the mute scenes, pinned under the pattern bar, and
  the `compact` toggle. On a phone too, without fill and the scenes. See the fill and mute scenes section.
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
- `bounce.js` / `offline.js` — a pattern or the song rendered to WAV, with
  stems: a second engine in a hidden frame on an OfflineAudioContext, driven a
  slice at a time with the engine's timers on audio time (`offline.js`).
  Also the server render for a link. See docs/claude/sessions.md.
- `clipPad.js` — the clip launcher on a phone: tracks across, patterns down,
  a full-screen sheet. See docs/claude/phone.md.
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
- `voiceFilter.js` — the filter inside each of drift's and snarl's pool
  voices, one AudioWorklet node a voice. See "The filter inside drift's and
  snarl's voices" in instruments.md.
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
- `squall.js` — **squall**, the drum machine voice on the plan of the Tempest:
  two oscillators and two digital hits (made from formulas), feedback into a
  4-pole lowpass, a highpass, a pitch bend either way, drive and squash on the
  sum, six voices, in one AudioWorklet. See the squall section.
- `ladder.js` — **ladder**, the two-oscillator semi-modular after the Moog
  Grandmother: hard sync and linear FM, a mixer that overloads, the 4-pole
  feedback ladder with the saturator in its loop, one ADSR, a modulation
  section on a wheel, a highpass and a spring reverb, in one AudioWorklet. See the ladder
  section.
- `oracle.js` — **oracle**, the poly analog after the Prophet-6: two
  morphing VCOs with slop, a sub, noise, an ADSR, a drive on the summed
  voices and a stereo chorus, six voices in one AudioWorklet. See the oracle
  section.
- `aurora.js` — **aurora**, the pad synth: two morphing wavetable layers in
  a detuned swarm, tuned air, a stereo ladder a voice, swell shapes fitted to
  the note's length, an ensemble and a shimmering space, eight voices in one
  AudioWorklet. See the aurora section.
- `hellsine.js` — **hellsine**, a sine torn through a pedal chain: sines
  folded per voice, then on the sum a fuzz / clip / octave stage, a
  crusher, feedback around the drive, a gate keyed on the input and a
  mono-safe width, in one AudioWorklet. See the hellsine section.
- `cartridge.js` — **cartridge**, the chiptune voice: a console's sound chip,
  two pulses, a 4-bit drawn wave and a noise register, with chord arps,
  sweeps, stepped volume and an echo, in one AudioWorklet. See the cartridge
  section.
- `gloss.js` — **gloss**, the hyperpop synth: a supersaw swarm, FM plastic,
  a sub and noise, each note bent, stuttered in time and climbing, then a
  vowel, a three-band squash, a crusher and a sparkle on the sum, in one
  AudioWorklet. See the gloss section.
- `creature.js` — **creature**, a flock of tiny sounds: up to 48 creatures a note,
  each calling on its own clock (a ping, a chirp, a buzz, a drop), flying
  toward the note or away from it and falling into step, in one AudioWorklet.
  See the creature section.
- `manifold.js` — **manifold**, a wave-scanning polysynth: two oscillators
  moving through banks of eight waves, each bent by two chained mutators, a
  third oscillator, ring mod, two filters and two envelopes, eight voices in
  one AudioWorklet. See the manifold section.
- `foundry.js` — **foundry**, the machine synth on the plan of the Monomachine:
  one voice (or six), eight swappable machines (swarm, pulse, stack, chip,
  table, fm, strike, throat) that share three sliders, a base + width band
  filter, an amp with a hold and a sample rate reducer, in one AudioWorklet.
  See the foundry section.
- `leviathan.js` — **leviathan**, the wavetable bass monster on the plan of
  Massive: three wavetable oscillators (two in unison, one a mono floor), a
  warp, a modulation oscillator, feedback, two filters in series or parallel
  and a synced wobble with eight steps, six voices or one, in one
  AudioWorklet. See the leviathan section.
- `trellis.js` — **trellis**, a chord synth: one note becomes a chord in the
  song's key, voiced by a dial, held / strummed / harped / arpeggiated /
  stabbed, with a bass on the root and nine engines (analog, fm, reed, pulse, super, organ, sync, pluck, choir), in
  one AudioWorklet. See the trellis section.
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
- `weave.js` / `weaveUI.js`: a track's pattern crossed with another one,
  live (their rhythm with my notes, and so on). `weave.js` is the crossing,
  pure; `weaveUI.js` the track and its panel. See generators.md.
- `conductor.js` / `conductorUI.js`: the song's chords, which the melodic
  tracks follow as they play. `conductor.js` is the arithmetic, pure;
  `conductorUI.js` the `chords` button's panel and what the transport asks.
  See transport-views.md.
- `melodyGen.js` — the phrase a melodic track's dice rolls (`generate.js`
  writes it): a motif, repeated, sequenced or answered, then a cadence. **No
  imports**; tested in `test/melodyGen.test.js`. See generators.md.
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
                       #   the vox and its phonetic reader, the breath, the lancet, the halo, the squall, the prism, the repeat, the fuzz gun, the throws, the worklet stages, the vocoder,
                       #   the ladder, the oracle, the aurora, the hellsine, the cartridge, the gloss, the creature, the manifold, the foundry, the leviathan, the trellis, the nam stage, the arrangement, the piano view's notes, the conductor, the weave,
                       #   the data layer's access rules, auth, the Supabase importer,
                       #   the compose turn's polish pass and hearing notes, the OpenRouter client)
npm run compose:eval   # a fixed set of compose turns, run and scored (real tokens; see the compose section)
npm run mcp            # the MCP server on stdio (mcp/server.mjs) — an agent writes songs
```

Nothing has to be configured to run locally: `next dev` gets the Worker's
bindings from wrangler's local simulation (`initOpenNextCloudflareForDev` in
next.config.mjs), so D1 and R2 work with nothing deployed. The Durable
Objects do NOT: that simulation does not load `worker.ts`, so jam rooms,
compose jobs and a bounce's server render (and the `/api/jam` socket route
and the bounce file routes, which are `worker.ts`'s) only
work under `npm run preview`, the real Worker build. Everything else works
under `next dev`. Run `npm run db:migrate:local` once first, or every page that reads
the database comes up empty (they never throw). Secrets go in `.dev.vars`
(see `.dev.vars.example`); auth email is written to a file under `.wrangler/`
by the local email simulation, and the path is printed in the dev log. The
engine modules themselves (`public/js`, the tests, the MCP server) need no
env.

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
`glide, swing, density, noteLength, speed` (`density` is the
dice button's fill level — how full `randomizeMelody` rolls; drag the dice
up/down, or left/right for `noteLength`, painted by `paintDiceDensity`),
`euclid {on, pulses, steps, rotate, gate, accent}` (the euclid generator; `on`
is live mode — see below), `weave {on, rule, src, slot}` and `follow` (what it
does with the song's chords),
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
midi, scale {active, root, mode}, conductor {on, chords}, activePattern (the SCENE, see the clips
section), patternMode ("repeat"|"chain"|"arrange"), patternSwitchMode
("immediate"|"finish"), queuedPattern, patternRepeats[32], patternMeters[32]
({num,den} time signatures), chainBarCount, arrBar / arrRecord / arrRecBar
(arrange mode's bar and the recorder), view ("groove"|"clips"|"arrange", not
saved)` — plus runtime slots added by the unlock architecture
(`woscLoad, _keepAlive, _outputRunningSince`) and `_arrOrigin` / `_nowTick`
(the arrangement view's playhead).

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
  `chanceGen.js`, `melodyGen.js`, `sessionFormat.js`, `historyStore.js`, `songBuilder.js`,
  `miniNotation.js`, `strudel.js`, `arrangement.js`, `mixPlan.js`, `songThumb.js`, `patternPicture.js`, `rollNotes.js`, `eqDraw.js`, `conductor.js`, `weave.js` and `voxPhonetic.js` must stay importable from Node** — no DOM, no Tone, no `window`. The tests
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
  `drone.js`, `vox.js`, `breath.js`, `lancet.js`, `halo.js`, `siege.js`, `squall.js`, `ladder.js`, `oracle.js`, `aurora.js`, `hellsine.js`, `cartridge.js`, `gloss.js`, `creature.js`, `manifold.js`, `foundry.js`, `leviathan.js`, `trellis.js`, `voiceFilter.js`, `crusher.js`, `reverb.js`, `prism.js`, `repeat.js`, `fuzzgun.js`, `throws.js`, `stageSources.js`,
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
  or the song builder and the MCP resources will not know it. Its panel's
  markup is `sq-param-group sq-panel sq-param-group--<name>`, one `<div>` a
  section; the shared `.sq-panel` CSS lays it out, so it needs only a
  `border-color` rule (see phone.md).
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
- The master chain takes no LFO, lane or macro pad (no track owns it). A
  send does, for the first four buses.
- The fill button has no key.
- Bounce renders offline where `OfflineAudioContext.suspend` exists; Firefox
  records in real time. The server render has not been run on a deploy.
- On a phone the clip launcher is the only view besides groove: no
  arrangement, piano view or mix.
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
- `app/EnginePreload.tsx` emits `modulepreload` for all 141 modules listed in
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
