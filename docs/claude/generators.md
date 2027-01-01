# Rhythm and melody generators

Part of seqbaby's engineering notes (see CLAUDE.md for the index). Covers: the dice, euclid, chance, weave, trig conditions and step probability.

## The dice (`generate.js` + `melodyGen.js`)

One roll, written into the step grid. A drum track gets a downbeat-weighted
rhythm on C2. A melodic track gets a phrase from `generateMelody`, which has no
imports and takes its `rng`, so `test/melodyGen.test.js` can hold it. It
replaced a random walk, which stayed in key but never repeated anything.

- **A motif comes back.** It is a bar long, or half a bar on a track of a bar
  or less. Up to four units make a form (AABA, ABAC ...); a repeat may move
  along the scale, and B usually keeps A's rhythm.
- **Pitches are weighted, in semitones**, not scale degrees, so the pentatonic,
  chromatic and quarter-tone scales all work: mostly steps and thirds, chord
  tones on the beat, a step back after a leap, a contour to follow.
- **The end is a cadence**: the root about two times in three, else the third
  or fifth.
- **A motif may hold one note**, for one to three beats, with nothing else
  starting inside it; the emptier the roll the likelier. The last note may ring
  to the end of the pattern.
- **Density sets the note count** (0 empty, 1 every step); the meter sets where.
- **Length** (`t.noteLength`, the same button dragged left / right) runs from
  all single steps, through a mix at the default 0.5, to long tied notes. A
  drag locks to the axis it set off along (`attachLevelDrag`'s `x`). A note
  still ends where the next begins, so a full density leaves no room for it.
- `lastEditedNote` is left on the root the phrase was built around, not on its
  last note, or repeated rolls would drift out of the register.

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
- **Throws a section moves on to by itself are in it too.** `playingSeed` is the
  seed a pass sounds; held as the section's own seed it plays the same part, so
  that is what the history holds. `noteAutoThrows` adds it as the transport
  first asks for a throw (live and playing only, not when `chanceDiceDead`), and
  `rauto` / `mauto` name which seeds were not rolled by hand: 32 of each kind
  are kept, so throwing every pass cannot push out a roll. Stepping to a
  throw sets the section to hold, or it would play something made FROM that
  seed; choosing hold keeps the throw playing.
- **Filling the history is not an edit.** `pinAutomated` (history.js, shared with
  jam and the set recorder) puts back the old `chance` when only the histories
  moved (`chanceSansThrows`), so playing makes no undo entry, no unsaved mark
  and no patch; `sessionDiff` ignores them too. The other way, `mergeSet` keeps
  what the track has thrown since (`keepThrows`), so an undo loses none.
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

## Weave: two patterns crossed (`weave.js` + `weaveUI.js`)

The button beside the chance die. A track plays its own pattern crossed with
another track's, or with another slot of its own, and nothing is written until
`write to pattern`. Four rules: `rhythm` (their hits, my notes), `notes` (my
hits, their notes), `beats` and `passes` (taking turns).

- **It is a generator**, so `stepSource.js` keeps it exclusive with euclid and
  chance, and `stepGateAt(t, idx, pass)` answers for it. What differs: its gate
  carries `from`, a whole pattern's per-step arrays, and the transport and the
  step grid read every step field from that rather than from `t`. Ties, chords,
  nudges and trig conditions come along.
- The k-th hit takes the k-th note, going round, so a melody keeps its order on
  a new rhythm. With a drum part on either side only rhythm crosses.
- An empty other pattern leaves mine as written, and the panel says so.
- `src` is a track id at runtime ("" for this track) and a track INDEX in a
  session, as `comp.source` is: `resolveWeave` runs once the tracks all exist,
  and in `mix.js`'s `refs` for a deck. `slot` -1 is whatever the other track is
  playing, and is renumbered by `movePattern`. Removing the source switches the
  weave off.
- An edit of the source redraws the tracks woven with it (`repaintWoven`, from
  `renderStepGrid`; `{woven: false}` stops two tracks woven with each other
  from redrawing for ever).
- Builder `setWeave`, MCP `set_weave`. Tests: `test/weave.test.js`.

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
