# Playing it

Part of seqbaby's engineering notes (see CLAUDE.md for the index). Covers: fill and mute scenes, the computer keyboard and vim mode, the FM-1 controller.

## Fill and mute scenes (`perform.js`)

The performance cluster (`#perf`: fill and `mutes 1 2 3 4`), on every device.
On desktop it sits on the note row (`.sq-transport__kbd-row`, the scale bar)
between havoc and code, which moved there with it: the transport's
first line is play, record, tempo, `master` and the view switch. On a phone
the rows dissolve (`display: contents`), so havoc keeps its place in the icon
row by `order`; `master`, `cue`, the track switcher, fill, the mutes and the `fm-1`
button are hidden in the transport there and sit behind an icon button, `live`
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
- **Compact tracks** (trackBar.js, the track bar's `compact` button, desktop
  and phone (phone.md has its layout there), ON by default, `seqbaby.compact.v1`): `body.sq-compact`, and every card but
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
- **On a phone the track bar shows too** (chips and `compact`; `#perf` stays in the
  live menu), sticky under the transport, scrolling sideways. And the
  transport gets shorter once the page has scrolled (`body.sq-scrolled`,
  trackBar.js's `watchScroll`, thresholds 140 / 24 apart because folding
  shortens the page): play, set, tempo and swing on a low row, with the icon
  row (undo, scale, session ... live) kept in reach under it, or beside it on
  a phone held sideways. The status line shows on a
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
record onto the playing pattern (a note is one step until its key is let go,
then as long as it was held, to the pattern's end at most: `endLiveNote`; keys
that land together are one step, and a key still down from an earlier step
stays that step's long note), plus retroactive **Capture** (32s rolling
buffer, slices back to the last 1.5s silence gap and writes a clip).

**A key let go waits for the decay** (`keyTail.js`, `DrumSynthVoice.noteOn` /
`noteOff`). The ten worklet synths with an amp decay (cartridge, contagion,
foundry, gloss, hellsine, hexop, ladder, leviathan, manifold, oracle) release a
live note once its decay has come down to the sustain, so a tapped pluck is the
whole pluck. `keyTailSeconds` reads the time off the track's params: about none
near full sustain, none with an attack over 100ms (a swell is played by
holding it) or the ladder's VCA off its envelope. A change to one of those
processors' envelope times has to be made there too. It is a message for one
note (`noteoff`), where a key let go used to release the whole synth, the
pattern's notes with it. On one voice (mono, the chord arp) a new key cuts the
tail, so a tapped line still retriggers, and letting go of a key over another
held one gives the pitch back at once. Steps are not touched: a step's length
is still its gate. `test/keyTail.test.js`.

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
`clamp(32px, (100vw - 58px) / 8, 50px)`, eight with the clip launcher's `clips`, since a flex item wraps at its full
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
controller over USB or Bluetooth. The transport's `fm-1` button (note row, desktop)
connects it. On a phone the button is in the `live` menu
(`openPerformMenu`, its `controller` row), where a tap is the same
click. The emulator opens on `contextmenu` alone, which a long press sends
on Android and iOS Safari does not.

- **Alpha, the USB path on** (`REAL_DEVICE = true`, fm1.js). The firmware
  is new on a real FM-1. A click connects to an emulator already open, else
  asks for MIDI with SysEx and waits for an FM-1 on USB; a right-click opens
  the emulator. With the flag false the button never asks for MIDI and
  `findPorts` takes emulated ports alone: a click opens an emulator in a
  window (`openEmulator`) and waits for its `Switch on`.

- **The firmware is a thin panel, both ways.** Every control is sent as its
  own MIDI event (fm1-ctrl's map: notes 53..79, encoders CC 20..26 relative,
  buttons CC 40..53), and the lights and the screen show what the studio last
  sent as SysEx (`F0 7D 53 51 cmd ...`: LEDS, TEXT by slot, KNOBS, STEPS, and
  a HELLO heartbeat the firmware answers). So what a control means is
  `fm1.js`'s, and a new mode is no reflash. `firmware/fm1/app/proto.h` and
  `fm1Proto.js` are the two ends; the test reads the header's numbers.
