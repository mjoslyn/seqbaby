# Voices and instruments

Part of seqbaby's engineering notes (see CLAUDE.md for the index). Covers: voice types, the engines catalog, and every engine: ladder, oracle, aurora, hellsine, cartridge, gloss, creature, manifold, foundry, leviathan, trellis, silverbox, contagion, hexop, guitar, bass, subby, drone, vox, breath, lancet, halo, siege, granular, the sampler, the sampled instruments, freesound.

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
guitar, the bass, subby, the drone, the vox, the breath, the siege, the lancet, the halo, the ladder, the oracle, the aurora, the hellsine, the cartridge, the gloss, the creature, the manifold, the foundry, the leviathan and the trellis are the odd ones out — AudioWorklet models that handle
their own voicing (the silverbox, subby and the siege are mono, deliberately; the rest
polyphonic, the ladder by a switch). See their
sections below. The guitar, bass, ladder and oracle keep their old Tone builders in voices.js
(`buildPluckGuitarVoice` / `buildPluckBassVoice` / `buildLadderVoice` / `buildOracleVoice`) purely as worklet fallbacks.

| key             | builder               | pool | character |
|---|---|---|---|
| `dm:silverbox` | `buildSilverboxVoice` | mono | acid-box circuit model, AudioWorklet (`silverbox.js`) |
| `dm:contagion` | `buildContagionVoice` | 8 (internal) | digital multi-filter architecture, AudioWorklet (`contagion.js`) |
| `dm:hexop`     | `buildHexopVoice`     | 16 (internal) | 6-op FM, AudioWorklet (`hexop.js`) |
| `dm:snarl`     | `buildSnarlVoice`     | 4 | saw + ultrasaw + PWM pulse + metalized tri + sub, growl soft-clip → its own filter (voiceFilter.js) |
| `dm:ladder`    | `buildLadderWorkletVoice` | 6 (internal), or mono | two-oscillator semi-modular after the Moog Grandmother, AudioWorklet (`ladder.js`) |
| `dm:drift`     | `buildDriftVoice`     | 6 | DCO + sub + noise → HPF → its own filter (voiceFilter.js) → baked-in chorus |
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
| `dm:aurora`    | `buildAuroraVoice`    | 8 (internal) | the pad synth: two wavetable layers, tuned air, swells fitted to the note, ensemble and space, AudioWorklet (`aurora.js`) |
| `dm:hellsine`  | `buildHellsineVoice`  | 6 (internal), or mono | a sine through fold, fuzz, crush, feedback and a gate, AudioWorklet (`hellsine.js`) |
| `dm:cartridge` | `buildCartridgeVoice` | 8 (internal), or mono | a console's sound chip: two pulses, a 4-bit wave, a noise register, chord arps, sweeps, echo, AudioWorklet (`cartridge.js`) |
| `dm:gloss` | `buildGlossVoice` | 8 (internal), or mono | the hyperpop synth: supersaw swarm, FM plastic, sub, noise, bends, timed stutters, vowels, a 3-band squash, AudioWorklet (`gloss.js`) |
| `dm:creature` | `buildCreatureVoice` | 6 flocks (internal), or one | up to 48 tiny callers a note, gathering on it or scattering, coupled clocks, AudioWorklet (`creature.js`) |
| `dm:manifold`  | `buildManifoldVoice`  | 8 (internal), or mono | wave-scanning oscillators through chained mutators and two filters, AudioWorklet (`manifold.js`) |
| `dm:foundry`   | `buildFoundryVoice`   | mono, or 6 (internal) | the machine synth: eight machines behind one band filter and amp, rate reducer, AudioWorklet (`foundry.js`) |
| `dm:leviathan` | `buildLeviathanVoice` | mono, or 6 (internal) | wavetables in unison over a mono floor, warp, mod osc, feedback, two filters, a synced wobble, AudioWorklet (`leviathan.js`) |
| `dm:trellis`   | `buildTrellisVoice`   | 16 (internal) + a bass | a chord synth: one note in, a voiced, performed chord out, AudioWorklet (`trellis.js`) |

### Patches for the five that had none (`ANALOG_PATCHES`, engineData.js)

The silverbox, the contagion, snarl, drift and tines. One table, engine key ->
`{ names, describe, tone }`, where a tone is plain track params, because these
engines share the four sliders and the osc rows instead of owning a prefixed
panel. The picker, render.js's menus (one loop) and the song builder's
`PANELS` all read it. Snarl, drift and tines have no panel, so their menu sits
in a group of its own (`PATCH_PANEL`, studioMarkup.ts; `t._patchGroupEls`).

- A tone sets every control its engine has, or the last sound stays behind.
- A patch sets the filter inside the voice on snarl and drift (below), never
  the TRACK filter, which is the person's own.
- The silverbox's stay under `silverboxWhistle`'s limits.
- Tines' `harm` is the modulator ratio, 0.5 + 5 x harm: 0.1, 0.3, 0.5, 0.7
  and 0.9 are in tune. `timb` (bite) scales the velocity's index inside the
  trigger. It used to be written on the synth only, where the next note
  overwrote it, so the knob did nothing; the middle still sounds as it did.
- `presetOf` scores a track on what a patch moves off the engine's defaults,
  or an untouched contagion (most of a patch IS the defaults) reads as one.
- `test/analogPatches.test.js`.

### The filter inside drift's and snarl's voices (`voiceFilter.js`)

