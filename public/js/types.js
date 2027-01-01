// Shared JSDoc type definitions for seqbaby. This module has no runtime
// exports — it exists purely so other modules can reference these shapes via
//   /** @typedef {import("./types.js").Track} Track */
// giving editors/IDEs full type information without a build step.

/**
 * A MIDI note number (0..127), or null for a rest.
 * @typedef {number | null} MidiNote
 */

/**
 * Index into a track's 32-slot pattern bank (0..31).
 * @typedef {number} PatternIndex
 */

/**
 * Voice engine family. The engine key string (e.g. "plaits:0", "dm:808-kick",
 * "smp:Techno/kick", "saved:name") is the source of truth; this is its type tag.
 * @typedef {"plaits"|"drum-synth"|"sampler"|"granular"|"wavetable"|"custom"|"saved"|"midi"} EngineType
 */

/**
 * One entry in the engine catalog (see buildEngineCatalog / catalog.js).
 * @typedef {Object} EngineEntry
 * @property {string} key            Unique engine key, the source of truth.
 * @property {string} label          Human-readable name shown in the picker.
 * @property {string} group          optgroup label (e.g. "plaits", "Emulators").
 * @property {EngineType} type       Voice family dispatched in buildVoiceForEngine.
 * @property {boolean} [poly]        Voice pools chord tones across N voices.
 * @property {boolean} [melodic]     Pitched (vs. one-shot percussion) engine.
 * @property {number} [defaultNote]  Default MIDI note for blank steps.
 * @property {Object} [config]       Saved-patch JSON config (custom/saved engines).
 */

/**
 * The runtime voice interface every voice class implements. Built lazily by
 * buildVoiceForEngine once the AudioContext exists.
 * @typedef {Object} Voice
 * @property {(midi:number, time:number, duration:number, velocity?:number, opts?:SampleOpts) => void} hit
 * @property {(key:string, val:number) => void} setParam
 * @property {(key:string) => (AudioParam|import("./types.js").ToneSignal|null)} getAudioParam
 * @property {(key:string) => void} setEngine
 * @property {(newKey:string) => boolean} canInPlaceChange
 * @property {() => AudioNode} getOutputNode
 * @property {(target:AudioNode) => void} setDestination
 * @property {(now:number) => void} silence
 * @property {() => void} dispose
 */

/** A Tone.js Signal — usable as an LFO modulation target. @typedef {{value:number}} ToneSignal */

/**
 * Per-hit playback options for sample-family voices (SampleVoice, ElevenVoice,
 * UploadVoice). See startSampleSource in buffers.js.
 * @typedef {Object} SampleOpts
 * @property {number} [startOffset]  Start position, 0..1 of buffer.
 * @property {number} [endOffset]    End position, 0..1 of buffer.
 * @property {number} [fadeIn]       Fade-in seconds (click guard).
 * @property {number} [fadeOut]      Fade-out seconds.
 * @property {"off"|"loop"|"pingpong"} [loopMode]
 * @property {number} [pitchBase]    MIDI note that plays at natural rate (36 drum-kit, 60 otherwise).
 * @property {boolean} [pitchLocked]
 */

/**
 * Configuration for one LFO modulation lane (see defaultLFOConfig / lfo.js).
 * @typedef {Object} LFOConfig
 * @property {boolean} enabled
 * @property {"sine"|"triangle"|"sawtooth"|"square"|"randsq"|"euclid"} type
 * @property {number} rate   Free-run rate in Hz.
 * @property {number} depth  0..1 modulation amount (peak-to-peak).
 * @property {boolean} sync  Sync rate to transport division.
 * @property {number} div    Beats per cycle when synced (one of LFO_DIVS).
 * @property {boolean} [bipolar]  Swing either side of the control (true) or only
 *   lift it (false). Absent means the shape's default — see lfoBipolar.
 * @property {number} [phase]  Where in its cycle the shape starts, 0..1 turns.
 *   Written lazily (see lfoPhase); absent means 0, which is what every shape did
 *   before the knob existed.
 * @property {boolean} [retrig]  Every note on the track starts the cycle again
 *   (retriggerLFOs). Written only when on.
 * @property {number} [epulses]  Euclid shape only, written lazily (see lfoEuclid).
 * @property {number} [esteps]
 * @property {number} [erotate]
 * @property {number} [edecay]
 */