- **Tap goes there, hold shows what there is** (`ctl.hold`, `holdItems`,
  `tapButton`). The point of the panel is that nothing has to be guessed or
  paged to, so keep this rule for anything new. FX, ENV, EDIT, HOME, ARP, LFO,
  GLO and SEQ act when they are LET GO; held past `HOLD_MS` the screen lists
  what the button reaches and a white key goes straight to it. A hold that was
  used, or was long, does nothing on release. FX held is one menu, `fxMenu`:
  the effects on the track (white, to edit), then every stage not on it (`+`,
  to add: `addStage`, one undo step), paged with OCT like HOME's (`longList`).
  An effect put on the panel's track, from here or in the studio
  (`seqbaby:fxadded`, from `fxStageAdd`), opens its page (`onFxAdded`).
  A white key picks, once a hold; any encoder moves a cursor (`hold.pick`, by
  id, so a peer's edit cannot shift it) that is acted on when FX is let go,
  and back past the first is none. A second copy of a stage is the ADD FX
  page's. SAVE held is the other menu (`MENU_BTNS`, `saveMenu`): save, save
  then new, or new. `startNew` is `newSet` without its dialog, so over
  `hasUnsavedWork` it has to be picked twice (`SURE_MS`); `saveThenNew` blanks
  only once the save is in and nothing was edited meanwhile. EDIT held is
  the third, `editMenu`: the generators' pages, then the pattern's tools (x2,
  x4, octave, semitone, step shift), which return "stay" so the menu is up for
  another press. The pitch ones are `transposePatternEdit`: this pattern alone,
  its stacked notes too, all or none (the track head's oct buttons move every
  pattern and clamp). HOME held is
  every page, and a knob turned resets it (`resetKnob`, its `defaultValue`); GLO held is the
  mixer (`mixPage`, black keys mute); SEQ held is the other key mode
  (`keyMode`) with `patternPage`'s length / shift / copy / swing; SEL held is
  `shiftMap` drawn as a legend. What is over the knobs is one function,
  `overlay`, which also lists the pages while SELECT turns, the instruments while
  ALGORITHM turns through them (`ctl.instrAt`, `listAround`) and the choices
  while ALGORITHM picks on an ADD page. Names are spelled out (`SPELLED`,
  `CELL_NAMES`), and a turned knob is shown large with its name. **Text is 20
  characters at most** (`TEXT_MAX`): a longer footer is cut.
- **PLAY held is the pattern modes** (`playMenu`): loop or chain, switch now or
  wait, the pattern bar's two buttons. So PLAY acts when it is let go, as the
  page buttons do, or a hold would start or stop the song on its way to the
  menu. Until `HOLD_MS` it is a tap (`tappingPlay`): keys and knobs still play,
  and with another button or a step held it acts at once.
- **GENRE SONG is the compose panel's genre tab** (SAVE held; `ctl.genre`,
  `genreScreen`, `composeItems`). The shell hands the panel over
  (`seqbaby.fm1.composer`, app/ComposeChat.tsx): its families and genres, a
  `state()` and a `build(id)`. So a build is the same turn with the same
  limits, the same question over unsaved changes (`ask`) and the same review,
  whose buttons are in SAVE's menu while a song waits. Nothing is decided
  here: a rule about compose goes in the panel. A genre takes a second press,
  since a turn costs one of the account's, and NEW SONG and DISCARD do while
  a song waits (`atRisk`). Texts fit the list's 14 letters; the full genre
  name is the title line once picked (`test/genres.test.js` holds the widths).
  LOAD SONG is the same menu over the account's songs (`ctl.genre.songs`,
  `openSongs`): app/SongsMenu.tsx hands over its list and its own way of
  opening one (`seqbaby.fm1.songs`), so a template, a version and the URL go as
  they do there. Only the question over unsaved work is the FM-1's
  (`menuAsk`), since the dialog is on the other screen. The list is read again
  behind the menu, and not swapped once a song is picked.
  MY PROMPTS beside it (they add to the open song, see compose.md) is the same menu (`ctl.genre.flat`, `genreList`) over
  the account's saved prompts, sent about the open song (`send`).