One small AudioWorklet node per voice of the pool, between the oscillators and
the amp envelope, with an envelope of its own. The track filter is one filter
for the whole pool, so a new note moved it on the notes still ringing.

- `VOICE_FILTERS` (engineData.js) is the table: engine -> key prefix (`drf`,
  `snf`), mod namespace (`drift_cut`, `drift.cut`), controls. The defaults,
  LFO and lane targets, render.js's wiring, the song builder's panel and the
  voices all read it; the markup is held to it by `test/voiceFilter.test.js`.
- **Drift** is a 4-pole ladder with the feedback solved in the same sample.
  **Snarl** is a 2-pole state variable (lp / bp / hp) behind a drive whose
  push grows with the resonance, at twice the sample rate.
- **Wide open is a wire.** Cutoff 1, no resonance, no downward envelope (and
  on snarl lp with no drive) copies the input through, so a song from before
  the filter sounds the same: bounced against the older engine the difference
  was under 1e-6. Keep the defaults there. Leaving the wire is a 3ms fade.
- **A note is AudioParam events** (`trig`, `gate`, `note`, `vel`), not a
  message: sample accurate, and the same in an offline bounce. `trig` counts
  up, so a restrike under an open gate is still seen. The voice cancels what
  an earlier note had scheduled past the new one.
- Cutoff follows the keyboard by half, centred on C4, fading out near the top
  of the knob. Velocity scales the envelope's reach.
- The existing `decay` and the fixed amp release are untouched: the panel's
  envelope moves the filter only.
- A filter asleep (its gate shut for 2.5s) costs nearly nothing. Working, a
  voice was 0.4% (drift) and 1% (snarl) of a core here.
- With no worklet the voice gets a plain lowpass on cutoff and resonance.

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

A two-oscillator semi-modular, modelled on the Moog Grandmother's signal path.
It is the third engine under this key: first three Tone oscillators into a
waveshaper, then a Minimoog model (three oscillators, two contours). Songs from
both are migrated, below.

```
OSC 1 ──┬────────┐
  │sync │lin fm  ├─ MIXER ─▶ LADDER VCF ─▶ VCA ─▶ HIGHPASS ─▶ SPRING ─▶ out
  ▼     ▼        │ (overloads) ▲ 24dB/oct  ▲      1-pole      REVERB
OSC 2 ───────────┤             │           │
NOISE ───────────┘             └── ADSR ───┘
MODULATION x MOD WHEEL ─▶ pitch amt · cutoff amt · pulse width amt
```

**From the manual**: two oscillators with triangle / saw / square / narrow
pulse, osc 1 at 32' to 4' and osc 2 at 16' to 2' (its MIDI table says 32' for
osc 2, its text and panel do not), osc 2 tuning +/-7 and "greatly increased"
with sync on, hard sync of osc 2 to osc 1, linear FM into osc 2, white
noise, a mixer that starts to distort past one o'clock, the 24dB ladder, a bipolar envelope
amount, one ADSR, the VCA switch (KB RLS uses the envelope's release), tracking at
off / 1:2 / 1:1, the spring after the VCA, the modulation section's three amounts
scaled by the wheel, its 0.07Hz..1.3kHz range, last-note priority and multi
trigger off by default, the 6dB highpass and a spring reverb. **Ours, not
measured**: every envelope time, the depth at the top of each amount knob, how
far sync widens the tuning (three times), the cutoff law (30Hz to 20kHz; the
machine says 10Hz), the mixer's curve (a CP3 by reputation), the spring's
tuning, and where the highpass sits (it is unpatched on the machine; the
manual's tip puts it between the filter and the VCA, which for a linear filter
is where it is here). Poly mode, velocity as a level, drift as a knob, all five
footages on both oscillators, and sample and hold on the wave switch (a jack on
the machine) are not on the machine.
The VCA's drone position is there, but it starts at the first note rather than at
power-up, and it has ways to stop.

- **The pulse is 17%**, which is what Sound On Sound measured (as quoted in a search
  excerpt), not the manual's 25.
- **Hard sync is band-limited where it happens.** When osc 1 wraps partway
  through a 2x sample, osc 2 restarts at that fraction, and the step it makes
  (whatever height that is) gets a polyBLEP residual on both sides. The side
  before it is why osc 2's output runs one 2x sample late. Aliases on a C6 sit
  38dB or more under the note.
- **The cables are knobs**: `ldrenv2`, the envelope to osc 2's pitch (up to
  three octaves; with sync on, the sync sweep), and `ldrfm`, osc 1 into osc
  2's linear FM, which stops at zero rather than going through it.
- **One envelope**, attack 1ms..10s, decay (the track slider) and release
  6ms..12s, exponential in the knob. The attack aims at 1.25 and clamps. It
  moves the filter by up to five octaves; the machine's knob is bipolar, ours
  is the morph slider (0..1, so a lane or an LFO on it reads the same as on
  any engine) with `ldrenvpol` for the direction. **`ldrvca` "gate"** is the
  panel's KB RLS: the VCA follows the key and lets go at the release time, the
  envelope left to the filter.