/**
 * Per-track filter + ADSR envelope config.
 * @typedef {Object} FilterConfig
 * @property {string} type  One of FILTER_TYPES (soundDefaults.js): the four plain BiquadFilterNode shapes, or one of the eight analog-modeled characters (ANALOG_FILTER_TYPES, filterModels.js).
 * @property {number} cutoff  0..1 (mapped to Hz via cutoffToHz).
 * @property {number} reson   0..1 (mapped to Q via resonToQ).
 * @property {number} env     Envelope depth in octaves.
 * @property {number} attack
 * @property {number} decay
 * @property {number} sustain
 * @property {number} release
 */

/** @typedef {{ low:number, lomid:number, mid:number, himid:number, high:number }} EQConfig */

/**
 * Per-track compressor / sidechain config.
 * @typedef {Object} CompConfig
 * @property {boolean} enabled
 * @property {"self"|string} source   "self" or another track id (sidechain).
 * @property {number} threshold
 * @property {number} ratio
 * @property {number} attack
 * @property {number} release
 * @property {number} knee
 */

/** @typedef {Object} SampleDefaults
 * @property {number} start @property {number} end @property {number} fadeIn
 * @property {number} fadeOut @property {"off"|"loop"|"pingpong"} loopMode
 * @property {"trigger"|"gate"} [play] a note plays the whole sample, or the
 *   sample stops with the note; unset is the old rule (a drum kit rings half
 *   a second past its step, anything else stops with it) */

/**
 * The stock synth params, repurposed per engine (see updatePlaitsControlsVisibility).
 * @typedef {Object} TrackParams
 * @property {number} vol
 * @property {number} harm @property {number} timb @property {number} morph @property {number} decay
 * @property {number} [osc1] @property {number} [osc2] @property {number} [osc3] @property {number} [osc4]
 * @property {number} [ultra] @property {number} [fm] @property {number} [metal] @property {number} [noise]
 * @property {"saw"|"square"} [sbwave] @property {number} [sbaccent] @property {number} [sbtune] Silverbox panel.
 */

/**
 * One of a track's 32 patterns. Every field is a per-step parallel array of
 * `length` entries. See emptyPattern in state.js.
 * @typedef {Object} Pattern
 * @property {number[]} steps          1 = active, 0 = off.
 * @property {number[]} lengths        Note length in steps (0 = single).
 * @property {MidiNote[]} notes        Anchor pitch per step.
 * @property {number[]} velocities     0..1.
 * @property {string[]} chords         "" | "maj" | "min" | ... (see CHORD_TYPES).
 * @property {number[]} offsets        Micro-timing, -0.5..+0.5 step fractions.
 * @property {boolean[]} arps
 * @property {number[]} arpRates       Beats per arp note.
 * @property {number[]} arpRanges      Octave range 1..4.
 * @property {("up"|"down"|"updown"|"random")[]} arpDirs
 * @property {number[]} strums         ms between a chord's notes: + low to high, - high to low, 0 together.
 * @property {number[]} complexities   Chord inversion / voicing level 0..4.
 * @property {number[]} ratchets       Retrigger count 1..8.
 * @property {number[]} probs          How often a written step plays, 0..1 (trigCond.js).
 * @property {string[]} conds          Trig condition: "" always, "a:b", "fill", "!fill", "first", "!first".
 * @property {string[]} words          A syllable the vox sings on the step; "" the lyric goes on (vox.js).
 * @property {number[]} sampleStarts   0..1.
 * @property {number[]} sampleEnds     0..1.
 * @property {number[]} sampleFadeIns  seconds.
 * @property {number[]} sampleFadeOuts seconds.
 * @property {("off"|"loop"|"pingpong")[]} sampleLoopModes
 * @property {(number[]|null)[]} extraNotes    Stacked polyphony pitches per step.
 * @property {(number[]|null)[]} extraLengths  Parallel per-extra lengths.
 * @property {Object<string, {enabled:boolean, values:number[]}>} automation
 * @property {boolean} soundLocked      p-lock: this track's sound is locked to
 *   this pattern rather than shared with the track (patternSound.js).
 * @property {PatternSound|null} sound   The locked sound, when it is. Unlocked
 *   patterns share the track's `baseSound` instead.
 */