- **A colour is the button a thing belongs to** (`FAMILY`, `pageColour`): its
  page's line and values, its menu, the tag on the second line, SEL's legend.
  Give anything new its family's, not one that looks nice; red is recording and
  what cannot be had back. A knob where more is more (`warms`: not a choice,
  not one with a middle) has a gradient for a bar, dim to red, and its number
  warms past 60. The colours from `COL.SOFT` up and the PAGE line are
  firmware 0.5's: `tint(new, old)` picks what an older one shows, and the
  screen of 0.4 is to stay as it was. 0.5 draws two layouts: over 32 steps it
  has no room for the page's line, so the studio puts its name back in
  SELECT's cell (`strip`).
- **From firmware 0.6 the screen is text and the key lights are the steps**
  (`drawsSteps`: only 0.5 and older are sent STEPS, `stepPicture`, and they
  are to look as they did). The firmware picks the biggest of its faces that
  fits (`text_best`); `FONT_C` / `FONT_CL` are condensed ones of ours
  (`firmware/fm1/fonts/make_font.py` writes `app/font_c.h`). Its bands have to
  meet, since a list or the grid is drawn over them and only they wipe it.
- **A light is a velocity** (`velLight`: dim, half, lit). The platform has
  those three levels; its 64-level mode takes PLAY's green light away. So in
  steps mode dim is a soft note and nothing else: a tie is shown only for the
  step being held. The playhead is lit, and out where the step is lit already.
  Step 1 is always lit, note or not, since an empty pattern lit nothing to
  start from. In keys mode the same steps and playhead show while the song
  plays, over keys that still play notes: the sixteen being heard, from
  `stepGates`, so a generator's and a weave's show as they play. The black keys
  are notes there, so they do not light for tracks.
- **The grid** (SEL + LFO, `ctl.grid`, `paintGrid`, 0.6) is every track's steps
  over the knobs: GRID, a GRID_ROW a track, GRID_HEADS. The heads are a frame
  of their own so a playing step is one short frame, and the firmware redraws
  only the cells the playheads left and came to. Steps come from `stepGates`,
  so a generator and a weave show as they play. A page's button or SELECT puts
  it away (`KNOB_BTNS`), since those ask for knobs.
- **A step held is its own page** (`ctl.steps`, `stepPage`, `STEP_CELLS`):
  the note goes on or off at release, so the hold is free. It shows after
  `STEP_SHOW_MS`, or at once when a knob is turned (`stepsShown`): a tap does
  not flash it. A later step's key
  after `STRETCH_MS` is `extendNote`; before it, both are taps. HOME / ENV /
  FX with a step held is `lockPage`: the knobs write that step of their
  automation lane (`lockKnob`, under knobRecord.js's rules: no lane where an
  lfo or a havoc pad owns it), a new lane filled with where the knob is. Each
  cell edits every held step, one undo step per knob per hold.
- **Throws** (SEL + FX, `setThrows`, `throwKey`; `throws.js`): momentary
  effects, white keys 1..8 on the drums (`isDrums`), 9..16 on the rest, black
  keys the fill. The worklet is spliced between the rack's `switchGain` and
  `gate` (`FXRack.setThrows`) while the mode is on, and is its input bit for
  bit with nothing held (`test/throws.test.js`), so the splice is silent and a
  track costs nothing otherwise. It is after the cue and sidechain taps, so
  the cue hears the track unthrown. No config: never saved, undone or shared.
  A stutter records its slice from the next step, so a short one over a rest
  repeats the rest.
- **Key pressure** (`onPressure`, `bendTo`) pushes `pressTarget` (the knob
  turned last, else the cutoff, else the second slider while the cutoff is
  open) towards its top, or down from it when it is already up, through
  `applyAutomationAtStep`. That writes the track's stored value, so `playParam`
  puts the stored value back in the same call and the song never has the bend
  in it. In throws mode it is the sweep's depth instead.