- **`ldrvca` "drone" latches.** The first note opens the VCA and it stays open:
  the step's end releases the envelope (the filter closes) and not the volume,
  and the next note glides the pitch and fires the envelope. It plays mono
  whatever `ldrmode` says, or six latched voices would never come back. What
  ends it: a stop, a live key let go, mute / solo / a clip off and a section
  with no notes (`releaseHeld`, as the drone engine), and leaving drone, all
  at the release time. `releaseHeld` posts `letgo`, which drops only the notes
  due from that moment on: `off` drops every queued note, including one due
  before a section change. A drone let go keeps its own VCA for the fade
  (`tail`), so switching to `env` in the middle of it has no step. In mono, the
  keys let go in one block are all taken before the pitch looks for the next
  held one (`toHeld`), or a chord walked down its notes as it ended and the
  drone was left on the wrong one. Velocity slews over 3ms on a ringing voice.
- **The modulation section is one free-running oscillator** for all voices.
  The amount knobs do nothing until the wheel (`ldrmod`) is up. At the top:
  pitch an octave either way, cutoff four, width 0.45. The default pitch amount
  (0.05) makes the wheel alone a vibrato. The pitch and width follow it every
  2x sample and the cutoff every host sample, so an audio rate is filter FM.
  `ldrmoddest` "osc2" is the cable into osc 2's own pitch input: the one to
  use with sync.
- **The mixer overloads, and leans**: a tanh held off centre, so there is a
  2nd harmonic in it, then the filter's input pair. The envelope and the
  DC blocker take the offset back out.
- **The filter** is the feedback ladder with the saturator in its loop, as it
  was: `5.3 x emphasis` of loop gain, whistling from just under 0.75, half
  emphasis thinning the fundamental about 8dB. A -80dB noise floor starts the
  whistle with every oscillator off. `ldrkbd` is off / half / full around
  middle C; at full the whistle plays in tune.
- **The spring** (`ldrspring`, dry to all wet) is two delay loops, 33 and 41ms,
  each with 28 stretched first-order allpasses in it, so every trip smears the
  lows ahead of the highs. It takes the sum of the voices. It rings on after
  the last note until it is under -100dB for a quarter of a second, and then
  the processor is digital silence again. Off, it costs nothing.
- **Mono** (`ldrmode`) with `ldrprio` last / low / high and `ldrtrig` single /
  multi. Poly is six voices stolen quietest first, and the default, since the
  catalog says `poly: true` and songs have chords on it.
- **Controls**: the four sliders are CUTOFF / RESO / ENV AMT / DECAY. The bank
  keeps its old unprefixed keys (`osc1wave`, `osc1range`, `osc2freq`,
  `noise`); the rest is `ldr` + short key -> `ladder_<short>` /
  `ladder.<short>` from `LADDER_NUM_CTLS` / `LADDER_SEL_CTLS` in
  engineData.js. The mixer row hides its third and fourth sliders. Fifteen
  patches via `ladderTone(name)`, complete. The markup is `LADDER_PANEL` in
  `app/studioMarkup.ts`.
- **Songs from before** (sessionFormat.js) are keyed on `ldrv`. No marker is
  the Tone engine (`migrateLadderFilter`, which stamps 2 and hands on). `ldrv`
  2 is the Minimoog model, and `migrateLadderSemi` writes the nearest thing: it
  is **not** the same sound, since a third oscillator and a second contour have
  nowhere to go. Osc 3 takes osc 2's place when it adds a footage the other
  two share; in LO it becomes the modulation oscillator at its own rate; the
  loudness contour becomes the envelope, with the cutoff and the amount
  re-solved so the filter peaks and settles where it did. LFOs and lanes on
  controls that are gone are dropped. Every track carries every panel's
  params, so a track on another engine is re-marked too, or switching it to a
  ladder and saving would migrate a new sound.
- `test/ladder.test.js` renders the processor in Node and holds all of this.
- **Loading**: Blob-URL registration from `loadWorklet()`; a failure falls back
  to `buildLadderVoice` (two Tone oscillators and a lowpass, no sync,
  modulation or spring), never a silent track.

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

## Aurora (`dm:aurora`, `public/js/aurora.js`)

The pad synth, for lush held sounds and swells. One idea from each of four:
Omnisphere's layered textures, Pigments' morphing wavetables and per-voice
movement, Diva's drifting cards and saturating ladder, Iridium's tuned
resonators. None of them is modelled.

```
LAYER A (wavetable, up to 7 detuned) ─┐
LAYER B (wavetable, 3, an interval) ──┴▶ LADDER L/R ─┐
SUB (sine, -1 oct) ──────────────────────────────────┼▶ VCA ─┐  x8 voices
AIR (noise through 3 tuned resonators, L/R) ─────────┘       ▼
        Σ ─▶ ENSEMBLE (3 taps a side) ─▶ SPACE (8-line FDN, shimmer) ─▶ L/R
```

- **A swell knows how long its note is.** The queue carries the note's
  length, and `aurshape` is drawn against it: `hold` rises and stays,
  `hairpin` is a sin² over the note, `reverse` an exponential to the note's
  end with the release cut to 30ms, `breathe` a cosine of period twice the
  bloom time. On `hold` an attack is never more than 80% of its note nor a
  bloom longer than it, so a slow patch on a short step is a quick swell
  rather than silence. A key held live arrives as `DrumSynthVoice.noteOn`'s
  30s note; anything over 25s counts as having no length and takes the bloom
  time.
- **The swell slider** (`morph`) is one contour onto the filter (four octaves
  at the top) and the wave position (0.3 of it), and onto the level in
  `breathe`.
