# The mix, the playlist and the cue

Part of seqbaby's engineering notes (see CLAUDE.md for the index). Covers: mix decks and the crossfader, the playlist and automix, the headphone cue.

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