/**
 * A pattern-locked track's sound, as stored on the pattern. `lfoConfig` holds
 * only the ENABLED modulation entries — a key that isn't there means "not
 * modulated" (the full matrix has ~130 entries and would dwarf the session).
 * @typedef {Object} PatternSound
 * @property {TrackParams} params
 * @property {FilterConfig} filter
 * @property {EQConfig} eq
 * @property {CompConfig} comp
 * @property {Object} fxConfig
 * @property {Object<string, LFOConfig>} lfoConfig
 */

/**
 * A sequencer track. Its `steps`/`notes`/etc. are aliased to
 * `patterns[_patternIdx]` by aliasPattern so UI mutations flow into the
 * pattern the track is on, which is the scene (`state.activePattern`) until
 * a clip is launched on it (clips.js). See the full data model in CLAUDE.md.
 * @typedef {Object} Track
 * @property {number} id
 * @property {string} name
 * @property {string} engineKey
 * @property {number} length
 * @property {PatternIndex} _patternIdx    The slot the track is on: trackSlot(t). Not saved.
 * @property {PatternIndex|null} _queuedSlot  A clip waiting for the bar line (finish mode). Not saved.
 * @property {boolean} _clipOff             No clip playing: stopped, or a gap in the arrangement. Not saved.
 * @property {import("./arrangement.js").Block[]} arrangement  The track's timeline
 *   of pattern blocks, played in arrange mode (arrangement.js). Saved.
 * @property {Set<number>} accents          0-indexed accented steps.
 * @property {number[]} steps               Aliased from patterns[_patternIdx].
 * @property {number[]} lengths
 * @property {MidiNote[]} notes
 * @property {number[]} velocities
 * @property {string[]} chords
 * @property {number[]} offsets
 * @property {boolean[]} arps
 * @property {boolean} muted
 * @property {boolean} soloed
 * @property {"master"|string} out          Where the fx rack's output goes:
 *   "master", or the id of a track running the `bus` engine (signal.js).
 * @property {PatternSound|null} baseSound  The sound every UNLOCKED pattern
 *   shares. A p-locked pattern keeps its own on the pattern.
 * @property {boolean} isDrumKit
 * @property {number} glide
 * @property {number} density      How full the dice rolls, 0..1.
 * @property {number} noteLength   How long the notes it rolls are, 0..1.
 * @property {?{on: boolean, pulses: number, steps: number, rotate: number,
 *            gate: "short"|"legato", accent: boolean}} [euclid]
 *   The euclid generator (euclid.js). `on` is live mode: the transport
 *   generates this track's rhythm instead of reading its written steps.
 *   Modulated values are live-only, in `_euclidMod`.
 * @property {?{on: boolean, rule: "rhythm"|"notes"|"beats"|"passes", src: string, slot: number}} [weave]
 *   The pattern crossed live with another (weave.js / weaveUI.js): `src` the
 *   other track's id, "" its own bank; `slot` -1 whatever it is playing. In a
 *   session the track is an index, `withIndex`. Exclusive with the generators.
 * @property {?("move"|"chord"|"root"|"off")} [follow]
 *   What the track does with the song's chords (conductorUI.js), null its default.
 * @property {?import("./chanceGen.js").ChanceConfig} [chance]
 *   The chance generator (chance.js / chanceGen.js). `on` is live mode, and it
 *   replaces the PITCH as well as the rhythm — a track has one rhythm source,
 *   so it and `euclid.on` are mutually exclusive (stepSource.js). Modulated
 *   values are live-only, in `_chanceMod`.
 * @property {number} speed
 * @property {string} sampleSpeedMode       "native" default.
 * @property {SampleDefaults} sampleDefaults
 * @property {TrackParams} params
 * @property {FilterConfig} filter
 * @property {BiquadFilterNode|AudioWorkletNode} [filterNode]  A native biquad for the four plain shapes, or an analog-model worklet node (filterModels.js) with `.frequency`/`.Q` glued on to match — see signal.js's ensureFilter/setFilter.
 * @property {EQConfig} eq
 * @property {CompConfig} comp
 * @property {Object<string, LFOConfig>} lfoConfig
 * @property {Object} lfos                   Live LFO runtime handles.
 * @property {Object} fxConfig
 * @property {Object} [fxRack]               FXRack instance (lazy).
 * @property {{ outputId:string|null, channel:number }} midi
 * @property {Voice|null} voice              Null until ensureAudio().
 * @property {AnalyserNode} [meterAnalyser]
 * @property {Pattern[]} patterns            32-slot bank.
 * @property {HTMLElement} [el]              DOM node.
 * @property {string} [uploadAudio]          base64-persisted user sample.
 * @property {string} [elevenAudio]          legacy base64 sample.
 */