- **The tables are additive and built once per context**, when the module
  loads (about 75ms of audio thread, at `init()`). Eighteen sources x five
  frames x sixteen band-limits half an octave apart, a level with nothing new in
  it sharing the one below. Every harmonic is a sine at
  phase 0 in every frame: keep it so, or a crossfade between frames cancels.
- **The sources**: analog, strings, vocal, glass, sweep, brass, organ, reed,
  tine, digital, bell, sync, fm, fold, chip, flute, mallet, throat, as harmonic levels by frame in `partial()`; the ones
  that are a few partials are tables in `LISTS`. The bell's table and the
  mallet's hold ten periods of the note (`CYCLES`), so its partials can fall between harmonics
  (0.5, 1.2, 1.5, 4.1); its tierce is a minor third, which is what a bell has
  and what a major chord on it argues with. Sync is the
  exact series of a saw cut short, fm and fold are Bessel functions (`bessel`),
  all taken as magnitudes, since a sign would cancel in a crossfade. Append
  only: the index is the
  processor's, and the list is written in three places (`SOURCES`,
  `AURORA_SOURCES`, the two selects), held together by the test.
- **The selects are read at note on** (a source swapped under a sounding note
  would click), so changing one is heard from the next note.
- **Motion is per voice**, three smoothed random curves each (wave, filter,
  place and balance); drift is a fixed offset per oscillator and a walk.
- **The air** is levelled by its own bandwidth, so `aurairq` tunes it without
  changing how loud it is. It and the sub are after the filter.
- **The space** scales what goes in by `sqrt(1 - g²)`, so a longer tail is
  longer and not louder, and the shimmer (two heads reading the tail back at
  double speed) feeds in by the same factor, so it climbs by octaves and
  always dies (test: everything at the top still falls).
- **Cost**: eight voices with everything on is about the contagion's.
- **Controls**: the sliders are WAVE / BRIGHT / SWELL / RELEASE, the osc-mix
  row layer a / layer b / sub / air (squared). Keys are `aur` + short key ->
  `aurora_<short>` / `aurora.<short>`, from `AURORA_NUM_CTLS` /
  `AURORA_SEL_CTLS` in engineData.js. Every number is a k-rate AudioParam,
  smoothed inside. Twenty-seven patches via `auroraTone(name)`, complete; markup
  `AURORA_PANEL` in `app/studioMarkup.ts`. Strudel: `s("aurora")`; the
  portable export is `gm_pad_choir`.
- **Loudness**: `phraseFor` (mcp/loudness.mjs) measures it on a whole-bar
  note, since a swell is fitted to its note.
- **Loading**: Blob-URL registration from `loadWorklet()`; a failure falls
  back to the plain Tone `pad`.
- `test/aurora.test.js` renders the processor in Node.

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

## Gloss (`dm:gloss`, `public/js/gloss.js`)

The hyperpop synth. Reasoned from how the genre's sounds are made, not
measured against a record or a plugin.

```
SAWS (5) + SUB + FIZZ ─▶ LOWPASS ─▶ VCA x STUTTER ─┐  x8, or one gliding
PLASTIC (2-op FM) ───────────────▶ VCA x STUTTER ──┴▶ Σ ─ TALK ─ SQUASH ─ 2x decimate ─ CRUSH ─ SPARKLE ─ knee ─ L/R
```

- **The squash holds its loudness**: three bands, each pushed toward one
  level from above and below (14dB either way at most, so a tail still ends),
  then a clipper. `norm` takes the drive's and the lift's gain back out; its
  last factor is measured. Change a band's target and re-run the level test.
- **The stutter needs the tempo**: the voice builder posts `bpm` with a note
  when it has moved. A repeat is a fresh hit (envelope, snap, bend), open for
  two thirds. A note no longer than one repeat is untouched. `climb` starts
  over after two octaves.
- **The saws' start phases scatter with the swarm** (`scatter`): undetuned,
  scattered saws are one random comb a note; lined up they are one saw, at
  twice the height, which the mixer level takes back.
- **The plastic goes round the lowpass**, and its FM depth is let out on high
  notes so the sidebands do not fold.
- **The bend** eases onto the note, so it always ends in tune. A legato mono
  note glides and does not bend again.
- **The talk** is one filter bank on the sum, not one a voice.
- The width is mono-safe: the sum is the mono signal, but for the clipper.
- Keys are `gls` + short key -> `gloss_<short>` / `gloss.<short>`, from
  `GLOSS_NUM_CTLS` / `GLOSS_SEL_CTLS` in engineData.js. The sliders are
  SWARM / BRIGHT / SQUASH / DECAY, the osc-mix row the four sources. Twelve
  patches (`glossTone`); panel markup `GLOSS_PANEL` in `app/studioMarkup.ts`.
  Strudel: `s("gloss")` (also `hyperpop`, `bubblegum`); the portable export
  is `supersaw`.
- `test/gloss.test.js` renders the processor in Node.
- **Loading** and the fallback are the cartridge's (below): a fat saw
  PolySynth if the worklet cannot load.

## Creature (`dm:creature`, `public/js/creature.js`)

A flock of tiny sounds. Reasoned, not measured against anything alive.

```
CREATURE x48, x6 flocks (or one)          WHERE: note + perch + home x scatter + wander
  PING | CHIRP | WING | DROP  ─▶ Σ ─ LEVELLED ─ VCA ─▶ Σ ─ LOWPASS ─ knee ─ L/R
```