- **The TRS jack** arrives as `jack` messages (`onJack`) and plays through the
  same `kbdNoteDown` as the keys.
- **The map** (the comment at the top of fm1.js is the list): keys play the
  keyboard's track; SEQ makes the 16 white keys the track's steps (OCT pages
  them) and the black keys tracks; SEL is shift (white keys patterns, black
  keys tracks, the first three encoders pan / pattern / presets, the others
  fine; pan is the rack's `.fx-pan-pos`, `panOf`). SELECT is the pager
  (`turnPage`: two detents a page, clamped; a turn leaves the MOD, ARP,
  CHORD or SCALE page) and the screen's first cell is named for the page
  (the fx stage on a stage's page) over which page it is (`3/19`). **The
  controls do what is printed on them where that is possible**: FX is the
  effects (`IS_FX`: each stage's pages in turn, then ADD FX), HOME the SOUND page, SAVE the studio's own save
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
  value with no input behind it (`virt`: the dice's density and note length, `diceCell`);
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
  PLAY, REC (`toggleRecord`, main.js, called and not clicked: the record
  button is disabled on a phone, where the FM-1 still records); ENV, EDIT and GLO are page shortcuts
  (`JUMPS`, `jumpPage`: ENV to FILTER, again FILTER ENV, again EQ; EDIT to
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
- **ARP opens the ARP page, again the CHORD page, again the SONG page (the
  song's chords), again closes; GLO opens and closes the SCALE page**
  (`ctl.arp`: false / "arp" / "chord" / "chords" / "scale"; FX closes any). SCALE is the scale row's own controls by id (`#scale-on`,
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
- **The SONG page is the conductor** (`chordCells`, `chordKey`; see
  transport-views.md). KNOB 1 to 4 are which chord, root, kind, beats; ALGO
  the chords on / off; PRESETS what this track does with them. Both ends of a
  list are spelled out where the knob is: past the last chord it reads
  `ADD >`, under one beat `< REMOVE`, and the next click does it. The white
  keys are the key's own chords in order, sevenths an octave up, held as long
  as the key (`keyMode()` is "chords", over `ctl.mode`); stopped, the track
  plays the chord (`hearNotes`). With REC lit a key writes its chord into the
  slot shown and moves on. The steps' picture (0.5 and older) is the
  progression in beats.
  SEQ and the throws leave the page, since they want the keys.
- **WEAVE is the fourth EDIT page**: with, pattern, takes, live, write. The
  bottom line says the rule in words (`WEAVE_FOOT`), and the
  grid (0.5 and older: the picture) is the woven result while it is live.
- **LFO opens the MOD page of the knob turned last** (`ctl.mod`, `modInfo`,
  `modTurn`, `modCells`): that knob's lfo on six encoders, SELECT leaving it (shape on ALGO with
  off as the stop before the first shape, then
  amount, length or rate, phase, sync, polarity), written to `t.lfoConfig`
  as the mod row writes it, then `syncLFO`; the mod panel is redrawn and the
  edit marked once the turning stops (`modSettle`). A knob an automation
  lane owns shows the lane instead (on / off, remove), a havoc pad's says so,
  as one owner per parameter has it. A knob's name on the screen starts `^`
  with an lfo on it (`~` before 0.6, whose condensed faces end at `_`) and
  `*` with a lane (`knobMark`). Its bar is where the modulation has it, the
  studio's own second needle (`liveUnit`, modMotion.js), and the number the
  setting; a knob being turned shows the setting in both. Lanes are written by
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
- **In the mobile app Web MIDI is the app's own** (`mobile/lib/midi.dart`
  and the shim in `mobile/lib/bridge.dart`): no WebView has it, so the app
  defines `navigator.requestMIDIAccess` over the system's MIDI, with the
  midi permission reading as granted. fm1.js needs nothing for it, and must
  keep to what the shim has: the port maps, `onstatechange`, a port's
  `name` / `state` / `onmidimessage` / `send`. `test/mobileMidi.test.js`.
- **MIDI with SysEx is its own permission** (with `REAL_DEVICE` on), asked on the button's click and
  never at load: a reconnect at boot happens only when the permission is
  already granted (`seqbaby.fm1.v1`). The engine's MIDI out
  (`requestMidiIfNeeded`) is a separate access without SysEx.
- This screen's only: the mode, the page and the octave are not saved, undone
  or shared. Not built in the `?embed` frame. `window.seqbaby.fm1`.
- **The firmware** is C on fm1-base (MPL-2.0), fetched by
  `firmware/fm1/setup.sh` at a pinned commit (not a submodule: deploys clone
  this repository). **The protocol only grows** (`SQ_PROTO` stays 1): 0.2 added
  the half-lit LEDs, the track's colour, the lists, MASTER's cell, step marks,
  pressure and the jack as longer frames or new commands, which 0.1 skips.
  `hasLists()` is the check; on 0.1 half-lit goes out as dim and the studio
  says to update. `firmware/fm1/test.sh` runs the real `app.c` in fm1-base's
  host simulator; the device build needs JieLi's toolchain and runs in the
  `fm-1 firmware` GitHub Action. Not in `npm test`.
- **The emulator** (`public/fm1/`, served at `/fm1/index.html`): the same
  `app.c` in WebAssembly on fm1-base's emulator page, built and copied there
  by `firmware/fm1/emu.sh` (needs Zig, `ZIG` or fm1-base's own; committed, since a deploy does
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
- **Bluetooth** (firmware 0.3: `ble = true`, fm1-base's own stack). The panel
  advertises as `FM-1 XXXX`, a standard BLE MIDI device, and the computer's
  MIDI settings connect it; Web MIDI then lists it like a cable, so
  `findPorts` needs only to prefer the cable when both are there. The
  firmware answers on one link at a time, USB first, and its HELLO_ACK says
  which (`ctl.fw.link`); nothing is painted before that answer.
  - The link is slow and its receive queue drops what does not fit. So over
    BLE the studio keeps at most `P.BLE_WINDOW` (48) packets of three bytes
    unanswered, and the firmware counts frames back with ACK. What waits is a
    map by region (`ctl.ble.queue`), so a knob turned fast sends its latest
    value, not every one. 600ms without an answer means frames were lost:
    `checkBle` forgets what was sent and everything is said again.
  - A list is cut into short frames (`listFrames`: LIST, then LIST_MORE),
    since one long one would be the whole window.
  - Mirrors are still sent everything at once.
  - In the iOS app (not Safari, which has no Web MIDI) the system's Bluetooth
    MIDI screen connects it: `bluetoothScreen()` is there only in the app
    (`window.seqbabyApp.bluetoothMidi`, mobile/lib/bridge.dart). The `fm-1`
    button opens it when no FM-1 is found, and `#bt-midi-btn` beside it (in
    the `live` menu on a phone) opens it for any Bluetooth MIDI device; an
    FM-1 connected from either switches the panel on (`takeFm1`). Not yet run on an iPhone.
  - No pairing: any computer near enough can connect to it.
  - Tests: `firmware/fm1/app/tests/ble.txt` (the simulator's BLE link) and
    `test/fm1Proto.test.js`.
  - Run on a real FM-1 with a Mac: 0.3 connected and its hello arrived, but
    no key, knob or button did. `out3` gave every message the CIN 3, which
    USB passes on and the radio's encoder refuses. 0.4 takes the CIN from the
    status. The simulator hands BLE packets on unencoded, so `midi_to` (app.c)
    runs the radio's own encoder on each there and ble.txt expects no refusal
    (`ble_refused`). `panelHeard` (fm1Proto.js) is how the studio tells a 0.3
    over Bluetooth to update. 0.4 is not yet run over a real radio.
- Known limits: the cue's audio needs the cable; the vox's lyric is switched from its saved lyrics, not typed; fx copies and removal are the
  studio's; mix decks are not reachable; not yet run on a real FM-1.