/** @typedef {{ active:boolean, root:number, mode:string }} ScaleState */

/**
 * Global application state — one mutable object mutated in place by the audio
 * engine and UI (see state.js).
 * @typedef {Object} AppState
 * @property {Track[]} tracks
 * @property {boolean} playing
 * @property {number} tick
 * @property {number|null} repeatId
 * @property {number} nextId
 * @property {boolean} metronome
 * @property {number} metronomeLevel  click volume 0..1 (the metronome button's fill)
 * @property {boolean} noteColors
 * @property {string|null} currentSetName
 * @property {string|null} songName  the open song's name as the shell shows it
 * @property {AudioContext|null} audioCtx
 * @property {boolean} ready
 * @property {GainNode|null} masterGain
 * @property {DynamicsCompressorNode|null} masterLimiter
 * @property {AnalyserNode|null} masterAnalyser
 * @property {MIDIAccess|null} midi
 * @property {ScaleState} scale
 * @property {PatternIndex} activePattern   The scene: the slot the pattern bar is on and every track joins.
 * @property {"repeat"|"chain"|"arrange"} patternMode  loop the scene, chain the slots, or play the arrangement
 * @property {number} arrBar       Arrange mode: the ruler bar the transport is on (clips.js).
 * @property {boolean} arrRecord   Clip launches are being written into the arrangement.
 * @property {number} arrRecBar    The bar the recorder writes next.
 * @property {number} arrStartBar  Where a play press starts the arrangement (the ruler's marker). Not saved.
 * @property {{start: number, end: number}|null} arrLoop  A ruler section in bars, end exclusive. Not saved.
 * @property {boolean} arrLoopOn   Arrange mode loops `arrLoop` instead of the whole arrangement. Not saved.
 * @property {number} _arrOrigin   The global tick that was ruler bar 0 (for the view's playhead).
 * @property {number} _arrPrevOrigin  The origin before the last wrap or jump.
 * @property {number} _arrOriginAt The global tick from which `_arrOrigin` holds (earlier ticks use the previous one).
 * @property {number} _nowTick     The global tick being heard (written at the audible time).
 * @property {"groove"|"clips"|"arrange"} view  Which view is open (views.js). Not saved.
 * @property {"immediate"|"finish"} patternSwitchMode
 * @property {PatternIndex|null} queuedPattern
 * @property {number[]} patternRepeats
 * @property {Array<{num:number, den:number}>} patternMeters
 * @property {number} chainBarCount
 * @property {number} barTick
 * @property {MacroPad[]} macroPads
 */

/**
 * One parameter on one axis of a macro pad. `key` is an automation key
 * (AUTOMATION_TARGETS) because that namespace is the superset of what can be
 * driven. `lo`/`hi` are where the axis's ends put the parameter, so an axis can
 * sweep a narrow window rather than the whole range, and swapping them (or
 * setting `invert`) runs it backwards.
 *
 * `trackId` is live state only — a save stores the track's *index*, since ids
 * are handed out fresh by createTrack on load.
 *
 * @typedef {Object} MacroAssign
 * @property {number} trackId
 * @property {string} key
 * @property {number} lo
 * @property {number} hi
 * @property {boolean} invert
 * @property {number|null} [_base] where the parameter was when the pad was
 *   touched, so a momentary gesture can put it back
 */

/**
 * An XY macro pad. Global, not per-track: both axes may carry parameters from
 * different tracks, which is the whole point of the thing.
 *
 * @typedef {Object} MacroPad
 * @property {number} id
 * @property {string} name
 * @property {boolean} latch when true the pad's position sticks and commits
 *   into the tracks' sounds; otherwise parameters spring back on release
 * @property {{x:number, y:number}} pos 0..1, y measured upward
 * @property {MacroAssign[]} x
 * @property {MacroAssign[]} y
 */

export {}; // ensure this file is treated as a module