- **Creatures persist, calls do not**: each has a place (`home`), a pan, a
  distance and a flying speed for the life of a note, and calls again and
  again. What a call is (ping, chirp, wing, drop) is drawn per call, the osc
  row being the odds; the row's highest level is the volume. A creature still
  sounding keeps its kind and its level, or the change would click.
- **Pitch is a position**, eased to its goal at `gather`'s speed. `flock` 0 is
  two octaves either way, by a fifth power so the top half of the slider is
  the in-tune half. Creature 0 has home 0: it is always on the note, in the
  middle, near, and calls first, on the step.
- **Mono flies**: a legato note changes the base and gives every creature the
  opposite offset, so nothing jumps and each flies the rest. With a track
  glide on, the glide carries them all instead.
- **Sync is coupled clocks**: each is pulled toward the flock's by how far off
  it is. `time` sets the flock clock's rate from the tempo (posted with a note
  when it moves), counted from the note's start; without sync it only sets the
  average rate.
- **The level is measured** (`loud`, the sounding creatures' power) and taken
  back out, quick down and slow up. Count is density, not volume.
- **Width is mono-safe**: a creature adds to one side what it takes from the
  other.
- **Cost**: 288 creatures at most, all looped, but only the sounding ones run
  an oscillator (a table sine).
- Keys are `cre` + short key -> `creature_<short>` / `creature.<short>`, from
  `CREATURE_NUM_CTLS` / `CREATURE_SEL_CTLS` in engineData.js. The sliders are COUNT
  / FLOCK / CHATTER / LENGTH, the osc-mix row the four calls. Twelve patches
  (`creatureTone`); panel markup `CREATURE_PANEL` in `app/studioMarkup.ts`.
  Strudel: `s("creature")` (also `flock`, `insects`); the portable export is
  `sine`.
- `test/creature.test.js` renders the processor in Node.
- **Loading** and the fallback are the cartridge's (below): a short sine
  PolySynth if the worklet cannot load.

## Cartridge (`dm:cartridge`, `public/js/cartridge.js`)

The chiptune voice: a game console's sound chip and the tricks played on it.
Not a model of any one chip. The four channels are the console's, the drawn
wave the handheld's.

```
PULSE 1 / PULSE 2 (interval, detune) / WAVE (32 x 4 bit) / NOISE (15-bit register)
   ─ x VOLUME (16 steps) ─▶ Σ ─ 2x decimate ─ WIDTH ─ TONE ─ ECHO ─ knee ─ L/R    x8, or one
   ▲ pitch = note + ARP + VIBRATO (60Hz frames) + SWEEP
```

- **No aliasing by averaging, not by BLEPs.** Every channel is piecewise
  constant, so each 2x sample is the exact average of the wave over it: the
  difference of its integral (`pulseInt`, `waveInt`, both with the mean off,
  so there is no DC at a thin width either), over the phase step. The noise
  averages its register the same way. Then a 4-pole decimator. A wave added
  to `WAVE_FNS` gets this for nothing.
- **Widths are sixteenths, 1/16 to 8/16**; past half is the same sound
  upside down. `pwm` walks both pulses up the eight and back.
- **The noise is clocked at 93 x the note**, because the short loop is 93
  steps long: short, it is a tone at the note. The register also has 31-step
  side orbits at the wrong pitch, so a change of loop restarts it from 1.
- **`arp: chord` is one voice**: every held note goes on one stack and is
  cycled low to high (`gather`), whatever `mode` says. Notes within 40ms of
  the start join the chord (a strum); a later one starts a new note. The
  chord is gathered once a block, after the events, and not when the last
  note goes, so a release tail keeps cycling the chord it had.
- **The volume is rounded to 15ths**, each step smoothed over 0.3ms: a step,
  not a click. The noise has a decay of its own (`nlen`) under the envelope.
- **The sweep** starts up to 48 semitones off (either way) and runs to the
  note in a straight line, so it always ends in tune: the chip kick is a low
  triangle with it, the laser a high pulse.
- **The width** is pulse 1 against pulse 2, scaled by the quieter of the two,
  so a lone pulse stays in the middle. The sum is the mono signal (tested).
- The echo is a plain delay in seconds, not tempo synced; the rack has the
  synced one.
- Keys are `crt` + short key -> `cartridge_<short>` / `cartridge.<short>`,
  from `CARTRIDGE_NUM_CTLS` / `CARTRIDGE_SEL_CTLS` in engineData.js. The
  sliders are SHAPE / TONE / VIBRATO / DECAY, the osc-mix row the four
  channels. Thirteen patches (`cartridgeTone`), three of them a drum kit;
  panel markup `CARTRIDGE_PANEL` in `app/studioMarkup.ts`. Strudel:
  `s("cartridge")` (also `chiptune`, `chip`, `nes`, `gameboy`, `8bit`); the
  portable export is `square`.
- `test/cartridge.test.js` renders the processor in Node.
- **Loading**: Blob-URL registration from `loadWorklet()`; a failure falls
  back to a quarter-width pulse PolySynth.

## Manifold (`dm:manifold`, `public/js/manifold.js`)

A wave-scanning polysynth of our own, on the plan the ASM Hydrasynth made well
known: oscillators that move through a row of waves, modifiers that bend each
oscillator's cycle, two filters. The waves, names, panel and patches are
ours; nothing is taken from a unit.

```
OSC 1 (bank, scan) ─ MUT 1 ─ MUT 2 ─┐
OSC 2 (bank, scan) ─ MUT 3 ─ MUT 4 ─┼─ MIXER ─ DRIVE ─ FILTER 1 ─ FILTER 2 ─ VCA ─ PAN  x8
OSC 3 (one wave) ───────────────────┤            (series, parallel or split)
RING (1 x 2), NOISE ────────────────┘
```

- **The waves** are formulas for their harmonics (`spectrum`), eleven banks
  (analog, drawbar, glass, vowel, shard, sweep, brass, reed, strings, tine,
  chip) of eight frames, built by
  inverse FFT when the module is added (about 45ms, on the audio thread, at
  init when nothing plays). Ten tables a wave, 512 harmonics down to 1,
  a wave with few harmonics sharing the ones that would be the same. All
  partials start at sine phase with a positive fundamental, so neighbouring
  frames crossfade without cancelling, and each is held to one RMS.
- **A mutator is a function of phase** (`warp`), so two chain by calling one
  after the other and order matters. `stack` (five detuned copies) and `phase`
  (a second, shifted read) need more than one read and run around the chain.
  Oscillators with nothing bending the phase take `plain()`, a tight loop. The
  types are `MANIFOLD_MUT_TIPS`; **a new one needs its place in both lists**
  (`MUTS` in the processor, that table), which the test holds together, plus a
  `warp` case and a `bandwidth` case: how much faster than the note it reads
  the wave, which picks the table. sync's reset is a polyBLEP (`jump`).
- **`morph` (mutate) scales all four depths**, 0.5 leaving the panel as set.
- **Filter 1** is a zero-delay 4-pole ladder, tanh at its input; lp12, bp and
  hp are mixes of its taps. `vowel` is three formant bandpasses and reads the
  cutoff as a position along u o a e i. **Filter 2** is a 2-pole SVF with a
  low / band / high morph, transparent at its defaults. `split` sends osc 1
  and 3 to filter 1 and the rest to filter 2.
- **The filter envelope also reaches the scan and mutate** (`mfdescan`,
  `mfdemut`), per voice; a track LFO is one for the whole track. Velocity
  scales the envelope's reach on the cutoff, 40% at the softest.
- **Voices run at 2x** into a 4-pole decimator, coefficients every 16 samples.
  Cost: about 1.5% of a core a note, 10% for eight, up to 27% with stack and a
  phase mutator on both oscillators of eight voices (measured in Node).
- **Width** seats the voices, the first in the middle, so a line stays put and
  a chord spreads.
- Keys are `mfd` + short key -> `manifold_<short>` / `manifold.<short>`, from
  `MANIFOLD_NUM_CTLS` / `MANIFOLD_SEL_CTLS` in engineData.js; eighteen patches
  via `manifoldTone(name)`, complete; panel markup `MANIFOLD_PANEL` in
  `app/studioMarkup.ts`. Strudel: `s("manifold")`; the portable export is
  `sawtooth`.
- **Not in it**: internal LFOs and a mod matrix (the track's LFOs, lanes and
  macro pads are those), looping envelopes, effects (the rack), per-note
  pressure.
- A failed worklet falls back to a detuned saw PolySynth through a lowpass.
- `test/manifold.test.js` renders the processor in Node.

## Foundry (`dm:foundry`, `public/js/foundry.js`)

The machine synth, on the plan of the Elektron Monomachine: a track is one
voice, its sound is a swappable MACHINE, and every machine meets the same
filter and amp. The machines' insides, the waves, the patches and the names are
ours. What the studio already has is left to it: LFOs, parameter locks (lanes
and p-lock), the arp, the delay and the eq.

```
MACHINE ─▶ DRIVE ─▶ HIGHPASS (base) ─▶ LOWPASS (base + width) ─▶ AMP ─▶ Σ ─▶ RATE ─▶ knee    x1, or x6
                       ▲ FILTER ENV (attack, decay) ▲    attack, hold, decay, release
```

- **shape / edge / body mean what the machine says** (harm / timb / morph).
  `FOUNDRY_MACHINE_TIPS` (engineData.js) is the one line per machine, shown in
  the panel under the select (`showFoundryMachine`, render.js) and in the
  manual; `SLIDER_TIPS` (songBuilder.js) says it to an agent. **A new machine
  needs** an entry in the tips, in the processor's `MACHINES` and its `switch`,
  an option in `FOUNDRY_PANEL`, and a row in the test's `PLAIN`.
- **Every patch must name its machine**, or it plays as a swarm (tested).
- **The filter is a band**: `base` is a 4-pole highpass from 20Hz over ten
  octaves, `wid` the octaves (of ten) from it to a 4-pole lowpass. Moving the
  base moves both. The envelope has a bipolar amount to each. The highpass
  always runs, at 20Hz at the bottom, and is the DC blocker for the drive and
  the sync. Key follow moves the base only once the base is off zero.
- **Chip's edges are found inside the sample**: the wave's jump at a wrap, a
  pulse's fall or a sync reset each puts half its BLEP on the sample before,
  so the machine runs one 2x sample late. The saws fall in `chip` and `stack`,
  since a rising saw blended into a pulse cancels the fundamental.
- **The table** is sixteen harmonic recipes, eight octaves of each, in 8 bits,
  built when the module loads. `edge` bends the phase, and the octave is
  picked for the bent slope.
- **FM index is capped by pitch** (`indexAt`), so a high note is plainer
  rather than aliased.
- **`rate` aliases on purpose**: a sample and hold after the decimator, with
  nothing in front of it. At zero it is off, not a 24k hold.
- **Decay at 0.99 and up never decays**; there is no sustain. Mono is legato:
  overlapping notes slide by the track's glide with no new envelopes.
- Keys are `fdy` + short key -> `foundry_<short>` / `foundry.<short>`. Sixteen
  patches (`foundryTone`). Strudel: `s("foundry")`; the portable export is a
  square, a sine or a saw by machine. `trackRole` calls it a bass when the
  track or the preset says so.
- `test/foundry.test.js` renders the processor in Node.
- **Loading**: Blob-URL registration from `loadWorklet()`; a failure falls
  back to a saw PolySynth through a lowpass.

## Leviathan (`dm:leviathan`, `public/js/leviathan.js`)

The wavetable bass monster, on the plan of Native Instruments' Massive. The
tables, the patches, the names and the code are ours, and nothing in it is read
from that synth's files. Its other envelopes and LFOs, its insert and master
effects and its eq are the studio's own (LFOs, lanes, the rack).

```
OSC 1, OSC 2 (table, WARP, PHASE MOD, x1..7) ─ RING ─┐
OSC 3 (table, one copy, the floor) ──────────────────┼─▶ FILTER 1 ─▶ FILTER 2 ─▶ AMP ─▶ Σ ─▶ DRIVE ─▶ L/R
NOISE ───────────────────────────────────────────────┘ ▲            │   (or side by side)     x1, or x6
                                                       └─ FEEDBACK ─┘
WOBBLE (sine / fall / rise / square / 8 steps, in beats) ─▶ cutoff, position
```

- **The tables are functions** (`SHAPES`: phase and frame in, sample out), six
  frames each, taken apart into 128 harmonics and summed per octave when the
  module loads. A new one is an entry there and in `LEVIATHAN_TABLE_TIPS`
  (engineData.js), plus its option in the panel. Phases are kept, so two
  frames crossfade without cancelling. Levelled by RMS, with a peak limit.
- **The octave table is picked for the warp's slope too** (`osc`), or a bent
  cycle would alias.
- **The wobble only closes.** `wobbleAt` answers 1 for open; cutoff is pulled
  down from the slider by depth x `wcut`, position moves both ways by `wpos`.
  Its clock is beats since the note began, so every note starts open, and a
  legato slide does not restart it. The tempo is posted when a note triggers,
  so a tempo change reaches it at the next note. `rate` is a cycle, or one
  step when the shape is `steps`.
- **Osc 3 is the floor**: the slider, the warp, the mod oscillator and the
  unison all leave it alone.
- **Unison copies are panned linearly in pairs**, so L + R is the mono signal
  exactly (tested, drive off). With one copy or no width only one side of the
  filters runs; the other's memory is copied across when width comes back.
- **Feedback is one 16-sample block late**, saturated, taken before the amp.
- **A change of filter type clears that filter's memory**: a comb's line and a
  two-pole's state mean nothing to each other.
- Keys are `lvn` + short key -> `leviathan_<short>` / `leviathan.<short>`. The
  sliders are POSITION / CUTOFF / WOBBLE / DECAY, the osc-mix row the three
  oscillators and the noise. Sixteen patches (`leviathanTone`). `trackRole`
  calls a mono one a bass unless its name says otherwise. Strudel:
  `s("leviathan")` (also `wobble`); the portable export is a sawtooth.
- `test/leviathan.test.js` renders the processor in Node.
- **Loading**: Blob-URL registration from `loadWorklet()`; a failure falls
  back to a detuned saw PolySynth through a lowpass.

## Trellis (`dm:trellis`, `public/js/trellis.js`)

A chord synth, after the idea of the Orchid ORC-1 (chord buttons, a voicing
dial, performance modes, a bass on the root). Written from the idea, not the
machine: the sounds, patches, names and figures are our own.

```
NOTE ─ CHORD (key / major / minor / sus / dim, + 6 7 9) ─ VOICING ─ PLAY
     ├▶ x16 (nine engines) ─ VCA ─ PAN ─ Σ ─ ENSEMBLE ─┐
     └▶ BASS (the root, E1..D#2: hold / pulse / only) ───────┴ knee ─ L/R
```

- **A lone note becomes a chord; a written chord keeps its notes.** Notes on
  the same frame are one group (`playGroup`): voiced, performed and given a
  bass, without the chord selects. A chord the STEP spreads out (an arp, a
  strum) arrives a note at a time, so the transport and the keyboard send
  `opts.stack`, how many notes were written, and those play as written with
  no bass. Without it every arp note grew a chord. Anything new that plays a
  chord through `voice.hit` one note at a time should send `stack` too.
- **In key** builds from the song's scale, a 12-bit mask sent with each note
  (`setTrellisScaleSource`, transport.js, the function the harmonizer uses);
  no scale on is C major. It looks for a third, fifth, seventh and ninth the
  scale holds rather than counting degrees, so a pentatonic still gives a
  chord. Harmonic minor needs the diminished seventh and the sharp ninth in
  those lists.
- **The voicing** (`harm`) is read from its AudioParam as a note starts: a
  lane or LFO moves the inversion chord by chord, and note by note in an arp.
  A chord already ringing does not re-voice.
- **The arp, the stabs (3-3-2) and the pulsing bass** are one performer,
  last note wins, generated as they come due: a held key is a 30s note. Their
  notes have ids of their own (negative) and a queued off each. The rate is
  turned into seconds from the transport's bpm at the trigger.
- **A strum's whole spread is held inside 3/4 of the note**, or the last
  string would start after its own note-off and sound for good.
- **The engines**: analog is two free-running saws into a 2-pole filter with
  its own decay; fm a two-operator voice with a tine; reed a sine over a
  charged plate (`x / (1 - bite x)`, its DC taken off exactly), so a hard
  note is lopsided and bright and cleans up as it rings. Reasoned, not
  measured against any instrument. Six more live in `renderMore`, apart from
  the first three's loop, which is unchanged: pulse (each a saw less the same
  saw moved along, so no DC while the width wanders), super (five saws), organ
  (seven drawbars as powers of one rotation, so two trig calls a sample; the
  percussion is on the strike), sync (one sample late so a reset is rounded on
  both sides, and its mean taken off, since a saw cut short has one), pluck (a
  Karplus-Strong loop tuned by an allpass; `decay` is the string's own ring as
  well as the envelope's, so its patches keep `sus` at 1) and choir (three
  formants a voice; the first never sits under the note). A new one is a name
  in `ENGINES`, in `TRELLIS_SEL_CTLS`, a tip and an option in the markup.
