# The transport and the views

Part of seqbaby's engineering notes (see CLAUDE.md for the index). Covers: the transport loop, clips and the arrangement, the piano roll.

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

## The song's chords (`conductor.js` + `conductorUI.js`)

The note row's `chords` button: a progression of up to 16 chords, each some
beats long, which the melodic tracks follow. Parts are written against the
key's home chord and moved as they play (`conductNotes`, called by the
transport after a step's notes are gathered); the steps stay as written.

- `state.conductor` is `{on, chords: [{root, type, beats}]}`, null until
  something is edited (opening the panel shows `startingChords` and changes
  nothing). `root` is semitones above the key, so a new key moves it all.
- A track's `follow`: `move` (the default: the part moves along the scale,
  keeping its shape), `chord`, `root`, `off`. Drum kits and buses never follow
  (`canFollow`).
- The progression counts beats from play and goes round; it does not know
  about patterns or the arrangement.
- `holdChord` is a chord held by hand (the FM-1's keys) in place of the
  progression. Runtime only, dropped when the transport stops.
- On a mix deck the deck's own conductor is the one its tracks follow. Landing
  makes it the song's; keeping both decks leaves the song's, and if that is on
  the kept tracks get `follow` off, since they were written to other chords.
- Saved as `conductor`, and `follow` per track, only when set. Strudel has no
  word for it. Builder `setConductor` / `setFollow`, MCP `set_chords`. Tests:
  `test/conductor.test.js`.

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
