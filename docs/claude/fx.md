# The signal chain and the fx rack

Part of seqbaby's engineering notes (see CLAUDE.md for the index). Covers: the per-track chain, the rack's order, and every rack stage: bitcrush, reverb, prism, vocoder, repeat, fuzz gun, the worklet stages, NAM, the analog filter models.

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
- `fxRack` — `FXRack`, serial chain in this order: **gain → vinyl → cassette → fuzz → distortion → overdrive →
  ring mod → wave shaper → crush → auto-wah → mutant → chorus → phaser → flanger →
  pitch shift → harmonizer → talk box → vocoder → repeat → tape stop → fuzz gun → resonator → rotary → prism → nam → ott → granulator → pan → delay → tape echo → shimmer → reverb → pump**. `defaultFxConfig()` keys match. That is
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

Fourteen rack stages that share one path through the app, so a fifteenth is a table
entry and a processor rather than fifteen files of wiring:

| stage | what it does | clock / notes |
|---|---|---|
| `distortion` | five models (soft to evil) under an input, a drive, a shape and a contour | |
| `overdrive` | six amp styles, bass / mid / hi, a speaker simulation | |
| `mutant` | a resonant ladder and a VCA a side, both moved by an envelope follower and an LFO | clock |
| `tapestop` | the track slows to a halt and spins back up, every N bars landing on the bar line, or on the `brake` knob | clock |
| `pump` | the level shaped on the beat: duck, gate, saw, ramp, trance | clock |
| `resonator` | up to eight tuned comb strings the track strikes, on its notes or fixed, stacked by a chord select | notes |
| `harmonizer` | two pitch-shifted voices, in the song's key on the track's notes, or fixed semitones | notes + scale |
| `ott` | three bands (split so they always sum back) compressed down above -20dB and up below -32dB | |
| `flanger` | two analog delay lines swept against the track, regeneration, a long delay for doubling | |
| `granulator` | a cloud of up to 40 grains read from the last five seconds of the track, free or on the grid, with a freeze | clock |
| `rotary` | a horn and a drum spinning with a rotor's inertia, level and doppler per mic | |
| `tapeecho` | a tape loop, three playback heads at 1, 2 and 3 times the time, wear and saturation inside the loop | clock |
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
- **One Blob URL registers all of them** (`loadWorkletStages`, from
  `loadWorklet()`); each processor is wrapped in its own block so their
  helpers cannot collide, after a shared prelude (`STAGE_PRELUDE`: the step
  clock, a notes queue, the selects, `tick()`).
- **The clocked processors count frames with the worklet's `currentFrame`**,
  as repeat.js does: the clock's times are the context's, and a frame count
  from when the node was made is off by however long the context had been
  running. The fuzz gun had that bug and looked right only because it
  free-runs at 120 when no clock syncs it.
- **The distortion is after the Steinberg / Spectral Design Distortion** of the
  same days as the overdrive, from its manual page: Input and Output -24..0dB,
  Shapes (linear, non-linear 1, non-linear 2 the strongest), Contour ("a
  selective low pass filter"), Drive, the defaults its panel shows, and five
  factory presets that are algorithms, so they are the `model` select. That
  contour UP is darker is a reading, not stated; the curves are ours. Unlike
  the original the level is made up, as the overdrive's is (the same
  path, makeup and duck on a swap). `drive` is 20 to 60dB of push (the
  overdrive's 9 to 49): at 0 to 40 the default left a quiet track nearly clean.
  Most of what is under 500Hz is held out of the curve (`CUT`), or a bass note
  takes the whole clip and only comes out louder. Check a change on a synth
  note, not a sine: a sine cannot show that. It runs at 8x for that, where the
  overdrive is fine at 4x.
- **The overdrive is after the Steinberg / Spectral Design Overdrive** of
  Cubase's VST and SX days: Factory Styles, Speaker Simulation, Bass / Mid /
  Hi, Drive, Input, Output, with the ranges its manual page gives (all
  ±15dB) and the drive its panel shows. The manual calls it a guitar amp
  emulation, and the SX one says its six styles are different algorithms; the
  names of ours are our own (none of its are kept), and every circuit and figure here
  are ours. A style is a bass cut and a peak in front of the curve, the
  curve, a lowpass after. It runs at 4x, brought down through a 4-pole IIR and
  not a linear-phase FIR: the rack's dry path runs beside the node, and an
  FIR's dozen samples of delay would comb a half-wet mix in the mids. The
  makeup follows the track's own peak (`env`, slow to fall) and asks what the
  curve does to a sine that loud, so any track comes out near the level it
  went in. Made up to one fixed level, a hot bass came out 5dB down and a
  quiet one 10dB up. Every curve is 0 at 0, and a change of
  `style` ducks for a few ms around the swap.
- **The mutant is after the Mutronics Mutator**: two channels, each a lowpass
  and a VCA, both reachable by an envelope follower (`follow`, or `gate`, which
  opens fully over a threshold with hysteresis) and an LFO. From
  the manual of Softube's version: the follower's two modes, attack to 2s,
  release to 5s, the LFO's 0.1 to 100Hz and its triangle, square and two ramps,
  the env sweep's centre zero, a VCA after the filter on the same envelope, a
  filter that self-oscillates. Reasoned: the ladder and its slope, the cutoff
  range, every depth, `sens`. Ours: `drive`, sync, `random`, `sides` linked (the
  box has an envelope a side), and `width` as a phase where the box has a link
  switch, normal or inverted (0 and 1 here). Not here: its external input, the
  envelope keyed by another sound.
  The ladder is zero-delay at 2x with its clip on the input node, and has no
  latency. `reso` oscillates past about 0.93; after half a second of quiet the
  loop gain is capped under that (`hold`), so a whistle always dies. The LFO
  is at +1 when the filter is open AND the VCA is up. On sync its phase and its
  random values come from the step clock, so a song repeats itself.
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
- **The granulator's grains are fixed when they start** (place, speed,
  direction, pan, window, level): a knob move is heard from the next grain
  on, so nothing zips. Free, they start `density` times a second, jittered
  by `spray`; on `sync`, one per note value, `position` and `spray` in whole
  steps, and the grain's random numbers are hashed from the grid, so the same
  song shuffles the same way.