- Keys are `trl` + short key -> `trellis_<short>` / `trellis.<short>`, from
  `TRELLIS_NUM_CTLS` / `TRELLIS_SEL_CTLS` in engineData.js; the four sliders
  are VOICING / TONE / ENSEMBLE / DECAY. The selects take no lanes. Sixteen
  patches (`trellisTone`), all left on `key` so a patch never changes the
  harmony. Panel markup `TRELLIS_PANEL` in `app/studioMarkup.ts`.
- **Limits**: the vocoder, the harmonizer and the portable Strudel export see
  the step's note, not the chord made from it. No looper or drum machine: the
  sequencer is both.
- `test/trellis.test.js` renders the processor in Node.
- **Loading**: Blob-URL registration from `loadWorklet()`; a failure falls
  back to a PolySynth on the step's own notes, no chords.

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
- **The physical model's lines may not couple past a loop gain of 1**: the
  coupling (color) adds to each line's own feedback, so it is held to half of
  what a line loses a trip. Unheld, a high note or a long decay grew to NaN,
  which stays in every biquad downstream: one lancet silenced a whole song
  through its bus and the master. `process` also drops a voice whose sample
  is not finite.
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

## Squall (`dm:squall`, `public/js/squall.js`)

The drum machine voice, on the plan of the Dave Smith Instruments Tempest: one
whole synth voice that is patched into every drum in the kit, so a kit is
several squall tracks. The digital sounds, the names and the patches are ours.

```
OSC 1 (+ sub) ─┐
OSC 2 (sync)  ─┴─ TONE ENV ─┐
                            ├─▶ 4-POLE LP ─▶ AMP ENV ─▶ HP ─▶ (x6) ─▶ DRIVE ─▶ SQUASH
HIT 1, HIT 2 ──── HIT ENV ──┘  ▲                   │
                               └───── feedback ────┘
```

- **The sliders** are cutoff / env / bend / decay (harm / timb / morph /
  decay). Everything else is `squ` + a short key, with the usual
  `squall_<short>` LFO target and `squall.<short>` lane.
- **The bend is bipolar**: 0.5 is none, above it the pitch falls onto the note,
  below it it rises, squared, four octaves at the ends. It moves the
  oscillators only; the hits follow the note and never the bend, so a snare's
  wires do not sweep with its shell.
- **Two layer envelopes under the amp's** (`squtdec`, `squhdec`). At the top
  of the knob a layer has none, and lasts as long as the hit does.
- **The hits are generated** in `makeHits` when the module loads (about 35ms),
  from formulas and a seeded random. `noise`, `metal` and `grit` loop, their
  tails crossfaded into their heads, and are levelled by RMS; the rest play
  once and are levelled by peak. C2 plays one as made. A new one is an entry
  in `make`, in `HIT_NAMES` and in `SQUALL_HITS` (engineData.js), same order.