- **Its freeze waits for the grains already running.** They read against a
  moving write head, so the ring goes on being written until the last ends,
  then fades out over 5ms; frozen grains read back from the head's place at
  the freeze. On from the start, it holds after the first second it hears.
  With the transport stopped a frozen cloud starts no more grains until play
  (`onStop`), or it would never end.
- **Its level**: grains reading the same audio add as amplitudes, scattered
  ones as power, and each grain's gain is a blend of the two (`same`). `fbk`
  tops out at 0.8, under the most a lone grain is turned up (1.2), and `loop` turns it down
  further where grains share a delay (sync, a small spray) and would add up in
  phase round it: without that a synced cloud at full `fbk` never died.
  Sparse short grains are quieter than the track, by design. The ring is
  allocated on the first sound that reaches the stage: every rack has the
  node, few use it. Pitched-up grains are not band-limited, so bright material
  two octaves up aliases.
- **The tape echo's time is a motor.** The delay runs to a new length at a
  limited speed (half to double on the farthest head that is on), so the tape
  is heard bending, and then sits exactly on the note value; wow is added on
  top. With no clock it keeps the last tempo heard, 120 before any. A time that
  would run off the tape (6.2s for head 3) is halved until it fits.
- **Its loop**: heads summed and divided by how many are on, 2-pole lowpass,
  1-pole highpass, `repeats` (x1.22: past the filters' losses near 0.87), tanh.
  `drive` turns the track up into the tape and never the loop, so the trail's
  length is `repeats`' alone. Once the input has been quiet for 4s the loop gain
  is capped at 0.8, so a howl always dies: mute, stop and an empty section need
  nothing told. `feed` scales only what goes on the tape. `ping` puts the input
  mostly on the left line and crosses the feedback. Hiss follows the level on
  the tape. After the Space Echo's layout; no figure is measured from one.
- **The shimmer's climb is highpassed and lowpassed** inside its loop, and
  fed into the tank along a vector that is not a mode of the Hadamard mix: a
  uniform vector only ever visits two lines, and DC went round and locked up.
- Reasoned, not measured against any unit. `test/workletStages.test.js`
  renders each processor in Node: silence, bounds at every knob up, and what
  each one claims (the distortion's models, shape, contour and level, the overdrive's styles, tone, speaker, level, latency, aliasing and tail, the mutant's slope, follower, gate, LFO and whistle, the stop's pitch and silence on the bar line and the
  brake, the duck and the gate, the strings' pitch, a fixed fifth and a
  scale third, OTT up / down / flat, the rotor's tremolo, the shimmer's climb
  and death, the vowels and the step sequence, the flanger's notches, sweep,
  polarity, width, howl and range change, the granulator's latency, level, pitch, grid, freeze and tail, the tape echo's
  heads, bend, darkening, runaway and its end, throw and ping).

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