- **The feedback is taken after the amp envelope**, through a saturator, so it
  cannot run away or outlive the hit.
- **Edges are two-point BLEPs** with the oscillator one sample late, so a wrap,
  a pulse's fall and a sync reset share one correction. Oscillators, filter,
  highpass and drive run at 2x.
- **Mono cuts, poly rings.** A cut voice fades over 3ms in its own slot (ten
  slots for six live voices). `squgate` "gate" holds the amp envelope for the
  step. A stop fades everything in 30ms.
- **Velocity** (`squvel`) is level and up to an octave and a half of cutoff.
- **A squall can be any role**, so `trackRole` (songBuilder.js) reads its
  preset's name as well as the track's, and the Strudel export picks bd / sd /
  hh / oh / lt from that role.
- About 1 to 5% of a core while a hit rings (six voices the most), nothing
  when idle.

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

## Engines catalog (`buildEngineCatalog`)

Groups in order: `plaits` (16) · `drum / synth` (808/909 kit + poly-saw /
fm-bell / pad) · `Emulators` (silverbox + contagion + hexop + guitar + bass + subby + drone + vox + breath + lancet + halo + siege + ladder + oracle + aurora + hellsine + cartridge + gloss + creature + manifold + foundry + leviathan + trellis + 3 analog-mono) · `texture` (`dm:granular`) ·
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
