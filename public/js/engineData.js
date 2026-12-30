// The engines as DATA: which ones exist, what their controls are, what the
// four track sliders mean on each, and the famous tones. No imports, on
// purpose, and nothing here touches the DOM, Tone or a worklet -- this is the
// half of the engine modules that a Node process can read.
//
// It exists so that a song can be written WITHOUT a browser: songBuilder.js
// (and the MCP server in mcp/ on top of it) validates engine keys, panel
// parameters and presets against these tables, and the tests under test/ pin
// them. The engine modules themselves import their own tables from here and
// re-export them, so every existing `import { GUITAR_DEFAULTS } from
// "./guitar.js"` still works and the "one list, three namespaces" story in each
// of them is unchanged -- the list just lives one file over.
//
// Where a table lives is the only thing that moved. The comments on each block
// are the engine module's own.

// ---- plaits ---------------------------------------------------------------
// The sixteen Plaits models, in woscillators' order (its own list is
// `window.woscillators.oscillatorTypes`, which is the same sixteen, capitalised;
// catalog.js used to read it from there). The index is the engine key:
// `plaits:0` is virtual analog, `plaits:13` the bass drum.
export const PLAITS_MODELS = [
  "virtual analog", "waveshaping", "fm", "grain", "additive", "wavetable",
  "chord", "speech", "swarm", "noise", "particle", "string", "modal",
  "bass drum", "snare drum", "hi hat",
];
export const PLAITS_DRUM_IDX = new Set([13, 14, 15]);

export function plaitsEntries() {
  return PLAITS_MODELS.map((label, i) => ({
    key: `plaits:${i}`,
    label,
    group: "plaits",
    type: "plaits",
    plaitsIdx: i,
    defaultNote: i === 13 ? 36 : i === 14 ? 60 : i === 15 ? 72 : 60,
    poly: false,
  }));
}



// What harm / timb / morph do in each Plaits model, by model index. The four
// sliders are one set of controls wired to sixteen different synths, and unlike
// the emulators (which relabel them) Plaits keeps the hardware's generic names —
// so the explanation has to live somewhere. updatePlaitsControlsVisibility hangs
// these on the fields as tooltips, and the right-click parameter menu reads them
// from there.
const PLAITS_LPG_DECAY =
  "the internal low-pass gate: how long each trigger rings, and how far the tone closes as it falls away";
const PLAITS_DRUM_DECAY =
  "the low-pass gate's decay, on top of the model's own. Pull it down for a tighter hit";
export const PLAITS_MACRO_TIPS = [
  { // 0 virtual analog
    harm: "detuning between the two oscillators",
    timb: "pulse width of the square",
    morph: "the second wave's shape, sweeping triangle to saw",
    decay: PLAITS_LPG_DECAY },
  { // 1 waveshaping
    harm: "which waveshaping curve the oscillator is pushed through",
    timb: "wavefolder amount",
    morph: "asymmetry of the waveform",
    decay: PLAITS_LPG_DECAY },
  { // 2 fm
    harm: "frequency ratio between the two operators",
    timb: "modulation index: how hard operator 2 drives operator 1",
    morph: "feedback between the two operators",
    decay: PLAITS_LPG_DECAY },
  { // 3 grain
    harm: "ratio between the two formant frequencies",
    timb: "formant frequency the grains are shaped around",
    morph: "shape and width of the grain window",
    decay: PLAITS_LPG_DECAY },
  { // 4 additive
    harm: "how the energy is grouped across the harmonic series",
    timb: "sweeps the emphasised peak up and down that series",
    morph: "how wide the peak spreads",
    decay: PLAITS_LPG_DECAY },
  { // 5 wavetable
    harm: "which bank of wavetables is read",
    timb: "position along the wavetable map",
    morph: "position across the map's other axis",
    decay: PLAITS_LPG_DECAY },
  { // 6 chord
    harm: "which chord is played",
    timb: "the chord's inversion and spread",
    morph: "the waveform the four voices use",
    decay: PLAITS_LPG_DECAY },
  { // 7 speech
    harm: "the sound bank: formant filtering or a speech-synth mode",
    timb: "species: shifts the formants",
    morph: "which phoneme or word comes out",
    decay: PLAITS_LPG_DECAY },
  { // 8 swarm
    harm: "how far the swarm's voices scatter in pitch",
    timb: "density of the swarm",
    morph: "grain duration and envelope shape",
    decay: PLAITS_LPG_DECAY },
  { // 9 noise
    harm: "spacing between the two resonant peaks",
    timb: "where those peaks sit",
    morph: "how narrow they are",
    decay: PLAITS_LPG_DECAY },
  { // 10 particle
    harm: "how far each particle's pitch is randomised",
    timb: "particle density",
    morph: "resonance and ring of the filter each particle is fired through",
    decay: PLAITS_LPG_DECAY },
  { // 11 string
    harm: "inharmonicity: how stiff the string is",
    timb: "brightness of the excitation that plucks it",
    morph: "how long it rings",
    decay: PLAITS_LPG_DECAY },
  { // 12 modal
    harm: "the material's inharmonicity",
    timb: "brightness and grit of the strike",
    morph: "how long the resonator rings",
    decay: PLAITS_LPG_DECAY },
  { // 13 bass drum
    harm: "attack sharpness and overdrive",
    timb: "brightness: click against body",
    morph: "the drum's own decay",
    decay: PLAITS_DRUM_DECAY },
  { // 14 snare drum
    harm: "balance between the drum's tone and its noise",
    timb: "brightness: how much noise is filtered away",
    morph: "the drum's own decay",
    decay: PLAITS_DRUM_DECAY },
  { // 15 hi hat
    harm: "balance between the metallic cluster and plain noise",
    timb: "brightness of the filter that cluster runs through",
    morph: "decay, closed at the bottom and open at the top",
    decay: PLAITS_DRUM_DECAY },
];

// The same four sliders again, for the engines that aren't Plaits. Each entry is
// keyed by engine key, with `osc` for the oscillator-mix row and `oscMod` for
// the ultrasaw / FM / metalizer row where an engine uses them. Only the controls
// an engine actually shows need a line — updatePlaitsControlsVisibility hides
// the rest. (The silverbox, the contagion, the hexop, the guitar, the granular engine and
// the 808/909 voices keep their tips inline in params.js, next to the labels
// they go with.)
export const ENGINE_MACRO_TIPS = {
  ...Object.fromEntries(["guitar-acoustic", "guitar-nylon", "guitar-electric", "bass-electric"].map(id => [`inst:${id}`, {
    timb: "a lowpass on the recording: darker to the left, wide open from about the middle up",
    decay: "how long a note rings on after its step ends, from a damped stop to a long let-ring",
  }])),
  "dm:snarl": {
    harm: "speed and depth of the LFO sweeping the pulse width",
    timb: "the pulse wave's resting width",
    osc: {
      osc1: "level of the sawtooth, the main voice",
      osc2: "level of the pulse wave",
      osc3: "level of the triangle, the one the metalizer folds",
      osc4: "level of the sub oscillator, an octave below",
    },
    oscMod: {
      ultra: "ultrasaw: detuned copies stacked around the saw",
      fm: "audio-rate frequency modulation from the sub",
      metal: "metalizer: folds the triangle back into hard upper harmonics",
    },
  },
  "dm:ladder": {
    harm: "the ladder's cutoff, 30Hz to 20kHz. Keyboard tracking moves it with the note",
    timb: "resonance. The passband thins as it climbs, and past about 0.75 the filter whistles on its own",
    morph: "envelope amount: how far the envelope moves the filter, up to five octaves, up or down by the panel's switch",
    decay: "the envelope's decay, from the top of the attack to the sustain",
    osc: {
      osc1: "oscillator 1's level in the mixer. Both up past half drives the mixer and the filter's input",
      osc2: "oscillator 2's level, the one you detune, sync or fm",
    },
  },
  "dm:drift": {
    harm: "speed and depth of the LFO sweeping the DCO's pulse width",
    timb: "the pulse's resting width",
    morph: "the chorus, wet and depth together",
    decay: "how long a note falls away, and the high-pass with it",
    osc: {
      osc1: "level of the main DCO",
      osc2: "level of the square sub, an octave below",
      osc3: "level of the noise source",
    },
  },
  "dm:tines": {
    harm: "the ratio between the tine and the tone bar",
    timb: "how hard the hammer hits, on top of how hard the note is played",
    morph: "how much chorus is on the output",
    decay: "how long each note rings, and how long it takes to let go",
  },
  "dm:breath": {
    harm: "how bright the instrument is: where its harmonics start to fall away. Blowing harder (velocity) opens it further, by as much as dyn says",
    timb: "how much breath you hear beside the note. A soft note is the breathier one",
    morph: "vibrato depth, after the delay the panel sets: pitch for a reed or brass, mostly breath for a flute. Zero is none",
    decay: "how long a note takes to stop once the step ends, 20ms to 1.5s (longer with a fall on it)",
  },
  "dm:aurora": {
    harm: "where both layers sit in their waves: five spectra in a row, simple to rich, with everything between",
    timb: "how open the filter is before the swell moves it, 60Hz to 15kHz",
    morph: "how far each note opens as it swells: up to four octaves of filter, and the wave with it. On the breathe shape, the level too",
    decay: "how long a note takes to go once the step ends, 50ms to 16s. A reverse swell stops short whatever this says",
    osc: {
      osc1: "level of layer A, up to seven detuned oscillators",
      osc2: "level of layer B, three oscillators at its own interval",
      osc3: "level of the sub, a sine an octave under",
      osc4: "level of the air: stereo noise ringing on the note's harmonics",
    },
  },
  "dm:oracle": {
    harm: "detunes VCO2 against VCO1, 30 cents either way. The middle is unison, which still beats a little: the two never sit exactly together",
    timb: "VCO2's shape: triangle, saw in the middle, pulse at the top (its width is the panel's)",
    morph: "the drive, after the voices: a gain into a knee, so a chord compresses and a release tail falls out of it. Zero is a wire",
    decay: "how long each note falls to its sustain, 50ms to 2s. The attack, sustain and release are the panel's",
    osc: {
      osc1: "level of VCO1",
      osc2: "level of VCO2, the detuned one",
      osc3: "level of the sub oscillator, a square an octave under VCO1",
      osc4: "level of the noise source",
    },
  },
  "dm:leviathan": {
    harm: "scans oscillator 1 through its wavetable. Oscillator 2 moves with it, as far off as the panel sets",
    timb: "filter 1's cutoff, 20Hz to 20kHz, and the open end of the wobble, which only pulls down from here",
    morph: "how deep the wobble goes. Its shape, its rate and what it moves are the panel's",
    decay: "how long each note falls to its sustain, 30ms to 4.5s. The attack, sustain and release are the panel's",
    osc: {
      osc1: "level of oscillator 1, the one the position slider scans",
      osc2: "level of oscillator 2, tuned and placed by the panel",
      osc3: "level of oscillator 3, one plain copy down the middle, an octave down unless the panel moves it",
      osc4: "level of the noise source",
    },
  },
  "dm:manifold": {
    harm: "scans oscillator 1 through the eight waves of its bank, each melting into the next. The bank is the panel's",
    timb: "filter 1's cutoff, 20Hz to 20kHz. On the vowel filter it moves through u, o, a, e, i instead",
    morph: "all four mutators at once: none at the bottom, as the panel has them in the middle, twice that at the top",
    decay: "how long each note falls to its sustain, 50ms to 2s. The attack, sustain and release are the panel's",
    osc: {
      osc1: "level of oscillator 1, through mutators 1 and 2",
      osc2: "level of oscillator 2, through mutators 3 and 4",
      osc3: "level of oscillator 3, one plain wave, an octave down unless the panel moves it",
      osc4: "level of the noise source",
    },
  },
  "dm:trellis": {
    harm: "the voicing: root position in the middle, inverted down to the left and up to the right, up to eight steps. Read as each chord starts, so a lane here walks the inversions",
    timb: "the tone: the filter on analog, the modulation on fm, the bite of the pickup on reed, the drawbars on organ, the tear on sync, the pick on pluck, the vowel on choir. The bass follows it",
    morph: "the ensemble: a stereo chorus on the chord, not on the bass. Zero is none",
    decay: "how long each note falls to its sustain, 50ms to 4s. The attack, sustain and release are the panel's",
  },
  "dm:hellsine": {
    harm: "the drive: how hard the summed sines are pushed into the stage the panel picks (fuzz, clip or octave). Up to 44dB, the level held roughly steady",
    timb: "the tone after the drive: a lowpass from 300Hz (dark, woolly) to wide open (fizz and all)",
    morph: "the fold before the drive: each voice's sine wrapped back on itself, from none to a dense metallic tangle that the drive then flattens",
    decay: "how long each note falls to its sustain, 50ms to 2s. The attack, sustain and release are the panel's",
    osc: {
      osc1: "level of the sine at the note",
      osc2: "level of a sine an octave under: the weight",
      osc3: "level of a sine an octave over: the bite once driven",
      osc4: "level of noise into the chain",
    },
  },
  "dm:creature": {
    harm: "the count: how many creatures are in the flock, from one to forty-eight. It is density, not volume",
    timb: "the flock: how near the note they sit, from two octaves either way to dead on it",
    morph: "the chatter: how often each one calls, from every other second to forty times a second",
    decay: "how long one call is, 4ms to 2s: a tick, a ping, a cloud",
    osc: {
      osc1: "how many of the calls are pings: a small glass bell",
      osc2: "how many are chirps: a whistle that slides onto its note",
      osc3: "how many are wings: a buzz",
      osc4: "how many are drops: a short pitched patter of noise",
    },
  },
  "dm:gloss": {
    harm: "the swarm: how far the five saws spread, from one solid saw to 60 cents of shimmer",
    timb: "the brightness: a lowpass on the saws, the sub and the fizz. The plastic goes round it",
    morph: "the squash: three bands pushed to one level and clipped, from open to a flat bright wall. It is density, not volume",
    decay: "how long each note, and its filter envelope, falls to the sustain, 30ms to 3s. The rest of the envelope is the panel's",
    osc: {
      osc1: "level of the saws: five in a swarm, two of them stacked higher if the panel says so",
      osc2: "level of the plastic: a sine bent by a sine, rubber to metal",
      osc3: "level of a sine an octave under",
      osc4: "level of the fizz: noise, through the same filter as the saws",
    },
  },
  "dm:cartridge": {
    harm: "pulse 1's width, in the chip's eight steps: a thin 1/16 buzz, a quarter in the middle, a full hollow square at the top",
    timb: "the tone: a gentle lowpass, from a small speaker (1kHz) to wide open",
    morph: "vibrato depth, up to a semitone either way. How fast and how soon are the panel's",
    decay: "how long each note falls to its sustain, 20ms to 2s, in sixteen steps of volume. The attack, sustain and release are the panel's",
    osc: {
      osc1: "level of pulse 1, the one shape sets",
      osc2: "level of pulse 2, at the interval and width the panel picks",
      osc3: "level of the wave channel: 32 steps of 4 bits, the wave and its octave the panel's",
      osc4: "level of the noise channel. Its length is the panel's, its colour the note",
    },
  },
  "wt:akwf": {
    harm: "position across the table, morphing between frames",
    timb: "a lowpass on each voice, on top of the track filter",
    morph: "how far the stacked unison voices spread in pitch",
    decay: "how long each note takes to fall away, and its release",
  },
  "dm:contagion": {
    osc: {
      osc1: "level of oscillator 1",
      osc2: "level of oscillator 2, the one semi, detune and sync act on",
      osc3: "level of the sub oscillator, an octave under osc 1. Its shape is the sub select",
      osc4: "level of the noise source",
    },
  },
};

export const DRUM_SYNTH_ENGINES = [
  { key: "dm:808-kick",  label: "808 kick",     defaultNote: 36 },
  { key: "dm:808-snare", label: "808 snare",    defaultNote: 60 },
  { key: "dm:808-chat",  label: "808 closed hat", defaultNote: 72 },
  { key: "dm:808-ohat",  label: "808 open hat",   defaultNote: 72 },
  { key: "dm:808-clap",  label: "808 clap",     defaultNote: 60 },
  { key: "dm:808-cowbell", label: "808 cowbell", defaultNote: 72 },
  { key: "dm:909-kick",  label: "909 kick",     defaultNote: 36 },
  { key: "dm:909-snare", label: "909 snare",    defaultNote: 60 },
  { key: "dm:909-chat",  label: "909 closed hat", defaultNote: 72 },
  { key: "dm:909-ohat",  label: "909 open hat",   defaultNote: 72 },
  { key: "dm:909-clap",  label: "909 clap",     defaultNote: 60 },
  { key: "dm:poly-saw",  label: "poly saw",     defaultNote: 60, poly: true,  melodic: true },
  { key: "dm:fm-bell",   label: "fm bell",      defaultNote: 72, poly: true,  melodic: true },
  { key: "dm:pad",       label: "pad",          defaultNote: 60, poly: true,  melodic: true },
].map(e => ({ ...e, group: "drum / synth", type: "drum-synth", poly: e.poly ?? false, melodic: e.melodic ?? false }));

export const ANALOG_ENGINES = [
  // Monophonic, like the machine — no makePolyPool wrapper (see silverbox.js).
  { key: "dm:silverbox", label: "silverbox",       defaultNote: 36, poly: false, melodic: true },
  // Polyphony lives inside the worklet rather than in makePolyPool (contagion.js).
  { key: "dm:contagion", label: "contagion",       defaultNote: 60, poly: true, melodic: true },
  // Six sine operators and 32 algorithms, 16-voice, also worklet-internal (hexop.js).
  { key: "dm:hexop",     label: "hexop",           defaultNote: 60, poly: true, melodic: true },
  { key: "dm:snarl",     label: "snarl",           defaultNote: 60, poly: true, melodic: true },
  { key: "dm:ladder",    label: "ladder",          defaultNote: 60, poly: true, melodic: true },
  { key: "dm:drift",     label: "drift",           defaultNote: 60, poly: true, melodic: true },
  { key: "dm:guitar",    label: "electric guitar", defaultNote: 52, poly: true, melodic: true },
  { key: "dm:bass",      label: "electric bass",   defaultNote: 40, poly: true, melodic: true },
  // Monophonic on purpose: two notes at 40Hz beat against each other at a rate
  // you feel as lumpiness rather than hear as harmony. Worklet-internal, one
  // voice (subbass.js).
  { key: "dm:sub",       label: "subby",           defaultNote: 28, poly: false, melodic: true },
  // An equation oscillator into an MS-20 style filter, a reverse-capable
  // delay and a granular cloud, after the Grone. Polyphony lives in
  // the worklet (drone.js), so a held chord can fade under the next one.
  { key: "dm:drone",     label: "drone",           defaultNote: 36, poly: true, melodic: true },
  // The wind instruments: saxes, clarinets, oboes, brass, flutes. A reed,
  // lips or a jet, a body of two formants, breath noise and a section of up
  // to four players a note, additive, in one AudioWorklet (breath.js).
  { key: "dm:breath",    label: "breath",          defaultNote: 60, poly: true, melodic: true },
  // A singing voice: a glottal pulse through five formants, consonants in
  // front of the vowel, a choir of up to eight per note (vox.js).
  { key: "dm:vox",       label: "vox",             defaultNote: 60, poly: true, melodic: true },
  // A snare synthesizer with seven models (lancet.js). One-shot percussion:
  // four hits sounding at once inside the worklet. C2, the note a drum kit's
  // blank steps get, is the pitch knob's middle.
  { key: "dm:lancet",      label: "lancet",            defaultNote: 36, poly: false, melodic: false },
  // A cymbal synthesizer with four models (halo.js): hats, rides, crashes,
  // gongs. Up to six hits ring at once inside the worklet; C2, the note a
  // drum kit's blank steps get, is the nominal cymbal.
  { key: "dm:halo",        label: "halo",              defaultNote: 36, poly: false, melodic: false },
  // The bass drum synth: a sine under a pitch envelope, a drive that folds
  // or clips after the amplitude envelope. One voice, a kick (siege.js). Not
  // melodic: its blank steps are C2, though it plays V/oct.
  { key: "dm:siege",       label: "siege",             defaultNote: 36, poly: false, melodic: false },
  // The drum machine voice: two oscillators, two digital hits, a ladder with
  // feedback, a highpass, drive and squash, six voices (squall.js). A drum by
  // default; its bass and stab patches play notes.
  { key: "dm:squall",      label: "squall",            defaultNote: 36, poly: true, melodic: false },
  { key: "dm:tines",     label: "tines",           defaultNote: 60, poly: true, melodic: true },
  // The poly analog: two morphing VCOs with slop, a sub, noise, an ADSR, a
  // drive on the summed voices and a chorus, six voices in one AudioWorklet
  // (oracle.js).
  { key: "dm:oracle",    label: "oracle",          defaultNote: 60, poly: true, melodic: true },
  // The pad synth: two morphing wavetable layers, a sub, tuned air, a stereo
  // ladder a voice, swells fitted to the note, an ensemble and a space of its
  // own, eight voices in one AudioWorklet (aurora.js).
  { key: "dm:aurora",    label: "aurora",          defaultNote: 60, poly: true, melodic: true },
  // A sine torn through a pedal chain: fold, fuzz, crush, feedback, gate.
  // Six voices into one drive, or mono with glide (hellsine.js).
  { key: "dm:hellsine",  label: "hellsine",        defaultNote: 48, poly: true, melodic: true },
  // The flock: up to 48 tiny callers a note, gathering on it or scattering
  // from it (creature.js).
  { key: "dm:creature",     label: "creature",           defaultNote: 72, poly: true, melodic: true },
  // The hyperpop synth: a supersaw swarm and FM plastic, bent, stuttered and
  // vowelled, squashed flat (gloss.js).
  { key: "dm:gloss",     label: "gloss",           defaultNote: 60, poly: true, melodic: true },
  // The chiptune voice: a console's sound chip, two pulses, a 4-bit wave and
  // a noise register, with the arps, sweeps and echo (cartridge.js).
  { key: "dm:cartridge", label: "cartridge",       defaultNote: 60, poly: true, melodic: true },
  // The wave-scanning polysynth: two oscillators scanning banks of waves
  // through chained mutators, a third, two filters, eight voices (manifold.js).
  { key: "dm:manifold",  label: "manifold",        defaultNote: 60, poly: true, melodic: true },
  // The machine synth: eight machines behind one band filter and amp, one voice
  // or six (foundry.js).
  { key: "dm:foundry",   label: "foundry",         defaultNote: 48, poly: true, melodic: true },
  // The wavetable bass monster: three wavetable oscillators in unison, a warp,
  // a mod oscillator, feedback, two filters, a synced wobble (leviathan.js).
  { key: "dm:leviathan", label: "leviathan",       defaultNote: 36, poly: true, melodic: true },
  // One note in, a chord out: a chord synth with a voicing dial, strums, arps
  // and a bass of its own (trellis.js).
  { key: "dm:trellis",   label: "trellis",         defaultNote: 60, poly: true, melodic: true },
].map(e => ({ ...e, group: "Emulators", type: "drum-synth", poly: e.poly ?? false, melodic: e.melodic ?? false }))
  // Alphabetical by name, wherever an engine is added in the list above.
  .sort((a, b) => a.label.localeCompare(b.label));

export const TEXTURE_ENGINES = [
  { key: "dm:granular", label: "granular sampler", defaultNote: 60, poly: true, melodic: true },
].map(e => ({ ...e, group: "texture", type: "granular", poly: e.poly ?? false, melodic: e.melodic ?? false }));

export const WAVETABLE_ENGINES = [
  { key: "wt:akwf", label: "wavetable", defaultNote: 60, poly: true, melodic: true },
].map(e => ({ ...e, group: "wavetable", type: "wavetable", poly: e.poly ?? false, melodic: e.melodic ?? false }));

// Multisampled instruments: a real recording every few notes, each note played
// from the nearest one (InstrumentVoice, voices.js). From
// nbrosowsky/tonejs-instruments (code MIT), which edited open libraries for
// consistency; rendered smaller by scripts/make-instruments.mjs and served
// from public/samples/inst/<id>/<note>.mp3 (a sharp spelled `s`: Fs2).
// `notes` are the sampled pitches; `credit` the library each came from.
export const INSTRUMENT_SAMPLE_BASE = "/samples/inst";
export const INSTRUMENTS = [
  { id: "guitar-acoustic", label: "acoustic guitar", defaultNote: 52,
    notes: ["D2", "D#2", "E2", "F2", "F#2", "G2", "G#2", "A2", "A#2", "B2", "C3", "C#3", "D3", "D#3", "E3", "F3", "F#3", "G3", "G#3", "A3", "A#3", "B3", "C4", "C#4", "D4", "D#4", "E4", "F4", "F#4", "G4", "G#4", "A4", "A#4", "B4", "C5", "C#5", "D5"],
    credit: { title: "Musical Instrument Samples", author: "University of Iowa Electronic Music Studios",
      url: "https://theremin.music.uiowa.edu/MIS.html", license: "free use, no restrictions" } },
  { id: "guitar-nylon", label: "nylon guitar", defaultNote: 52,
    notes: ["B1", "D2", "E2", "F#2", "G#2", "A2", "B2", "C#3", "D3", "E3", "F#3", "G3", "A3", "B3", "C#4", "D#4", "E4", "F#4", "G#4", "A4", "B4", "C#5", "D5", "E5", "F#5", "G5", "G#5", "A5", "A#5"],
    credit: { title: "classicalguitar multisampled", author: "quartertone (Freesound)",
      url: "https://freesound.org/people/quartertone/packs/11573/", license: "CC BY" } },
  { id: "guitar-electric", label: "sampled electric guitar", defaultNote: 52,
    notes: ["C#2", "E2", "F#2", "A2", "C3", "D#3", "F#3", "A3", "C4", "D#4", "F#4", "A4", "C5", "D#5", "F#5", "A5", "C6"],
    credit: { title: "Karoryfer Samples", author: "Karoryfer",
      url: "https://www.karoryfer.com/karoryfer-samples", license: "CC0" } },
  { id: "bass-electric", label: "sampled electric bass", defaultNote: 40,
    notes: ["C#1", "E1", "G1", "A#1", "C#2", "E2", "G2", "A#2", "C#3", "E3", "G3", "A#3", "C#4", "E4", "G4", "A#4", "C#5"],
    credit: { title: "Karoryfer Samples", author: "Karoryfer",
      url: "https://www.karoryfer.com/karoryfer-samples", license: "CC0" } },
];
/** Who put the instruments together, credited beside each library. */
export const INSTRUMENT_SOURCE = {
  title: "tonejs-instruments", author: "Nicholaus P. Brosowsky",
  url: "https://github.com/nbrosowsky/tonejs-instruments", license: "MIT",
};
export const INSTRUMENT_ENGINES = INSTRUMENTS.map(i => ({
  key: `inst:${i.id}`, label: i.label, group: "instruments", type: "instrument",
  defaultNote: i.defaultNote, poly: true, melodic: true,
}));
/** The instrument behind an `inst:` engine key, or undefined. */
export function instrumentOf(engineKey) {
  const k = String(engineKey || "");
  return k.startsWith("inst:") ? INSTRUMENTS.find(i => i.id === k.slice(5)) : undefined;
}
/** Where one sampled note of an instrument is fetched from. */
export function instrumentNoteUrl(id, note) {
  return `${INSTRUMENT_SAMPLE_BASE}/${id}/${String(note).replace("#", "s")}.mp3`;
}

export const SAMPLE_BASE = "https://tonejs.github.io/audio/drum-samples";
// The one unified sampler engine. Absorbs the old `upload` + per-sample `smp:*`
// engines: a sampler track loads either a user file or one of the bundled
// samples (see BUNDLED_SAMPLES) via its source picker. The legacy `eleven`
// engine is gone — old sessions migrate to a sampler upload on load.
export const SAMPLER_ENGINE = {
  key: "sampler", label: "sampler", group: "sampler", type: "sampler",
  defaultNote: 60, poly: true, melodic: true,
};
export const SAMPLE_ENGINES = [
  { key: "smp:Techno/kick",   label: "techno kick" },
  { key: "smp:Techno/snare",  label: "techno snare" },
  { key: "smp:Techno/hihat",  label: "techno hat" },
  { key: "smp:Techno/tom1",   label: "techno tom" },
  { key: "smp:CR78/kick",     label: "cr78 kick" },
  { key: "smp:CR78/snare",    label: "cr78 snare" },
  { key: "smp:CR78/hihat",    label: "cr78 hat" },
  { key: "smp:breakbeat13/kick",  label: "break kick" },
  { key: "smp:breakbeat13/snare", label: "break snare" },
  { key: "smp:breakbeat13/hihat", label: "break hat" },
  { key: "smp:acoustic-kit/kick", label: "live kick" },
  { key: "smp:acoustic-kit/snare",label: "live snare" },
  { key: "smp:acoustic-kit/hihat",label: "live hat" },
  { key: "smp:R8/kick",   label: "r8 kick" },
  { key: "smp:R8/snare",  label: "r8 snare" },
  { key: "smp:R8/hihat",  label: "r8 hat" },
].map(e => ({ ...e, group: "sample", type: "sample", defaultNote: 60, poly: true }));

// Acoustic kits, rendered from three open sample libraries by
// scripts/make-drum-kits.mjs (which says which hit and which mics each file is)
// and served from the site itself, public/samples/<kit>/<part>.mp3. The same
// nine pieces in each, so a part can move between kits by changing the kit.
// Each library asks for its credit, and the sampler's source picker gives it.
export const KIT_SAMPLE_BASE = "/samples";
export const KIT_PARTS = [
  ["kick", "kick"], ["snare", "snare"], ["rim", "rim"], ["hihat", "hat"], ["openhat", "open hat"],
  ["tom1", "high tom"], ["tom2", "floor tom"], ["ride", "ride"], ["crash", "crash"],
];
export const ACOUSTIC_KITS = [
  {
    id: "salamander", label: "salamander", title: "Salamander Drumkit", author: "Alexander Holm",
    url: "https://archive.org/details/SalamanderDrumkit",
    license: "CC BY-SA 3.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
  },
  {
    id: "virtuosity", label: "virtuosity", title: "Virtuosity Drums", author: "Versilian Studios",
    url: "https://github.com/sfzinstruments/virtuosity_drums",
    license: "CC0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
  },
  {
    id: "drskit", label: "drs", title: "DRSKit", author: "DrumGizmo & DRSDrums",
    url: "https://drumgizmo.org/wiki/doku.php?id=kits:drskit",
    license: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
  },
];

// Bundled samples offered inside the sampler's source picker (id = key sans
// "smp:", used to build the load URL and stored as t.sampleSource.id). `kit`
// groups them in the picker. The acoustic kits never had `smp:` engine keys,
// so they are listed here and not in SAMPLE_ENGINES.
const kitOfId = (id) => id.split("/")[0];
export const BUNDLED_SAMPLES = [
  ...SAMPLE_ENGINES.map(e => {
    const id = e.key.replace(/^smp:/, "");
    return { id, label: e.label, kit: kitOfId(id) };
  }),
  ...ACOUSTIC_KITS.flatMap(k => KIT_PARTS.map(([part, name]) => ({
    id: `${k.id}/${part}`, label: `${k.label} ${name}`, kit: k.id,
  }))),
];
// The picker's heading over each kit.
export const SAMPLE_KIT_LABELS = {
  Techno: "techno", CR78: "cr78", breakbeat13: "breakbeat", "acoustic-kit": "live",
  R8: "r8", ...Object.fromEntries(ACOUSTIC_KITS.map(k => [k.id, k.title.toLowerCase()])),
};
const LOCAL_KITS = new Set(ACOUSTIC_KITS.map(k => k.id));
/** Where a bundled sample (`t.sampleSource.id`) is fetched from. */
export function bundledSampleUrl(id) {
  const s = String(id);
  return LOCAL_KITS.has(kitOfId(s)) ? `${KIT_SAMPLE_BASE}/${s}.mp3` : `${SAMPLE_BASE}/${s}.mp3`;
}

// Texture library for the granular engine. Sustained, evolving material — what
// granular synthesis actually wants — from the Lemondrop Pack (GPL-3.0, by
// callimero). Served from jsDelivr rather than committed: the pack is ~105 MB
// and jsDelivr sends `access-control-allow-origin: *`, so decodeAudioData can
// read it the same way the bundled drum kits stream from tonejs.github.io.
export const GRANULAR_SAMPLE_BASE = "https://cdn.jsdelivr.net/gh/callimero/Lemondrop_Pack@main/Samples";
export const GRANULAR_SAMPLE_CREDIT = {
  title: "Lemondrop Pack",
  author: "callimero",
  url: "https://github.com/callimero/Lemondrop_Pack",
  license: "GPL-3.0",
};
export const GRANULAR_SAMPLES = [
  { id: "Reface/Reface_AmbPad",        label: "ambient pad" },
  { id: "Reface/Reface_Ambience",      label: "ambience" },
  { id: "Reface/Reface_AmbientGrain",  label: "ambient grain" },
  { id: "Reface/Reface_BassPad",       label: "bass pad" },
  { id: "Reface/Reface_Choir",         label: "choir" },
  { id: "Reface/HardSadPad",           label: "sad pad" },
  { id: "Reface/Reface_ClickAmbience", label: "click ambience" },
  { id: "Reface/Reface_LeadRev",       label: "reverse lead" },
  { id: "Microfreak/Aeonoium",         label: "aeonium drone" },
  { id: "Microfreak/BeckonForth",      label: "beckon drone" },
  { id: "Microfreak/HarmoXtrins",      label: "harmonic strings" },
  { id: "Microfreak/SleepyTines",      label: "sleepy tines" },
  { id: "Microfreak/Wohane",           label: "wohane" },
  { id: "Microfreak/PsyPhase",         label: "psy phase" },
];

export const MIDI_ENGINE = {
  key: "midi", label: "midi out", group: "midi", type: "midi",
  defaultNote: 60, poly: true,
};

// An fx bus: a track with no instrument in it. Other tracks send their output
// here instead of to the master, and this track's filter / eq / comp / fx rack,
// its mod matrix and its automation lanes then shape all of them at once —
// which is a thing neither the mod matrix nor the lanes could do before, since
// both belong to a single track. Building it as an engine rather than a fourth
// kind of node is what makes all of that come for free: the summing gain is the
// only part that is new, and everything downstream of it is the ordinary
// per-track chain (see BusVoice in voices.js, routeTrackOutput in signal.js).
export const BUS_ENGINE = {
  key: "bus", label: "fx bus", group: "bus", type: "bus",
  defaultNote: 60, poly: true,
};

export const UPLOAD_ENGINE = {
  key: "upload", label: "upload a sample…", group: "user samples", type: "upload",
  defaultNote: 60, poly: true, melodic: true,
};


// Every engine that exists without a browser -- everything in the catalog but
// the saved patches, which live in localStorage. catalog.js builds the live
// list from these plus those; this is the list a Node process can ask.
export const STATIC_ENGINES = [
  ...plaitsEntries(), ...DRUM_SYNTH_ENGINES, ...ANALOG_ENGINES, ...TEXTURE_ENGINES,
  ...WAVETABLE_ENGINES, ...INSTRUMENT_ENGINES, SAMPLER_ENGINE, MIDI_ENGINE, BUS_ENGINE,
];
const STATIC_ENGINE_MAP = new Map(STATIC_ENGINES.map(e => [e.key, e]));
/** The catalog entry for an engine key, or undefined. Saved patches
 *  (`saved:<name>`) are not here -- see catalog.js's engineByKey. */
export function staticEngineByKey(key) { return STATIC_ENGINE_MAP.get(key); }

// ---- what the four track sliders mean --------------------------------------
// harm / timb / morph / decay are one set of controls wired to every engine, and
// the analog engines relabel them so the intent shows. null hides the field
// (the control isn't used by that engine). params.js
// (updatePlaitsControlsVisibility) reads this; so does the song builder, which
// is why it is data here rather than a chain of ternaries there.
/** @returns {{harm:string|null, timb:string|null, morph:string|null, decay:string|null}} */
export function engineSliderLabels(engineKey) {
  const k = String(engineKey || "");
  switch (k) {
    case "dm:snarl":     return { harm: "pwm rate", timb: "pw",     morph: null,        decay: null };
    case "dm:ladder":    return { harm: "cutoff",   timb: "reso",   morph: "env amt",   decay: "decay" };
    case "dm:drift":     return { harm: "pwm rate", timb: "pw",     morph: "chorus",    decay: "dec" };
    case "dm:guitar":    return { harm: "drive",    timb: "tone",   morph: "bloom",     decay: "sustain" };
    case "dm:bass":      return { harm: "drive",    timb: "tone",   morph: "comp",      decay: "sustain" };
    case "dm:sub":       return { harm: "drive",    timb: "tone",   morph: "shape",     decay: "decay" };
    case "dm:siege":       return { harm: "drive",    timb: "click",  morph: "depth",     decay: "decay" };
    case "dm:squall":      return { harm: "cutoff",   timb: "env",    morph: "bend",      decay: "decay" };
    case "dm:drone":     return { harm: "cutoff",   timb: "a0",     morph: "a1",        decay: "a2" };
    case "dm:vox":       return { harm: "vowel",    timb: "size",   morph: "breath",    decay: "release" };
    case "dm:breath":    return { harm: "tone",     timb: "air",    morph: "vibrato",   decay: "release" };
    case "dm:lancet":      return { harm: "timbre",   timb: "color",  morph: "fx",        decay: "decay" };
    case "dm:halo":        return { harm: "tone",     timb: "size",   morph: "spread",    decay: "decay" };
    case "dm:tines":     return { harm: "tine",     timb: "bite",   morph: "chorus",    decay: "decay" };
    case "dm:aurora":    return { harm: "wave",     timb: "bright", morph: "swell",     decay: "release" };
    case "dm:oracle":    return { harm: "detune",   timb: "shape",  morph: "drive",     decay: "decay" };
    case "dm:manifold":  return { harm: "scan",     timb: "cutoff", morph: "mutate",    decay: "decay" };
    case "dm:foundry":   return { harm: "shape",    timb: "edge",   morph: "body",      decay: "decay" };
    case "dm:leviathan": return { harm: "position", timb: "cutoff", morph: "wobble",    decay: "decay" };
    case "dm:hellsine":  return { harm: "drive",    timb: "tone",   morph: "fold",      decay: "decay" };
    case "dm:creature":     return { harm: "count",    timb: "flock",  morph: "chatter",   decay: "length" };
    case "dm:gloss":     return { harm: "swarm",    timb: "bright", morph: "squash",    decay: "decay" };
    case "dm:cartridge": return { harm: "shape",    timb: "tone",   morph: "vibrato",   decay: "decay" };
    case "dm:trellis":   return { harm: "voicing",  timb: "tone",   morph: "ensemble",  decay: "decay" };
    case "dm:granular":  return { harm: "grain",    timb: "dense",  morph: "pos",       decay: "spray" };
    case "inst:guitar-acoustic": case "inst:guitar-nylon": case "inst:guitar-electric": case "inst:bass-electric":
                         return { harm: null,       timb: "tone",   morph: null,        decay: "release" };
    case "wt:akwf":      return { harm: "wave",     timb: "warm",   morph: "detune",    decay: "decay" };
    case "dm:silverbox": return { harm: "cutoff",   timb: "reso",   morph: "env mod",   decay: "decay" };
    case "dm:contagion": return { harm: "cutoff",   timb: "reso",   morph: "shape 1",   decay: "decay" };
    case "dm:hexop":     return { harm: "bright",   timb: "fbk",    morph: "mod dec",   decay: "decay" };
    case "dm:808-kick":  return { harm: "tune",     timb: "tone",   morph: "drive",     decay: "decay" };
    case "dm:808-snare": return { harm: "tune",     timb: "tone",   morph: "snappy",    decay: "decay" };
    case "dm:808-clap":  return { harm: "tune",     timb: "tone",   morph: "spread",    decay: "decay" };
    case "dm:808-chat": case "dm:808-ohat": case "dm:808-cowbell":
                         return { harm: "tune",     timb: "tone",   morph: null,        decay: "decay" };
    case "dm:909-kick":  return { harm: "tune",     timb: "attack", morph: "drive",     decay: "decay" };
    case "dm:909-snare": return { harm: "tune",     timb: "tone",   morph: "snappy",    decay: "decay" };
    case "dm:909-clap":  return { harm: "tune",     timb: "tone",   morph: "spread",    decay: "decay" };
    case "dm:909-chat": case "dm:909-ohat":
                         return { harm: "tune",     timb: "tone",   morph: null,        decay: "decay" };
  }
  return { harm: "harm", timb: "timb", morph: "morph", decay: "decay" };
}


// ---- contagion (contagion.js) ----------------------------------------------

// Panel controls, in UI order. render.js / session.js walk these lists so the
// wiring stays in one place (same convention as GRAN_NUM_KEYS).
export const CONTAGION_NUM_KEYS = [
  "vosc2semi", "vosc2det", "vpw", "vshape2", "vpw2", "vfm", "vring",
  "vunidet", "vunispread",
  "vcut2", "vreso2", "vbal", "vsatamt", "venvamt",
  "vatk", "vsus", "vrel", "vslope",
  "vfatk", "vfdec", "vfsus", "vfrel", "vfslope",
];
export const CONTAGION_SEL_KEYS = ["vmode1", "vpoles", "vmode2", "vroute", "vsat", "vsubwave", "vsync", "vuni"];

export const CONTAGION_DEFAULTS = {
  vosc2semi: 0, vosc2det: 0.08, vpw: 0.5, vshape2: 0.5, vpw2: 0.5, vfm: 0, vring: 0,
  vunidet: 0.3, vunispread: 0.6,
  vcut2: 0, vreso2: 0.5, vbal: 0, vsatamt: 0.3, venvamt: 0.5,
  vatk: 0.02, vsus: 0.6, vrel: 0.25, vslope: 0,
  // The filter envelope starts where the amp envelope does (decay at the
  // track decay slider's default), which is how the two used to share one.
  vfatk: 0.02, vfdec: 0.4, vfsus: 0.6, vfrel: 0.25, vfslope: 0,
  vmode1: "lp", vpoles: "4", vmode2: "lp", vroute: "ser", vsat: "soft",
  vsubwave: "square", vsync: "off", vuni: "1",
};

// ---- patches for the engines with few controls of their own ----------------
// The silverbox, the contagion, snarl, drift and tines. Written as plain track
// params (`p`), since these five share the four sliders, the osc-mix row and
// the osc-mod row rather than owning a prefixed panel; the contagion's sit on
// CONTAGION_DEFAULTS. Each entry is complete for its engine, so nothing of the
// old sound stays behind (test/analogPatches.test.js).

const SILVERBOX_TONES = {
  "acid line": {
    d: "the saw with the resonance up and the envelope half open: the line everyone means by acid. Accents and slides do the rest",
    p: { sbwave: "saw", harm: 0.3, timb: 0.75, morph: 0.55, decay: 0.4, sbaccent: 0.7 },
  },
  "squelch": {
    d: "the filter nearly shut, resonance at the top of its safe range and a short deep sweep: a wet blip on every note",
    p: { sbwave: "saw", harm: 0.2, timb: 0.82, morph: 0.7, decay: 0.15, sbaccent: 0.8 },
  },
  "hollow square": {
    d: "the square wave, medium resonance, a gentle sweep: woody and round, further back than the saw",
    p: { sbwave: "square", harm: 0.32, timb: 0.55, morph: 0.4, decay: 0.45, sbaccent: 0.5 },
  },
  "rubber bass": {
    d: "low resonance and a short small sweep: a plain bouncing bassline with no squeal in it",
    p: { sbwave: "saw", harm: 0.24, timb: 0.3, morph: 0.38, decay: 0.2, sbaccent: 0.4 },
  },
  "slow burn": {
    d: "the longest decay, so each note closes slowly and tied notes smear into one another: hypnotic, for long slides",
    p: { sbwave: "saw", harm: 0.34, timb: 0.68, morph: 0.55, decay: 0.95, sbaccent: 0.6 },
  },
  "cellar": {
    d: "the square with the filter almost closed: a dark thud of a bass, felt more than heard, under a busier part",
    p: { sbwave: "square", harm: 0.16, timb: 0.35, morph: 0.22, decay: 0.35, sbaccent: 0.3 },
  },
  "wide open": {
    d: "a high cutoff, little resonance and little sweep: the bare saw, buzzing. Made for a distortion after it",
    p: { sbwave: "saw", harm: 0.66, timb: 0.3, morph: 0.2, decay: 0.5, sbaccent: 0.6 },
  },
  "accent storm": {
    d: "the square with the accent all the way up: soft steps mutter, hard ones leap out, and hard ones in a row climb",
    p: { sbwave: "square", harm: 0.26, timb: 0.78, morph: 0.5, decay: 0.1, sbaccent: 1 },
  },
};

const CONTAGION_TONES = {
  "trance saws": {
    d: "two saws in eight-voice unison, wide, the filter mostly open: the supersaw chord",
    p: { harm: 0.7, timb: 0.12, morph: 0.66, decay: 0.7, osc1: 0.6, osc2: 0.55, osc3: 0.15, osc4: 0,
         vshape2: 0.66, vosc2det: 0.2, vuni: "8", vunidet: 0.45, vunispread: 0.95, venvamt: 0.2, vreso2: 0.1,
         vatk: 0.1, vsus: 0.85, vrel: 0.6, vsatamt: 0.15 },
  },
  "supersaw pluck": {
    d: "the wide saws again with the filter snapping shut: a short bright pluck for arps and off-beat stabs",
    p: { harm: 0.36, timb: 0.2, morph: 0.66, decay: 0.62, osc1: 0.6, osc2: 0.55, osc3: 0.1, osc4: 0,
         vshape2: 0.66, vosc2det: 0.15, vuni: "6", vunidet: 0.35, vunispread: 0.9, venvamt: 0.85, vreso2: 0.15,
         vatk: 0, vsus: 0.1, vrel: 0.5, vfatk: 0, vfdec: 0.55, vfsus: 0, vfrel: 0.45 },
  },
  "reese": {
    d: "two saws beating slowly against each other over a sub, dark, with the saturation holding it together: a long moving bass",
    p: { harm: 0.42, timb: 0.15, morph: 0.66, decay: 0.7, osc1: 0.6, osc2: 0.6, osc3: 0.4, osc4: 0,
         vshape2: 0.66, vosc2det: 0.45, vuni: "2", vunidet: 0.5, vunispread: 0.3, venvamt: 0.08, vreso2: 0.1,
         vsubwave: "triangle", vsat: "soft", vsatamt: 0.5, vatk: 0.05, vsus: 1, vrel: 0.35 },
  },
  "neuro growl": {
    d: "osc 1 bending osc 2 into a hard saturator between a band pass and a low pass: a talking bass. Put a lane on the cutoff",
    p: { harm: 0.5, timb: 0.55, morph: 0.75, decay: 0.7, osc1: 0.5, osc2: 0.65, osc3: 0.45, osc4: 0,
         vshape2: 0.6, vosc2det: 0.12, vfm: 0.3, vuni: "2", vunidet: 0.3, vunispread: 0.4, vmode1: "bp", vpoles: "2",
         vcut2: 0.45, vreso2: 0.35, vsat: "hard", vsatamt: 0.65, venvamt: 0.2, vatk: 0, vsus: 0.9, vrel: 0.3 },
  },
  "sync lead": {
    d: "osc 2 forced to osc 1's pitch from well above it: the tearing lead. Move semi for a different vowel of it",
    p: { harm: 0.72, timb: 0.2, morph: 0.66, decay: 0.7, osc1: 0.25, osc2: 0.7, osc3: 0.1, osc4: 0,
         vosc2semi: 15, vshape2: 0.66, vsync: "on", vuni: "2", vunidet: 0.25, vunispread: 0.5, venvamt: 0.25, vreso2: 0.1,
         vatk: 0.05, vsus: 0.85, vrel: 0.45, vsatamt: 0.35 },
  },
  "warm brass": {
    d: "two saws and a filter that opens a moment after the note: the soft brass section, for held chords",
    p: { harm: 0.42, timb: 0.1, morph: 0.6, decay: 0.75, osc1: 0.6, osc2: 0.5, osc3: 0.15, osc4: 0,
         vshape2: 0.6, vosc2det: 0.12, vuni: "2", vunidet: 0.2, vunispread: 0.5, venvamt: 0.5, vreso2: 0.05,
         vatk: 0.4, vsus: 0.85, vrel: 0.55, vfatk: 0.55, vfdec: 0.75, vfsus: 0.55, vfrel: 0.55 },
  },
  "night pad": {
    d: "soft shapes in slow four-voice unison, each filter in its own ear, everything arriving and leaving late",
    p: { harm: 0.5, timb: 0.2, morph: 0.45, decay: 0.85, osc1: 0.55, osc2: 0.55, osc3: 0.2, osc4: 0.04,
         vshape2: 0.6, vosc2det: 0.18, vuni: "4", vunidet: 0.3, vunispread: 1, vroute: "split", vcut2: 0.2, vreso2: 0.25,
         venvamt: 0.25, vsatamt: 0.15, vatk: 0.78, vsus: 0.9, vrel: 0.85, vfatk: 0.85, vfdec: 0.9, vfsus: 0.5, vfrel: 0.85 },
  },
  "rubber pluck": {
    d: "a pulse and a sub through a resonant four-pole snap: a dry round pluck for basslines and house riffs",
    p: { harm: 0.32, timb: 0.45, morph: 0.95, decay: 0.6, osc1: 0.65, osc2: 0.2, osc3: 0.35, osc4: 0,
         vpw: 0.35, vshape2: 0.66, vosc2det: 0.05, venvamt: 0.6, vreso2: 0.1,
         vatk: 0, vsus: 0.05, vrel: 0.35, vfatk: 0, vfdec: 0.5, vfsus: 0, vfrel: 0.35 },
  },
  "ring bell": {
    d: "two sines multiplied a tritone and an octave apart: a clangorous bell with a long fall",
    p: { harm: 0.85, timb: 0.05, morph: 0, decay: 0.88, osc1: 0.35, osc2: 0.2, osc3: 0, osc4: 0,
         vosc2semi: 18, vosc2det: 0.05, vshape2: 0, vring: 0.8, venvamt: 0, vreso2: 0, vsat: "off", vsatamt: 0,
         vatk: 0, vsus: 0, vrel: 0.8 },
  },
  "broken radio": {
    d: "a pulse through the bit reducer and a band pass, noise in the gaps: small, crushed and lo-fi on purpose",
    p: { harm: 0.62, timb: 0.4, morph: 0.9, decay: 0.6, osc1: 0.6, osc2: 0.35, osc3: 0, osc4: 0.12,
         vpw: 0.3, vshape2: 0.8, vosc2semi: 7, vosc2det: 0.2, vsat: "bits", vsatamt: 0.7, vmode2: "bp", vreso2: 0.3,
         venvamt: 0.15, vatk: 0, vsus: 0.6, vrel: 0.3 },
  },
};

const SNARL_TONES = {
  "growl bass": {
    d: "the saw over a loud sub with a touch of audio-rate fm, driven into a resonant filter that barks on every note: rough at the top, solid underneath",
    p: { harm: 0.08, timb: 0.35, osc1: 0.6, osc2: 0.25, osc3: 0.15, osc4: 0.65, ultra: 0.3, fm: 0.06, metal: 0.2,
         snfcut: 0.38, snfreso: 0.45, snfenv: 0.45, snfatk: 0.1, snfdec: 0.5, snfsus: 0.25, snfrel: 0.35, snfdrive: 0.45 },
  },
  "ultra lead": {
    d: "the saw and its detuned copy at full behind a filter that opens a little on each note: thick, bright and forward",
    p: { harm: 0.05, timb: 0.3, osc1: 0.7, osc2: 0.1, osc3: 0, osc4: 0.2, ultra: 1, fm: 0, metal: 0,
         snfcut: 0.68, snfreso: 0.25, snfenv: 0.25, snfatk: 0.1, snfdec: 0.6, snfsus: 0.5, snfrel: 0.4, snfdrive: 0.15 },
  },
  "metal fold": {
    d: "the triangle folded over several times through a ringing bandpass: hollow, hard and clanging, for riffs that cut",
    p: { harm: 0.05, timb: 0.3, osc1: 0.4, osc2: 0, osc3: 1, osc4: 0.6, ultra: 0, fm: 0, metal: 0.75,
         snfmode: "bp", snfcut: 0.42, snfreso: 0.4, snfenv: 0.4, snfatk: 0, snfdec: 0.55, snfsus: 0.3, snfrel: 0.4, snfdrive: 0.3 },
  },
  "square bass": {
    d: "a still, nearly square pulse and the sub, rounded off and clean: plain and steady, the one to build a groove on",
    p: { harm: 0, timb: 0, osc1: 0, osc2: 0.6, osc3: 0.15, osc4: 0.6, ultra: 0, fm: 0, metal: 0,
         snfcut: 0.4, snfreso: 0.15, snfenv: 0.25, snfatk: 0, snfdec: 0.45, snfsus: 0.2, snfrel: 0.35 },
  },
  "restless pulse": {
    d: "the pulse with its width swept fast and wide, slowly closing over: it choruses against itself on held notes",
    p: { harm: 0.45, timb: 0.4, osc1: 0.12, osc2: 0.75, osc3: 0, osc4: 0.3, ultra: 0.2, fm: 0, metal: 0,
         snfcut: 0.5, snfreso: 0.3, snfenv: 0.35, snfatk: 0.2, snfdec: 0.75, snfsus: 0.4, snfrel: 0.45, snfdrive: 0.1 },
  },
  "scream": {
    d: "every oscillator bent hard by the fm into a filter driven to its edge: more noise than note. One at a time, with a delay",
    p: { harm: 0.2, timb: 0.6, osc1: 0.85, osc2: 0.5, osc3: 0.3, osc4: 0.3, ultra: 0.7, fm: 0.45, metal: 0.5,
         snfcut: 0.55, snfreso: 0.7, snfenv: 0.2, snfatk: 0.35, snfdec: 0.6, snfsus: 0.6, snfrel: 0.4, snfdrive: 0.85 },
  },
  "thin wire": {
    d: "a narrow pulse with no sub and the bottom cut away: small and nasal, for a line that sits over a big bass",
    p: { harm: 0.1, timb: 0.95, osc1: 0.2, osc2: 1, osc3: 0, osc4: 0, ultra: 0, fm: 0, metal: 0,
         snfmode: "hp", snfcut: 0.34, snfreso: 0.35, snfenv: 0.1, snfatk: 0, snfdec: 0.4, snfsus: 0.3, snfrel: 0.4 },
  },
  "sub and dust": {
    d: "almost all sub with a little folded triangle on top and the drive warming both, so a small speaker still hears where the note is",
    p: { harm: 0, timb: 0.2, osc1: 0.06, osc2: 0, osc3: 0.25, osc4: 0.9, ultra: 0, fm: 0, metal: 0.35,
         snfcut: 0.45, snfreso: 0.05, snfenv: 0.15, snfatk: 0, snfdec: 0.4, snfsus: 0.3, snfrel: 0.35, snfdrive: 0.3 },
  },
};

const DRIFT_TONES = {
  "slow chorus": {
    d: "a slow pulse-width sweep, the sub and a full chorus behind a half-closed filter: the warm chord sound the engine was built around",
    p: { harm: 0.08, timb: 0.3, morph: 0.65, decay: 0.55, osc1: 0.6, osc2: 0.35, osc3: 0.01,
         drfcut: 0.56, drfreso: 0.1, drfenv: 0.2, drfatk: 0.4, drfdec: 0.7, drfsus: 0.6, drfrel: 0.5 },
  },
  "string machine": {
    d: "no sub, a quicker sweep and the chorus all the way up, each note opening as it swells: thin, wide and shimmering, for high held chords",
    p: { harm: 0.16, timb: 0.4, morph: 1, decay: 0.9, osc1: 0.7, osc2: 0, osc3: 0.03,
         drfcut: 0.5, drfreso: 0.05, drfenv: 0.4, drfatk: 0.66, drfdec: 0.7, drfsus: 0.85, drfrel: 0.6 },
  },
  "square sub": {
    d: "a near-square wave over a loud square an octave down, dry, with the top taken off: a big round bass",
    p: { harm: 0, timb: 0, morph: 0, decay: 0.12, osc1: 0.5, osc2: 0.7, osc3: 0,
         drfcut: 0.4, drfreso: 0.12, drfenv: 0.25, drfatk: 0, drfdec: 0.45, drfsus: 0.2, drfrel: 0.3 },
  },
  "house stab": {
    d: "a narrower pulse with some sub, the filter snapping shut on every note of the chord: for off-beats",
    p: { harm: 0.03, timb: 0.55, morph: 0.4, decay: 0.08, osc1: 0.7, osc2: 0.3, osc3: 0,
         drfcut: 0.4, drfreso: 0.3, drfenv: 0.6, drfatk: 0, drfdec: 0.5, drfsus: 0.05, drfrel: 0.35 },
  },
  "neon lead": {
    d: "a pulse swept fast enough to hear as vibrato, half chorused, a little peak on the filter: the bright single line on top",
    p: { harm: 0.4, timb: 0.35, morph: 0.5, decay: 0.5, osc1: 0.75, osc2: 0.15, osc3: 0,
         drfcut: 0.66, drfreso: 0.28, drfenv: 0.25, drfatk: 0.12, drfdec: 0.55, drfsus: 0.5, drfrel: 0.4 },
  },
  "sea fog": {
    d: "noise and tone under a slow filter that rises and falls with each note: breath and surf with a chord somewhere inside it",
    p: { harm: 0.06, timb: 0.2, morph: 0.85, decay: 0.8, osc1: 0.4, osc2: 0.25, osc3: 0.22,
         drfcut: 0.42, drfreso: 0.4, drfenv: 0.4, drfatk: 0.8, drfdec: 0.8, drfsus: 0.4, drfrel: 0.7 },
  },
  "hollow reed": {
    d: "a still square with no sub and almost no chorus, softly filtered: clarinet-like and plain, for a melody",
    p: { harm: 0.02, timb: 0, morph: 0.15, decay: 0.4, osc1: 0.7, osc2: 0, osc3: 0.02,
         drfcut: 0.55, drfreso: 0.08, drfenv: 0.15, drfatk: 0.3, drfdec: 0.5, drfsus: 0.7, drfrel: 0.4 },
  },
  "worn tape": {
    d: "a very narrow pulse over the sub with a little hiss, a deep chorus and no top end left: faded, uneven keys",
    p: { harm: 0.12, timb: 0.85, morph: 0.75, decay: 0.3, osc1: 0.95, osc2: 0.6, osc3: 0.06,
         drfcut: 0.54, drfreso: 0.15, drfenv: 0.3, drfatk: 0, drfdec: 0.6, drfsus: 0.25, drfrel: 0.45 },
  },
};

// `harm` is the modulator's ratio, 0.5 + 5 x harm: the whole ones (0.1, 0.3,
// 0.5, 0.7, 0.9 are 1 to 5) are in tune with the note, the ones between clang.
const TINES_TONES = {
  "suitcase": {
    d: "a soft hammer and a slow chorus: the warm electric piano for held soul and r&b chords",
    p: { harm: 0.1, timb: 0.3, morph: 0.4, decay: 0.45 },
  },
  "bright stage": {
    d: "the bell of the tine forward and a harder hammer: it barks when played hard, and cuts through a band",
    p: { harm: 0.5, timb: 0.6, morph: 0.2, decay: 0.4 },
  },
  "felt": {
    d: "hardly any hammer and no chorus: close to a sine, dark and private",
    p: { harm: 0.1, timb: 0.1, morph: 0, decay: 0.35 },
  },
  "wurly bite": {
    d: "an octave ratio struck hard with a short ring: reedy and dirty, for clipped comping",
    p: { harm: 0.3, timb: 0.75, morph: 0.1, decay: 0.15 },
  },
  "glass keys": {
    d: "a high ratio with a light touch and a long ring: a clear 80s bell piano for ballad chords",
    p: { harm: 0.9, timb: 0.3, morph: 0.45, decay: 0.7 },
  },
  "dream wash": {
    d: "a soft tone under the full chorus with the longest ring: chords run together into a pad",
    p: { harm: 0.3, timb: 0.18, morph: 1, decay: 0.95 },
  },
  "clav snap": {
    d: "a hard strike that is gone at once: dry and percussive, for sixteenth-note funk",
    p: { harm: 0.5, timb: 0.9, morph: 0, decay: 0 },
  },
  "cracked bell": {
    d: "a ratio that is not in tune with the note: clanging and a little wrong, for one or two notes at a time",
    p: { harm: 0.62, timb: 0.5, morph: 0.3, decay: 0.75 },
  },
};

// ---- the filters inside a voice (voiceFilter.js) ------------------------------
// Engine key -> its panel: the key prefix, the mod / automation namespace, and
// the controls as [short key, min, max, default, label]. The defaults are the
// filter wide open, where it passes the voice through untouched: what a song
// saved before it existed loads as.
const VCF_CTLS = [
  ["cut",  0, 1, 1,   "cutoff"],
  ["reso", 0, 1, 0,   "resonance"],
  ["env", -1, 1, 0,   "envelope amount"],
  ["atk",  0, 1, 0,   "filter attack"],
  ["dec",  0, 1, 0.4, "filter decay"],
  ["sus",  0, 1, 0.5, "filter sustain"],
  ["rel",  0, 1, 0.4, "filter release"],
];
export const VOICE_FILTERS = {
  "dm:drift": { prefix: "drf", ns: "drift", num: VCF_CTLS, sel: [] },
  "dm:snarl": {
    prefix: "snf", ns: "snarl", svf: true,
    num: [...VCF_CTLS, ["drive", 0, 1, 0, "filter drive"]],
    sel: [["mode", "lp", ["lp", "bp", "hp"]]],
  },
};
const vfAll = Object.values(VOICE_FILTERS);
export const VOICE_FILTER_NUM_KEYS = vfAll.flatMap(f => f.num.map(c => f.prefix + c[0]));
export const VOICE_FILTER_SEL_KEYS = vfAll.flatMap(f => f.sel.map(c => f.prefix + c[0]));
export const VOICE_FILTER_DEFAULTS = Object.fromEntries(
  vfAll.flatMap(f => [...f.num.map(c => [f.prefix + c[0], c[3]]), ...f.sel.map(c => [f.prefix + c[0], c[1]])]));
/** Every modulatable control: the param key, the engine, the namespace, the short key, its range and label. */
export const VOICE_FILTER_MODS = Object.entries(VOICE_FILTERS).flatMap(([engine, f]) =>
  f.num.map(([k, lo, hi, , label]) => ({ param: f.prefix + k, engine, ns: f.ns, k, lo, hi, label: `${f.ns} ${label}` })));
const vfDefaults = (engine) => Object.fromEntries(
  Object.entries(VOICE_FILTER_DEFAULTS).filter(([k]) => k.startsWith(VOICE_FILTERS[engine].prefix)));

const patchTable = (table, base = {}) => ({
  names: Object.keys(table),
  /** One line saying what a patch is for. */
  describe: (name) => table[name]?.d ?? "",
  /** A patch as a complete set of the engine's track params, or null. */
  tone: (name) => (table[name] ? { ...base, ...table[name].p } : null),
});

/** Engine key -> { names, describe(name), tone(name) }. */
export const ANALOG_PATCHES = {
  "dm:silverbox": patchTable(SILVERBOX_TONES, { sbtune: 0 }),
  "dm:contagion": patchTable(CONTAGION_TONES, CONTAGION_DEFAULTS),
  "dm:snarl": patchTable(SNARL_TONES, vfDefaults("dm:snarl")),
  "dm:drift": patchTable(DRIFT_TONES, vfDefaults("dm:drift")),
  "dm:tines": patchTable(TINES_TONES),
};

// ---- hexop (hexop.js) --------------------------------------------------------
// ---- panel wiring -------------------------------------------------------
// Every control is `d` + a short key, and the same short key spells its LFO
// target (`hexop_<short>`) and its automation lane (`hexop.<short>`) — so the three
// namespaces are one list rather than three, and adding a control is one line.

/** Per-operator controls, in panel column order. */
export const HEXOP_OP_CTLS = ["lvl", "rat", "fin", "det", "atk", "dec", "sus", "rel"];
export const HEXOP_OPS = [1, 2, 3, 4, 5, 6];

/** Global (non-per-operator) numeric controls, in panel order. */
export const HEXOP_GLOBAL_CTLS = ["ks", "vs", "peg", "pegr", "lfor", "lfod", "pmd", "amd"];

/** Short keys — what follows `hexop_` / `hexop.`; prefix with "d" for the param. */
export const HEXOP_MOD_KEYS = [
  ...HEXOP_GLOBAL_CTLS,
  ...HEXOP_OPS.flatMap(i => HEXOP_OP_CTLS.map(c => `${i}${c}`)),
];

/** Track param keys — what render.js / session.js / the voice walk. */
export const HEXOP_NUM_KEYS = HEXOP_MOD_KEYS.map(k => `d${k}`);
export const HEXOP_SEL_KEYS = ["dalg", "dlfow", "dlfok", ...HEXOP_OPS.map(i => `d${i}fix`)];

const OP_CTL_LABEL = {
  lvl: "level", rat: "ratio", fin: "fine", det: "detune",
  atk: "attack", dec: "decay", sus: "sustain", rel: "release",
};
const GLOBAL_LABEL = {
  ks: "hexop key scale", vs: "hexop velocity", peg: "hexop pitch env", pegr: "hexop pitch env rate",
  lfor: "hexop lfo speed", lfod: "hexop lfo delay", pmd: "hexop pitch mod", amd: "hexop amp mod",
};

/** Picker labels for the mod / automation menus. */
export const HEXOP_MOD_LABELS = Object.fromEntries(HEXOP_MOD_KEYS.map(k => [
  k,
  GLOBAL_LABEL[k] ?? `hexop op${k[0]} ${OP_CTL_LABEL[k.slice(1)]}`,
]));

/** [min, max] per short key. Modulation and automation both map through this,
 *  so a lane spans the slider's own range rather than a hardcoded 0..1. Keys
 *  not listed are plain 0..1 — kept in the table anyway so there's one path. */
const CTL_RANGE = { rat: [0, 31], det: [-7, 7], fin: [0, 0.99] };
export const HEXOP_MOD_RANGE = Object.fromEntries(HEXOP_MOD_KEYS.map(k => {
  if (k === "peg") return [k, [-1, 1]];                     // bipolar pitch env
  if (GLOBAL_LABEL[k]) return [k, [0, 1]];
  return [k, CTL_RANGE[k.slice(1)] ?? [0, 1]];              // per-operator
}));

/** 0..1 → the parameter's own units (automation lanes, and the mod base). */
export function hexopFromUnit(short, u) {
  const [lo, hi] = HEXOP_MOD_RANGE[short] ?? [0, 1];
  return lo + Math.max(0, Math.min(1, u)) * (hi - lo);
}

// An init voice: one carrier, one modulator at a musical level, everything else
// silent. It is what the machine powers up with, and the honest starting point
// for programming — the presets below are where the sounds are.
export const HEXOP_DEFAULTS = (() => {
  const d = {
    dalg: "1", dlfow: "tri", dlfok: "on",
    dks: 0.35, dvs: 0.5, dpeg: 0, dpegr: 0.3,
    dlfor: 0.35, dlfod: 0, dpmd: 0, damd: 0,
  };
  for (const i of HEXOP_OPS) {
    d[`d${i}lvl`] = i === 1 ? 1 : i === 2 ? 0.72 : 0;
    d[`d${i}rat`] = 1;
    d[`d${i}fin`] = 0;
    d[`d${i}det`] = 0;
    d[`d${i}atk`] = 0.01;
    d[`d${i}dec`] = 0.45;
    d[`d${i}sus`] = i === 1 ? 0.8 : 0.4;
    d[`d${i}rel`] = 0.3;
    d[`d${i}fix`] = "ratio";
  }
  return d;
})();

// Voices in the spirit of the machine's own — not its ROM patches, which are
// 155-byte sysex blobs of controls this panel doesn't have. Each one is a
// complete set of panel values, so loading it leaves nothing of the last.
const op = (lvl, rat, fin, atk, dec, sus, rel, det = 0, fix = "ratio") =>
  ({ lvl, rat, fin, atk, dec, sus, rel, det, fix });

const PRESET_VOICES = {
  "init": { alg: 1, bright: 0.5, fb: 0.25, ks: 0.35, vs: 0.5, ops: [
    op(1, 1, 0, 0.01, 0.45, 0.8, 0.3), op(0.72, 1, 0, 0.01, 0.45, 0.4, 0.3),
    op(0, 1, 0, 0.01, 0.45, 0.4, 0.3), op(0, 1, 0, 0.01, 0.45, 0.4, 0.3),
    op(0, 1, 0, 0.01, 0.45, 0.4, 0.3), op(0, 1, 0, 0.01, 0.45, 0.4, 0.3)] },

  // Three carrier/modulator pairs. The bark is op 2 at a high ratio decaying
  // fast under a carrier that doesn't — the tine hitting the tone bar.
  "e.piano": { alg: 5, bright: 0.52, fb: 0.12, ks: 0.55, vs: 0.85, ops: [
    op(1,    1,  0,    0.005, 0.42, 0.28, 0.25),
    op(0.78, 14, 0,    0.005, 0.16, 0,    0.2),
    op(0.86, 1,  0,    0.005, 0.5,  0.34, 0.28),
    op(0.6,  1,  0,    0.005, 0.34, 0.1,  0.22),
    op(0.5,  1,  0,    0.02,  0.62, 0.5,  0.35, 3),
    op(0.42, 2,  0.01, 0.02,  0.4,  0.2,  0.3, -3)] },

  // One carrier, everything else stacked into it, feedback wound up for grit.
  "bass": { alg: 16, bright: 0.46, fb: 0.5, ks: 0.2, vs: 0.6, ops: [
    op(1,    1, 0,    0.002, 0.32, 0.18, 0.16),
    op(0.62, 1, 0,    0.002, 0.24, 0.06, 0.14),
    op(0.4,  2, 0,    0.002, 0.2,  0,    0.14),
    op(0.55, 1, 0,    0.002, 0.26, 0.1,  0.16),
    op(0.34, 0, 0,    0.002, 0.3,  0.14, 0.16),
    op(0.3,  3, 0.02, 0.002, 0.18, 0,    0.14)] },

  // Inharmonic ratios and a long tail — the sound that put the hexop on every
  // record of 1984. Nothing here is a whole number but the carriers.
  "bell": { alg: 5, bright: 0.6, fb: 0.05, ks: 0.5, vs: 0.7, ops: [
    op(1,    1, 0,    0.002, 0.78, 0, 0.72),
    op(0.7,  3, 0.5,  0.002, 0.6,  0, 0.5),
    op(0.72, 2, 0,    0.002, 0.72, 0, 0.66),
    op(0.62, 7, 0.13, 0.002, 0.5,  0, 0.44),
    op(0.5,  1, 0.02, 0.002, 0.82, 0, 0.76, 4),
    op(0.55, 11, 0.4, 0.002, 0.42, 0, 0.4, -4)] },

  // Slow attack on the modulators, so the spectrum opens after the note does.
  "brass": { alg: 18, bright: 0.55, fb: 0.35, ks: 0.3, vs: 0.65, ops: [
    op(1,    1, 0,    0.12, 0.5, 0.75, 0.3),
    op(0.62, 1, 0,    0.3,  0.5, 0.6,  0.3),
    op(0.5,  1, 0.01, 0.34, 0.5, 0.55, 0.3, 3),
    op(0.45, 2, 0,    0.26, 0.5, 0.5,  0.3),
    op(0.5,  1, 0,    0.2,  0.5, 0.6,  0.3),
    op(0.34, 1, 0.02, 0.3,  0.5, 0.45, 0.3, -3)] },

  // Everything decays, nothing sustains, and the modulator goes first.
  "marimba": { alg: 5, bright: 0.5, fb: 0.08, ks: 0.6, vs: 0.8, ops: [
    op(1,    1, 0, 0.002, 0.4,  0, 0.3),
    op(0.66, 7, 0, 0.002, 0.14, 0, 0.12),
    op(0.55, 1, 0, 0.002, 0.34, 0, 0.28),
    op(0.5,  4, 0, 0.002, 0.1,  0, 0.1),
    op(0.34, 1, 0, 0.002, 0.46, 0, 0.36, 5),
    op(0.4,  3, 0, 0.002, 0.08, 0, 0.1)] },

  // Algorithm 32 is six carriers and no modulation at all — which is to say it
  // is a drawbar organ, if you tune the operators in octaves and fifths.
  "organ": { alg: 32, bright: 0.5, fb: 0.15, ks: 0.1, vs: 0.3, ops: [
    op(1,    1, 0, 0.006, 0.3, 1,    0.1),
    op(0.86, 2, 0, 0.006, 0.3, 1,    0.1),
    op(0.66, 3, 0, 0.006, 0.3, 0.95, 0.1),
    op(0.6,  4, 0, 0.006, 0.3, 0.95, 0.1),
    op(0.5,  6, 0, 0.006, 0.3, 0.9,  0.1),
    op(0.46, 8, 0, 0.006, 0.3, 0.9,  0.1)] },

  // The three-operator feedback loop of algorithm 4, detuned, opening slowly.
  "pad": { alg: 4, bright: 0.44, fb: 0.3, ks: 0.4, vs: 0.4, ops: [
    op(1,    1, 0,    0.3,  0.6, 0.85, 0.7, 3),
    op(0.5,  1, 0.01, 0.4,  0.6, 0.7,  0.6),
    op(0.42, 2, 0,    0.45, 0.6, 0.6,  0.6),
    op(0.9,  1, 0,    0.34, 0.6, 0.85, 0.7, -3),
    op(0.46, 3, 0.01, 0.4,  0.6, 0.65, 0.6),
    op(0.38, 1, 0.02, 0.5,  0.6, 0.6,  0.6)] },
};

/**
 * A preset as a complete set of track params (every panel control, so nothing
 * of the previous voice survives). The four track sliders come with it —
 * brightness and feedback are as much part of an FM voice as the operators.
 * @param {string} name
 * @returns {Record<string, number|string>|null}
 */
export function hexopPreset(name) {
  const v = PRESET_VOICES[name];
  if (!v) return null;
  const p = { ...HEXOP_DEFAULTS, dalg: String(v.alg) };
  if (v.ks != null) p.dks = v.ks;
  if (v.vs != null) p.dvs = v.vs;
  v.ops.forEach((o, idx) => {
    const i = idx + 1;
    p[`d${i}lvl`] = o.lvl; p[`d${i}rat`] = o.rat; p[`d${i}fin`] = o.fin;
    p[`d${i}det`] = o.det; p[`d${i}atk`] = o.atk; p[`d${i}dec`] = o.dec;
    p[`d${i}sus`] = o.sus; p[`d${i}rel`] = o.rel; p[`d${i}fix`] = o.fix;
  });
  // The four track sliders come with the voice — brightness and feedback are as
  // much a part of an FM patch as the operators, and the two decay macros have
  // to land back at neutral or the last preset's timing bleeds into this one.
  p.harm = v.bright;
  p.timb = v.fb;
  p.morph = v.modDec ?? 0.5;
  p.decay = v.dec ?? 0.5;
  return p;
}

export const HEXOP_PRESET_NAMES = Object.keys(PRESET_VOICES);

// A one-line diagram per algorithm for the dropdown: "1←2 3←4←5←6" reads as
// "operator 2 modulates 1, and 6 through 4 stack into 3", which is the only
// thing about an algorithm anyone needs at picking time.
export const HEXOP_ALG_LABELS = [
  "1←2 3←4←5←6", "1←2 3←4←5←6", "1←2←3 4←5←6", "1←2←3 4←5←6",
  "1←2 3←4 5←6", "1←2 3←4 5←6", "1←2 3←4+5←6", "1←2 3←4+5←6",
  "1←2 3←4+5←6", "1←2←3 4←5+6", "1←2←3 4←5+6", "1←2 3←4+5+6",
  "1←2 3←4+5+6", "1←2 3←4←5+6", "1←2 3←4←5+6", "1←2+3←4+5←6",
  "1←2+3←4+5←6", "1←2+3+4←5←6", "1←2←3 4←6 5←6", "1←3 2←3 4←5+6",
  "1←3 2←3 4←6 5←6", "1←2 3←6 4←6 5←6", "1 2←3 4←6 5←6", "1 2 3←6 4←6 5←6",
  "1 2 3 4←6 5←6", "1 2←3 4←5+6", "1 2←3 4←5+6", "1←2 3←4←5 6",
  "1 2 3←4 5←6", "1 2 3←4←5 6", "1 2 3 4 5←6", "1 2 3 4 5 6",
];

/**
 * Which operators you actually hear in this algorithm — the carriers. Read back
 * out of the diagram rather than kept as a second table: a carrier is exactly
 * an operator with no arrow pointing into it, which is what the leading number
 * of each group in the label means.
 * @param {number} alg 1-based algorithm number @returns {number[]}
 */
export function hexopCarriers(alg) {
  const d = HEXOP_ALG_LABELS[Math.max(0, Math.min(31, (alg | 0) - 1))] || "";
  return d.split(" ").map(g => Number(g.split("←")[0])).filter(Boolean);
}

// Which operator carries the feedback loop, per algorithm — the panel says so,
// because "feedback" means nothing until you know where it is wired.
export const HEXOP_ALG_FEEDBACK = [
  "6", "2", "6", "6→4", "6", "6→5", "6", "4", "2", "3", "6", "2",
  "6", "6", "2", "6", "2", "3", "6", "3", "3", "6", "6", "6",
  "6", "6", "3", "5", "6", "5", "6", "6",
];

// ---- electric guitar (guitar.js) ---------------------------------------------
// ---- the panel ----------------------------------------------------------
// One list, three namespaces — the same trick the hexop panel uses. Every control
// is `gt` + a short key, and that short key spells its LFO target (`gtr_<short>`)
// and its automation lane (`gtr.<short>`), so `gtbass` / `gtr_bass` / `gtr.bass`
// are one control. constants.js, automation.js and paramTargets.js map over
// GUITAR_MOD_KEYS rather than listing them.

/** Numeric panel controls: [short key, min, max, default, label]. */
export const GUITAR_NUM_CTLS = [
  ["pick",   0.02, 0.5, 0.28, "pick pos"],
  ["pnoise", 0,    1,   0.5,  "pick"],
  ["stiff",  0,    1,   0.25, "stiff"],
  ["pkup",   0.02, 0.5, 0.12, "pkup pos"],
  ["mute",   0,    1,   0,    "palm"],
  ["vib",    0,    1,   0.3,  "vibrato"],
  ["symp",   0,    1,   0.3,  "sympathy"],
  ["fnoise", 0,    1,   0.35, "fingers"],
  ["bass",   0,    1,   0.5,  "bass"],
  ["mid",    0,    1,   0.5,  "mid"],
  ["treb",   0,    1,   0.5,  "treble"],
  ["pres",   0,    1,   0.4,  "presence"],
  ["mast",   0,    1,   0.5,  "master"],
  ["sag",    0,    1,   0.3,  "sag"],
  ["mic",    0,    1,   0.35, "mic"],
  ["trem",   0,    1,   0,    "trem"],
  ["tremr",  0,    1,   0.4,  "trem rate"],
  ["sprg",   0,    1,   0,    "spring"],
];

/** Select controls: [short key, default, [values]]. */
export const GUITAR_SEL_CTLS = [
  ["amp",   "brit",   ["clean", "tweed", "ac", "brit", "lead", "hi", "jazz", "di"]],
  ["cab",   "4x12",   ["4x12", "2x12", "1x12", "1x8", "di"]],
  ["pkupt", "hum",    ["single", "hum", "p90"]],
  ["tremw", "sine",   ["sine", "square"]],
];

export const GUITAR_MOD_KEYS = GUITAR_NUM_CTLS.map(c => c[0]);
export const GUITAR_NUM_KEYS = GUITAR_MOD_KEYS.map(k => `gt${k}`);
export const GUITAR_SEL_KEYS = GUITAR_SEL_CTLS.map(c => `gt${c[0]}`);

/** Each control's own span, so a lane or an LFO covers the slider, not 0..1. */
export const GUITAR_MOD_RANGE = Object.fromEntries(GUITAR_NUM_CTLS.map(c => [c[0], [c[1], c[2]]]));

export const GUITAR_MOD_LABELS = Object.fromEntries(
  GUITAR_NUM_CTLS.map(([k, , , , label]) => [k, `guitar ${label}`]));

export const GUITAR_DEFAULTS = {
  ...Object.fromEntries(GUITAR_NUM_CTLS.map(c => [`gt${c[0]}`, c[3]])),
  ...Object.fromEntries(GUITAR_SEL_CTLS.map(c => [`gt${c[0]}`, c[1]])),
};

/** A 0..1 lane value in this control's own units. @param {string} k short key */
export function guitarFromUnit(k, u) {
  const [lo, hi] = GUITAR_MOD_RANGE[k] ?? [0, 1];
  return lo + Math.max(0, Math.min(1, u)) * (hi - lo);
}

// ---- famous tones -------------------------------------------------------
// A guitar sound is a rig, not a patch: the pickup, where you pick, the amp,
// how hard it is driven, the cab, and what is bouncing back off the speaker.
// Each of these is a complete set of all of that plus the four track sliders,
// so loading one leaves nothing of the last behind.
//
// They are named for what they sound like rather than for who played them —
// but the line under each says what it is reaching for, because that is the
// only useful thing to know at picking time.
const GUITAR_TONES = {
  "surf twang": {
    d: "bridge single coil, a clean American combo, deep amp tremolo and a tank full of spring",
    drive: 0.18, tone: 0.86, bloom: 0.1, sustain: 0.5,
    p: { pick: 0.2, pnoise: 0.85, stiff: 0.3, pkup: 0.13, mute: 0,
         bass: 0.5, mid: 0.35, treb: 0.78, pres: 0.55, mast: 0.7, sag: 0.25,
         mic: 0.6, trem: 0.7, tremr: 0.55, sprg: 0.85,
         amp: "clean", cab: "2x12", pkupt: "single", tremw: "sine" },
  },
  "funk clean": {
    d: "bridge single coil into a clean amp with the mids pulled out, picked hard and short",
    drive: 0.22, tone: 0.8, bloom: 0.05, sustain: 0.3,
    p: { pick: 0.18, pnoise: 0.8, stiff: 0.35, pkup: 0.12, mute: 0.15,
         bass: 0.35, mid: 0.3, treb: 0.75, pres: 0.6, mast: 0.7, sag: 0.2,
         mic: 0.65, trem: 0, tremr: 0.4, sprg: 0.1,
         amp: "clean", cab: "1x12", pkupt: "single", tremw: "sine" },
  },
  "jangle": {
    d: "neck and bridge together, barely breaking up and chiming, picked over the neck",
    drive: 0.34, tone: 0.72, bloom: 0.12, sustain: 0.55,
    p: { pick: 0.32, pnoise: 0.55, stiff: 0.2, pkup: 0.2, mute: 0,
         bass: 0.45, mid: 0.55, treb: 0.68, pres: 0.5, mast: 0.5, sag: 0.35,
         mic: 0.5, trem: 0, tremr: 0.4, sprg: 0.25,
         amp: "tweed", cab: "2x12", pkupt: "single", tremw: "sine" },
  },
  "chime": {
    d: "a brit combo sitting right on the edge of breaking up, bright and glassy",
    drive: 0.42, tone: 0.82, bloom: 0.18, sustain: 0.68,
    p: { pick: 0.22, pnoise: 0.6, stiff: 0.22, pkup: 0.14, mute: 0,
         bass: 0.42, mid: 0.5, treb: 0.72, pres: 0.65, mast: 0.55, sag: 0.4,
         mic: 0.55, trem: 0, tremr: 0.4, sprg: 0.2,
         amp: "ac", cab: "2x12", pkupt: "single", tremw: "sine" },
  },
  "country twang": {
    d: "bridge pickup, picked by the bridge, clean and compressed with a fast decay",
    drive: 0.26, tone: 0.9, bloom: 0.05, sustain: 0.3,
    p: { pick: 0.15, pnoise: 1, stiff: 0.4, pkup: 0.11, mute: 0.25,
         bass: 0.4, mid: 0.45, treb: 0.82, pres: 0.7, mast: 0.75, sag: 0.45,
         mic: 0.7, trem: 0, tremr: 0.4, sprg: 0.35,
         amp: "tweed", cab: "1x12", pkupt: "single", tremw: "sine" },
  },
  "blues burn": {
    d: "a small tweed amp with everything on ten: it sags, it compresses, and it blooms on a held note",
    drive: 0.72, tone: 0.6, bloom: 0.48, sustain: 0.72,
    p: { pick: 0.24, pnoise: 0.55, stiff: 0.28, pkup: 0.24, mute: 0,
         bass: 0.55, mid: 0.68, treb: 0.55, pres: 0.45, mast: 0.85, sag: 0.8,
         mic: 0.45, trem: 0, tremr: 0.4, sprg: 0.3,
         amp: "tweed", cab: "2x12", pkupt: "single", tremw: "sine" },
  },
  "brit stack": {
    d: "bridge humbucker into a cranked plexi and a 4x12, mostly power amp rather than preamp",
    drive: 0.68, tone: 0.68, bloom: 0.42, sustain: 0.66,
    p: { pick: 0.16, pnoise: 0.7, stiff: 0.3, pkup: 0.09, mute: 0.12,
         bass: 0.5, mid: 0.7, treb: 0.6, pres: 0.6, mast: 0.9, sag: 0.55,
         mic: 0.5, trem: 0, tremr: 0.4, sprg: 0.1,
         amp: "brit", cab: "4x12", pkupt: "hum", tremw: "sine" },
  },
  "rolled off": {
    d: "neck humbucker with the guitar's tone knob rolled right down, into a cranked amp, dark and vocal",
    drive: 0.74, tone: 0.12, bloom: 0.55, sustain: 0.8,
    p: { pick: 0.42, pnoise: 0.25, stiff: 0.18, pkup: 0.36, mute: 0,
         bass: 0.6, mid: 0.72, treb: 0.5, pres: 0.35, mast: 0.85, sag: 0.6,
         mic: 0.35, trem: 0, tremr: 0.4, sprg: 0.15,
         amp: "brit", cab: "4x12", pkupt: "hum", tremw: "sine" },
  },
  "fuzz lead": {
    d: "hard clipping, a woolly top end and enough bloom that held notes climb into feedback",
    drive: 0.95, tone: 0.5, bloom: 0.78, sustain: 0.85,
    p: { pick: 0.3, pnoise: 0.5, stiff: 0.35, pkup: 0.3, mute: 0,
         bass: 0.62, mid: 0.62, treb: 0.55, pres: 0.5, mast: 0.8, sag: 0.7,
         mic: 0.4, trem: 0, tremr: 0.4, sprg: 0.2,
         amp: "lead", cab: "4x12", pkupt: "single", tremw: "sine" },
  },
  "singing lead": {
    d: "moderate gain, huge string decay and the speaker feeding the string back hard enough that notes never stop",
    drive: 0.7, tone: 0.62, bloom: 0.88, sustain: 0.95,
    p: { pick: 0.36, pnoise: 0.35, stiff: 0.15, pkup: 0.34, mute: 0,
         bass: 0.5, mid: 0.75, treb: 0.58, pres: 0.55, mast: 0.75, sag: 0.5,
         mic: 0.4, trem: 0, tremr: 0.4, sprg: 0.25,
         amp: "lead", cab: "4x12", pkupt: "hum", tremw: "sine" },
  },
  "scooped metal": {
    d: "hi-gain with the mids taken out and the low end cut tight, palm muted",
    drive: 0.88, tone: 0.72, bloom: 0.2, sustain: 0.5,
    p: { pick: 0.06, pnoise: 0.9, stiff: 0.4, pkup: 0.05, mute: 0.55,
         bass: 0.7, mid: 0.12, treb: 0.78, pres: 0.75, mast: 0.6, sag: 0.15,
         mic: 0.6, trem: 0, tremr: 0.4, sprg: 0,
         amp: "hi", cab: "4x12", pkupt: "hum", tremw: "sine" },
  },
  "djent chug": {
    d: "hard palm mute, mids back in, and a low cut that leaves only the attack",
    drive: 0.82, tone: 0.78, bloom: 0.15, sustain: 0.35,
    p: { pick: 0.04, pnoise: 1, stiff: 0.5, pkup: 0.04, mute: 0.78,
         bass: 0.55, mid: 0.45, treb: 0.8, pres: 0.8, mast: 0.65, sag: 0.1,
         mic: 0.7, trem: 0, tremr: 0.4, sprg: 0,
         amp: "hi", cab: "4x12", pkupt: "hum", tremw: "sine" },
  },
  "grunge": {
    d: "a brit amp pushed into mush with the mids up, strings picked hard, loose and honking",
    drive: 0.8, tone: 0.55, bloom: 0.3, sustain: 0.45,
    p: { pick: 0.14, pnoise: 0.95, stiff: 0.45, pkup: 0.16, mute: 0.2,
         bass: 0.65, mid: 0.72, treb: 0.62, pres: 0.5, mast: 0.7, sag: 0.6,
         mic: 0.35, trem: 0, tremr: 0.4, sprg: 0.15,
         amp: "brit", cab: "4x12", pkupt: "hum", tremw: "sine" },
  },
  "jazz box": {
    d: "neck humbucker, thumb rather than pick, tone rolled back into an amp that never breaks up, round and dark",
    drive: 0.12, tone: 0.24, bloom: 0.05, sustain: 0.5,
    p: { pick: 0.46, pnoise: 0.12, stiff: 0.12, pkup: 0.4, mute: 0,
         bass: 0.6, mid: 0.6, treb: 0.35, pres: 0.15, mast: 0.4, sag: 0.2,
         mic: 0.25, trem: 0, tremr: 0.4, sprg: 0.1,
         amp: "jazz", cab: "1x12", pkupt: "hum", tremw: "sine" },
  },
};

export const GUITAR_TONE_NAMES = Object.keys(GUITAR_TONES);

/** One line saying what a tone is reaching for. @param {string} name */
export function guitarToneDescription(name) { return GUITAR_TONES[name]?.d ?? ""; }

/**
 * A famous tone as a complete set of track params — every panel control plus
 * the four track sliders, because on a guitar the drive and the sustain are as
 * much a part of the sound as the amp is.
 * @param {string} name
 * @returns {Record<string, number|string>|null}
 */
export function guitarTone(name) {
  const v = GUITAR_TONES[name];
  if (!v) return null;
  const out = { ...GUITAR_DEFAULTS };
  for (const [k, val] of Object.entries(v.p)) out[`gt${k}`] = val;
  out.harm = v.drive; out.timb = v.tone; out.morph = v.bloom; out.decay = v.sustain;
  return out;
}

// ---- electric bass (bass.js) ---------------------------------------------------
// ---- the panel ----------------------------------------------------------
// One list, three namespaces, as in hexop.js and guitar.js: every control is `bs`
// + a short key, and that short key spells its LFO target (`bas_<short>`) and
// its automation lane (`bas.<short>`).

/** Numeric panel controls: [short key, min, max, default, label]. */
export const BASS_NUM_CTLS = [
  ["pick",   0.02, 0.5, 0.22, "pluck pos"],
  ["attack", 0,    1,   0.4,  "hand"],
  ["stiff",  0,    1,   0.45, "stiff"],
  ["pkup",   0.02, 0.5, 0.1,  "pkup pos"],
  ["mute",   0,    1,   0,    "palm"],
  ["fnoise", 0,    1,   0.35, "fingers"],
  ["fret",   0,    1,   0.25, "fret"],
  ["grind",  0,    1,   0,    "grind"],
  ["xover",  0,    1,   0.4,  "xover"],
  ["sub",    0,    1,   0,    "sub"],
  ["bass",   0,    1,   0.5,  "bass"],
  ["lomid",  0,    1,   0.5,  "lo mid"],
  ["himid",  0,    1,   0.5,  "hi mid"],
  ["treb",   0,    1,   0.5,  "treble"],
  ["hpf",    0,    1,   0.15, "low cut"],
  ["mic",    0,    1,   0.4,  "mic"],
];

/** Select controls: [short key, default, [values]]. */
export const BASS_SEL_CTLS = [
  ["amp",   "svt",   ["di", "flip", "svt", "pig", "gk", "grit"]],
  ["cab",   "8x10",  ["8x10", "4x10", "1x15", "2x12", "di"]],
  ["pkupt", "p",     ["j", "p", "mm"]],
  ["strs",  "round", ["round", "flat"]],
];

export const BASS_MOD_KEYS = BASS_NUM_CTLS.map(c => c[0]);
export const BASS_NUM_KEYS = BASS_MOD_KEYS.map(k => `bs${k}`);
export const BASS_SEL_KEYS = BASS_SEL_CTLS.map(c => `bs${c[0]}`);

export const BASS_MOD_RANGE = Object.fromEntries(BASS_NUM_CTLS.map(c => [c[0], [c[1], c[2]]]));

export const BASS_MOD_LABELS = Object.fromEntries(
  BASS_NUM_CTLS.map(([k, , , , label]) => [k, `bass ${label}`]));

export const BASS_DEFAULTS = {
  ...Object.fromEntries(BASS_NUM_CTLS.map(c => [`bs${c[0]}`, c[3]])),
  ...Object.fromEntries(BASS_SEL_CTLS.map(c => [`bs${c[0]}`, c[1]])),
};

/** A 0..1 lane value in this control's own units. @param {string} k short key */
export function bassFromUnit(k, u) {
  const [lo, hi] = BASS_MOD_RANGE[k] ?? [0, 1];
  return lo + Math.max(0, Math.min(1, u)) * (hi - lo);
}

// ---- famous tones -------------------------------------------------------
// The rig, end to end: which bass, wound with what, played with what, into
// which amp and how compressed. Named for what they sound like; the line under
// each says what it is reaching for.
const BASS_TONES = {
  "motown": {
    d: "flatwounds on a precision with a foam mute under the bridge, tone rolled off into a small valve amp, all fundamental",
    drive: 0.66, tone: 0.14, comp: 0.55, sustain: 0.5,
    p: { pick: 0.22, attack: 0.2, stiff: 0.2, pkup: 0.16, mute: 0.4, fret: 0.1,
         grind: 0, xover: 0.4, sub: 0,
         bass: 0.62, lomid: 0.6, himid: 0.4, treb: 0.25, hpf: 0.1, mic: 0.3,
         amp: "flip", cab: "1x15", pkupt: "p", strs: "flat" },
  },
  "svt fingers": {
    d: "fingers on a precision into a big valve stack and an eight-by-ten, pushed just far enough to growl on the hard notes",
    drive: 0.55, tone: 0.6, comp: 0.4, sustain: 0.55,
    p: { pick: 0.16, attack: 0.4, stiff: 0.45, pkup: 0.1, mute: 0, fret: 0.25,
         grind: 0.18, xover: 0.45, sub: 0,
         bass: 0.58, lomid: 0.55, himid: 0.5, treb: 0.5, hpf: 0.2, mic: 0.45,
         amp: "svt", cab: "8x10", pkupt: "p", strs: "round" },
  },
  "pick grind": {
    d: "a plectrum by the bridge, roundwounds, and a solid-state amp with all the mids in",
    drive: 0.72, tone: 0.85, comp: 0.35, sustain: 0.45,
    p: { pick: 0.11, attack: 1, stiff: 0.6, pkup: 0.12, mute: 0.1, fret: 0.4,
         grind: 0.42, xover: 0.35, sub: 0,
         bass: 0.72, lomid: 0.45, himid: 0.6, treb: 0.7, hpf: 0.15, mic: 0.6,
         amp: "gk", cab: "4x10", pkupt: "j", strs: "round" },
  },
  "slap funk": {
    d: "thumb against the frets, fresh roundwounds, mids scooped out and compressed hard, all the clank left in",
    drive: 0.3, tone: 0.95, comp: 0.75, sustain: 0.6,
    p: { pick: 0.12, attack: 0.85, stiff: 0.7, pkup: 0.09, mute: 0, fret: 0.6,
         grind: 0.1, xover: 0.5, sub: 0,
         bass: 0.72, lomid: 0.25, himid: 0.35, treb: 0.85, hpf: 0.25, mic: 0.7,
         amp: "di", cab: "4x10", pkupt: "mm", strs: "round" },
  },
  "dub": {
    d: "neck pickup, flatwounds, tone down and the palm resting on the strings, through a fifteen-inch speaker",
    drive: 0.5, tone: 0.06, comp: 0.6, sustain: 0.35,
    p: { pick: 0.3, attack: 0.15, stiff: 0.15, pkup: 0.34, mute: 0.6, fret: 0.05,
         grind: 0, xover: 0.4, sub: 0.2,
         bass: 0.85, lomid: 0.6, himid: 0.25, treb: 0.1, hpf: 0.05, mic: 0.2,
         amp: "flip", cab: "1x15", pkupt: "p", strs: "flat" },
  },
  "modern di": {
    d: "straight into the desk, both pickups, compressed flat and even and uncoloured",
    drive: 0.2, tone: 0.75, comp: 0.7, sustain: 0.55,
    p: { pick: 0.14, attack: 0.45, stiff: 0.4, pkup: 0.14, mute: 0, fret: 0.2,
         grind: 0.06, xover: 0.5, sub: 0,
         bass: 0.55, lomid: 0.45, himid: 0.5, treb: 0.6, hpf: 0.3, mic: 0.5,
         amp: "di", cab: "di", pkupt: "j", strs: "round" },
  },
  "walking jazz": {
    d: "flatwounds by the neck, tone well back, short notes and a woody thump",
    drive: 0.6, tone: 0.22, comp: 0.5, sustain: 0.25,
    p: { pick: 0.36, attack: 0.18, stiff: 0.18, pkup: 0.4, mute: 0.25, fret: 0.15,
         grind: 0, xover: 0.4, sub: 0,
         bass: 0.6, lomid: 0.58, himid: 0.38, treb: 0.28, hpf: 0.12, mic: 0.3,
         amp: "flip", cab: "1x15", pkupt: "p", strs: "flat" },
  },
  "growl": {
    d: "a jazz bass on the bridge pickup with the mids up and just enough dirt to snarl, nasal and forward",
    drive: 0.6, tone: 0.8, comp: 0.4, sustain: 0.6,
    p: { pick: 0.13, attack: 0.55, stiff: 0.55, pkup: 0.07, mute: 0, fret: 0.35,
         grind: 0.4, xover: 0.45, sub: 0,
         bass: 0.45, lomid: 0.4, himid: 0.72, treb: 0.62, hpf: 0.28, mic: 0.55,
         amp: "pig", cab: "8x10", pkupt: "j", strs: "round" },
  },
  "octave sub": {
    d: "an octaver under the note with the top filtered off, half bass and half synth",
    drive: 0.3, tone: 0.3, comp: 0.65, sustain: 0.5,
    p: { pick: 0.2, attack: 0.3, stiff: 0.3, pkup: 0.2, mute: 0.15, fret: 0.1,
         grind: 0.12, xover: 0.55, sub: 0.85,
         bass: 0.7, lomid: 0.5, himid: 0.35, treb: 0.3, hpf: 0.08, mic: 0.35,
         amp: "di", cab: "1x15", pkupt: "mm", strs: "round" },
  },
  "pop punk": {
    d: "plectrum, roundwounds, the mids pulled out and the top wound up until every note is an attack, bright and fast",
    drive: 0.65, tone: 0.9, comp: 0.55, sustain: 0.3,
    p: { pick: 0.12, attack: 1, stiff: 0.6, pkup: 0.1, mute: 0.2, fret: 0.5,
         grind: 0.45, xover: 0.4, sub: 0,
         bass: 0.76, lomid: 0.3, himid: 0.5, treb: 0.82, hpf: 0.2, mic: 0.65,
         amp: "gk", cab: "4x10", pkupt: "p", strs: "round" },
  },
  "modern grit": {
    d: "fingers into an overdriven preamp with everything under it kept clean, a full bottom and a filthy top",
    drive: 0.6, tone: 0.75, comp: 0.5, sustain: 0.55,
    p: { pick: 0.16, attack: 0.6, stiff: 0.5, pkup: 0.1, mute: 0, fret: 0.3,
         grind: 0, xover: 0.4, sub: 0,
         bass: 0.58, lomid: 0.42, himid: 0.55, treb: 0.55, hpf: 0.25, mic: 0.5,
         amp: "grit", cab: "8x10", pkupt: "mm", strs: "round" },
  },
};

export const BASS_TONE_NAMES = Object.keys(BASS_TONES);

/** One line saying what a tone is reaching for. @param {string} name */
export function bassToneDescription(name) { return BASS_TONES[name]?.d ?? ""; }

/**
 * A famous tone as a complete set of track params — every panel control plus
 * the four track sliders, so nothing of the last rig survives.
 * @param {string} name
 * @returns {Record<string, number|string>|null}
 */
export function bassTone(name) {
  const v = BASS_TONES[name];
  if (!v) return null;
  const out = { ...BASS_DEFAULTS };
  for (const [k, val] of Object.entries(v.p)) out[`bs${k}`] = val;
  out.harm = v.drive; out.timb = v.tone; out.morph = v.comp; out.decay = v.sustain;
  return out;
}

// ---- subby (subbass.js) ----------------------------------------------------
// ---- the panel ----------------------------------------------------------

/** Numeric panel controls: [short key, min, max, default, label]. */
export const SUB_NUM_CTLS = [
  ["oct",    0, 1, 0,    "sub oct"],
  ["detune", 0, 1, 0,    "detune"],
  ["phase",  0, 1, 0,    "phase"],
  ["drift",  0, 1, 0.06, "drift"],
  ["drop",   0, 1, 0.15, "drop"],
  ["droptm", 0, 1, 0.2,  "drop time"],
  ["atk",    0, 1, 0.02, "attack"],
  ["rel",    0, 1, 0.15, "release"],
  ["click",  0, 1, 0.2,  "click"],
  ["xover",  0, 1, 0.3,  "xover"],
  ["edge",   0, 1, 0.35, "edge"],
  ["reso",   0, 1, 0,    "reso"],
  ["rcut",   0, 1, 0.5,  "reso cutoff"],
  ["renv",   0, 1, 0.55, "reso env"],
  ["rdec",   0, 1, 0.35, "reso decay"],
  ["racc",   0, 1, 0.35, "reso accent"],
  ["hpf",    0, 1, 0.1,  "low cut"],
  ["glue",   0, 1, 0.35, "glue"],
  ["ceil",   0, 1, 0.85, "ceiling"],
];

/** Select controls: [short key, default, [values]]. */
export const SUB_SEL_CTLS = [
  ["stack",  "1",    ["1", "2", "3"]],
  ["sat",    "tube", ["tube", "fold", "fuzz", "rect"]],
  ["glidem", "always", ["always", "legato"]],
];

export const SUB_MOD_KEYS = SUB_NUM_CTLS.map(c => c[0]);
export const SUB_NUM_KEYS = SUB_MOD_KEYS.map(k => `sub${k}`);
export const SUB_SEL_KEYS = SUB_SEL_CTLS.map(c => `sub${c[0]}`);

export const SUB_MOD_RANGE = Object.fromEntries(SUB_NUM_CTLS.map(c => [c[0], [c[1], c[2]]]));

export const SUB_MOD_LABELS = Object.fromEntries(
  SUB_NUM_CTLS.map(([k, , , , label]) => [k, `subby ${label}`]));

export const SUB_DEFAULTS = {
  ...Object.fromEntries(SUB_NUM_CTLS.map(c => [`sub${c[0]}`, c[3]])),
  ...Object.fromEntries(SUB_SEL_CTLS.map(c => [`sub${c[0]}`, c[1]])),
};

/** A 0..1 lane value in this control's own units. @param {string} k short key */
export function subFromUnit(k, u) {
  const [lo, hi] = SUB_MOD_RANGE[k] ?? [0, 1];
  return lo + Math.max(0, Math.min(1, u)) * (hi - lo);
}

// ---- the tones ----------------------------------------------------------
// Sub-bass is a small number of very well-established sounds, and the useful
// thing an instrument can do is put you inside one of them in a click. Each is
// a complete patch: every panel control plus the four track sliders.
const SUB_TONES = {
  "808": {
    d: "a sine with a short pitch drop for the beater, a decay that rings over the bar, and just enough drive to carry on a small speaker",
    drive: 0.52, tone: 0.42, shape: 0, decay: 0.62,
    p: { oct: 0, detune: 0, phase: 0.25, drift: 0.04, drop: 0.22, droptm: 0.16,
         atk: 0.01, rel: 0.12, click: 0.22, xover: 0.34, edge: 0.4,
         hpf: 0.08, glue: 0.3, ceil: 0.85, stack: "1", sat: "tube", glidem: "legato" },
  },
  "distorted 808": {
    d: "the same 808 driven until the harmonics are louder than the fundamental, so it still reads as bass on a laptop",
    drive: 0.82, tone: 0.62, shape: 0.08, decay: 0.6,
    p: { oct: 0, detune: 0, phase: 0.25, drift: 0.05, drop: 0.2, droptm: 0.14,
         atk: 0.01, rel: 0.1, click: 0.3, xover: 0.4, edge: 0.55,
         hpf: 0.14, glue: 0.5, ceil: 0.8, stack: "1", sat: "tube", glidem: "legato" },
  },
  "pure sine": {
    d: "no harmonics at all: a pure sine, inaudible on anything small",
    drive: 0, tone: 0.3, shape: 0, decay: 0.45,
    p: { oct: 0, detune: 0, phase: 0.25, drift: 0, drop: 0, droptm: 0.2,
         atk: 0.05, rel: 0.2, click: 0, xover: 0.3, edge: 0,
         hpf: 0.06, glue: 0.15, ceil: 0.9, stack: "1", sat: "tube", glidem: "always" },
  },
  "reese": {
    d: "three detuned oscillators beating against each other and then folded, with a notch sweeping through",
    drive: 0.6, tone: 0.7, shape: 0.75, decay: 0.75,
    p: { oct: 0.3, detune: 0.55, phase: 0, drift: 0.12, drop: 0, droptm: 0.2,
         atk: 0.06, rel: 0.25, click: 0, xover: 0.28, edge: 0.2,
         hpf: 0.12, glue: 0.45, ceil: 0.82, stack: "3", sat: "fold", glidem: "always" },
  },
  "acid": {
    d: "a saw through the 3-pole ladder, squelching on top of a fundamental the filter never reaches",
    drive: 0.66, tone: 0.72, shape: 0.66, decay: 0.35,
    p: { oct: 0, detune: 0, phase: 0.25, drift: 0.05, drop: 0, droptm: 0.2,
         atk: 0.01, rel: 0.1, click: 0.06, xover: 0.22, edge: 0.3,
         reso: 0.72, rcut: 0.3, renv: 0.62, rdec: 0.3, racc: 0.6,
         hpf: 0.12, glue: 0.4, ceil: 0.84, stack: "1", sat: "tube", glidem: "legato" },
  },
  "dub": {
    d: "slow in, slow out, an octave underneath and nothing above 200Hz",
    drive: 0.14, tone: 0.18, shape: 0.12, decay: 0.7,
    p: { oct: 0.55, detune: 0.08, phase: 0, drift: 0.14, drop: 0, droptm: 0.2,
         atk: 0.22, rel: 0.4, click: 0, xover: 0.2, edge: 0.15,
         hpf: 0.02, glue: 0.5, ceil: 0.88, stack: "2", sat: "tube", glidem: "always" },
  },
  "drill slide": {
    d: "808 with the glide on legato, so tied notes slide into each other and separate ones do not",
    drive: 0.58, tone: 0.5, shape: 0, decay: 0.55,
    p: { oct: 0, detune: 0, phase: 0.25, drift: 0.05, drop: 0.12, droptm: 0.1,
         atk: 0.01, rel: 0.08, click: 0.18, xover: 0.36, edge: 0.45,
         hpf: 0.1, glue: 0.38, ceil: 0.84, stack: "1", sat: "tube", glidem: "legato" },
  },
  "memphis": {
    d: "driven hard through a fuzz, tone up and glue hard, saturated and dirty",
    drive: 0.9, tone: 0.78, shape: 0.3, decay: 0.5,
    p: { oct: 0.15, detune: 0, phase: 0.25, drift: 0.2, drop: 0.18, droptm: 0.2,
         atk: 0.01, rel: 0.12, click: 0.35, xover: 0.3, edge: 0.7,
         hpf: 0.16, glue: 0.65, ceil: 0.72, stack: "1", sat: "fuzz", glidem: "legato" },
  },
  "house sub": {
    d: "short and tight: a clean fundamental with just enough top to be findable",
    drive: 0.38, tone: 0.45, shape: 0.35, decay: 0.2,
    p: { oct: 0.1, detune: 0, phase: 0.25, drift: 0.03, drop: 0.05, droptm: 0.08,
         atk: 0.02, rel: 0.06, click: 0.08, xover: 0.32, edge: 0.25,
         hpf: 0.18, glue: 0.3, ceil: 0.88, stack: "1", sat: "tube", glidem: "always" },
  },
  "growl": {
    d: "folded hard and wide open on top: the harmonics carry the note and the sub sits underneath to be felt",
    drive: 0.95, tone: 0.9, shape: 0.6, decay: 0.7,
    p: { oct: 0.4, detune: 0.3, phase: 0, drift: 0.1, drop: 0, droptm: 0.2,
         atk: 0.04, rel: 0.2, click: 0, xover: 0.42, edge: 0.6,
         hpf: 0.14, glue: 0.55, ceil: 0.78, stack: "2", sat: "fold", glidem: "always" },
  },
  "cinematic drop": {
    d: "a very deep, very slow pitch fall onto the note, rectified so the octave above carries it",
    drive: 0.5, tone: 0.35, shape: 0.05, decay: 0.85,
    p: { oct: 0.5, detune: 0.12, phase: 0.25, drift: 0.08, drop: 0.75, droptm: 0.62,
         atk: 0.03, rel: 0.5, click: 0.1, xover: 0.24, edge: 0.3,
         hpf: 0.04, glue: 0.6, ceil: 0.9, stack: "2", sat: "rect", glidem: "always" },
  },
};

export const SUB_TONE_NAMES = Object.keys(SUB_TONES);

/** One line saying what a tone is reaching for. @param {string} name */
export function subToneDescription(name) { return SUB_TONES[name]?.d ?? ""; }

/**
 * A tone as a complete set of track params — every panel control plus the four
 * track sliders, so nothing of the last patch survives.
 * @param {string} name
 * @returns {Record<string, number|string>|null}
 */
export function subTone(name) {
  const v = SUB_TONES[name];
  if (!v) return null;
  const out = { ...SUB_DEFAULTS };
  for (const [k, val] of Object.entries(v.p)) out[`sub${k}`] = val;
  out.harm = v.drive; out.timb = v.tone; out.morph = v.shape; out.decay = v.decay;
  return out;
}

// ---- drone (drone.js) -------------------------------------------------------
// The equation oscillator's sixteen formulas and the LFO's eight shapes, by
// name. The select stores the NAME, so a song reads `drneq: "octaves"` rather
// than an index into a list that could be reordered.
export const DRONE_EQUATIONS = [
  "sierpinski", "or", "xor", "fifths", "harmonics", "smear", "stairs", "octaves",
  "sweep", "pulse bits", "gates", "thirds", "arp", "fold", "split", "chaos",
];
export const DRONE_LFO_SHAPES = ["up", "down", "square", "tri", "sine", "sweep", "random", "slopes"];

/** Numeric panel controls: [short key, min, max, default, label]. */
export const DRONE_NUM_CTLS = [
  ["rate",    0, 1, 0.5,  "rate"],
  ["osc",     0, 1, 0.8,  "osc level"],
  ["noise",   0, 1, 0,    "noise"],
  ["atk",     0, 1, 0.3,  "attack"],
  ["rel",     0, 1, 0.5,  "release"],
  ["reso",    0, 1, 0.35, "reso"],
  ["drive",   0, 1, 0.2,  "drive"],
  ["mod1",    0, 1, 0.3,  "lfo to cutoff"],
  ["lrate",   0, 1, 0.25, "lfo rate"],
  ["ldly",    0, 1, 0,    "lfo to delay"],
  ["dtime",   0, 1, 0.45, "delay time"],
  ["dfbk",    0, 1, 0.45, "delay feedback"],
  ["dmix",    0, 1, 0.25, "delay mix"],
  ["cpos",    0, 1, 0.3,  "cloud position"],
  ["csize",   0, 1, 0.5,  "cloud size"],
  ["cpitch",  0, 1, 0.5,  "cloud pitch"],
  ["cdens",   0, 1, 0.5,  "cloud density"],
  ["ctex",    0, 1, 0.5,  "cloud texture"],
  ["cspread", 0, 1, 0.5,  "cloud spread"],
  ["cfbk",    0, 1, 0.3,  "cloud feedback"],
  ["cmix",    0, 1, 0.35, "cloud blend"],
];

/** Select controls: [short key, default, [values]]. */
export const DRONE_SEL_CTLS = [
  ["eq",     "octaves", DRONE_EQUATIONS],
  ["hold",   "latch",   ["latch", "gate"]],
  ["lshape", "tri",     DRONE_LFO_SHAPES],
  ["dir",    "forward", ["forward", "reverse"]],
  ["freeze", "off",     ["off", "on"]],
];

export const DRONE_MOD_KEYS = DRONE_NUM_CTLS.map(c => c[0]);
export const DRONE_NUM_KEYS = DRONE_MOD_KEYS.map(k => `drn${k}`);
export const DRONE_SEL_KEYS = DRONE_SEL_CTLS.map(c => `drn${c[0]}`);

export const DRONE_MOD_RANGE = Object.fromEntries(DRONE_NUM_CTLS.map(c => [c[0], [c[1], c[2]]]));

export const DRONE_MOD_LABELS = Object.fromEntries(
  DRONE_NUM_CTLS.map(([k, , , , label]) => [k, `drone ${label}`]));

export const DRONE_DEFAULTS = {
  ...Object.fromEntries(DRONE_NUM_CTLS.map(c => [`drn${c[0]}`, c[3]])),
  ...Object.fromEntries(DRONE_SEL_CTLS.map(c => [`drn${c[0]}`, c[1]])),
};

/** A 0..1 lane value in this control's own units. @param {string} k short key */
export function droneFromUnit(k, u) {
  const [lo, hi] = DRONE_MOD_RANGE[k] ?? [0, 1];
  return lo + Math.max(0, Math.min(1, u)) * (hi - lo);
}

// ---- the patches ----------------------------------------------------------
// Complete patches: every panel control plus the four track sliders (cutoff and
// the equation's A0 / A1 / A2), so nothing of the last one survives a load.
const DRONE_TONES = {
  "dark grone": {
    d: "the box's own sound: an xor equation through a resonant filter breathing on a slow triangle, into a wide cloud",
    cut: 0.42, a0: 0.3, a1: 0.55, a2: 0.7,
    p: { eq: "xor", hold: "latch", rate: 0.5, osc: 0.8, noise: 0.08, atk: 0.5, rel: 0.6,
         reso: 0.62, drive: 0.35, mod1: 0.35, lshape: "tri", lrate: 0.2, ldly: 0,
         dtime: 0.55, dfbk: 0.5, dmix: 0.3, dir: "forward",
         cpos: 0.35, csize: 0.62, cpitch: 0.5, cdens: 0.55, ctex: 0.62, cspread: 0.7, cfbk: 0.45, cmix: 0.45, freeze: "off" },
  },
  "cathedral": {
    d: "octave-stepping ramps under long grains pitched an octave up and fed back: a shimmer that never settles",
    cut: 0.58, a0: 0.1, a1: 0.9, a2: 0.8,
    p: { eq: "octaves", hold: "latch", rate: 0.5, osc: 0.75, noise: 0, atk: 0.7, rel: 0.8,
         reso: 0.2, drive: 0.1, mod1: 0.15, lshape: "sine", lrate: 0.1, ldly: 0,
         dtime: 0.7, dfbk: 0.55, dmix: 0.25, dir: "forward",
         cpos: 0.5, csize: 0.85, cpitch: 0.75, cdens: 0.7, ctex: 0.8, cspread: 0.9, cfbk: 0.6, cmix: 0.6, freeze: "off" },
  },
  "machine hum": {
    d: "an OR equation through a tight, resonant filter gated by a square LFO: a transformer in the next room",
    cut: 0.3, a0: 0.55, a1: 0.35, a2: 0.2,
    p: { eq: "or", hold: "latch", rate: 0.5, osc: 0.8, noise: 0.04, atk: 0.2, rel: 0.4,
         reso: 0.75, drive: 0.5, mod1: 0.2, lshape: "square", lrate: 0.45, ldly: 0,
         dtime: 0.2, dfbk: 0.3, dmix: 0.2, dir: "forward",
         cpos: 0.2, csize: 0.4, cpitch: 0.5, cdens: 0.5, ctex: 0.5, cspread: 0.4, cfbk: 0.2, cmix: 0.15, freeze: "off" },
  },
  "bit swarm": {
    d: "the chaos equation scattered into dense, short, hard-edged grains across the whole stereo field",
    cut: 0.7, a0: 0.7, a1: 0.3, a2: 0.45,
    p: { eq: "chaos", hold: "latch", rate: 0.5, osc: 0.7, noise: 0, atk: 0.3, rel: 0.5,
         reso: 0.3, drive: 0.2, mod1: 0.4, lshape: "random", lrate: 0.55, ldly: 0,
         dtime: 0.35, dfbk: 0.35, dmix: 0.15, dir: "forward",
         cpos: 0.25, csize: 0.2, cpitch: 0.5, cdens: 0.9, ctex: 0.2, cspread: 1, cfbk: 0.2, cmix: 0.6, freeze: "off" },
  },
  "reverse tide": {
    d: "fifths through the delay played backwards and fed back, the LFO bending its time",
    cut: 0.5, a0: 0.4, a1: 0.6, a2: 0.6,
    p: { eq: "fifths", hold: "latch", rate: 0.5, osc: 0.8, noise: 0, atk: 0.6, rel: 0.7,
         reso: 0.45, drive: 0.2, mod1: 0.25, lshape: "sine", lrate: 0.15, ldly: 0.2,
         dtime: 0.75, dfbk: 0.6, dmix: 0.55, dir: "reverse",
         cpos: 0.3, csize: 0.6, cpitch: 0.5, cdens: 0.5, ctex: 0.6, cspread: 0.6, cfbk: 0.3, cmix: 0.3, freeze: "off" },
  },
  "arp ghost": {
    d: "the melody-table equation spelling out root, ninth, third and fifth, with the filter wandering on random slopes",
    cut: 0.6, a0: 0.5, a1: 0.45, a2: 0.5,
    p: { eq: "arp", hold: "latch", rate: 0.5, osc: 0.75, noise: 0, atk: 0.25, rel: 0.6,
         reso: 0.5, drive: 0.25, mod1: 0.3, lshape: "slopes", lrate: 0.3, ldly: 0,
         dtime: 0.4, dfbk: 0.5, dmix: 0.35, dir: "forward",
         cpos: 0.4, csize: 0.55, cpitch: 0.5, cdens: 0.5, ctex: 0.55, cspread: 0.7, cfbk: 0.35, cmix: 0.4, freeze: "off" },
  },
  "subterranean": {
    d: "stairs an octave down, driven, with noise, the filter falling on a slow sweep and the cloud an octave under that",
    cut: 0.25, a0: 0.35, a1: 0.7, a2: 0.5,
    p: { eq: "stairs", hold: "latch", rate: 0.25, osc: 0.85, noise: 0.2, atk: 0.5, rel: 0.7,
         reso: 0.4, drive: 0.6, mod1: 0.45, lshape: "sweep", lrate: 0.15, ldly: 0,
         dtime: 0.6, dfbk: 0.4, dmix: 0.2, dir: "forward",
         cpos: 0.45, csize: 0.9, cpitch: 0.25, cdens: 0.45, ctex: 0.7, cspread: 0.5, cfbk: 0.3, cmix: 0.4, freeze: "off" },
  },
  "screamer": {
    d: "the gates equation into the filter at the edge of self-oscillation, driven, the cutoff climbing on a ramp",
    cut: 0.45, a0: 0.6, a1: 0.4, a2: 0.55,
    p: { eq: "gates", hold: "latch", rate: 0.5, osc: 0.75, noise: 0.05, atk: 0.15, rel: 0.4,
         reso: 0.95, drive: 0.8, mod1: 0.6, lshape: "up", lrate: 0.4, ldly: 0,
         dtime: 0.3, dfbk: 0.4, dmix: 0.2, dir: "forward",
         cpos: 0.2, csize: 0.45, cpitch: 0.5, cdens: 0.4, ctex: 0.5, cspread: 0.5, cfbk: 0.2, cmix: 0.2, freeze: "off" },
  },
  "glacier": {
    d: "harmonics smeared into second-long soft grains from far back in the buffer, fed back until the notes blur into one",
    cut: 0.5, a0: 0.2, a1: 0.8, a2: 0.75,
    p: { eq: "harmonics", hold: "latch", rate: 0.5, osc: 0.95, noise: 0.03, atk: 0.8, rel: 0.9,
         reso: 0.3, drive: 0.15, mod1: 0.2, lshape: "tri", lrate: 0.08, ldly: 0.1,
         dtime: 0.8, dfbk: 0.5, dmix: 0.3, dir: "forward",
         cpos: 0.9, csize: 1, cpitch: 0.5, cdens: 0.55, ctex: 0.9, cspread: 0.8, cfbk: 0.75, cmix: 0.7, freeze: "off" },
  },
};

export const DRONE_TONE_NAMES = Object.keys(DRONE_TONES);

/** One line saying what a patch is reaching for. @param {string} name */
export function droneToneDescription(name) { return DRONE_TONES[name]?.d ?? ""; }

/**
 * A patch as a complete set of track params -- every panel control plus the
 * four track sliders, so nothing of the last patch survives.
 * @param {string} name
 * @returns {Record<string, number|string>|null}
 */
export function droneTone(name) {
  const v = DRONE_TONES[name];
  if (!v) return null;
  const out = { ...DRONE_DEFAULTS };
  for (const [k, val] of Object.entries(v.p)) out[`drn${k}`] = val;
  out.harm = v.cut; out.timb = v.a0; out.morph = v.a1; out.decay = v.a2;
  return out;
}

// ---- vox (vox.js) -----------------------------------------------------------
// A singing voice: a glottal pulse through a bank of five formants, with
// consonants in front of the vowel. What follows is the voice as DATA, so the
// song builder and the tests read the same tables the processor is built from.

// The vowels, in the order the vowel slider walks them: back and rounded to
// front and spread, so a sweep moves the tongue one way (u o a e i) instead of
// jumping about. Every lookup is by position on this line, 0..1.
export const VOX_VOWELS = ["u", "o", "a", "e", "i"];

// Five formants per vowel per voice type: [Hz x5], [dB x5], [bandwidth Hz x5].
// These are the classic singer tables (the ones Csound's FOF examples ship
// with, after Peterson & Barney and Sundberg's singer measurements): the
// soprano's and alto's formants sit higher than the tenor's and bass's, the
// tenor's and bass's 3rd-5th crowd together into the singer's formant. Read
// as character, not as a reproduction of anybody. The size slider walks
// soprano -> alto -> tenor -> bass.
export const VOX_FORMANTS = [
  { name: "soprano", v: {
    u: [[325, 700, 2700, 3800, 4950], [0, -16, -35, -40, -60], [50, 60, 170, 180, 200]],
    o: [[450, 800, 2830, 3800, 4950], [0, -11, -22, -22, -50], [70, 80, 100, 130, 135]],
    a: [[800, 1150, 2900, 3900, 4950], [0, -6, -32, -20, -50], [80, 90, 120, 130, 140]],
    e: [[350, 2000, 2800, 3600, 4950], [0, -20, -15, -40, -56], [60, 100, 120, 150, 200]],
    i: [[270, 2140, 2950, 3900, 4950], [0, -12, -26, -26, -44], [60, 90, 100, 120, 120]],
  } },
  { name: "alto", v: {
    u: [[325, 700, 2530, 3500, 4950], [0, -12, -30, -40, -64], [50, 60, 170, 180, 200]],
    o: [[450, 800, 2830, 3500, 4950], [0, -9, -16, -28, -55], [70, 80, 100, 130, 135]],
    a: [[800, 1150, 2800, 3500, 4950], [0, -4, -20, -36, -60], [80, 90, 120, 130, 140]],
    e: [[400, 1600, 2700, 3300, 4950], [0, -24, -30, -35, -60], [60, 80, 120, 150, 200]],
    i: [[350, 1700, 2700, 3700, 4950], [0, -20, -30, -36, -60], [50, 100, 120, 150, 200]],
  } },
  { name: "tenor", v: {
    u: [[350, 600, 2700, 2900, 3300], [0, -20, -17, -14, -26], [40, 60, 100, 120, 120]],
    o: [[400, 800, 2600, 2800, 3000], [0, -10, -12, -12, -26], [40, 80, 100, 120, 120]],
    a: [[650, 1080, 2650, 2900, 3250], [0, -6, -7, -8, -22], [80, 90, 120, 130, 140]],
    e: [[400, 1700, 2600, 3200, 3580], [0, -14, -12, -14, -20], [70, 80, 100, 120, 120]],
    i: [[290, 1870, 2800, 3250, 3540], [0, -15, -18, -20, -30], [40, 90, 100, 120, 120]],
  } },
  { name: "bass", v: {
    u: [[350, 600, 2400, 2675, 2950], [0, -20, -32, -28, -36], [40, 80, 100, 120, 120]],
    o: [[400, 750, 2400, 2600, 2900], [0, -11, -21, -20, -40], [40, 80, 100, 120, 120]],
    a: [[600, 1040, 2250, 2450, 2750], [0, -7, -9, -9, -20], [60, 70, 110, 120, 130]],
    e: [[400, 1620, 2400, 2800, 3100], [0, -12, -9, -12, -18], [40, 80, 100, 120, 120]],
    i: [[250, 1750, 2600, 3050, 3340], [0, -30, -16, -22, -28], [60, 90, 100, 120, 120]],
  } },
];

/**
 * The formants at a vowel position and a size, both 0..1: bilinear across the
 * vowel line and the four voice types. Pure, so the tests and the processor's
 * flattened table can be checked against it.
 * @returns {{f:number[], db:number[], bw:number[]}}
 */
export function voxFormantsAt(vowel, size) {
  const vp = Math.max(0, Math.min(1, vowel)) * (VOX_VOWELS.length - 1);
  const sp = Math.max(0, Math.min(1, size)) * (VOX_FORMANTS.length - 1);
  const v0 = Math.min(VOX_VOWELS.length - 2, Math.floor(vp)), vf = vp - v0;
  const s0 = Math.min(VOX_FORMANTS.length - 2, Math.floor(sp)), sf = sp - s0;
  const at = (s, v, k, i) => VOX_FORMANTS[s].v[VOX_VOWELS[v]][k][i];
  const mix = (k, i) =>
    (at(s0, v0, k, i) * (1 - vf) + at(s0, v0 + 1, k, i) * vf) * (1 - sf) +
    (at(s0 + 1, v0, k, i) * (1 - vf) + at(s0 + 1, v0 + 1, k, i) * vf) * sf;
  const out = { f: [], db: [], bw: [] };
  for (let i = 0; i < 5; i++) { out.f.push(mix(0, i)); out.db.push(mix(1, i)); out.bw.push(mix(2, i)); }
  return out;
}

// The consonants a note can start with. Each is a short script run from the
// moment the note begins, before the vowel:
//   fric   [ms, Hz, Q, level]  noise through a bandpass: the hiss of s, sh, f
//   burst  [ms, Hz, Q, level]  the release of a closure: the click of t, k, p
//   vot    ms                  voice onset time: when the vowel's voicing starts
//   pre    0..1                how much voicing there is before that (z, v, b)
//   asp    0..1                breath through the vowel's own formants until then
//                              (the h, and the puff after an unvoiced plosive)
//   locus  [F1, F2, F3]        where the formants start before gliding to the vowel
//   trans  ms                  how long that glide takes
//   mur    [ms, level, damp]   a murmur first: m, n, l, w, y, r are voiced at
//                              `level` on the locus formants, the upper ones
//                              scaled by `damp`, for `ms`, then glide out
// The voicing is pushed back by up to `vot`, so the vowel lands on the step
// and the consonant before it, the way a singer places a word (vox.js).
export const VOX_CONSONANTS = {
  none: {},
  h:  { vot: 70, asp: 0.9 },
  s:  { fric: [110, 6500, 1.8, 0.7],  vot: 110, locus: [350, 1700, 2600], trans: 40 },
  sh: { fric: [120, 3000, 2.2, 0.75], vot: 120, locus: [300, 1900, 2400], trans: 50 },
  f:  { fric: [90, 5000, 0.5, 0.35],  vot: 90,  locus: [300, 1000, 2400], trans: 40 },
  z:  { fric: [90, 6000, 1.8, 0.45],  vot: 90,  pre: 0.4,  locus: [300, 1700, 2600], trans: 40 },
  v:  { fric: [80, 4000, 0.5, 0.25],  vot: 80,  pre: 0.45, locus: [300, 1000, 2400], trans: 40 },
  p:  { burst: [10, 900, 0.8, 0.9],   vot: 45,  asp: 0.45, locus: [300, 800, 2200],  trans: 45 },
  t:  { burst: [10, 4200, 1.4, 0.9],  vot: 50,  asp: 0.45, locus: [300, 1800, 2700], trans: 45 },
  k:  { burst: [15, 2200, 2, 0.9],    vot: 55,  asp: 0.45, locus: [300, 1900, 2400], trans: 50 },
  b:  { burst: [8, 900, 0.8, 0.5],    vot: 10,  pre: 0.3,  locus: [250, 800, 2200],  trans: 40 },
  d:  { burst: [8, 4000, 1.4, 0.5],   vot: 10,  pre: 0.3,  locus: [250, 1800, 2700], trans: 40 },
  g:  { burst: [12, 2200, 2, 0.5],    vot: 12,  pre: 0.3,  locus: [250, 1900, 2400], trans: 45 },
  m:  { mur: [70, 0.55, 0.12], locus: [250, 1000, 2300], trans: 40, vot: 30 },
  n:  { mur: [65, 0.55, 0.12], locus: [250, 1600, 2600], trans: 40, vot: 30 },
  l:  { mur: [55, 0.8, 0.45],  locus: [360, 1050, 2800], trans: 45, vot: 25 },
  w:  { mur: [50, 0.85, 0.5],  locus: [300, 650, 2300],  trans: 60, vot: 25 },
  y:  { mur: [45, 0.85, 0.6],  locus: [280, 2200, 3000], trans: 60, vot: 25 },
  r:  { mur: [50, 0.85, 0.6],  locus: [400, 1100, 1650], trans: 60, vot: 25 },
};
export const VOX_CONSONANT_NAMES = Object.keys(VOX_CONSONANTS);

/** A consonant as the flat row the processor reads (vox.js: CONS_FIELDS). */
export const VOX_CONS_FIELDS = 18;
export function voxConsonantRow(name) {
  const c = VOX_CONSONANTS[name] ?? {};
  const fr = c.fric ?? [0, 1000, 1, 0], bu = c.burst ?? [0, 1000, 1, 0];
  const lo = c.locus ?? [0, 0, 0], mu = c.mur ?? [0, 1, 1];
  return [...fr, ...bu, c.vot ?? 0, c.pre ?? 0, c.asp ?? 0, ...lo, c.trans ?? 0, ...mu];
}

// Syllable sequences: every note sings the next syllable, chords on one step
// share one, and the phrase starts over when the transport stops. Spelled as
// a typed lyric is (voxSyllables): a consonant, a vowel or two, a consonant.
export const VOX_WORDS = {
  "off":        "",
  "doo wop":    "doo doo doo wop",
  "la la":      "la la la li",
  "ooh aah":    "u u a a",
  "na na":      "na na na ne",
  "shoo bee":   "shoo bee doo wop",
  "ba da":      "ba da ba di",
  "mama":       "ma ma mi a",
  "hey yeah":   "hey yea hey yea",
  "hallelujah": "ha le lu ya",
  "oh no":      "ow now ow now",
  "amen":       "a men",
  "hum":        "mmm",
};
export const VOX_WORD_NAMES = Object.keys(VOX_WORDS);

// Letters with no consonant of their own, read as the nearest one there is,
// so a lyric typed as ordinary spelling still comes out as something: `ch`
// and `j` lean on sh and d, a hard `c` / `q` is k, `x` is s, `th` is d.
const VOX_CONS_ALIASES = { ch: "sh", th: "d", ph: "f", wh: "w", c: "k", q: "k", j: "d", x: "s" };
// The longest syllable a lyric may have; the processor keeps 128.
export const VOX_MAX_SYLLABLES = 128;
// How long a typed lyric may be, in characters.
export const VOX_TEXT_MAX = 400;
/** Saved lyrics: how many a track keeps, in how many characters, and what parts them. */
export const VOX_BANK_MAX = 16;
export const VOX_BANK_CHARS = 2000;
export const VOX_BANK_SEP = "|";

/** How many numbers a syllable takes in the list the processor is sent. */
export const VOX_SYL_STRIDE = 4;

/**
 * Spell a phrase as syllables the processor can play:
 * [{cons, vowel, vowel2, coda}]. cons and coda are indices into
 * VOX_CONSONANT_NAMES (0 is none); vowel and vowel2 are positions on the vowel
 * line, vowel2 -1 when the vowel holds still, and vowel -2 for a hum: a
 * syllable with no vowel that is all its consonant (`mmm`, `nnn`).
 *
 * Syllables are split by spaces, commas or hyphens (`la-di-da`). Each one is:
 * - the consonant before (longest match first, so `sh` is not `s` + `h`,
 *   then the aliases above), only when something follows it;
 * - the vowel: the first vowel letter, and a second one straight after it is
 *   a glide to that vowel over the note (`ai` eye, `oi` boy, `au` now, `ei`
 *   day, `ou` go). A `y` or `w` straight after the vowel glides to i or u
 *   (`ay`, `ow`). `oo` is u and `ee` is i, as in English. No vowel letter at
 *   all: a `y` is an i, and otherwise the syllable is a hum when its
 *   consonant can be held (m, n, l, r, w, y) and an a when it can't;
 * - the consonant after (`sun`, `night`, `home`): the first one after the
 *   vowel, sung as the note ends. `h` there is silent (`ah`, `oh`). Anything
 *   past it is not sung: one consonant each side.
 * @param {string} text
 */
/** How long a step's syllable (a pattern's `words`) may be. */
export const VOX_STEP_WORD_MAX = 24;

/** A step's syllable as stored: a string, one line, trimmed, at most
 *  VOX_STEP_WORD_MAX characters. "" is no syllable (the lyric goes on). */
export function normalizeStepWord(w) {
  if (typeof w !== "string") return "";
  return w.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, VOX_STEP_WORD_MAX);
}

export function voxSyllables(text) {
  const names = VOX_CONSONANT_NAMES.filter(n => n !== "none");
  const heads = [...names, ...Object.keys(VOX_CONS_ALIASES)].sort((a, b) => b.length - a.length);
  const consOf = (h) => VOX_CONSONANT_NAMES.indexOf(VOX_CONS_ALIASES[h] ?? h);
  const pos = (i) => i / (VOX_VOWELS.length - 1);
  const isV = (ch) => VOX_VOWELS.includes(ch);
  const HELD = new Set(["m", "n", "l", "r", "w", "y"]);
  const out = [];
  const words = String(text || "").toLowerCase().replace(/[^a-z\s,-]/g, "").split(/[\s,-]+/);
  for (const word of words) {
    if (!word) continue;
    if (out.length >= VOX_MAX_SYLLABLES) break;
    const head = heads.find(n => word.startsWith(n) && word.length > n.length) ?? "";
    const rest = word.slice(head.length);
    const cons = head ? consOf(head) : 0;
    const iv = [...rest].findIndex(isV);
    if (iv < 0) {
      if (rest.includes("y")) { out.push({ cons, vowel: pos(4), vowel2: -1, coda: 0 }); continue; }
      // `mmm`: the whole word is one consonant, held
      const only = heads.find(n => word.startsWith(n)) ?? "";
      const c = only ? VOX_CONS_ALIASES[only] ?? only : "";
      if (HELD.has(c)) out.push({ cons: 0, vowel: -2, vowel2: -1, coda: VOX_CONSONANT_NAMES.indexOf(c) });
      else out.push({ cons, vowel: pos(2), vowel2: -1, coda: 0 });
      continue;
    }
    const v1 = rest[iv], n1 = rest[iv + 1] ?? "";
    let vowel = VOX_VOWELS.indexOf(v1), vowel2 = -1, k = iv + 1;
    if (n1 === v1) { if (v1 === "o") vowel = 0; else if (v1 === "e") vowel = 4; k++; }
    else if (isV(n1)) { vowel2 = VOX_VOWELS.indexOf(n1); k++; }
    else if (n1 === "y") { vowel2 = 4; k++; }
    else if (n1 === "w") { vowel2 = 0; k++; }
    while (k < rest.length && isV(rest[k])) k++;
    const tail = rest.slice(k);
    const ch = heads.find(n => tail.startsWith(n)) ?? "";
    const coda = ch && ch !== "h" ? consOf(ch) : 0;
    out.push({ cons, vowel: pos(vowel), vowel2: vowel2 < 0 ? -1 : pos(vowel2), coda });
  }
  return out;
}

/** Numeric panel controls: [short key, min, max, default, label]. */
export const VOX_NUM_CTLS = [
  ["atk",    0, 1, 0.15, "attack"],
  ["bright", 0, 1, 0.5,  "brightness"],
  ["focus",  0, 1, 0.5,  "formant focus"],
  ["vib",    0, 1, 0.3,  "vibrato depth"],
  ["vrate",  0, 1, 0.45, "vibrato rate"],
  ["vdelay", 0, 1, 0.3,  "vibrato delay"],
  ["drift",  0, 1, 0.25, "drift"],
  ["growl",  0, 1, 0,    "growl"],
  ["voices", 1, 8, 1,    "choir voices"],
  ["detune", 0, 1, 0.3,  "choir detune"],
  ["spread", 0, 1, 0.5,  "choir spread"],
  ["bite",   0, 1, 0.6,  "consonant level"],
];

/** Text controls: [short key, default, max length, label]. The lyric: typed
 *  syllables that, when there are any, are sung instead of the words select. */
export const VOX_TEXT_CTLS = [
  ["text", "", VOX_TEXT_MAX, "lyric"],
  // the track's saved lyrics, VOX_BANK_SEP between them: what the panel's
  // `saved` select (and a controller's knob on it) steps through
  ["bank", "", VOX_BANK_CHARS, "saved lyrics"],
];

/** A track's saved lyrics as a list, and a list as the param. Pure. */
export function voxBankList(bank) {
  const seen = new Set(), out = [];
  for (const raw of String(bank ?? "").split(VOX_BANK_SEP)) {
    const s = raw.trim().replace(/\s+/g, " ");
    if (s && !seen.has(s) && out.length < VOX_BANK_MAX) { seen.add(s); out.push(s); }
  }
  return out;
}
export function voxBankText(list) {
  return voxBankList((list || []).join(VOX_BANK_SEP)).join(VOX_BANK_SEP).slice(0, VOX_BANK_CHARS);
}

/** Select controls: [short key, default, [values]]. */
export const VOX_SEL_CTLS = [
  ["cons",  "none", VOX_CONSONANT_NAMES],
  ["words", "off",  VOX_WORD_NAMES],
  ["mode",  "poly", ["poly", "mono"]],
  // the lyric respelled from English before it is sung (voxPhonetic.js)
  ["phon",  "off",  ["off", "on"]],
];

export const VOX_MOD_KEYS = VOX_NUM_CTLS.map(c => c[0]);
export const VOX_NUM_KEYS = VOX_MOD_KEYS.map(k => `sng${k}`);
export const VOX_SEL_KEYS = VOX_SEL_CTLS.map(c => `sng${c[0]}`);
export const VOX_TEXT_KEYS = VOX_TEXT_CTLS.map(c => `sng${c[0]}`);

export const VOX_MOD_RANGE = Object.fromEntries(VOX_NUM_CTLS.map(c => [c[0], [c[1], c[2]]]));

export const VOX_MOD_LABELS = Object.fromEntries(
  VOX_NUM_CTLS.map(([k, , , , label]) => [k, `vox ${label}`]));

export const VOX_DEFAULTS = {
  ...Object.fromEntries(VOX_NUM_CTLS.map(c => [`sng${c[0]}`, c[3]])),
  ...Object.fromEntries(VOX_SEL_CTLS.map(c => [`sng${c[0]}`, c[1]])),
  ...Object.fromEntries(VOX_TEXT_CTLS.map(c => [`sng${c[0]}`, c[1]])),
};

/** A 0..1 lane value in this control's own units. @param {string} k short key */
export function voxFromUnit(k, u) {
  const [lo, hi] = VOX_MOD_RANGE[k] ?? [0, 1];
  return lo + Math.max(0, Math.min(1, u)) * (hi - lo);
}

// ---- the voices -------------------------------------------------------------
// Complete patches: every panel control plus the four track sliders (vowel,
// size, breath, release), so nothing of the last one survives a load.
const VOX_TONES = {
  "choir aah": {
    d: "six voices on an open a, spread wide, a little air and a slow vibrato",
    vowel: 0.5, size: 0.45, breath: 0.45, rel: 0.6,
    p: { atk: 0.45, bright: 0.45, focus: 0.5, vib: 0.25, vrate: 0.4, vdelay: 0.4, drift: 0.35, growl: 0,
         voices: 6, detune: 0.35, spread: 0.85, bite: 0.6, cons: "none", words: "off", mode: "poly" },
  },
  "angel ooh": {
    d: "a high, small choir on oo, breathy and soft, for pads over a chord",
    vowel: 0.05, size: 0.05, breath: 0.6, rel: 0.7,
    p: { atk: 0.55, bright: 0.3, focus: 0.55, vib: 0.2, vrate: 0.4, vdelay: 0.5, drift: 0.3, growl: 0,
         voices: 5, detune: 0.3, spread: 0.9, bite: 0.6, cons: "none", words: "off", mode: "poly" },
  },
  "basso": {
    d: "one deep voice on o, mono, sliding between notes, a wide slow vibrato",
    vowel: 0.25, size: 1, breath: 0.35, rel: 0.45,
    p: { atk: 0.2, bright: 0.45, focus: 0.6, vib: 0.4, vrate: 0.35, vdelay: 0.35, drift: 0.25, growl: 0.05,
         voices: 1, detune: 0.3, spread: 0.3, bite: 0.6, cons: "none", words: "off", mode: "mono" },
  },
  "soul lead": {
    d: "a bright mono lead that sings hey yeah, the vibrato blooming late, a little grit",
    vowel: 0.6, size: 0.55, breath: 0.4, rel: 0.35,
    p: { atk: 0.1, bright: 0.7, focus: 0.5, vib: 0.45, vrate: 0.5, vdelay: 0.45, drift: 0.3, growl: 0.15,
         voices: 1, detune: 0.3, spread: 0.3, bite: 0.65, cons: "none", words: "hey yeah", mode: "mono" },
  },
  "doo wop": {
    d: "three close voices singing doo doo doo wah, for backing a lead",
    vowel: 0.5, size: 0.6, breath: 0.4, rel: 0.3,
    p: { atk: 0.1, bright: 0.5, focus: 0.5, vib: 0.25, vrate: 0.45, vdelay: 0.3, drift: 0.3, growl: 0,
         voices: 3, detune: 0.25, spread: 0.6, bite: 0.7, cons: "none", words: "doo wop", mode: "poly" },
  },
  "la la": {
    d: "a light high voice on la la la li, close to the mic",
    vowel: 0.5, size: 0.15, breath: 0.45, rel: 0.25,
    p: { atk: 0.05, bright: 0.55, focus: 0.5, vib: 0.2, vrate: 0.5, vdelay: 0.3, drift: 0.2, growl: 0,
         voices: 1, detune: 0.3, spread: 0.3, bite: 0.7, cons: "none", words: "la la", mode: "mono" },
  },
  "robot choir": {
    d: "four voices with no vibrato and no drift, bright and exact, singing na na",
    vowel: 0.5, size: 0.5, breath: 0.15, rel: 0.25,
    p: { atk: 0.05, bright: 0.85, focus: 0.8, vib: 0, vrate: 0.45, vdelay: 0, drift: 0, growl: 0,
         voices: 4, detune: 0.1, spread: 0.6, bite: 0.8, cons: "none", words: "na na", mode: "poly" },
  },
  "monk chant": {
    d: "a low unison on a dark o, held steady, with throat in it",
    vowel: 0.22, size: 0.95, breath: 0.4, rel: 0.6,
    p: { atk: 0.4, bright: 0.35, focus: 0.75, vib: 0.05, vrate: 0.3, vdelay: 0.5, drift: 0.35, growl: 0.3,
         voices: 4, detune: 0.15, spread: 0.5, bite: 0.6, cons: "m", words: "off", mode: "poly" },
  },
  "whisper": {
    d: "all breath and no voice: the formants on noise, starting with an h",
    vowel: 0.5, size: 0.4, breath: 1, rel: 0.3,
    p: { atk: 0.15, bright: 0.5, focus: 0.5, vib: 0, vrate: 0.45, vdelay: 0.3, drift: 0, growl: 0,
         voices: 1, detune: 0.3, spread: 0.4, bite: 0.6, cons: "h", words: "off", mode: "poly" },
  },
  "hallelujah": {
    d: "a full choir singing ha-le-lu-ya, one syllable a note",
    vowel: 0.5, size: 0.5, breath: 0.4, rel: 0.5,
    p: { atk: 0.2, bright: 0.5, focus: 0.5, vib: 0.3, vrate: 0.45, vdelay: 0.35, drift: 0.35, growl: 0,
         voices: 6, detune: 0.3, spread: 0.85, bite: 0.65, cons: "none", words: "hallelujah", mode: "poly" },
  },
};

export const VOX_TONE_NAMES = Object.keys(VOX_TONES);

/** One line saying what a voice is reaching for. @param {string} name */
export function voxToneDescription(name) { return VOX_TONES[name]?.d ?? ""; }

/**
 * A voice as a complete set of track params -- every panel control plus the
 * four track sliders, so nothing of the last voice survives. Except the
 * lyric and its phonetic box: that is what the track sings, not how it
 * sounds, and trying voices on a line you have typed should not erase it.
 * @param {string} name
 * @returns {Record<string, number|string>|null}
 */
export function voxTone(name) {
  const v = VOX_TONES[name];
  if (!v) return null;
  const out = { ...VOX_DEFAULTS };
  for (const [k, val] of Object.entries(v.p)) out[`sng${k}`] = val;
  for (const k of VOX_TEXT_KEYS) delete out[k];
  delete out.sngphon;   // how the lyric is read is the lyric's, too
  out.harm = v.vowel; out.timb = v.size; out.morph = v.breath; out.decay = v.rel;
  return out;
}

// ---- lancet (lancet.js) ---------------------------------------------------------
// A snare drum synthesizer with seven models: four knobs (DECAY, TIMBRE,
// COLOR, PITCH) and an FX amount whose meaning changes with the model, a
// velocity amount, and a randomizer that throws the knobs per hit. The sound
// as DATA, so the song builder and the tests read the same tables the panel is
// built from.

/** The seven models. The select stores the name. */
export const LANCET_MODELS = ["analog", "slap", "modal", "physical", "fm", "granular", "blend"];

/** What each model is, and what TIMBRE, COLOR and the FX amount do on it. */
export const LANCET_MODEL_TIPS = {
  analog:   "sine waves and noise, the early drum machines. timbre is the noise (level, brightness, length), color the pitch envelope and the balance of the two shells. fx: soft clipping into hard clipping",
  slap:     "sines through a waveshaper, with the emphasis on a bright, clipped noise. color is how much of the body is the shaped version, timbre the mix of body and noise. fx: a gentle soft clip",
  modal:    "additive: a fundamental and seven inharmonic partials at a drum head's own modes, plus processed noise. color is the partials' level against the fundamental, timbre the noise. fx: multiband distortion that leaves the lows alone",
  physical: "a noise exciter through resonant delay lines. timbre is the exciter's brightness and the lines' damping, color the body: from harmonic modes to a membrane's, and how much the lines blend. fx: a distortion that roughens it",
  fm:       "a sine carrier modulated by two oscillators and a noise source. timbre is the noise modulator's level and tone, a macro; color moves the modulator ratios through the inharmonic. fx: fold and clip, metallic",
  granular: "a plain snare under a cloud of grains from a source made per hit. timbre picks the material (rattle, chain, paper, coin, sand), color the grains' pitch, length and density together. fx: a compressor and presence",
  blend:    "layered records, synthesized. timbre crossfades four high layers (paper, splash, crack, brush), color blends three bodies (deep, wood, ring). fx: an old sampler, a slower clock and fewer bits",
};
export function lancetModelTip(name) { return LANCET_MODEL_TIPS[name] ?? ""; }

/** Numeric panel controls: [short key, min, max, default, label]. */
export const LANCET_NUM_CTLS = [
  ["tune",    -12, 12, 0,   "tune"],
  ["dyn",     0, 1, 0.7,    "velocity amount"],
  ["rdecay",  0, 1, 0,      "random decay"],
  ["rtimbre", 0, 1, 0,      "random timbre"],
  ["rcolor",  0, 1, 0,      "random color"],
  ["rpitch",  0, 1, 0,      "random pitch"],
  ["rfx",     0, 1, 0,      "random fx"],
  ["rlevel",  0, 1, 0,      "random level"],
  ["rmodel",  0, 1, 0,      "random model"],
];

/** Select controls: [short key, default, [values]]. */
export const LANCET_SEL_CTLS = [
  ["model", "analog", LANCET_MODELS],
];

export const LANCET_MOD_KEYS = LANCET_NUM_CTLS.map(c => c[0]);
export const LANCET_NUM_KEYS = LANCET_MOD_KEYS.map(k => `lnc${k}`);
export const LANCET_SEL_KEYS = LANCET_SEL_CTLS.map(c => `lnc${c[0]}`);

export const LANCET_MOD_RANGE = Object.fromEntries(LANCET_NUM_CTLS.map(c => [c[0], [c[1], c[2]]]));

export const LANCET_MOD_LABELS = Object.fromEntries(
  LANCET_NUM_CTLS.map(([k, , , , label]) => [k, `lancet ${label}`]));

export const LANCET_DEFAULTS = {
  ...Object.fromEntries(LANCET_NUM_CTLS.map(c => [`lnc${c[0]}`, c[3]])),
  ...Object.fromEntries(LANCET_SEL_CTLS.map(c => [`lnc${c[0]}`, c[1]])),
};

/** A 0..1 lane value in this control's own units. @param {string} k short key */
export function lancetFromUnit(k, u) {
  const [lo, hi] = LANCET_MOD_RANGE[k] ?? [0, 1];
  return lo + Math.max(0, Math.min(1, u)) * (hi - lo);
}

// ---- the strikes --------------------------------------------------------------
// Complete patches: the model, every panel control and the four track sliders
// (timbre, color, fx, decay), so nothing of the last one survives a load.
const LANCET_TONES = {
  "tight analog": {
    d: "a short, dry analog snare: two shells, a little noise, no fx",
    model: "analog", timbre: 0.4, color: 0.45, fx: 0, decay: 0.3,
    p: { tune: 0, dyn: 0.7 },
  },
  "fat analog": {
    d: "an analog snare with the noise up, a long drop in and a soft-clipped body",
    model: "analog", timbre: 0.7, color: 0.7, fx: 0.4, decay: 0.5,
    p: { tune: -2, dyn: 0.6 },
  },
  "slap crack": {
    d: "the slap model with the noise forward and the shaper half in: punch and presence",
    model: "slap", timbre: 0.65, color: 0.5, fx: 0.3, decay: 0.35,
    p: { tune: 0, dyn: 0.8 },
  },
  "wood modal": {
    d: "a modal snare with the partials up, a bright noise band and the top driven a little",
    model: "modal", timbre: 0.6, color: 0.65, fx: 0.35, decay: 0.45,
    p: { tune: 0, dyn: 0.7 },
  },
  "piccolo": {
    d: "a small, high, tight modal snare, the fundamental on its own",
    model: "modal", timbre: 0.75, color: 0.25, fx: 0.2, decay: 0.2,
    p: { tune: 7, dyn: 0.8 },
  },
  "tin head": {
    d: "the physical model dark and damped, a membrane body, the wires rattling",
    model: "physical", timbre: 0.35, color: 0.8, fx: 0.25, decay: 0.45,
    p: { tune: 0, dyn: 0.7 },
  },
  "fm clap": {
    d: "the fm model with the noise modulator up: a sharp digital clap",
    model: "fm", timbre: 0.85, color: 0.4, fx: 0.4, decay: 0.3,
    p: { tune: 3, dyn: 0.6 },
  },
  "metal fm": {
    d: "an fm snare on inharmonic ratios, folded: a struck pan",
    model: "fm", timbre: 0.4, color: 0.85, fx: 0.6, decay: 0.5,
    p: { tune: -3, dyn: 0.7 },
  },
  "coins on the head": {
    d: "the granular model reading a coin source, high short dense grains, compressed",
    model: "granular", timbre: 0.75, color: 0.75, fx: 0.5, decay: 0.45,
    p: { tune: 0, dyn: 0.7 },
  },
  "boom bap": {
    d: "the blend model: a paper crack over a deep body, through an old sampler",
    model: "blend", timbre: 0.2, color: 0.1, fx: 0.55, decay: 0.4,
    p: { tune: -2, dyn: 0.75 },
  },
  "dusty funk": {
    d: "the blend model with a brush layer over a ringing body, lightly crushed",
    model: "blend", timbre: 0.9, color: 0.85, fx: 0.35, decay: 0.5,
    p: { tune: 0, dyn: 0.75 },
  },
  "roll the dice": {
    d: "the analog model with the randomizer on everything, a different snare every hit",
    model: "analog", timbre: 0.5, color: 0.5, fx: 0.3, decay: 0.4,
    p: { tune: 0, dyn: 0.7, rdecay: 0.4, rtimbre: 0.5, rcolor: 0.5, rpitch: 0.3, rfx: 0.4, rlevel: 0.3, rmodel: 0.5 },
  },
};

export const LANCET_TONE_NAMES = Object.keys(LANCET_TONES);

/** One line saying what a strike is reaching for. @param {string} name */
export function lancetToneDescription(name) { return LANCET_TONES[name]?.d ?? ""; }

/**
 * A strike as a complete set of track params: the model, every panel control
 * and the four track sliders, so nothing of the last one survives.
 * @param {string} name
 * @returns {Record<string, number|string>|null}
 */
export function lancetTone(name) {
  const v = LANCET_TONES[name];
  if (!v) return null;
  const out = { ...LANCET_DEFAULTS };
  for (const [k, val] of Object.entries(v.p)) out[`lnc${k}`] = val;
  out.lncmodel = v.model;
  out.harm = v.timbre; out.timb = v.color; out.morph = v.fx; out.decay = v.decay;
  return out;
}

// ---- halo (halo.js) -------------------------------------------------------------
// A cymbal synthesizer with four models: four knobs (TONE, SIZE, SPREAD,
// DECAY) whose SPREAD means something of its own on each model, a strike, a
// bloom, a choke, a width and a per-hit variation. The sound as DATA, so the
// song builder and the tests read the same tables the panel is built from.

/** The four models. The select stores the name. */
export const HALO_MODELS = ["metal", "fm", "modal", "noise"];

/** What each model is, and what SPREAD does on it. */
export const HALO_MODEL_TIPS = {
  metal: "the 808's six square waves at the circuit's own frequencies through two bandpasses: the drum machine hat and cymbal. spread stretches the ratios between the six (the middle is the 808's); a small size drops the cymbal band and leaves the hat",
  fm:    "three inharmonic carrier and modulator pairs at a high index: the digital cymbal, glassy to a wall of sidebands. spread is the index, which falls with the hit",
  modal: "forty partials on a plate's stretched series, each decaying faster the higher it sits: the acoustic one. spread is how far apart they sit, dense and trashy (a china) to sparse (a bell, and with the size down a gong)",
  noise: "two bands of noise: a shaker, a trashy splash, the cheapest hat there is. spread is the bandwidth, two narrow ringing bands to plain hiss",
};
export function haloModelTip(name) { return HALO_MODEL_TIPS[name] ?? ""; }

/** Numeric panel controls: [short key, min, max, default, label]. */
export const HALO_NUM_CTLS = [
  ["tune",  -12, 12, 0, "tune"],
  ["dyn",   0, 1, 0.6,  "velocity amount"],
  ["stick", 0, 1, 0.4,  "stick"],
  ["bloom", 0, 1, 0,    "bloom"],
  ["width", 0, 1, 0.5,  "width"],
  ["vary",  0, 1, 0.1,  "vary"],
];

/** Select controls: [short key, default, [values]]. */
export const HALO_SEL_CTLS = [
  ["model", "metal", HALO_MODELS],
  ["choke", "trig", ["trig", "choke"]],
];

export const HALO_MOD_KEYS = HALO_NUM_CTLS.map(c => c[0]);
export const HALO_NUM_KEYS = HALO_MOD_KEYS.map(k => `hlo${k}`);
export const HALO_SEL_KEYS = HALO_SEL_CTLS.map(c => `hlo${c[0]}`);

export const HALO_MOD_RANGE = Object.fromEntries(HALO_NUM_CTLS.map(c => [c[0], [c[1], c[2]]]));

export const HALO_MOD_LABELS = Object.fromEntries(
  HALO_NUM_CTLS.map(([k, , , , label]) => [k, `halo ${label}`]));

export const HALO_DEFAULTS = {
  ...Object.fromEntries(HALO_NUM_CTLS.map(c => [`hlo${c[0]}`, c[3]])),
  ...Object.fromEntries(HALO_SEL_CTLS.map(c => [`hlo${c[0]}`, c[1]])),
};

/** A 0..1 lane value in this control's own units. @param {string} k short key */
export function haloFromUnit(k, u) {
  const [lo, hi] = HALO_MOD_RANGE[k] ?? [0, 1];
  return lo + Math.max(0, Math.min(1, u)) * (hi - lo);
}

// ---- the cymbals --------------------------------------------------------------
// Complete patches: the model, the choke, every panel control and the four
// track sliders (tone, size, spread, decay), so nothing of the last survives.
const HALO_TONES = {
  "808 closed": {
    d: "the drum machine's closed hat: six squares, the high band, short, choked",
    model: "metal", choke: "choke", tone: 0.6, size: 0.75, spread: 0.5, decay: 0.22,
    p: { stick: 0.3, width: 0.3, vary: 0.1 },
  },
  "808 open": {
    d: "the same six squares let ring: the open hat",
    model: "metal", choke: "trig", tone: 0.6, size: 0.75, spread: 0.5, decay: 0.55,
    p: { stick: 0.3, width: 0.4, vary: 0.1 },
  },
  "pedal hat": {
    d: "one hat, the step's length the pedal: a short step is closed, a tied one opens. Choked by the next hit",
    model: "metal", choke: "choke", tone: 0.65, size: 0.7, spread: 0.5, decay: 0.7,
    p: { stick: 0.5, width: 0.4, vary: 0.12 },
  },
  "fm hat": {
    d: "a bright digital hat on the fm pairs, tight and glassy",
    model: "fm", choke: "choke", tone: 0.75, size: 0.85, spread: 0.55, decay: 0.25,
    p: { stick: 0.35, width: 0.3, vary: 0.1 },
  },
  "ride": {
    d: "the modal model with a hard stick and a long, even ring: a ride pattern that is not one sample eight times",
    model: "modal", choke: "trig", tone: 0.55, size: 0.5, spread: 0.45, decay: 0.8,
    p: { stick: 0.7, bloom: 0.1, width: 0.6, vary: 0.15 },
  },
  "ride bell": {
    d: "the bell of the ride: sparse partials, a small size, the stick forward",
    model: "modal", choke: "trig", tone: 0.6, size: 0.68, spread: 0.92, decay: 0.75,
    p: { stick: 0.8, width: 0.4, vary: 0.1 },
  },
  "crash": {
    d: "a big modal crash with the bloom half in: it swells after the hit and spreads across the stereo field",
    model: "modal", choke: "trig", tone: 0.55, size: 0.38, spread: 0.35, decay: 0.85,
    p: { stick: 0.4, bloom: 0.5, width: 0.85, vary: 0.1 },
  },
  "china": {
    d: "dense, trashy partials, bright and a little swollen: the china's snarl",
    model: "modal", choke: "trig", tone: 0.68, size: 0.45, spread: 0.08, decay: 0.7,
    p: { stick: 0.5, bloom: 0.3, width: 0.7, vary: 0.12 },
  },
  "splash": {
    d: "a small, quick, bright modal splash",
    model: "modal", choke: "trig", tone: 0.65, size: 0.75, spread: 0.3, decay: 0.5,
    p: { stick: 0.45, bloom: 0.2, width: 0.6, vary: 0.1 },
  },
  "gong": {
    d: "sparse partials at the bottom of the size, a soft mallet and the full bloom: a gong that swells and rings for seconds",
    model: "modal", choke: "trig", tone: 0.3, size: 0.02, spread: 0.95, decay: 1,
    p: { stick: 0.05, bloom: 0.75, width: 0.9, vary: 0 },
  },
  "fm crash": {
    d: "the fm pairs at a high index, long and wide: the digital crash",
    model: "fm", choke: "trig", tone: 0.5, size: 0.45, spread: 0.85, decay: 0.85,
    p: { stick: 0.35, bloom: 0.3, width: 0.85, vary: 0.1 },
  },
  "shaker": {
    d: "wide noise, high and short, choked: a shaker to play in sixteenths",
    model: "noise", choke: "choke", tone: 0.72, size: 0.8, spread: 0.85, decay: 0.16,
    p: { stick: 0.1, width: 0.5, vary: 0.25 },
  },
  "trash": {
    d: "two narrow bands of noise ringing like a cracked cymbal",
    model: "noise", choke: "trig", tone: 0.5, size: 0.55, spread: 0.12, decay: 0.5,
    p: { stick: 0.4, width: 0.6, vary: 0.15 },
  },
  "reverse swell": {
    d: "the six squares under the full bloom and no stick: a cymbal that rises into the beat",
    model: "metal", choke: "trig", tone: 0.5, size: 0.4, spread: 0.6, decay: 0.75,
    p: { stick: 0, bloom: 1, width: 0.9, vary: 0 },
  },
};

export const HALO_TONE_NAMES = Object.keys(HALO_TONES);

/** One line saying what a cymbal is reaching for. @param {string} name */
export function haloToneDescription(name) { return HALO_TONES[name]?.d ?? ""; }

/**
 * A cymbal as a complete set of track params: the model, the choke, every
 * panel control and the four track sliders, so nothing of the last survives.
 * @param {string} name
 * @returns {Record<string, number|string>|null}
 */
export function haloTone(name) {
  const v = HALO_TONES[name];
  if (!v) return null;
  const out = { ...HALO_DEFAULTS };
  for (const [k, val] of Object.entries(v.p)) out[`hlo${k}`] = val;
  out.hlomodel = v.model; out.hlochoke = v.choke;
  out.harm = v.tone; out.timb = v.size; out.morph = v.spread; out.decay = v.decay;
  return out;
}

// ---- siege (siege.js) -------------------------------------------------------------
// The bass drum synth's panel. The four track sliders are its four knobs
// (drive / click / depth / decay); the panel is the rest of the front plate:
// the tune, the velocity floor, and the four buttons. Keys are `siege` + short
// key -> `siege_<short>` / `siege.<short>`.

/** Numeric panel controls: [short key, min, max, default, label]. */
export const SIEGE_NUM_CTLS = [
  ["tune",  0, 1, 0.5, "tune"],
  ["floor", 0, 1, 0.5, "velocity floor"],
];

/** Select controls: [short key, default, [values]]. */
export const SIEGE_SEL_CTLS = [
  ["mode", "fold", ["fold", "clip"]],
  ["gate", "trig", ["trig", "gate"]],
  ["hpf",  "off",  ["off", "on"]],
  ["lock", "off",  ["off", "on"]],
];

export const SIEGE_MOD_KEYS = SIEGE_NUM_CTLS.map(c => c[0]);
export const SIEGE_NUM_KEYS = SIEGE_MOD_KEYS.map(k => `sge${k}`);
export const SIEGE_SEL_KEYS = SIEGE_SEL_CTLS.map(c => `sge${c[0]}`);

export const SIEGE_MOD_RANGE = Object.fromEntries(SIEGE_NUM_CTLS.map(c => [c[0], [c[1], c[2]]]));

export const SIEGE_MOD_LABELS = Object.fromEntries(
  SIEGE_NUM_CTLS.map(([k, , , , label]) => [k, `siege ${label}`]));

export const SIEGE_DEFAULTS = {
  ...Object.fromEntries(SIEGE_NUM_CTLS.map(c => [`sge${c[0]}`, c[3]])),
  ...Object.fromEntries(SIEGE_SEL_CTLS.map(c => [`sge${c[0]}`, c[1]])),
};

/** A 0..1 lane value in this control's own units. @param {string} k short key */
export function siegeFromUnit(k, u) {
  const [lo, hi] = SIEGE_MOD_RANGE[k] ?? [0, 1];
  return lo + Math.max(0, Math.min(1, u)) * (hi - lo);
}

// ---- the kicks ------------------------------------------------------------
// Complete kicks: every panel control plus the four track sliders, so nothing
// of the last one survives a load.
const SIEGE_TONES = {
  "808": {
    d: "a long, soft sub drum: a small sweep, a slow fall, no drive. The one to leave room for a bassline",
    drive: 0.08, click: 0.22, depth: 0.35, decay: 0.72,
    p: { mode: "fold", gate: "trig", hpf: "off", lock: "off", tune: 0.5, floor: 0.5 },
  },
  "909": {
    d: "the dance kick: a two-octave sweep over sixty milliseconds, a medium body, the fold just engaged",
    drive: 0.38, click: 0.55, depth: 0.68, decay: 0.42,
    p: { mode: "fold", gate: "trig", hpf: "on", lock: "off", tune: 0.5, floor: 0.5 },
  },
  "techno": {
    d: "the clipper wound up over a mid-length body, low cut on: the attack is a square and the tail a sub",
    drive: 0.75, click: 0.5, depth: 0.45, decay: 0.38,
    p: { mode: "clip", gate: "trig", hpf: "on", lock: "off", tune: 0.5, floor: 0.6 },
  },
  "rumble": {
    d: "a long decay through the folder at the top of its range: the tail is lifted into a rumble that fills the bar",
    drive: 0.9, click: 0.4, depth: 0.5, decay: 0.8,
    p: { mode: "fold", gate: "trig", hpf: "on", lock: "off", tune: 0.45, floor: 0.5 },
  },
  "tick": {
    d: "the pitch envelope at its fastest with the click wide open: a tick on the front of a short thump",
    drive: 0.2, click: 0.9, depth: 0.04, decay: 0.18,
    p: { mode: "fold", gate: "trig", hpf: "off", lock: "off", tune: 0.5, floor: 0.4 },
  },
  "gabber": {
    d: "everything up: the clipper at full, a fast deep sweep, tuned high. A square with a kick's shape",
    drive: 1, click: 0.7, depth: 0.58, decay: 0.3,
    p: { mode: "clip", gate: "trig", hpf: "on", lock: "off", tune: 0.6, floor: 0.7 },
  },
  "sub drum": {
    d: "no click at all, a long clean decay, tuned down: a sine you feel more than hear",
    drive: 0, click: 0, depth: 0.5, decay: 0.9,
    p: { mode: "fold", gate: "trig", hpf: "off", lock: "off", tune: 0.38, floor: 0.6 },
  },
  "hard trance": {
    d: "a tight body with a big sweep and the folder half in, low cut on and tuned a little up: punch over weight",
    drive: 0.58, click: 0.62, depth: 0.55, decay: 0.3,
    p: { mode: "fold", gate: "trig", hpf: "on", lock: "off", tune: 0.58, floor: 0.5 },
  },
  "bassline": {
    d: "gate mode: the body holds for the step and falls when it ends, a small click, the fold warm. Write notes and ties",
    drive: 0.42, click: 0.15, depth: 0.25, decay: 0.45,
    p: { mode: "fold", gate: "gate", hpf: "off", lock: "off", tune: 0.5, floor: 0.75 },
  },
};

export const SIEGE_TONE_NAMES = Object.keys(SIEGE_TONES);

/** One line saying what a kick is reaching for. @param {string} name */
export function siegeToneDescription(name) { return SIEGE_TONES[name]?.d ?? ""; }

/**
 * A kick as a complete set of track params -- every panel control plus the
 * four track sliders, so nothing of the last kick survives.
 * @param {string} name
 * @returns {Record<string, number|string>|null}
 */
export function siegeTone(name) {
  const v = SIEGE_TONES[name];
  if (!v) return null;
  const out = { ...SIEGE_DEFAULTS };
  for (const [k, val] of Object.entries(v.p)) out[`sge${k}`] = val;
  out.harm = v.drive; out.timb = v.click; out.morph = v.depth; out.decay = v.decay;
  return out;
}

// ---- squall (squall.js) -----------------------------------------------------------
// The drum machine voice's panel. The four track sliders are the cutoff, the
// filter envelope's amount, the pitch bend and the decay; the rest is `squ` +
// short key -> `squall_<short>` / `squall.<short>`.

/** Numeric panel controls: [short key, min, max, default, label]. */
export const SQUALL_NUM_CTLS = [
  ["lev1",   0, 1, 0.8, "osc 1 level"],
  ["lev2",   0, 1, 0, "osc 2 level"],
  ["tune2",  -24, 24, 0, "osc 2 tune"],
  ["pw",     0.05, 0.95, 0.5, "pulse width"],
  ["sub",    0, 1, 0, "sub level"],
  ["hlev1",  0, 1, 0.4, "hit 1 level"],
  ["hlev2",  0, 1, 0, "hit 2 level"],
  ["htune1", -24, 24, 0, "hit 1 tune"],
  ["htune2", -24, 24, 0, "hit 2 tune"],
  ["tune",   -12, 12, 0, "tune"],
  ["bdec",   0, 1, 0.4, "bend time"],
  ["tdec",   0, 1, 1, "oscillator decay"],
  ["hdec",   0, 1, 1, "hit decay"],
  ["reso",   0, 1, 0.1, "resonance"],
  ["fdec",   0, 1, 0.4, "filter decay"],
  ["fm",     0, 1, 0, "filter fm"],
  ["hp",     0, 1, 0, "highpass"],
  ["atk",    0, 1, 0, "attack"],
  ["vel",    0, 1, 0.6, "velocity amount"],
  ["feed",   0, 1, 0, "feedback"],
  ["drive",  0, 1, 0.1, "drive"],
  ["squash", 0, 1, 0, "squash"],
  ["slop",   0, 1, 0.1, "slop"],
];

/** The waves and the hits, in the processor's own order. */
export const SQUALL_WAVES = ["tri", "saw", "sawtri", "pulse"];
export const SQUALL_HITS = ["off", "noise", "metal", "grit", "wires", "clap", "stick", "skin", "bell", "shaker", "zap"];

/** Select controls: [short key, default, [values]]. */
export const SQUALL_SEL_CTLS = [
  ["wave1", "tri",   SQUALL_WAVES],
  ["wave2", "saw",   SQUALL_WAVES],
  ["sync",  "off",   ["off", "on"]],
  ["hit1",  "stick", SQUALL_HITS],
  ["hit2",  "off",   SQUALL_HITS],
  ["gate",  "trig",  ["trig", "gate"]],
  ["voice", "mono",  ["mono", "poly"]],
];

export const SQUALL_MOD_KEYS = SQUALL_NUM_CTLS.map(c => c[0]);
export const SQUALL_NUM_KEYS = SQUALL_MOD_KEYS.map(k => `squ${k}`);
export const SQUALL_SEL_KEYS = SQUALL_SEL_CTLS.map(c => `squ${c[0]}`);

export const SQUALL_MOD_RANGE = Object.fromEntries(SQUALL_NUM_CTLS.map(c => [c[0], [c[1], c[2]]]));

export const SQUALL_MOD_LABELS = Object.fromEntries(
  SQUALL_NUM_CTLS.map(([k, , , , label]) => [k, `squall ${label}`]));

export const SQUALL_DEFAULTS = {
  ...Object.fromEntries(SQUALL_NUM_CTLS.map(c => [`squ${c[0]}`, c[3]])),
  ...Object.fromEntries(SQUALL_SEL_CTLS.map(c => [`squ${c[0]}`, c[1]])),
};

/** A 0..1 lane value in this control's own units. @param {string} k short key */
export function squallFromUnit(k, u) {
  const [lo, hi] = SQUALL_MOD_RANGE[k] ?? [0, 1];
  return lo + Math.max(0, Math.min(1, u)) * (hi - lo);
}

// Each patch: a line about it, the four sliders [cutoff, env, bend, decay],
// and the panel where it differs from the defaults. squallTone fills the rest
// in, so nothing of the last patch survives a load.
const SQUALL_TONES = {
  "round kick": {
    d: "a triangle falling two octaves onto the note under a stick: the plain, warm analog kick",
    s: [0.55, 0.4, 0.86, 0.58], p: { lev1: 1, hlev1: 0.35, hdec: 0.2, bdec: 0.42, drive: 0.25, slop: 0.03 },
  },
  "hard kick": {
    d: "a saw and triangle under a short bend, driven and squashed, a crack of grit on the front",
    s: [0.42, 0.62, 0.9, 0.5], p: { wave1: "sawtri", lev1: 1, sub: 0.25, hit1: "grit", hlev1: 0.5, hdec: 0.1, bdec: 0.34, fdec: 0.3, drive: 0.6, squash: 0.4, slop: 0.02 },
  },
  "sub boom": {
    d: "a low triangle with feedback for weight and almost no attack: leave room for it",
    s: [0.4, 0.2, 0.72, 0.72], p: { lev1: 1, hit1: "off", hlev1: 0, bdec: 0.5, feed: 0.3, drive: 0.2, slop: 0 },
  },
  "crack snare": {
    d: "a short bent tone under snare wires, highpassed, squashed: the backbeat of an electro record",
    s: [0.9, 0.3, 0.74, 0.54], p: { lev1: 0.45, tune: 12, tdec: 0.52, hit1: "wires", hlev1: 1, hit2: "stick", hlev2: 0.6, bdec: 0.3, hp: 0.32, squash: 0.45, drive: 0.25 },
  },
  "fat snare": {
    d: "two detuned triangles, a drum skin and noise, with feedback: slow, wide and heavy",
    s: [0.8, 0.4, 0.72, 0.58], p: { wave2: "tri", lev1: 0.5, lev2: 0.35, tune2: 5, tune: 7, tdec: 0.6, hit1: "noise", hlev1: 0.7, hit2: "skin", hlev2: 0.6, hdec: 0.8, bdec: 0.38, hp: 0.3, feed: 0.25, drive: 0.35, squash: 0.3 },
  },
  "stacked clap": {
    d: "a burst of claps over wires, nothing analog but the filter",
    s: [0.84, 0.3, 0.5, 0.56], p: { lev1: 0, hit1: "clap", hlev1: 1, hit2: "wires", hlev2: 0.35, htune2: 5, hp: 0.42, reso: 0.25, squash: 0.35 },
  },
  "shut hat": {
    d: "metal and noise, short, all of it above 4kHz",
    s: [0.97, 0.1, 0.5, 0.26], p: { lev1: 0, hit1: "metal", hlev1: 1, drive: 0.4, hit2: "noise", hlev2: 0.3, hp: 0.85, vel: 0.75, slop: 0.25 },
  },
  "open hat": {
    d: "the shut hat let ring. In gate mode it lasts as long as the step does",
    s: [0.97, 0.1, 0.5, 0.48], p: { lev1: 0, hit1: "metal", hlev1: 1, drive: 0.4, hit2: "noise", hlev2: 0.35, hp: 0.82, gate: "gate", slop: 0.2 },
  },
  "storm ride": {
    d: "a bell inside a wash of metal, ringing over itself",
    s: [0.93, 0.15, 0.5, 0.68], p: { lev1: 0, hit1: "metal", hlev1: 0.55, htune1: -3, hit2: "bell", hlev2: 0.5, htune2: 12, hp: 0.7, voice: "poly", slop: 0.2 },
  },
  "synth tom": {
    d: "a triangle bending down under a drum skin. Write it on several notes",
    s: [0.6, 0.45, 0.76, 0.6], p: { lev1: 0.9, tune: 7, hit1: "skin", hlev1: 0.45, htune1: 5, bdec: 0.6, drive: 0.2, voice: "poly" },
  },
  "rim tick": {
    d: "a stick and a high, very short pulse through a ringing filter",
    s: [0.72, 0.3, 0.6, 0.12], p: { wave1: "pulse", lev1: 0.4, tune: 12, tdec: 0.2, hlev1: 1, htune1: -4, reso: 0.55, hp: 0.5, bdec: 0.1 },
  },
  "clang bell": {
    d: "two pulses a sixth apart shaking the filter at audio rate: the cowbell's angrier cousin",
    s: [0.66, 0.35, 0.5, 0.42], p: { wave1: "pulse", wave2: "pulse", lev1: 0.7, lev2: 0.7, tune: 12, tune2: 8.1, hlev1: 0.3, fm: 0.55, reso: 0.4, hp: 0.6, drive: 0.3 },
  },
  "rain shaker": {
    d: "a shaker with a breath in front of it, no two alike",
    s: [0.97, 0, 0.5, 0.44], p: { lev1: 0, drive: 0.4, hit1: "shaker", hlev1: 1, atk: 0.25, hp: 0.7, vel: 0.85, slop: 0.5 },
  },
  "lightning": {
    d: "a zap over a synced oscillator falling four octaves, howling through its own feedback",
    s: [0.6, 0.75, 1, 0.5], p: { wave1: "saw", wave2: "pulse", lev1: 0.4, lev2: 0.8, tune2: 7, sync: "on", hit1: "zap", hlev1: 0.7, bdec: 0.68, reso: 0.55, feed: 0.4, drive: 0.4, squash: 0.3 },
  },
  "rubber bass": {
    d: "gate mode: a saw and a sub through a snapping ladder, a tick on every note. Write notes and ties",
    s: [0.32, 0.62, 0.5, 0.36], p: { wave1: "saw", wave2: "pulse", lev1: 0.8, lev2: 0.4, tune2: 0.08, sub: 0.6, hlev1: 0.25, hdec: 0.15, reso: 0.35, fdec: 0.46, gate: "gate", drive: 0.3, slop: 0.08 },
  },
  "thunder stab": {
    d: "poly: saws and wide pulses an octave up, noise in the attack, squashed flat. Give it chords",
    s: [0.48, 0.62, 0.5, 0.5], p: { wave1: "saw", wave2: "pulse", lev1: 0.6, lev2: 0.5, tune2: 12.1, pw: 0.35, hit1: "noise", hlev1: 0.35, hdec: 0.2, reso: 0.25, fdec: 0.5, voice: "poly", drive: 0.25, squash: 0.45, slop: 0.35 },
  },
};

export const SQUALL_TONE_NAMES = Object.keys(SQUALL_TONES);

/** One line saying what a patch is reaching for. @param {string} name */
export function squallToneDescription(name) { return SQUALL_TONES[name]?.d ?? ""; }

/**
 * A patch as a complete set of track params: every panel control plus the four
 * track sliders.
 * @param {string} name
 * @returns {Record<string, number|string>|null}
 */
export function squallTone(name) {
  const v = SQUALL_TONES[name];
  if (!v) return null;
  const out = { ...SQUALL_DEFAULTS };
  for (const [k, val] of Object.entries(v.p)) out[`squ${k}`] = val;
  [out.harm, out.timb, out.morph, out.decay] = v.s;
  return out;
}

// ---- foundry (foundry.js) ----------------------------------------------------
// The machine synth's panel. The four track sliders are shape, edge and body,
// which the machine gives a meaning to, and the amp's decay; the rest is `fdy` +
// short key -> `foundry_<short>` / `foundry.<short>`.

/** Numeric panel controls: [short key, min, max, default, label]. */
export const FOUNDRY_NUM_CTLS = [
  ["tune", -24, 24, 0, "tune"],
  ["dist", 0, 1, 0.1, "drive"],
  ["base", 0, 1, 0, "filter base"],
  ["wid",  0, 1, 0.75, "filter width"],
  ["hpq",  0, 1, 0, "base resonance"],
  ["lpq",  0, 1, 0.15, "width resonance"],
  ["key",  0, 1, 0.2, "filter key follow"],
  ["fatk", 0, 1, 0, "filter attack"],
  ["fdec", 0, 1, 0.4, "filter decay"],
  ["bofs", -1, 1, 0, "envelope to base"],
  ["wofs", -1, 1, 0.2, "envelope to width"],
  ["atk",  0, 1, 0, "attack"],
  ["hold", 0, 1, 0.2, "hold"],
  ["rel",  0, 1, 0.2, "release"],
  ["vel",  0, 1, 0.5, "velocity amount"],
  ["rate", 0, 1, 0, "rate reduction"],
];

/** What each machine does with the three sliders it owns, in the order of the
 *  processor's own list (MACHINES, foundry.js). */
export const FOUNDRY_MACHINE_TIPS = {
  swarm:  "seven saws. shape detunes them, edge brings up the six at the sides, body adds a sub",
  pulse:  "a pulse. shape is its width, edge adds a second one and detunes it, body adds a sub",
  stack:  "four oscillators on one note. shape picks the chord, edge goes from saw to pulse, body detunes",
  chip:   "one synced oscillator. shape goes triangle, saw, square, sliver, edge sweeps the sync, body rings it",
  table:  "sixteen digital waves. shape scans them, edge bends the cycle, body adds the octave below",
  fm:     "two sines. shape picks the ratio, edge is how much, body is feedback",
  strike: "a struck sine with two modulators that die first. shape tunes them, edge is how hard, body how long they ring",
  throat: "a buzz through four formants. shape is the vowel, edge the size of the throat, body the breath",
};
export const FOUNDRY_MACHINES = Object.keys(FOUNDRY_MACHINE_TIPS);

/** Select controls: [short key, default, [values]]. */
export const FOUNDRY_SEL_CTLS = [
  ["machine", "swarm", FOUNDRY_MACHINES],
  ["mode",    "mono",  ["mono", "poly"]],
];

export const FOUNDRY_MOD_KEYS = FOUNDRY_NUM_CTLS.map(c => c[0]);
export const FOUNDRY_NUM_KEYS = FOUNDRY_MOD_KEYS.map(k => `fdy${k}`);
export const FOUNDRY_SEL_KEYS = FOUNDRY_SEL_CTLS.map(c => `fdy${c[0]}`);

export const FOUNDRY_MOD_RANGE = Object.fromEntries(FOUNDRY_NUM_CTLS.map(c => [c[0], [c[1], c[2]]]));

export const FOUNDRY_MOD_LABELS = Object.fromEntries(
  FOUNDRY_NUM_CTLS.map(([k, , , , label]) => [k, `foundry ${label}`]));

export const FOUNDRY_DEFAULTS = {
  ...Object.fromEntries(FOUNDRY_NUM_CTLS.map(c => [`fdy${c[0]}`, c[3]])),
  ...Object.fromEntries(FOUNDRY_SEL_CTLS.map(c => [`fdy${c[0]}`, c[1]])),
};

/** A 0..1 lane value in this control's own units. @param {string} k short key */
export function foundryFromUnit(k, u) {
  const [lo, hi] = FOUNDRY_MOD_RANGE[k] ?? [0, 1];
  return lo + Math.max(0, Math.min(1, u)) * (hi - lo);
}

// Each patch: a line about it, the four sliders [shape, edge, body, decay], and
// the panel where it differs from the defaults. foundryTone fills the rest in.
const FOUNDRY_TONES = {
  "cold swarm": {
    d: "a wide saw lead with an even top, held for as long as the step is",
    s: [0.55, 0.7, 0.2, 1], p: { wid: 0.78, wofs: 0.12, rel: 0.4 },
  },
  "swarm bass": {
    d: "saws close together over a sub, the filter snapping shut",
    s: [0.3, 0.45, 0.7, 0.55], p: { wid: 0.42, wofs: 0.36, lpq: 0.3, fdec: 0.36, dist: 0.3 },
  },
  "pulse bass": {
    d: "a square and its sub, short and dry. Ties slide",
    s: [0.5, 0, 0.5, 0.45], p: { machine: "pulse", wid: 0.4, wofs: 0.32, lpq: 0.25, fdec: 0.28, dist: 0.2, hold: 0 },
  },
  "thin wire": {
    d: "two slivers of pulse beating against each other, no low end",
    s: [0.12, 0.6, 0, 0.7], p: { machine: "pulse", base: 0.38, wid: 0.55, hpq: 0.3, wofs: 0.1 },
  },
  "one finger": {
    d: "a minor chord from one note, struck and gone: the stab. Move shape for another chord",
    s: [0.43, 0.2, 0.45, 0.5], p: { machine: "stack", wid: 0.5, wofs: 0.35, lpq: 0.3, fdec: 0.42, base: 0.18 },
  },
  "slow seventh": {
    d: "a minor seventh fading in behind a window that opens",
    s: [0.8, 0.6, 0.6, 1], p: { machine: "stack", atk: 0.62, rel: 0.62, fatk: 0.7, fdec: 0.8, wid: 0.4, wofs: 0.35, base: 0.12 },
  },
  "sync razor": {
    d: "a synced saw, bright and vocal. Put a lane or an LFO on edge",
    s: [0.4, 0.55, 0, 0.8], p: { machine: "chip", wid: 0.85, dist: 0.35, wofs: 0.1 },
  },
  "ring toy": {
    d: "a square ringing against a triangle a fifth up, at half the sample rate",
    s: [0.6, 0.1, 0.9, 0.45], p: { machine: "chip", rate: 0.35, hold: 0.1, wid: 0.9 },
  },
  "wave ladder": {
    d: "a digital wave with its octave below. A lane on shape plays the table",
    s: [0.5, 0.3, 0.5, 0.65], p: { machine: "table", wid: 0.72, wofs: 0.2, fdec: 0.5 },
  },
  "glass table": {
    d: "a high, thin digital wave, soft at the front, for chords",
    s: [0.88, 0.15, 0.3, 0.72], p: { machine: "table", mode: "poly", atk: 0.25, rel: 0.55, wid: 0.8, vel: 0.7 },
  },
  "rubber fm": {
    d: "two sines at one to one with a little feedback: a round, plain bass",
    s: [0.15, 0.45, 0.25, 0.55], p: { machine: "fm", wid: 0.6, wofs: 0.3, fdec: 0.3 },
  },
  "broken modem": {
    d: "a high ratio, all the index, feedback, and the sample rate cut to match",
    s: [0.75, 0.8, 0.8, 0.4], p: { machine: "fm", rate: 0.5, base: 0.2, dist: 0.4, hold: 0.05 },
  },
  "tin gamelan": {
    d: "struck metal out of tune with itself, for lines that repeat. Poly, so it rings over",
    s: [0.52, 0.55, 0.55, 0.72], p: { machine: "strike", mode: "poly", hold: 0, rel: 0.6, wid: 1, vel: 0.8 },
  },
  "knock bass": {
    d: "a knock on the front of a sine, then nothing but the sine",
    s: [0.3, 0.6, 0.12, 0.6], p: { machine: "strike", wid: 0.7, dist: 0.25, vel: 0.6 },
  },
  "robot vowel": {
    d: "a buzz saying one vowel. A lane on shape makes it talk",
    s: [0.5, 0.5, 0.1, 1], p: { machine: "throat", wid: 0.9, rel: 0.3, dist: 0.2 },
  },
  "whisper unit": {
    d: "nearly all breath, small throat, a window sliding down over it",
    s: [0.8, 0.65, 0.85, 0.6], p: { machine: "throat", base: 0.24, bofs: 0.2, wid: 0.55, fdec: 0.55, hpq: 0.35, atk: 0.2, rel: 0.4 },
  },
};

export const FOUNDRY_TONE_NAMES = Object.keys(FOUNDRY_TONES);

/** One line saying what a patch is reaching for. @param {string} name */
export function foundryToneDescription(name) { return FOUNDRY_TONES[name]?.d ?? ""; }

/**
 * A patch as a complete set of track params: every panel control plus the four
 * track sliders.
 * @param {string} name
 * @returns {Record<string, number|string>|null}
 */
export function foundryTone(name) {
  const v = FOUNDRY_TONES[name];
  if (!v) return null;
  const out = { ...FOUNDRY_DEFAULTS };
  for (const [k, val] of Object.entries(v.p)) out[`fdy${k}`] = val;
  [out.harm, out.timb, out.morph, out.decay] = v.s;
  return out;
}

// ---- ladder (ladder.js) ----------------------------------------------------
// The panel of the two-oscillator semi-modular after the Moog Grandmother. The
// four track sliders are the filter's own knobs (cutoff / emphasis / envelope
// amount) and the envelope's decay; the oscillator bank keeps its old,
// unprefixed keys (`osc1wave` / `osc1range` / `osc2freq` / `noise`), and the
// rest is `ldr` + short key -> `ladder_<short>` / `ladder.<short>`.

/** Numeric panel controls: [short key, min, max, default, label]. */
export const LADDER_NUM_CTLS = [
  ["atk",      0, 1, 0.05, "attack"],
  ["sus",      0, 1, 0.6,  "sustain"],
  ["rel",      0, 1, 0.35, "release"],
  ["mod",      0, 1, 0,    "mod wheel"],
  ["rate",     0, 1, 0.44, "mod rate"],
  ["pitchamt", 0, 1, 0.05, "pitch amount"],
  ["cutamt",   0, 1, 0,    "cutoff amount"],
  ["pwamt",    0, 1, 0,    "pulse width amount"],
  ["env2",     0, 1, 0,    "envelope to osc 2"],
  ["fm",       0, 1, 0,    "osc 2 fm"],
  ["hpf",      0, 1, 0,    "highpass"],
  ["spring",   0, 1, 0,    "spring"],
  ["drift",    0, 1, 0.25, "drift"],
  ["tune",    -1, 1, 0,    "tune"],
];

/** The modulation oscillator's waves; the index is what the processor takes. */
export const LADDER_MODWAVES = ["sine", "saw", "ramp", "square", "s/h"];

/** Select controls: [short key, default, [values]]. */
export const LADDER_SEL_CTLS = [
  ["mode",    "poly",   ["poly", "mono"]],
  ["prio",    "last",   ["last", "low", "high"]],
  ["trig",    "single", ["single", "multi"]],
  ["sync",    "off",    ["off", "on"]],
  ["kbd",     "1/2",    ["off", "1/2", "full"]],
  ["envpol",  "+",      ["+", "-"]],
  ["vca",     "env",    ["env", "gate", "drone"]],
  ["modwave", "sine",   LADDER_MODWAVES],
  ["moddest", "both",   ["both", "osc2"]],
];

export const LADDER_MOD_KEYS = LADDER_NUM_CTLS.map(c => c[0]);
export const LADDER_NUM_KEYS = LADDER_MOD_KEYS.map(k => `ldr${k}`);
export const LADDER_SEL_KEYS = LADDER_SEL_CTLS.map(c => `ldr${c[0]}`);

/** Osc 2's tuning: the oscillator bank's unprefixed panel key, but an
 *  AudioParam like the front plate's, so it takes an LFO and a lane too
 *  (`ladder_osc2freq` / `ladder.osc2freq`), the way the oracle's detune does. */
export const LADDER_DETUNE_CTLS = [
  ["osc2freq", -7, 7, 0, "osc 2 semitones"],
];
/** Every ladder control with a mod target: the front plate's and the detune. */
export const LADDER_TARGET_KEYS = [...LADDER_MOD_KEYS, ...LADDER_DETUNE_CTLS.map(c => c[0])];

export const LADDER_MOD_RANGE = Object.fromEntries(
  [...LADDER_NUM_CTLS, ...LADDER_DETUNE_CTLS].map(c => [c[0], [c[1], c[2]]]));

export const LADDER_MOD_LABELS = Object.fromEntries(
  [...LADDER_NUM_CTLS, ...LADDER_DETUNE_CTLS].map(([k, , , , label]) => [k, `ladder ${label}`]));

export const LADDER_DEFAULTS = {
  ...Object.fromEntries(LADDER_NUM_CTLS.map(c => [`ldr${c[0]}`, c[3]])),
  ...Object.fromEntries(LADDER_SEL_CTLS.map(c => [`ldr${c[0]}`, c[1]])),
};

/** A 0..1 lane value in this control's own units. @param {string} k short key */
export function ladderFromUnit(k, u) {
  const [lo, hi] = LADDER_MOD_RANGE[k] ?? [0, 1];
  return lo + Math.max(0, Math.min(1, u)) * (hi - lo);
}

/** The oscillator bank's own keys, which predate the prefix and keep their
 *  spelling: four waves and the footage switch, 32' to 2'. The machine's
 *  osc 1 stops at 4' and its osc 2 starts at 16'; both have all five here, for
 *  songs that were on the other two. */
export const LADDER_WAVES = ["triangle", "sawtooth", "square", "pulse"];
export const LADDER_RANGES = [-2, -1, 0, 1, 2];
// A range is a footage switch, not a knob: the sixth field lists the values
// it takes (the song builder refuses anything else).
export const LADDER_OSC_NUM_CTLS = [
  ["osc1range", -2, 2, 0, "osc 1 range", LADDER_RANGES], ["osc2range", -2, 2, 0, "osc 2 range", LADDER_RANGES],
  ...LADDER_DETUNE_CTLS,
];
export const LADDER_OSC_SEL_CTLS = [
  ["osc1wave", "sawtooth", LADDER_WAVES], ["osc2wave", "sawtooth", LADDER_WAVES],
];

// ---- the patches ------------------------------------------------------------
// Complete patches: the oscillator bank, the mixer, every panel control and
// the four track sliders, so nothing of the last one survives a load.
// The leads and the bass keep the envelope's SWEEP (5 x amount x (1 - sustain)
// octaves) near one octave and the emphasis at 0.4 or under: with two and a
// half octaves falling through a resonant peak on every note, a sequenced line
// is a twang on the long notes and a "pew" on each short one.
const LADDER_TONES = {
  "grand bass": {
    d: "a saw at 16' over a square an octave down, the filter half shut with a quick envelope: the bass",
    osc: { osc1wave: "square", osc1range: -2, osc2wave: "sawtooth", osc2range: -1, osc2freq: 0.04, osc1: 0.6, osc2: 0.75, noise: 0 },
    cutoff: 0.44, emph: 0.22, amt: 0.34, decay: 0.42,
    p: { atk: 0.02, sus: 0.35, rel: 0.25, mod: 0, rate: 0.44, pitchamt: 0.05, cutamt: 0, pwamt: 0, env2: 0, fm: 0, hpf: 0, spring: 0, drift: 0.3, tune: 0,
         kbd: "1/2", sync: "off", envpol: "+", vca: "env", modwave: "sine", moddest: "both", mode: "mono", prio: "last", trig: "single" },
  },
  "funk lead": {
    d: "two saws a hair apart, the emphasis up and the envelope biting: the lead that talks",
    osc: { osc1wave: "sawtooth", osc1range: 0, osc2wave: "sawtooth", osc2range: 0, osc2freq: 0.1, osc1: 0.7, osc2: 0.6, noise: 0 },
    cutoff: 0.54, emph: 0.4, amt: 0.34, decay: 0.45,
    p: { atk: 0.02, sus: 0.55, rel: 0.3, mod: 0, rate: 0.44, pitchamt: 0.05, cutamt: 0, pwamt: 0, env2: 0, fm: 0, hpf: 0, spring: 0.12, drift: 0.3, tune: 0,
         kbd: "1/2", sync: "off", envpol: "+", vca: "env", modwave: "sine", moddest: "both", mode: "mono", prio: "last", trig: "single" },
  },
  "brass": {
    d: "saws at 8' and 16' with a slow attack: the swell is the brass",
    osc: { osc1wave: "sawtooth", osc1range: 0, osc2wave: "sawtooth", osc2range: -1, osc2freq: -0.07, osc1: 0.65, osc2: 0.6, noise: 0 },
    cutoff: 0.42, emph: 0.2, amt: 0.42, decay: 0.5,
    p: { atk: 0.3, sus: 0.75, rel: 0.4, mod: 0, rate: 0.44, pitchamt: 0.05, cutamt: 0, pwamt: 0, env2: 0, fm: 0, hpf: 0, spring: 0.15, drift: 0.3, tune: 0,
         kbd: "1/2", sync: "off", envpol: "+", vca: "env", modwave: "sine", moddest: "both", mode: "poly", prio: "last", trig: "single" },
  },
  "sync lead": {
    d: "osc 2 hard synced to osc 1 with the envelope on its pitch: every note tears open and closes",
    osc: { osc1wave: "sawtooth", osc1range: 0, osc2wave: "sawtooth", osc2range: 0, osc2freq: 2, osc1: 0.25, osc2: 0.8, noise: 0 },
    cutoff: 0.72, emph: 0.15, amt: 0.1, decay: 0.55,
    p: { atk: 0.03, sus: 0.4, rel: 0.35, mod: 0, rate: 0.44, pitchamt: 0.05, cutamt: 0, pwamt: 0, env2: 0.45, fm: 0, hpf: 0, spring: 0.15, drift: 0.3, tune: 0,
         kbd: "1/2", sync: "on", envpol: "+", vca: "env", modwave: "sine", moddest: "both", mode: "mono", prio: "last", trig: "single" },
  },
  "vibrato lead": {
    d: "two saws with the wheel a touch up onto their pitch: a gentle vibrato, the singing lead",
    osc: { osc1wave: "sawtooth", osc1range: 0, osc2wave: "sawtooth", osc2range: 0, osc2freq: 0.08, osc1: 0.7, osc2: 0.55, noise: 0 },
    cutoff: 0.6, emph: 0.22, amt: 0.18, decay: 0.5,
    p: { atk: 0.1, sus: 0.75, rel: 0.4, mod: 0.5, rate: 0.44, pitchamt: 0.06, cutamt: 0, pwamt: 0, env2: 0, fm: 0, hpf: 0, spring: 0.2, drift: 0.3, tune: 0,
         kbd: "1/2", sync: "off", envpol: "+", vca: "env", modwave: "sine", moddest: "both", mode: "mono", prio: "last", trig: "single" },
  },
  "pulse strings": {
    d: "two squares, their widths swept slowly against the note, a slow attack and the spring behind: the string machine",
    osc: { osc1wave: "square", osc1range: 0, osc2wave: "square", osc2range: 1, osc2freq: 0.06, osc1: 0.6, osc2: 0.4, noise: 0 },
    cutoff: 0.55, emph: 0.1, amt: 0.15, decay: 0.6,
    p: { atk: 0.5, sus: 0.85, rel: 0.58, mod: 0.7, rate: 0.2, pitchamt: 0, cutamt: 0, pwamt: 0.6, env2: 0, fm: 0, hpf: 0.35, spring: 0.3, drift: 0.3, tune: 0,
         kbd: "1/2", sync: "off", envpol: "+", vca: "env", modwave: "sine", moddest: "both", mode: "poly", prio: "last", trig: "single" },
  },
  "spring pluck": {
    d: "a triangle and a narrow pulse, no sustain, a wet spring: surf with no guitar in it",
    osc: { osc1wave: "triangle", osc1range: 0, osc2wave: "pulse", osc2range: 1, osc2freq: 0.03, osc1: 0.7, osc2: 0.35, noise: 0 },
    cutoff: 0.38, emph: 0.3, amt: 0.5, decay: 0.45,
    p: { atk: 0, sus: 0, rel: 0.45, mod: 0, rate: 0.44, pitchamt: 0.05, cutamt: 0, pwamt: 0, env2: 0, fm: 0, hpf: 0.25, spring: 0.5, drift: 0.3, tune: 0,
         kbd: "1/2", sync: "off", envpol: "+", vca: "env", modwave: "sine", moddest: "both", mode: "poly", prio: "last", trig: "single" },
  },
  "percussive": {
    d: "squares an octave apart, the envelope all the way with no sustain: a struck thing",
    osc: { osc1wave: "square", osc1range: 0, osc2wave: "square", osc2range: 1, osc2freq: 0.03, osc1: 0.6, osc2: 0.4, noise: 0 },
    cutoff: 0.3, emph: 0.5, amt: 0.75, decay: 0.5,
    p: { atk: 0, sus: 0, rel: 0.3, mod: 0, rate: 0.44, pitchamt: 0.05, cutamt: 0, pwamt: 0, env2: 0, fm: 0, hpf: 0, spring: 0, drift: 0.3, tune: 0,
         kbd: "1/2", sync: "off", envpol: "+", vca: "env", modwave: "sine", moddest: "both", mode: "poly", prio: "last", trig: "single" },
  },
  "pedal bass": {
    d: "a square at 32' and a saw at 16' on an open gate, the envelope left to the filter: the pedal synth's thump",
    osc: { osc1wave: "square", osc1range: -2, osc2wave: "sawtooth", osc2range: -1, osc2freq: 0.05, osc1: 0.7, osc2: 0.6, noise: 0 },
    cutoff: 0.3, emph: 0.3, amt: 0.6, decay: 0.55,
    p: { atk: 0, sus: 0, rel: 0.1, mod: 0, rate: 0.44, pitchamt: 0.05, cutamt: 0, pwamt: 0, env2: 0, fm: 0, hpf: 0, spring: 0, drift: 0.3, tune: 0,
         kbd: "off", sync: "off", envpol: "+", vca: "gate", modwave: "sine", moddest: "both", mode: "mono", prio: "last", trig: "single" },
  },
  "whistle": {
    d: "every oscillator off and the emphasis past the edge: the filter whistles on its own, tracking the keyboard",
    osc: { osc1wave: "sawtooth", osc1range: 0, osc2wave: "sawtooth", osc2range: 0, osc2freq: 0, osc1: 0, osc2: 0, noise: 0.03 },
    cutoff: 0.5, emph: 0.95, amt: 0.2, decay: 0.35,
    p: { atk: 0.1, sus: 0.3, rel: 0.45, mod: 0, rate: 0.44, pitchamt: 0.05, cutamt: 0, pwamt: 0, env2: 0, fm: 0, hpf: 0, spring: 0.3, drift: 0.3, tune: 0,
         kbd: "full", sync: "off", envpol: "+", vca: "gate", modwave: "sine", moddest: "both", mode: "mono", prio: "last", trig: "single" },
  },
  "fm bell": {
    d: "osc 1 into osc 2's linear fm, a fifth apart, struck and left to ring in the spring",
    osc: { osc1wave: "triangle", osc1range: 1, osc2wave: "triangle", osc2range: 1, osc2freq: 7, osc1: 0, osc2: 0.8, noise: 0 },
    cutoff: 0.7, emph: 0.1, amt: 0.15, decay: 0.62,
    p: { atk: 0, sus: 0, rel: 0.6, mod: 0, rate: 0.44, pitchamt: 0.05, cutamt: 0, pwamt: 0, env2: 0, fm: 0.5, hpf: 0, spring: 0.4, drift: 0.1, tune: 0,
         kbd: "1/2", sync: "off", envpol: "+", vca: "env", modwave: "sine", moddest: "both", mode: "poly", prio: "last", trig: "single" },
  },
  "burble": {
    d: "sample and hold on the cutoff, the emphasis up: the machine thinking out loud",
    osc: { osc1wave: "sawtooth", osc1range: -1, osc2wave: "square", osc2range: 0, osc2freq: 0.05, osc1: 0.7, osc2: 0.4, noise: 0 },
    cutoff: 0.4, emph: 0.6, amt: 0.1, decay: 0.5,
    p: { atk: 0.02, sus: 0.8, rel: 0.3, mod: 0.8, rate: 0.5, pitchamt: 0, cutamt: 0.45, pwamt: 0, env2: 0, fm: 0, hpf: 0, spring: 0.2, drift: 0.3, tune: 0,
         kbd: "1/2", sync: "off", envpol: "+", vca: "env", modwave: "s/h", moddest: "both", mode: "mono", prio: "last", trig: "single" },
  },
  "dub siren": {
    d: "a square on the pitch of one saw, all spring: hold one long note",
    osc: { osc1wave: "square", osc1range: 0, osc2wave: "sawtooth", osc2range: 0, osc2freq: 0, osc1: 0.55, osc2: 0, noise: 0 },
    cutoff: 0.62, emph: 0.3, amt: 0, decay: 0.4,
    p: { atk: 0.05, sus: 1, rel: 0.45, mod: 0.8, rate: 0.33, pitchamt: 0.45, cutamt: 0, pwamt: 0, env2: 0, fm: 0, hpf: 0, spring: 0.5, drift: 0.3, tune: 0,
         kbd: "1/2", sync: "off", envpol: "+", vca: "env", modwave: "square", moddest: "both", mode: "mono", prio: "last", trig: "single" },
  },
  "slow drone": {
    d: "the amplifier left open: two saws an octave apart that never stop, the filter breathing over them. A note only moves the pitch",
    osc: { osc1wave: "sawtooth", osc1range: -1, osc2wave: "sawtooth", osc2range: 0, osc2freq: 0.06, osc1: 0.65, osc2: 0.4, noise: 0.05 },
    cutoff: 0.42, emph: 0.4, amt: 0.15, decay: 0.7,
    p: { atk: 0.45, sus: 0.6, rel: 0.6, mod: 0.8, rate: 0.06, pitchamt: 0, cutamt: 0.28, pwamt: 0, env2: 0, fm: 0, hpf: 0, spring: 0.3, drift: 0.4, tune: 0,
         kbd: "1/2", sync: "off", envpol: "+", vca: "drone", modwave: "sine", moddest: "both", mode: "mono", prio: "last", trig: "single" },
  },
  "noise wind": {
    d: "noise through a resonant filter with the modulation slowly on the cutoff: weather",
    osc: { osc1wave: "triangle", osc1range: 0, osc2wave: "triangle", osc2range: 0, osc2freq: 0, osc1: 0.1, osc2: 0, noise: 1 },
    cutoff: 0.55, emph: 0.6, amt: 0.1, decay: 0.6,
    p: { atk: 0.42, sus: 0.9, rel: 0.7, mod: 0.7, rate: 0.1, pitchamt: 0, cutamt: 0.3, pwamt: 0, env2: 0, fm: 0, hpf: 0, spring: 0.35, drift: 0.3, tune: 0,
         kbd: "full", sync: "off", envpol: "+", vca: "env", modwave: "sine", moddest: "both", mode: "poly", prio: "last", trig: "single" },
  },
};

export const LADDER_TONE_NAMES = Object.keys(LADDER_TONES);

/** One line saying what a patch is reaching for. @param {string} name */
export function ladderToneDescription(name) { return LADDER_TONES[name]?.d ?? ""; }

/**
 * A patch as a complete set of track params: the oscillator bank, the mixer,
 * every panel control and the four track sliders.
 * @param {string} name
 * @returns {Record<string, number|string>|null}
 */
export function ladderTone(name) {
  const v = LADDER_TONES[name];
  if (!v) return null;
  const out = { ...LADDER_DEFAULTS, ...v.osc };
  for (const [k, val] of Object.entries(v.p)) out[`ldr${k}`] = val;
  out.harm = v.cutoff; out.timb = v.emph; out.morph = v.amt; out.decay = v.decay;
  return out;
}

// ---- oracle (oracle.js) ----------------------------------------------------
// The poly analog's panel. The four track sliders are VCO 2's detune, VCO 2's
// shape, the drive and the decay; the osc-mix row is the mixer (VCO 1, VCO 2,
// the sub, the noise); the panel is the rest of the front plate: VCO 1's
// shape, the two pulse widths, the slop, the chorus, and the attack, sustain
// and release of the envelope. Keys are `orc` + short key ->
// `oracle_<short>` / `oracle.<short>`. `orc`, not `o`: the osc-mix keys are
// unprefixed and `osc` would be read as one.

/** Numeric panel controls: [short key, min, max, default, label]. */
export const ORACLE_NUM_CTLS = [
  ["shape1", 0, 1, 0.5,  "vco1 shape"],
  ["pw1",    0, 1, 0,    "vco1 width"],
  ["pw2",    0, 1, 0,    "vco2 width"],
  ["slop",   0, 1, 0.2,  "slop"],
  ["chorus", 0, 1, 0.22, "chorus"],
  ["atk",    0, 1, 0.17, "attack"],
  ["sus",    0, 1, 0.7,  "sustain"],
  ["rel",    0, 1, 0.68, "release"],
];

/** Select controls: [short key, default, [values]]. None yet: every control
 *  on the plate is a knob. Kept so the panel walks like the others'. */
export const ORACLE_SEL_CTLS = [];

export const ORACLE_MOD_KEYS = ORACLE_NUM_CTLS.map(c => c[0]);
export const ORACLE_NUM_KEYS = ORACLE_MOD_KEYS.map(k => `orc${k}`);
export const ORACLE_SEL_KEYS = ORACLE_SEL_CTLS.map(c => `orc${c[0]}`);

export const ORACLE_MOD_RANGE = Object.fromEntries(ORACLE_NUM_CTLS.map(c => [c[0], [c[1], c[2]]]));

export const ORACLE_MOD_LABELS = Object.fromEntries(
  ORACLE_NUM_CTLS.map(([k, , , , label]) => [k, `oracle ${label}`]));

export const ORACLE_DEFAULTS = {
  ...Object.fromEntries(ORACLE_NUM_CTLS.map(c => [`orc${c[0]}`, c[3]])),
  ...Object.fromEntries(ORACLE_SEL_CTLS.map(c => [`orc${c[0]}`, c[1]])),
};

/** A 0..1 lane value in this control's own units. @param {string} k short key */
export function oracleFromUnit(k, u) {
  const [lo, hi] = ORACLE_MOD_RANGE[k] ?? [0, 1];
  return lo + Math.max(0, Math.min(1, u)) * (hi - lo);
}

// ---- the patches ------------------------------------------------------------
// Complete patches: the mixer, every panel control and the four track
// sliders, so nothing of the last one survives a load. Front-plate settings
// in the spirit of the machine's own bank, named for what they sound like.
const ORACLE_TONES = {
  "poly brass": {
    d: "two saws a few cents apart with a little sub, a quick attack and the drive just warming: the stab",
    mix: { osc1: 0.6, osc2: 0.55, osc3: 0.2, osc4: 0 }, detune: 0.58, shape: 0.55, drive: 0.45, decay: 0.3,
    p: { shape1: 0.5, pw1: 0, pw2: 0, slop: 0.3, chorus: 0.15, atk: 0.22, sus: 0.8, rel: 0.5 },
  },
  "strings": {
    d: "two saws wide apart under a slow attack, full sustain, a long release and the chorus up: the ensemble",
    mix: { osc1: 0.5, osc2: 0.5, osc3: 0, osc4: 0 }, detune: 0.65, shape: 0.5, drive: 0.2, decay: 0.5,
    p: { shape1: 0.5, pw1: 0, pw2: 0, slop: 0.4, chorus: 0.6, atk: 0.55, sus: 1, rel: 0.75 },
  },
  "warm pad": {
    d: "both shapes back toward the triangle, a sub underneath, slow in and slow out, half chorused",
    mix: { osc1: 0.55, osc2: 0.5, osc3: 0.3, osc4: 0.05 }, detune: 0.6, shape: 0.3, drive: 0.25, decay: 0.6,
    p: { shape1: 0.35, pw1: 0, pw2: 0, slop: 0.35, chorus: 0.5, atk: 0.6, sus: 1, rel: 0.85 },
  },
  "pulse keys": {
    d: "two pulses at different widths, a short decay to a low sustain: the hollow electric piano a poly makes",
    mix: { osc1: 0.5, osc2: 0.45, osc3: 0.15, osc4: 0 }, detune: 0.55, shape: 1, drive: 0.3, decay: 0.35,
    p: { shape1: 1, pw1: 0.4, pw2: 0.15, slop: 0.2, chorus: 0.3, atk: 0.1, sus: 0.4, rel: 0.45 },
  },
  "unison bass": {
    d: "two saws eleven cents apart over a loud sub, no chorus, the drive up: the bass",
    mix: { osc1: 0.6, osc2: 0.6, osc3: 0.5, osc4: 0 }, detune: 0.68, shape: 0.5, drive: 0.6, decay: 0.3,
    p: { shape1: 0.5, pw1: 0, pw2: 0, slop: 0.25, chorus: 0, atk: 0.05, sus: 0.6, rel: 0.4 },
  },
  "glass": {
    d: "a triangle and a near-triangle a hair apart, no sub, no drive, a soft attack: bells without the strike",
    mix: { osc1: 0.6, osc2: 0.4, osc3: 0, osc4: 0 }, detune: 0.53, shape: 0.1, drive: 0, decay: 0.45,
    p: { shape1: 0, pw1: 0, pw2: 0, slop: 0.15, chorus: 0.35, atk: 0.15, sus: 0.5, rel: 0.7 },
  },
  "dirty stab": {
    d: "a saw against a narrow pulse, sub and a little noise, the slop wide and the drive most of the way up",
    mix: { osc1: 0.6, osc2: 0.5, osc3: 0.3, osc4: 0.1 }, detune: 0.62, shape: 0.9, drive: 0.85, decay: 0.25,
    p: { shape1: 0.6, pw1: 0, pw2: 0.3, slop: 0.4, chorus: 0.1, atk: 0.05, sus: 0.3, rel: 0.35 },
  },
};

export const ORACLE_TONE_NAMES = Object.keys(ORACLE_TONES);

/** One line saying what a patch is reaching for. @param {string} name */
export function oracleToneDescription(name) { return ORACLE_TONES[name]?.d ?? ""; }

/**
 * A patch as a complete set of track params: the mixer, every panel control
 * and the four track sliders.
 * @param {string} name
 * @returns {Record<string, number|string>|null}
 */
export function oracleTone(name) {
  const v = ORACLE_TONES[name];
  if (!v) return null;
  const out = { ...ORACLE_DEFAULTS, ...v.mix };
  for (const [k, val] of Object.entries(v.p)) out[`orc${k}`] = val;
  out.harm = v.detune; out.timb = v.shape; out.morph = v.drive; out.decay = v.decay;
  return out;
}

// ---- hellsine (hellsine.js) -------------------------------------------------
// A sine torn through a pedal chain: the industrial-metal synth sound, where a
// plain sine wave is the source and everything that makes it huge is what it
// is run through. The four track sliders are the drive, the tone, the fold
// and the decay; the osc-mix row is the mixer (the sine, a sine an octave
// under, a sine an octave over, noise); the panel is the rest of the chain:
// the dive (a pitch drop into every note), the crush, the chaos (feedback
// around the drive), the bias, the gate, the width, the envelope, the voice
// mode and which drive stage. Keys are `hsn` + short key ->
// `hellsine_<short>` / `hellsine.<short>`.

/** Numeric panel controls: [short key, min, max, default, label]. */
export const HELLSINE_NUM_CTLS = [
  ["dive",  0, 1, 0,    "dive"],
  ["divet", 0, 1, 0.3,  "dive time"],
  ["crush", 0, 1, 0,    "crush"],
  ["chaos", 0, 1, 0,    "chaos"],
  ["bias",  0, 1, 0.2,  "bias"],
  ["gate",  0, 1, 0,    "gate"],
  ["width", 0, 1, 0.3,  "width"],
  ["atk",   0, 1, 0.05, "attack"],
  ["sus",   0, 1, 0.8,  "sustain"],
  ["rel",   0, 1, 0.3,  "release"],
];

/** Select controls: [short key, default, [values]]. */
export const HELLSINE_SEL_CTLS = [
  ["mode",  "poly", ["poly", "mono"]],
  ["stage", "fuzz", ["fuzz", "clip", "rectify"]],
];

/** What each drive stage does, for the status line and the builder. */
export const HELLSINE_STAGE_TIPS = {
  fuzz: "two fuzz stages stacked, asymmetric: thick, compressed, the bias starving it into sputter",
  clip: "a hard clipper: a square almost at once, brittle and loud",
  rectify: "an octave fuzz: the wave folded about zero, so the note doubles an octave up and snarls",
};

export const HELLSINE_MOD_KEYS = HELLSINE_NUM_CTLS.map(c => c[0]);
export const HELLSINE_NUM_KEYS = HELLSINE_MOD_KEYS.map(k => `hsn${k}`);
export const HELLSINE_SEL_KEYS = HELLSINE_SEL_CTLS.map(c => `hsn${c[0]}`);

export const HELLSINE_MOD_RANGE = Object.fromEntries(HELLSINE_NUM_CTLS.map(c => [c[0], [c[1], c[2]]]));

export const HELLSINE_MOD_LABELS = Object.fromEntries(
  HELLSINE_NUM_CTLS.map(([k, , , , label]) => [k, `hellsine ${label}`]));

export const HELLSINE_DEFAULTS = {
  ...Object.fromEntries(HELLSINE_NUM_CTLS.map(c => [`hsn${c[0]}`, c[3]])),
  ...Object.fromEntries(HELLSINE_SEL_CTLS.map(c => [`hsn${c[0]}`, c[1]])),
};

/** A 0..1 lane value in this control's own units. @param {string} k short key */
export function hellsineFromUnit(k, u) {
  const [lo, hi] = HELLSINE_MOD_RANGE[k] ?? [0, 1];
  return lo + Math.max(0, Math.min(1, u)) * (hi - lo);
}

// ---- the patches ------------------------------------------------------------
// Complete patches: the mixer, every panel control and the four track
// sliders, so nothing of the last one survives a load.
const HELLSINE_TONES = {
  "sine bass": {
    d: "a sine and its sub, mono and gliding, warmed by the fuzz and gated tight: the low end that is still a sine",
    mix: { osc1: 0.7, osc2: 0.5, osc3: 0, osc4: 0 }, drive: 0.45, tone: 0.45, fold: 0.1, decay: 0.4,
    p: { dive: 0.1, divet: 0.2, crush: 0, chaos: 0, bias: 0.2, gate: 0.25, width: 0.15, atk: 0.02, sus: 0.9, rel: 0.2 },
    s: { mode: "mono", stage: "fuzz" },
  },
  "power chug": {
    d: "folded and fuzzed to a wall, a short decay and the gate shut hard, so each step is a stab with silence after it",
    mix: { osc1: 0.6, osc2: 0.55, osc3: 0.2, osc4: 0 }, drive: 0.85, tone: 0.5, fold: 0.35, decay: 0.15,
    p: { dive: 0.05, divet: 0.1, crush: 0, chaos: 0.05, bias: 0.25, gate: 0.7, width: 0.35, atk: 0, sus: 0.5, rel: 0.05 },
    s: { mode: "mono", stage: "fuzz" },
  },
  "ripsaw": {
    d: "every pedal on: folded, fuzzed, a little crushed and feeding back, the octave over growling: the lead that tears",
    mix: { osc1: 0.6, osc2: 0.4, osc3: 0.4, osc4: 0.05 }, drive: 0.9, tone: 0.65, fold: 0.5, decay: 0.4,
    p: { dive: 0.15, divet: 0.15, crush: 0.15, chaos: 0.25, bias: 0.35, gate: 0.45, width: 0.5, atk: 0.01, sus: 0.85, rel: 0.2 },
    s: { mode: "mono", stage: "fuzz" },
  },
  "octave snarl": {
    d: "through the octave fuzz, so the note is doubled an octave up and spits: riffs that cut over a guitar",
    mix: { osc1: 0.7, osc2: 0.3, osc3: 0, osc4: 0 }, drive: 0.75, tone: 0.6, fold: 0.2, decay: 0.35,
    p: { dive: 0, divet: 0.3, crush: 0, chaos: 0.1, bias: 0.15, gate: 0.4, width: 0.3, atk: 0.01, sus: 0.8, rel: 0.15 },
    s: { mode: "mono", stage: "rectify" },
  },
  "dive bomb": {
    d: "each note dives two octaves into place, slowly, mono, the drive up: the drop that lands a section",
    mix: { osc1: 0.65, osc2: 0.5, osc3: 0.15, osc4: 0 }, drive: 0.8, tone: 0.55, fold: 0.25, decay: 0.6,
    p: { dive: 1, divet: 0.65, crush: 0, chaos: 0.15, bias: 0.2, gate: 0.2, width: 0.4, atk: 0, sus: 1, rel: 0.4 },
    s: { mode: "mono", stage: "fuzz" },
  },
  "glitch grind": {
    d: "a hard clipper into the crusher, the bias pushing it into sputter: digital rubble that still has a pitch",
    mix: { osc1: 0.6, osc2: 0.45, osc3: 0.25, osc4: 0.1 }, drive: 0.7, tone: 0.6, fold: 0.4, decay: 0.3,
    p: { dive: 0.05, divet: 0.1, crush: 0.6, chaos: 0.1, bias: 0.55, gate: 0.5, width: 0.3, atk: 0, sus: 0.7, rel: 0.1 },
    s: { mode: "poly", stage: "clip" },
  },
  "feedback howl": {
    d: "a held sine with the chaos turned up, the loop around the drive screaming on top of it: a drone that fights back",
    mix: { osc1: 0.6, osc2: 0.45, osc3: 0.2, osc4: 0.05 }, drive: 0.85, tone: 0.55, fold: 0.3, decay: 0.7,
    p: { dive: 0, divet: 0.3, crush: 0.05, chaos: 0.7, bias: 0.3, gate: 0, width: 0.6, atk: 0.3, sus: 1, rel: 0.6 },
    s: { mode: "poly", stage: "fuzz" },
  },
  "clean sub": {
    d: "the sine and its sub barely driven, tone low, no fold: a felt bottom under everything else",
    mix: { osc1: 0.7, osc2: 0.6, osc3: 0, osc4: 0 }, drive: 0.15, tone: 0.3, fold: 0, decay: 0.5,
    p: { dive: 0.05, divet: 0.15, crush: 0, chaos: 0, bias: 0.1, gate: 0, width: 0, atk: 0.02, sus: 0.9, rel: 0.25 },
    s: { mode: "mono", stage: "fuzz" },
  },
};

export const HELLSINE_TONE_NAMES = Object.keys(HELLSINE_TONES);

/** One line saying what a patch is reaching for. @param {string} name */
export function hellsineToneDescription(name) { return HELLSINE_TONES[name]?.d ?? ""; }

/**
 * A patch as a complete set of track params: the mixer, every panel control
 * and the four track sliders.
 * @param {string} name
 * @returns {Record<string, number|string>|null}
 */
export function hellsineTone(name) {
  const v = HELLSINE_TONES[name];
  if (!v) return null;
  const out = { ...HELLSINE_DEFAULTS, ...v.mix };
  for (const [k, val] of Object.entries(v.p)) out[`hsn${k}`] = val;
  for (const [k, val] of Object.entries(v.s)) out[`hsn${k}`] = val;
  out.harm = v.drive; out.timb = v.tone; out.morph = v.fold; out.decay = v.decay;
  return out;
}

// ---- gloss (gloss.js) -------------------------------------------------------
// The hyperpop synth. The four track sliders are the swarm, the brightness,
// the squash and the decay; the osc-mix row is the mixer (the saws, the
// plastic, the sub, the fizz); the panel is the rest: what the plastic is
// made of, the bend, the stutter and its climb, the vowel, the filter, the
// finish and the envelope. Keys are `gls` + short key -> `gloss_<short>` /
// `gloss.<short>`.

/** Numeric panel controls: [short key, min, max, default, label]. */
export const GLOSS_NUM_CTLS = [
  ["ratio", 0, 1, 0.3, "plastic ratio"],
  ["index", 0, 1, 0.4, "plastic bend"],
  ["snap", 0, 1, 0.6, "snap"],
  ["bend", -1, 1, 0, "pitch bend"],
  ["bendt", 0, 1, 0.4, "bend time"],
  ["climb", -1, 1, 0, "climb"],
  ["talk", 0, 1, 0, "talk"],
  ["vowel", 0, 1, 0, "vowel"],
  ["reso", 0, 1, 0.2, "resonance"],
  ["fenv", 0, 1, 0.3, "filter envelope"],
  ["crush", 0, 1, 0, "crush"],
  ["spark", 0, 1, 0.3, "sparkle"],
  ["width", 0, 1, 0.6, "stereo width"],
  ["atk", 0, 1, 0, "attack"],
  ["sus", 0, 1, 0.7, "sustain"],
  ["rel", 0, 1, 0.25, "release"],
];

/** Select controls: [short key, default, [values]]. */
export const GLOSS_SEL_CTLS = [
  ["mode", "poly", ["poly", "mono"]],
  ["stack", "unison", ["unison", "octave", "fifth"]],
  ["stut", "off", ["off", "1/8", "1/16", "1/24", "1/32", "1/48", "1/64"]],
];

/** What each stutter does, for the status line. */
export const GLOSS_STUT_TIPS = {
  off: "each note plays once",
  "1/8": "a held note repeats every two steps", "1/16": "a held note repeats every step",
  "1/24": "three repeats in two steps, a triplet", "1/32": "two repeats a step",
  "1/48": "three repeats a step", "1/64": "four repeats a step, a buzz",
};

export const GLOSS_MOD_KEYS = GLOSS_NUM_CTLS.map(c => c[0]);
export const GLOSS_NUM_KEYS = GLOSS_MOD_KEYS.map(k => `gls${k}`);
export const GLOSS_SEL_KEYS = GLOSS_SEL_CTLS.map(c => `gls${c[0]}`);

export const GLOSS_MOD_RANGE = Object.fromEntries(GLOSS_NUM_CTLS.map(c => [c[0], [c[1], c[2]]]));

export const GLOSS_MOD_LABELS = Object.fromEntries(
  GLOSS_NUM_CTLS.map(([k, , , , label]) => [k, `gloss ${label}`]));

export const GLOSS_DEFAULTS = {
  ...Object.fromEntries(GLOSS_NUM_CTLS.map(c => [`gls${c[0]}`, c[3]])),
  ...Object.fromEntries(GLOSS_SEL_CTLS.map(c => [`gls${c[0]}`, c[1]])),
};

/** A 0..1 lane value in this control's own units. @param {string} k short key */
export function glossFromUnit(k, u) {
  const [lo, hi] = GLOSS_MOD_RANGE[k] ?? [0, 1];
  return lo + Math.max(0, Math.min(1, u)) * (hi - lo);
}

// ---- the patches ------------------------------------------------------------
// Complete patches: the mixer, every panel control and the four track
// sliders, so nothing of the last one survives a load.
const GLOSS_TONES = {
  "sugar rush": {
    d: "a wide swarm with its octave stacked on, squashed flat and glittering: the chorus chords",
    mix: { osc1: 0.8, osc2: 0.1, osc3: 0.25, osc4: 0.1 }, swarm: 0.6, bright: 0.75, squash: 0.75, decay: 0.6,
    p: { ratio: 0.3, index: 0.2, snap: 0.6, bend: 0, bendt: 0.4, climb: 0, talk: 0, vowel: 0, reso: 0.2, fenv: 0.15, crush: 0, spark: 0.6, width: 1, atk: 0, sus: 0.85, rel: 0.3 },
    s: { mode: "poly", stack: "octave", stut: "off" },
  },
  "glitter lead": {
    d: "a pinched, bright swarm that slides between notes, with a hint of a vowel in it: the topline when nobody is singing",
    mix: { osc1: 0.75, osc2: 0.3, osc3: 0, osc4: 0 }, swarm: 0.35, bright: 0.7, squash: 0.7, decay: 0.6,
    p: { ratio: 0.1, index: 0.35, snap: 0.4, bend: -0.12, bendt: 0.35, climb: 0, talk: 0.25, vowel: 0.45, reso: 0.2, fenv: 0.3, crush: 0, spark: 0.55, width: 0.5, atk: 0, sus: 0.9, rel: 0.15 },
    s: { mode: "mono", stack: "unison", stut: "off" },
  },
  "latex pop": {
    d: "a sine that squeals up into its note and lets go: a bubble bursting, in tune. short steps",
    mix: { osc1: 0, osc2: 1, osc3: 0.1, osc4: 0 }, swarm: 0.2, bright: 0.6, squash: 0.6, decay: 0.25,
    p: { ratio: 0.1, index: 0.55, snap: 0.85, bend: -0.7, bendt: 0.45, climb: 0, talk: 0, vowel: 0, reso: 0.2, fenv: 0.3, crush: 0, spark: 0.2, width: 0, atk: 0, sus: 0, rel: 0.25 },
    s: { mode: "poly", stack: "unison", stut: "off" },
  },
  "plastic bass": {
    d: "rubber over a sub, clipped hard, sliding: a bass that sounds inflatable",
    mix: { osc1: 0.25, osc2: 0.75, osc3: 0.8, osc4: 0 }, swarm: 0.2, bright: 0.4, squash: 0.85, decay: 0.45,
    p: { ratio: 0.1, index: 0.6, snap: 0.55, bend: 0.08, bendt: 0.2, climb: 0, talk: 0, vowel: 0, reso: 0.35, fenv: 0.4, crush: 0, spark: 0.2, width: 0.2, atk: 0, sus: 0.7, rel: 0.1 },
    s: { mode: "mono", stack: "unison", stut: "off" },
  },
  "blown 808": {
    d: "a sub falling into its note and driven until it breaks up: the low end of a song that is too loud on purpose",
    mix: { osc1: 0, osc2: 0.35, osc3: 1, osc4: 0 }, swarm: 0, bright: 0.35, squash: 1, decay: 0.75,
    p: { ratio: 0, index: 0.45, snap: 0.7, bend: 0.45, bendt: 0.3, climb: 0, talk: 0, vowel: 0, reso: 0.2, fenv: 0.3, crush: 0, spark: 0.1, width: 0, atk: 0, sus: 0.6, rel: 0.3 },
    s: { mode: "mono", stack: "unison", stut: "off" },
  },
  "tin heart": {
    d: "two sines at an odd ratio, struck and gone, bright enough to cut: metal plucks for a fast line",
    mix: { osc1: 0.1, osc2: 0.85, osc3: 0, osc4: 0.1 }, swarm: 0.4, bright: 0.7, squash: 0.65, decay: 0.35,
    p: { ratio: 0.4, index: 0.6, snap: 0.7, bend: 0, bendt: 0.4, climb: 0, talk: 0, vowel: 0, reso: 0.2, fenv: 0.3, crush: 0, spark: 0.5, width: 0.6, atk: 0, sus: 0, rel: 0.35 },
    s: { mode: "poly", stack: "unison", stut: "off" },
  },
  "sticker bells": {
    d: "a high clean ratio over a thin swarm, sparkling: toy bells with the plastic still on",
    mix: { osc1: 0.2, osc2: 0.8, osc3: 0, osc4: 0 }, swarm: 0.3, bright: 0.65, squash: 0.5, decay: 0.6,
    p: { ratio: 0.8, index: 0.35, snap: 0.5, bend: 0, bendt: 0.4, climb: 0, talk: 0, vowel: 0, reso: 0.2, fenv: 0.3, crush: 0, spark: 0.7, width: 0.8, atk: 0, sus: 0.1, rel: 0.55 },
    s: { mode: "poly", stack: "unison", stut: "off" },
  },
  "chop shop": {
    d: "a vowel cut into thirty-seconds: hold a chord and it chatters. put a slow lane on the vowel",
    mix: { osc1: 0.75, osc2: 0.25, osc3: 0, osc4: 0.15 }, swarm: 0.4, bright: 0.75, squash: 0.75, decay: 0.45,
    p: { ratio: 0.1, index: 0.3, snap: 0.6, bend: -0.1, bendt: 0.1, climb: 0, talk: 0.8, vowel: 0.15, reso: 0.2, fenv: 0.3, crush: 0, spark: 0.5, width: 0.7, atk: 0, sus: 0.8, rel: 0.1 },
    s: { mode: "poly", stack: "unison", stut: "1/32" },
  },
  "zip line": {
    d: "each repeat a semitone higher, faster than you can count: a held bar climbs into the drop",
    mix: { osc1: 0.65, osc2: 0.5, osc3: 0, osc4: 0.1 }, swarm: 0.35, bright: 0.75, squash: 0.8, decay: 0.4,
    p: { ratio: 0.3, index: 0.4, snap: 0.6, bend: -0.15, bendt: 0.1, climb: 0.25, talk: 0, vowel: 0, reso: 0.2, fenv: 0.3, crush: 0, spark: 0.5, width: 0.7, atk: 0, sus: 0.8, rel: 0.15 },
    s: { mode: "poly", stack: "unison", stut: "1/32" },
  },
  "squeak toy": {
    d: "starts two octaves up and drops onto the note through a closed mouth: a yelp for a fill",
    mix: { osc1: 0.3, osc2: 0.8, osc3: 0, osc4: 0 }, swarm: 0.2, bright: 0.7, squash: 0.65, decay: 0.35,
    p: { ratio: 0.1, index: 0.35, snap: 0.4, bend: 0.8, bendt: 0.6, climb: 0, talk: 0.55, vowel: 0.55, reso: 0.2, fenv: 0.3, crush: 0, spark: 0.3, width: 0.3, atk: 0, sus: 0.4, rel: 0.2 },
    s: { mode: "mono", stack: "unison", stut: "off" },
  },
  "cloud nine": {
    d: "the swarm behind a soft filter with a slow start, breathing out an oo: the quiet verse before it all goes wrong",
    mix: { osc1: 0.7, osc2: 0.25, osc3: 0.2, osc4: 0.25 }, swarm: 0.55, bright: 0.4, squash: 0.45, decay: 0.7,
    p: { ratio: 0.3, index: 0.15, snap: 0.2, bend: 0, bendt: 0.4, climb: 0, talk: 0.35, vowel: 0.95, reso: 0.2, fenv: 0.2, crush: 0, spark: 0.4, width: 1, atk: 0.6, sus: 0.85, rel: 0.65 },
    s: { mode: "poly", stack: "unison", stut: "off" },
  },
  "meltdown": {
    d: "everything up: a fifth stacked on the swarm, metal under it, crushed and flattened. one bar of it is plenty",
    mix: { osc1: 0.8, osc2: 0.7, osc3: 0.5, osc4: 0.4 }, swarm: 0.85, bright: 0.85, squash: 1, decay: 0.6,
    p: { ratio: 0.4, index: 0.75, snap: 0.2, bend: 0.3, bendt: 0.4, climb: 0, talk: 0, vowel: 0, reso: 0.4, fenv: 0.3, crush: 0.45, spark: 0.7, width: 0.8, atk: 0, sus: 0.9, rel: 0.2 },
    s: { mode: "poly", stack: "fifth", stut: "off" },
  },
};

export const GLOSS_TONE_NAMES = Object.keys(GLOSS_TONES);

/** One line saying what a patch is reaching for. @param {string} name */
export function glossToneDescription(name) { return GLOSS_TONES[name]?.d ?? ""; }

/**
 * A patch as a complete set of track params: the mixer, every panel control
 * and the four track sliders.
 * @param {string} name
 * @returns {Record<string, number|string>|null}
 */
export function glossTone(name) {
  const v = GLOSS_TONES[name];
  if (!v) return null;
  const out = { ...GLOSS_DEFAULTS, ...v.mix };
  for (const [k, val] of Object.entries(v.p)) out[`gls${k}`] = val;
  for (const [k, val] of Object.entries(v.s)) out[`gls${k}`] = val;
  out.harm = v.swarm; out.timb = v.bright; out.morph = v.squash; out.decay = v.decay;
  return out;
}

// ---- creature (creature.js) -------------------------------------------------------
// The flock. The four track sliders are the count, the flock (how near the
// note they sit), the chatter (how often each one calls) and the length of a
// call; the osc-mix row is what they are (pings, chirps, wings, drops); the
// panel is the rest: how they fly, when they call, how they sound and how
// they leave. Keys are `cre` + short key -> `creature_<short>` / `creature.<short>`.

/** Numeric panel controls: [short key, min, max, default, label]. */
export const CREATURE_NUM_CTLS = [
  ["wander", 0, 1, 0.3, "wander"],
  ["gather", 0, 1, 0.2, "gather time"],
  ["panic", 0, 1, 0, "panic"],
  ["arrive", 0, 1, 0.2, "arrival spread"],
  ["sync", 0, 1, 0, "sync"],
  ["chirp", -1, 1, 0.35, "chirp slide"],
  ["soft", 0, 1, 0.1, "call softness"],
  ["depth", 0, 1, 0.5, "depth"],
  ["tone", 0, 1, 0.8, "tone"],
  ["width", 0, 1, 0.8, "stereo width"],
  ["rel", 0, 1, 0.35, "release"],
];

/** Select controls: [short key, default, [values]]. */
export const CREATURE_SEL_CTLS = [
  ["mode", "poly", ["poly", "mono"]],
  ["perch", "unison", ["unison", "octaves", "fifths", "harmonics"]],
  ["time", "free", ["free", "1/4", "1/8", "1/16", "1/24", "1/32"]],
  ["exit", "fade", ["fade", "scatter"]],
];

/** What each time does, for the status line. */
export const CREATURE_TIME_TIPS = {
  free: "each creature calls at the chatter slider's pace",
  "1/4": "a call a beat", "1/8": "a call every two steps", "1/16": "a call a step",
  "1/24": "three calls in two steps, a triplet", "1/32": "two calls a step",
};

export const CREATURE_MOD_KEYS = CREATURE_NUM_CTLS.map(c => c[0]);
export const CREATURE_NUM_KEYS = CREATURE_MOD_KEYS.map(k => `cre${k}`);
export const CREATURE_SEL_KEYS = CREATURE_SEL_CTLS.map(c => `cre${c[0]}`);

export const CREATURE_MOD_RANGE = Object.fromEntries(CREATURE_NUM_CTLS.map(c => [c[0], [c[1], c[2]]]));

export const CREATURE_MOD_LABELS = Object.fromEntries(
  CREATURE_NUM_CTLS.map(([k, , , , label]) => [k, `creature ${label}`]));

export const CREATURE_DEFAULTS = {
  ...Object.fromEntries(CREATURE_NUM_CTLS.map(c => [`cre${c[0]}`, c[3]])),
  ...Object.fromEntries(CREATURE_SEL_CTLS.map(c => [`cre${c[0]}`, c[1]])),
};

/** A 0..1 lane value in this control's own units. @param {string} k short key */
export function creatureFromUnit(k, u) {
  const [lo, hi] = CREATURE_MOD_RANGE[k] ?? [0, 1];
  return lo + Math.max(0, Math.min(1, u)) * (hi - lo);
}

// ---- the patches ------------------------------------------------------------
// Complete patches: the mixer, every panel control and the four track
// sliders, so nothing of the last one survives a load.
const CREATURE_TONES = {
  "into focus": {
    d: "a cloud two octaves wide that pulls itself together into the chord: hold it for a bar",
    mix: { osc1: 0.8, osc2: 0.3, osc3: 0, osc4: 0.1 }, count: 0.9, flock: 0.9, chatter: 0.55, decay: 0.6,
    p: { wander: 0.25, gather: 0.85, arrive: 0.5, sync: 0, panic: 0, chirp: 0.35, soft: 0.25, depth: 0.5, tone: 0.8, width: 0.8, rel: 0.6 },
    s: { mode: "poly", perch: "octaves", time: "free", exit: "fade" },
  },
  "first rain": {
    d: "drops on leaves, near and far, with the note somewhere in the middle of them",
    mix: { osc1: 0.45, osc2: 0, osc3: 0, osc4: 0.9 }, count: 0.75, flock: 0.4, chatter: 0.35, decay: 0.35,
    p: { wander: 0.3, gather: 0, arrive: 0.6, sync: 0, panic: 0, chirp: 0.35, soft: 0, depth: 0.8, tone: 0.8, width: 1, rel: 0.6 },
    s: { mode: "poly", perch: "unison", time: "free", exit: "fade" },
  },
  "fireflies": {
    d: "dozens of small bells that find each other and pulse in eighths",
    mix: { osc1: 1, osc2: 0, osc3: 0, osc4: 0 }, count: 0.6, flock: 0.95, chatter: 0.5, decay: 0.5,
    p: { wander: 0.15, gather: 0.3, arrive: 0.35, sync: 0.85, panic: 0, chirp: 0.35, soft: 0.1, depth: 0.6, tone: 0.8, width: 0.8, rel: 0.5 },
    s: { mode: "poly", perch: "octaves", time: "1/8", exit: "fade" },
  },
  "night meadow": {
    d: "crickets: fast little chirps from every side, each at its own pitch",
    mix: { osc1: 0, osc2: 1, osc3: 0, osc4: 0.25 }, count: 0.6, flock: 0.5, chatter: 0.72, decay: 0.27,
    p: { wander: 0.2, gather: 0.2, arrive: 0.5, sync: 0, panic: 0, chirp: -0.12, soft: 0.1, depth: 0.75, tone: 0.9, width: 1, rel: 0.5 },
    s: { mode: "poly", perch: "unison", time: "free", exit: "fade" },
  },
  "hive": {
    d: "wings, all nearly on the note and never still: a buzzing drone you can play",
    mix: { osc1: 0, osc2: 0, osc3: 1, osc4: 0.1 }, count: 0.7, flock: 0.62, chatter: 0.55, decay: 0.75,
    p: { wander: 0.55, gather: 0.45, arrive: 0.4, sync: 0, panic: 0, chirp: 0.35, soft: 0.6, depth: 0.4, tone: 0.55, width: 0.8, rel: 0.5 },
    s: { mode: "poly", perch: "unison", time: "free", exit: "fade" },
  },
  "starlings": {
    d: "one flock for the whole line: each note sends it across the sky, the quick ones first",
    mix: { osc1: 0.4, osc2: 0.8, osc3: 0, osc4: 0 }, count: 0.75, flock: 0.75, chatter: 0.7, decay: 0.4,
    p: { wander: 0.35, gather: 0.62, arrive: 0.2, sync: 0, panic: 0, chirp: 0.1, soft: 0.2, depth: 0.5, tone: 0.8, width: 0.8, rel: 0.55 },
    s: { mode: "mono", perch: "unison", time: "free", exit: "fade" },
  },
  "glass dust": {
    d: "a handful of splinters that land on the step and ring: a pluck with a sparkle after it",
    mix: { osc1: 1, osc2: 0.15, osc3: 0, osc4: 0.1 }, count: 0.45, flock: 0.9, chatter: 0.25, decay: 0.58,
    p: { wander: 0.1, gather: 0.1, arrive: 0.15, sync: 0, panic: 0, chirp: 0.35, soft: 0, depth: 0.7, tone: 0.95, width: 1, rel: 0.6 },
    s: { mode: "poly", perch: "harmonics", time: "free", exit: "fade" },
  },
  "murmur": {
    d: "long soft calls laid over each other until they are a chord breathing",
    mix: { osc1: 0.9, osc2: 0, osc3: 0.25, osc4: 0 }, count: 0.65, flock: 0.82, chatter: 0.3, decay: 0.92,
    p: { wander: 0.35, gather: 0.5, arrive: 0.6, sync: 0, panic: 0, chirp: 0.35, soft: 0.8, depth: 0.4, tone: 0.6, width: 1, rel: 0.75 },
    s: { mode: "poly", perch: "fifths", time: "free", exit: "fade" },
  },
  "tree frogs": {
    d: "short rising croaks in time with the song, a few late every time",
    mix: { osc1: 0.1, osc2: 0.9, osc3: 0.35, osc4: 0 }, count: 0.3, flock: 0.75, chatter: 0.5, decay: 0.4,
    p: { wander: 0.2, gather: 0.2, arrive: 0.05, sync: 0.7, panic: 0, chirp: -0.45, soft: 0.1, depth: 0.5, tone: 0.65, width: 0.8, rel: 0.3 },
    s: { mode: "poly", perch: "fifths", time: "1/16", exit: "fade" },
  },
  "hail": {
    d: "hard and close together, straight onto the step: a roll that has a pitch",
    mix: { osc1: 0.3, osc2: 0, osc3: 0, osc4: 1 }, count: 0.85, flock: 0.7, chatter: 0.85, decay: 0.18,
    p: { wander: 0.1, gather: 0, arrive: 0, sync: 0, panic: 0, chirp: 0.35, soft: 0, depth: 0.6, tone: 0.9, width: 0.8, rel: 0.2 },
    s: { mode: "poly", perch: "unison", time: "free", exit: "fade" },
  },
  "low hum": {
    d: "a few big wings under everything: a bass with legs",
    mix: { osc1: 0.5, osc2: 0, osc3: 0.8, osc4: 0 }, count: 0.22, flock: 0.93, chatter: 0.6, decay: 0.72,
    p: { wander: 0.2, gather: 0.15, arrive: 0, sync: 0, panic: 0, chirp: 0.35, soft: 0.15, depth: 0.2, tone: 0.45, width: 0.3, rel: 0.2 },
    s: { mode: "mono", perch: "unison", time: "free", exit: "fade" },
  },
  "startled": {
    d: "settled one moment and everywhere the next: hold it and wait",
    mix: { osc1: 0.5, osc2: 0.8, osc3: 0.1, osc4: 0.1 }, count: 0.7, flock: 0.85, chatter: 0.65, decay: 0.4,
    p: { wander: 0.3, gather: 0.55, arrive: 0.2, sync: 0, panic: 0.45, chirp: 0.5, soft: 0.1, depth: 0.5, tone: 0.8, width: 1, rel: 0.5 },
    s: { mode: "poly", perch: "octaves", time: "free", exit: "scatter" },
  },
};

export const CREATURE_TONE_NAMES = Object.keys(CREATURE_TONES);

/** One line saying what a patch is reaching for. @param {string} name */
export function creatureToneDescription(name) { return CREATURE_TONES[name]?.d ?? ""; }

/**
 * A patch as a complete set of track params: the mixer, every panel control
 * and the four track sliders.
 * @param {string} name
 * @returns {Record<string, number|string>|null}
 */
export function creatureTone(name) {
  const v = CREATURE_TONES[name];
  if (!v) return null;
  const out = { ...CREATURE_DEFAULTS, ...v.mix };
  for (const [k, val] of Object.entries(v.p)) out[`cre${k}`] = val;
  for (const [k, val] of Object.entries(v.s)) out[`cre${k}`] = val;
  out.harm = v.count; out.timb = v.flock; out.morph = v.chatter; out.decay = v.decay;
  return out;
}

// ---- cartridge (cartridge.js) -----------------------------------------------
// The chiptune voice: a console's sound chip. The four track sliders are pulse
// 1's width, the tone, the vibrato and the decay; the osc-mix row is the
// mixer (pulse 1, pulse 2, the wave, the noise); the panel is the rest: what
// each channel is, the arp, the sweep, the vibrato's timing, the echo and the
// envelope. Keys are `crt` + short key -> `cartridge_<short>` /
// `cartridge.<short>`.

/** Numeric panel controls: [short key, min, max, default, label]. */
export const CARTRIDGE_NUM_CTLS = [
  ["duty2", 0, 1, 1,    "pulse 2 width"],
  ["det",   0, 1, 0.12, "detune"],
  ["pwm",   0, 1, 0,    "width walk"],
  ["nlen",  0, 1, 0.15, "noise length"],
  ["arpr",  0, 1, 0.8,  "arp speed"],
  ["sweep", -1, 1, 0,   "sweep"],
  ["swt",   0, 1, 0.4,  "sweep time"],
  ["vibr",  0, 1, 0.4,  "vibrato rate"],
  ["vibw",  0, 1, 0.3,  "vibrato wait"],
  ["echo",  0, 1, 0,    "echo"],
  ["echot", 0, 1, 0.4,  "echo time"],
  ["width", 0, 1, 0.3,  "stereo width"],
  ["atk",   0, 1, 0,    "attack"],
  ["sus",   0, 1, 0.7,  "sustain"],
  ["rel",   0, 1, 0.2,  "release"],
];

/** Select controls: [short key, default, [values]]. */
export const CARTRIDGE_SEL_CTLS = [
  ["mode",  "poly",     ["poly", "mono"]],
  ["arp",   "off",      ["off", "chord", "octave", "fifth", "major", "minor", "sus4", "dim", "maj7", "min7"]],
  ["int2",  "unison",   ["sub", "unison", "fifth", "octave"]],
  ["wave",  "triangle", ["triangle", "saw", "sine", "organ", "bell", "growl"]],
  ["oct3",  "sub",      ["sub", "unison", "octave"]],
  ["noise", "long",     ["long", "short"]],
];

/** What each arp does, for the status line. */
export const CARTRIDGE_ARP_TIPS = {
  off: "each note plays as written",
  chord: "one voice races through every note held: write a chord on the step",
  octave: "the note and its octave", fifth: "root, fifth, octave",
  major: "a major triad from one note", minor: "a minor triad from one note",
  sus4: "a suspended triad from one note", dim: "a diminished triad from one note",
  maj7: "a major seventh from one note", min7: "a minor seventh from one note",
};

export const CARTRIDGE_MOD_KEYS = CARTRIDGE_NUM_CTLS.map(c => c[0]);
export const CARTRIDGE_NUM_KEYS = CARTRIDGE_MOD_KEYS.map(k => `crt${k}`);
export const CARTRIDGE_SEL_KEYS = CARTRIDGE_SEL_CTLS.map(c => `crt${c[0]}`);

export const CARTRIDGE_MOD_RANGE = Object.fromEntries(CARTRIDGE_NUM_CTLS.map(c => [c[0], [c[1], c[2]]]));

export const CARTRIDGE_MOD_LABELS = Object.fromEntries(
  CARTRIDGE_NUM_CTLS.map(([k, , , , label]) => [k, `cartridge ${label}`]));

export const CARTRIDGE_DEFAULTS = {
  ...Object.fromEntries(CARTRIDGE_NUM_CTLS.map(c => [`crt${c[0]}`, c[3]])),
  ...Object.fromEntries(CARTRIDGE_SEL_CTLS.map(c => [`crt${c[0]}`, c[1]])),
};

/** A 0..1 lane value in this control's own units. @param {string} k short key */
export function cartridgeFromUnit(k, u) {
  const [lo, hi] = CARTRIDGE_MOD_RANGE[k] ?? [0, 1];
  return lo + Math.max(0, Math.min(1, u)) * (hi - lo);
}

// ---- the patches ------------------------------------------------------------
// Complete patches: the mixer, every panel control and the four track
// sliders, so nothing of the last one survives a load.
const CARTRIDGE_TONES = {
  "hero lead": {
    d: "two pulses a hair apart, a vibrato that arrives late and an echo behind: the melody you hum after the game is off",
    mix: { osc1: 0.6, osc2: 0.45, osc3: 0.15, osc4: 0 }, shape: 0.5, tone: 0.65, vib: 0.5, decay: 0.5,
    p: { duty2: 1, det: 0.12, pwm: 0, nlen: 0.15, arpr: 0.8, sweep: 0, swt: 0.4, vibr: 0.4, vibw: 0.3, echo: 0.45, echot: 0.45, width: 0.3, atk: 0, sus: 0.75, rel: 0.2 },
    s: { mode: "mono", arp: "off", int2: "unison", wave: "triangle", oct3: "unison", noise: "long" },
  },
  "chord racer": {
    d: "one voice racing through whatever chord the step holds, three frames a note: three notes from one channel",
    mix: { osc1: 0.65, osc2: 0.25, osc3: 0, osc4: 0 }, shape: 0.4, tone: 0.65, vib: 0, decay: 0.6,
    p: { duty2: 1, det: 0.12, pwm: 0, nlen: 0.15, arpr: 0.8, sweep: 0, swt: 0.4, vibr: 0.4, vibw: 0.3, echo: 0.3, echot: 0.3, width: 0.3, atk: 0, sus: 0.6, rel: 0.25 },
    s: { mode: "poly", arp: "chord", int2: "unison", wave: "triangle", oct3: "sub", noise: "long" },
  },
  "power up": {
    d: "a major arp climbing into place from below, thin and quick: the sound of picking something up",
    mix: { osc1: 0.65, osc2: 0.35, osc3: 0, osc4: 0 }, shape: 0.3, tone: 0.75, vib: 0, decay: 0.55,
    p: { duty2: 1, det: 0.12, pwm: 0, nlen: 0.15, arpr: 1, sweep: -0.25, swt: 0.5, vibr: 0.4, vibw: 0.3, echo: 0.35, echot: 0.2, width: 0.3, atk: 0, sus: 0.3, rel: 0.3 },
    s: { mode: "poly", arp: "major", int2: "octave", wave: "triangle", oct3: "sub", noise: "long" },
  },
  "pixel bass": {
    d: "the stepped triangle, an octave down, with a short tick of noise on the front: round, plain and out of the way",
    mix: { osc1: 0.12, osc2: 0, osc3: 1, osc4: 0.25 }, shape: 0.6, tone: 0.4, vib: 0, decay: 0.5,
    p: { duty2: 1, det: 0.12, pwm: 0, nlen: 0.05, arpr: 0.8, sweep: 0, swt: 0.4, vibr: 0.4, vibw: 0.3, echo: 0, echot: 0.4, width: 0, atk: 0, sus: 0.85, rel: 0.08 },
    s: { mode: "mono", arp: "off", int2: "unison", wave: "triangle", oct3: "sub", noise: "long" },
  },
  "buzz bass": {
    d: "a growling drawn wave under a thin pulse, mono and sliding: the bass with teeth",
    mix: { osc1: 0.35, osc2: 0.2, osc3: 0.75, osc4: 0 }, shape: 0.15, tone: 0.5, vib: 0.15, decay: 0.45,
    p: { duty2: 0.45, det: 0.3, pwm: 0, nlen: 0.15, arpr: 0.8, sweep: 0, swt: 0.4, vibr: 0.4, vibw: 0.3, echo: 0, echot: 0.4, width: 0.15, atk: 0, sus: 0.7, rel: 0.1 },
    s: { mode: "mono", arp: "off", int2: "unison", wave: "growl", oct3: "sub", noise: "long" },
  },
  "final boss": {
    d: "thin pulses well out of tune with their widths walking, over a low saw: menace in four bits",
    mix: { osc1: 0.5, osc2: 0.5, osc3: 0.5, osc4: 0 }, shape: 0.1, tone: 0.55, vib: 0.3, decay: 0.6,
    p: { duty2: 0.25, det: 0.6, pwm: 0.45, nlen: 0.15, arpr: 0.8, sweep: 0, swt: 0.4, vibr: 0.6, vibw: 0.2, echo: 0.15, echot: 0.25, width: 0.6, atk: 0, sus: 0.85, rel: 0.15 },
    s: { mode: "mono", arp: "off", int2: "unison", wave: "saw", oct3: "sub", noise: "long" },
  },
  "title screen": {
    d: "a soft attack, the widths walking slowly and a long echo: chords that glow behind the menu",
    mix: { osc1: 0.4, osc2: 0.4, osc3: 0.35, osc4: 0 }, shape: 0.45, tone: 0.45, vib: 0.3, decay: 0.7,
    p: { duty2: 0.7, det: 0.35, pwm: 0.2, nlen: 0.15, arpr: 0.8, sweep: 0, swt: 0.4, vibr: 0.4, vibw: 0.6, echo: 0.4, echot: 0.8, width: 0.8, atk: 0.55, sus: 0.8, rel: 0.65 },
    s: { mode: "poly", arp: "off", int2: "unison", wave: "sine", oct3: "sub", noise: "long" },
  },
  "ice cave": {
    d: "the bell wave an octave up with a thin pulse, plucked, with echoes answering from the other side",
    mix: { osc1: 0.2, osc2: 0, osc3: 0.8, osc4: 0 }, shape: 0.2, tone: 0.65, vib: 0.2, decay: 0.6,
    p: { duty2: 1, det: 0.12, pwm: 0, nlen: 0.15, arpr: 0.8, sweep: 0, swt: 0.4, vibr: 0.4, vibw: 0.4, echo: 0.65, echot: 0.55, width: 0.3, atk: 0, sus: 0.15, rel: 0.55 },
    s: { mode: "poly", arp: "off", int2: "unison", wave: "bell", oct3: "octave", noise: "long" },
  },
  "coin": {
    d: "a fifth and an octave flicked through in a blink, bright and gone: a pickup, or a pluck for a fast line",
    mix: { osc1: 0.6, osc2: 0.3, osc3: 0, osc4: 0 }, shape: 0.9, tone: 0.85, vib: 0, decay: 0.5,
    p: { duty2: 1, det: 0.12, pwm: 0, nlen: 0.15, arpr: 0.6, sweep: 0, swt: 0.4, vibr: 0.4, vibw: 0.3, echo: 0.25, echot: 0.15, width: 0.3, atk: 0, sus: 0, rel: 0.35 },
    s: { mode: "poly", arp: "fifth", int2: "octave", wave: "triangle", oct3: "sub", noise: "long" },
  },
  "laser": {
    d: "each note falls four octaves onto its pitch in a tenth of a second: a zap that lands in tune",
    mix: { osc1: 0.7, osc2: 0.3, osc3: 0, osc4: 0.1 }, shape: 0.5, tone: 0.8, vib: 0, decay: 0.45,
    p: { duty2: 1, det: 0.12, pwm: 0, nlen: 0.15, arpr: 0.8, sweep: 1, swt: 0.55, vibr: 0.4, vibw: 0.3, echo: 0.2, echot: 0.2, width: 0.3, atk: 0, sus: 0.25, rel: 0.2 },
    s: { mode: "poly", arp: "off", int2: "unison", wave: "triangle", oct3: "sub", noise: "long" },
  },
  "chip kick": {
    d: "the triangle dropped three octaves in a few milliseconds with a tick of noise: a kick from a wave channel. play it around C2",
    mix: { osc1: 0, osc2: 0, osc3: 1, osc4: 0.35 }, shape: 0.5, tone: 0.5, vib: 0, decay: 0.45,
    p: { duty2: 1, det: 0.12, pwm: 0, nlen: 0.05, arpr: 0.8, sweep: 0.7, swt: 0.38, vibr: 0.4, vibw: 0.3, echo: 0, echot: 0.4, width: 0, atk: 0, sus: 0, rel: 0.3 },
    s: { mode: "mono", arp: "off", int2: "unison", wave: "triangle", oct3: "unison", noise: "long" },
  },
  "noise snare": {
    d: "long noise over a triangle that drops: the snare every console had. play it around C4",
    mix: { osc1: 0, osc2: 0, osc3: 0.55, osc4: 0.95 }, shape: 0.5, tone: 0.75, vib: 0, decay: 0.42,
    p: { duty2: 1, det: 0.12, pwm: 0, nlen: 0.62, arpr: 0.8, sweep: 0.35, swt: 0.25, vibr: 0.4, vibw: 0.3, echo: 0, echot: 0.4, width: 0, atk: 0, sus: 0, rel: 0.4 },
    s: { mode: "mono", arp: "off", int2: "unison", wave: "triangle", oct3: "sub", noise: "long" },
  },
  "tin hat": {
    d: "the short noise loop, clipped to a tick: a metal hat with a pitch. play it high, C6 or so; tie a step to open it",
    mix: { osc1: 0, osc2: 0, osc3: 0, osc4: 1 }, shape: 0.5, tone: 1, vib: 0, decay: 0.3,
    p: { duty2: 1, det: 0.12, pwm: 0, nlen: 0.99, arpr: 0.8, sweep: 0, swt: 0.4, vibr: 0.4, vibw: 0.3, echo: 0, echot: 0.4, width: 0, atk: 0, sus: 0.25, rel: 0.1 },
    s: { mode: "poly", arp: "off", int2: "unison", wave: "triangle", oct3: "sub", noise: "short" },
  },
};

export const CARTRIDGE_TONE_NAMES = Object.keys(CARTRIDGE_TONES);

/** One line saying what a patch is reaching for. @param {string} name */
export function cartridgeToneDescription(name) { return CARTRIDGE_TONES[name]?.d ?? ""; }

/**
 * A patch as a complete set of track params: the mixer, every panel control
 * and the four track sliders.
 * @param {string} name
 * @returns {Record<string, number|string>|null}
 */
export function cartridgeTone(name) {
  const v = CARTRIDGE_TONES[name];
  if (!v) return null;
  const out = { ...CARTRIDGE_DEFAULTS, ...v.mix };
  for (const [k, val] of Object.entries(v.p)) out[`crt${k}`] = val;
  for (const [k, val] of Object.entries(v.s)) out[`crt${k}`] = val;
  out.harm = v.shape; out.timb = v.tone; out.morph = v.vib; out.decay = v.decay;
  return out;
}

// ---- aurora (aurora.js) -----------------------------------------------------
// The pad synth. The four track sliders are the wave position, the
// brightness, the swell and the release; the osc-mix row is the mixer (layer
// A, layer B, the sub, the air); the panel is the rest: what the layers are,
// the swarm, the air's ring, the swell's shape and times, the motion, the
// ensemble and the space. Keys are `aur` + short key -> `aurora_<short>` /
// `aurora.<short>`.

/** Numeric panel controls: [short key, min, max, default, label]. */
export const AURORA_NUM_CTLS = [
  ["swarm",  0, 1, 0.45, "swarm"],
  ["drift",  0, 1, 0.35, "drift"],
  ["width",  0, 1, 0.75, "width"],
  ["res",    0, 1, 0.15, "resonance"],
  ["airq",   0, 1, 0.45, "air ring"],
  ["atk",    0, 1, 0.55, "attack"],
  ["bloom",  0, 1, 0.5,  "bloom"],
  ["sus",    0, 1, 0.85, "sustain"],
  ["motion", 0, 1, 0.4,  "motion"],
  ["rate",   0, 1, 0.35, "motion rate"],
  ["ens",    0, 1, 0.4,  "ensemble"],
  ["space",  0, 1, 0.4,  "space"],
  ["tail",   0, 1, 0.5,  "tail"],
  ["shim",   0, 1, 0,    "shimmer"],
];

const AURORA_SOURCES = ["analog", "strings", "vocal", "glass", "sweep", "brass", "organ", "reed", "tine", "digital", "bell",
  "sync", "fm", "fold", "chip", "flute", "mallet", "throat"];

/** Select controls: [short key, default, [values]]. */
export const AURORA_SEL_CTLS = [
  ["srca",  "analog", AURORA_SOURCES],
  ["srcb",  "glass",  AURORA_SOURCES],
  ["bint",  "octave", ["under", "unison", "fifth", "octave", "two octaves"]],
  ["shape", "hold",   ["hold", "hairpin", "reverse", "breathe"]],
  ["filt",  "lp24",   ["lp24", "lp12", "band"]],
];

/** What each swell shape does, for the status line. */
export const AURORA_SHAPE_TIPS = {
  hold: "rises and stays: the pad",
  hairpin: "peaks in the middle of the note and is gone by its end",
  reverse: "grows until the step ends, then stops dead into the space",
  breathe: "swells and falls for as long as it is held, once every two bloom times",
};

export const AURORA_MOD_KEYS = AURORA_NUM_CTLS.map(c => c[0]);
export const AURORA_NUM_KEYS = AURORA_MOD_KEYS.map(k => `aur${k}`);
export const AURORA_SEL_KEYS = AURORA_SEL_CTLS.map(c => `aur${c[0]}`);

export const AURORA_MOD_RANGE = Object.fromEntries(AURORA_NUM_CTLS.map(c => [c[0], [c[1], c[2]]]));

export const AURORA_MOD_LABELS = Object.fromEntries(
  AURORA_NUM_CTLS.map(([k, , , , label]) => [k, `aurora ${label}`]));

export const AURORA_DEFAULTS = {
  ...Object.fromEntries(AURORA_NUM_CTLS.map(c => [`aur${c[0]}`, c[3]])),
  ...Object.fromEntries(AURORA_SEL_CTLS.map(c => [`aur${c[0]}`, c[1]])),
};

/** A 0..1 lane value in this control's own units. @param {string} k short key */
export function auroraFromUnit(k, u) {
  const [lo, hi] = AURORA_MOD_RANGE[k] ?? [0, 1];
  return lo + Math.max(0, Math.min(1, u)) * (hi - lo);
}

// ---- the patches ------------------------------------------------------------
// Complete: the mixer, the four sliders and the whole panel. `m` is the mixer
// [a, b, sub, air], `s` the sliders [wave, bright, swell, release].
const AURORA_TONES = {
  "first light": {
    d: "a soft saw opening slowly under a high glass layer: the warm pad to start from",
    m: [0.6, 0.3, 0.4, 0.25], s: [0.35, 0.36, 0.5, 0.62],
    p: { srca: "analog", srcb: "glass", bint: "octave", shape: "hold", filt: "lp24", swarm: 0.45, drift: 0.4, width: 0.8, res: 0.12, airq: 0.5, atk: 0.6, bloom: 0.55, sus: 0.9, motion: 0.4, rate: 0.3, ens: 0.45, space: 0.45, tail: 0.55, shim: 0.1 },
  },
  "velvet poly": {
    d: "two layers of drifting saws in unison through the ladder, chorused, little space: the vintage poly pad",
    m: [0.6, 0.45, 0.35, 0.05], s: [0.45, 0.32, 0.4, 0.5],
    p: { srca: "analog", srcb: "analog", bint: "unison", shape: "hold", filt: "lp24", swarm: 0.35, drift: 0.7, width: 0.65, res: 0.3, airq: 0.3, atk: 0.45, bloom: 0.4, sus: 0.8, motion: 0.25, rate: 0.35, ens: 0.65, space: 0.2, tail: 0.35, shim: 0 },
  },
  "silk strings": {
    d: "a bowed section an octave deep, wide and bright, the ensemble full up: the string machine grown up",
    m: [0.6, 0.45, 0.1, 0.2], s: [0.4, 0.55, 0.3, 0.55],
    p: { srca: "strings", srcb: "strings", bint: "octave", shape: "hold", filt: "lp12", swarm: 0.5, drift: 0.5, width: 0.9, res: 0.05, airq: 0.2, atk: 0.52, bloom: 0.45, sus: 0.95, motion: 0.35, rate: 0.4, ens: 0.8, space: 0.35, tail: 0.45, shim: 0 },
  },
  "cathedral": {
    d: "vowels over a fifth in a very long room: a choir heard from the far end of the nave",
    m: [0.6, 0.35, 0.3, 0.35], s: [0.3, 0.5, 0.35, 0.7],
    p: { srca: "vocal", srcb: "vocal", bint: "fifth", shape: "hold", filt: "lp12", swarm: 0.4, drift: 0.45, width: 0.8, res: 0.05, airq: 0.35, atk: 0.62, bloom: 0.6, sus: 1, motion: 0.45, rate: 0.25, ens: 0.45, space: 0.7, tail: 0.8, shim: 0.15 },
  },
  "glass tide": {
    d: "glass over glass two octaves apart, the air ringing on the note, slow waves through the balance",
    m: [0.7, 0.4, 0.3, 0.5], s: [0.4, 0.6, 0.3, 0.7],
    p: { srca: "glass", srcb: "glass", bint: "octave", shape: "hold", filt: "lp12", swarm: 0.25, drift: 0.3, width: 0.95, res: 0.05, airq: 0.85, atk: 0.5, bloom: 0.6, sus: 0.8, motion: 0.75, rate: 0.35, ens: 0.35, space: 0.55, tail: 0.65, shim: 0.3 },
  },
  "horizon swell": {
    d: "nearly shut, then four octaves of filter over a wide swarm: the riser under a chord. Give it a whole bar or more",
    m: [0.65, 0.5, 0.45, 0.35], s: [0.4, 0.15, 1, 0.65],
    p: { srca: "analog", srcb: "strings", bint: "octave", shape: "hold", filt: "lp24", swarm: 0.65, drift: 0.4, width: 1, res: 0.25, airq: 0.4, atk: 0.75, bloom: 0.8, sus: 1, motion: 0.3, rate: 0.35, ens: 0.45, space: 0.45, tail: 0.6, shim: 0.1 },
  },
  "reverse bloom": {
    d: "grows to the end of the step and stops into its own tail: the backwards chord before a downbeat",
    m: [0.75, 0.55, 0.25, 0.5], s: [0.4, 0.35, 0.75, 0.3],
    p: { srca: "strings", srcb: "glass", bint: "octave", shape: "reverse", filt: "lp12", swarm: 0.5, drift: 0.35, width: 0.95, res: 0.1, airq: 0.5, atk: 0.5, bloom: 0.55, sus: 1, motion: 0.3, rate: 0.4, ens: 0.4, space: 0.6, tail: 0.6, shim: 0.25 },
  },
  "hairpin strings": {
    d: "a section swelling to the middle of every note and dying away again: the film score's in and out",
    m: [0.65, 0.3, 0.3, 0.2], s: [0.35, 0.35, 0.6, 0.5],
    p: { srca: "strings", srcb: "analog", bint: "under", shape: "hairpin", filt: "lp12", swarm: 0.45, drift: 0.5, width: 0.85, res: 0.05, airq: 0.3, atk: 0.5, bloom: 0.6, sus: 1, motion: 0.3, rate: 0.35, ens: 0.55, space: 0.5, tail: 0.6, shim: 0 },
  },
  "breathing room": {
    d: "a held chord that inhales and exhales, the filter and the level together: hold it for bars",
    m: [0.6, 0.4, 0.4, 0.5], s: [0.3, 0.3, 0.7, 0.65],
    p: { srca: "analog", srcb: "vocal", bint: "octave", shape: "breathe", filt: "lp24", swarm: 0.45, drift: 0.4, width: 0.85, res: 0.2, airq: 0.35, atk: 0.55, bloom: 0.55, sus: 1, motion: 0.5, rate: 0.3, ens: 0.45, space: 0.5, tail: 0.6, shim: 0.1 },
  },
  "solar wind": {
    d: "mostly air, tuned until it sings, over a faint resonance climbing the series: atmosphere, with the chord inside it",
    m: [0.3, 0.25, 0.3, 0.78], s: [0.4, 0.5, 0.5, 0.75],
    p: { srca: "sweep", srcb: "glass", bint: "two octaves", shape: "hold", filt: "band", swarm: 0.4, drift: 0.4, width: 1, res: 0.2, airq: 0.75, atk: 0.65, bloom: 0.65, sus: 1, motion: 0.8, rate: 0.3, ens: 0.35, space: 0.6, tail: 0.75, shim: 0.25 },
  },
  "prism sweep": {
    d: "a resonance walking up and down the harmonics of every note at its own pace: the digital, moving pad",
    m: [0.65, 0.35, 0.35, 0.15], s: [0.4, 0.6, 0.4, 0.6],
    p: { srca: "sweep", srcb: "sweep", bint: "fifth", shape: "hold", filt: "lp12", swarm: 0.35, drift: 0.25, width: 0.9, res: 0.1, airq: 0.5, atk: 0.5, bloom: 0.6, sus: 0.9, motion: 0.9, rate: 0.5, ens: 0.35, space: 0.45, tail: 0.55, shim: 0.1 },
  },
  "deep field": {
    d: "dark and low, a sub under a shut filter, everything moving very slowly: the bed below a whole track",
    m: [0.6, 0.4, 0.65, 0.2], s: [0.3, 0.22, 0.35, 0.8],
    p: { srca: "analog", srcb: "sweep", bint: "under", shape: "hold", filt: "lp24", swarm: 0.4, drift: 0.55, width: 0.7, res: 0.3, airq: 0.6, atk: 0.68, bloom: 0.7, sus: 1, motion: 0.6, rate: 0.15, ens: 0.35, space: 0.5, tail: 0.75, shim: 0 },
  },
  "shimmer veil": {
    d: "a quiet vocal layer feeding a tail that climbs by octaves: the ambient guitar cloud without the guitar",
    m: [0.7, 0.5, 0.28, 0.3], s: [0.4, 0.45, 0.35, 0.7],
    p: { srca: "vocal", srcb: "glass", bint: "octave", shape: "hold", filt: "lp12", swarm: 0.35, drift: 0.35, width: 0.9, res: 0.05, airq: 0.6, atk: 0.55, bloom: 0.55, sus: 0.8, motion: 0.4, rate: 0.35, ens: 0.35, space: 0.75, tail: 0.75, shim: 0.8 },
  },
  "dawn keys": {
    d: "a quick soft attack falling to a low sustain: the pad you can play chords and arps on",
    m: [0.8, 0.6, 0.4, 0.1], s: [0.25, 0.5, 0.15, 0.55],
    p: { srca: "analog", srcb: "glass", bint: "octave", shape: "hold", filt: "lp12", swarm: 0.3, drift: 0.35, width: 0.75, res: 0.1, airq: 0.5, atk: 0.15, bloom: 0.3, sus: 0.35, motion: 0.3, rate: 0.4, ens: 0.5, space: 0.4, tail: 0.5, shim: 0.1 },
  },
  "slow horns": {
    d: "a horn section leaning in, brighter as it gets louder, a string layer under it: the big held chord",
    m: [0.65, 0.35, 0.35, 0.1], s: [0.25, 0.55, 0.7, 0.5],
    p: { srca: "brass", srcb: "strings", bint: "under", shape: "hold", filt: "lp12", swarm: 0.35, drift: 0.5, width: 0.75, res: 0.05, airq: 0.3, atk: 0.45, bloom: 0.5, sus: 0.9, motion: 0.3, rate: 0.35, ens: 0.35, space: 0.4, tail: 0.5, shim: 0 },
  },
  "chapel organ": {
    d: "drawbars pulled out one by one by the swell, a flute stop over them, in a stone room: steady where the others move",
    m: [0.65, 0.4, 0.4, 0.12], s: [0.35, 0.7, 0.3, 0.35],
    p: { srca: "organ", srcb: "organ", bint: "octave", shape: "hold", filt: "lp12", swarm: 0.15, drift: 0.25, width: 0.7, res: 0, airq: 0.3, atk: 0.25, bloom: 0.55, sus: 1, motion: 0.2, rate: 0.4, ens: 0.5, space: 0.55, tail: 0.65, shim: 0 },
  },
  "reed garden": {
    d: "clarinets turning into oboes over a soft saw, close and woody: the pad that sits behind an acoustic part",
    m: [0.65, 0.3, 0.25, 0.3], s: [0.25, 0.55, 0.35, 0.45],
    p: { srca: "reed", srcb: "analog", bint: "unison", shape: "hold", filt: "lp12", swarm: 0.3, drift: 0.5, width: 0.7, res: 0.05, airq: 0.2, atk: 0.4, bloom: 0.5, sus: 0.9, motion: 0.5, rate: 0.35, ens: 0.35, space: 0.3, tail: 0.4, shim: 0 },
  },
  "tine drift": {
    d: "electric piano tines with the strike smoothed off, a warm saw beneath: soul chords, held",
    m: [0.7, 0.4, 0.35, 0.08], s: [0.4, 0.55, 0.2, 0.6],
    p: { srca: "tine", srcb: "analog", bint: "unison", shape: "hold", filt: "lp12", swarm: 0.25, drift: 0.4, width: 0.8, res: 0.05, airq: 0.5, atk: 0.12, bloom: 0.45, sus: 0.5, motion: 0.4, rate: 0.4, ens: 0.6, space: 0.4, tail: 0.5, shim: 0.1 },
  },
  "data haze": {
    d: "an early digital wavetable stepping through its rough frames, wide and a little cold: the eighties film pad",
    m: [0.65, 0.4, 0.4, 0.15], s: [0.45, 0.5, 0.5, 0.6],
    p: { srca: "digital", srcb: "digital", bint: "octave", shape: "hold", filt: "lp24", swarm: 0.4, drift: 0.2, width: 1, res: 0.25, airq: 0.5, atk: 0.5, bloom: 0.6, sus: 0.9, motion: 0.8, rate: 0.35, ens: 0.5, space: 0.45, tail: 0.55, shim: 0.1 },
  },
  "drowned bells": {
    d: "bells with no strike, only the ring swelling up out of a long tail: uneasy, and best on two or three notes",
    m: [0.7, 0.35, 0.15, 0.3], s: [0.45, 0.55, 0.35, 0.75],
    p: { srca: "bell", srcb: "glass", bint: "octave", shape: "hairpin", filt: "lp12", swarm: 0.2, drift: 0.3, width: 0.95, res: 0.05, airq: 0.7, atk: 0.5, bloom: 0.6, sus: 0.8, motion: 0.6, rate: 0.3, ens: 0.3, space: 0.65, tail: 0.75, shim: 0.2 },
  },
  "torn silk": {
    d: "a saw torn slowly open by hard sync over a plain one: bright, tense, and always moving",
    m: [0.6, 0.35, 0.35, 0.1], s: [0.3, 0.5, 0.6, 0.5],
    p: { srca: "sync", srcb: "analog", bint: "under", shape: "hold", filt: "lp24", swarm: 0.4, drift: 0.4, width: 0.85, res: 0.15, airq: 0.4, atk: 0.4, bloom: 0.55, sus: 0.9, motion: 0.7, rate: 0.35, ens: 0.4, space: 0.35, tail: 0.5, shim: 0 },
  },
  "mirror lake": {
    d: "glassy fm that ripples brighter and back on its own, wide and clean: the new age pad",
    m: [0.7, 0.35, 0.35, 0.15], s: [0.3, 0.65, 0.35, 0.6],
    p: { srca: "fm", srcb: "fm", bint: "octave", shape: "hold", filt: "lp12", swarm: 0.3, drift: 0.25, width: 0.95, res: 0.05, airq: 0.6, atk: 0.35, bloom: 0.55, sus: 0.85, motion: 0.7, rate: 0.35, ens: 0.55, space: 0.5, tail: 0.6, shim: 0.15 },
  },
  "slow burn": {
    d: "a sine folded in on itself as each note swells: starts as nothing much, ends up growling",
    m: [0.55, 0.25, 0.35, 0.08], s: [0.2, 0.45, 0.9, 0.5],
    p: { srca: "fold", srcb: "fold", bint: "under", shape: "hold", filt: "lp24", swarm: 0.3, drift: 0.45, width: 0.75, res: 0.2, airq: 0.4, atk: 0.4, bloom: 0.65, sus: 1, motion: 0.45, rate: 0.3, ens: 0.35, space: 0.35, tail: 0.5, shim: 0 },
  },
  "save point": {
    d: "a game console's pulses and stepped triangle, chorused and put in a hall: the quiet room before the boss",
    m: [0.65, 0.35, 0.3, 0.05], s: [0.3, 0.6, 0.25, 0.5],
    p: { srca: "chip", srcb: "chip", bint: "octave", shape: "hold", filt: "lp12", swarm: 0.2, drift: 0.1, width: 0.8, res: 0.05, airq: 0.5, atk: 0.15, bloom: 0.4, sus: 0.8, motion: 0.35, rate: 0.45, ens: 0.5, space: 0.45, tail: 0.55, shim: 0.05 },
  },
  "mist pipes": {
    d: "flutes with a lot of breath around them, a bamboo edge as they swell: high, soft and far off",
    m: [0.62, 0.32, 0.18, 0.48], s: [0.35, 0.6, 0.4, 0.6],
    p: { srca: "flute", srcb: "flute", bint: "octave", shape: "hold", filt: "lp12", swarm: 0.25, drift: 0.5, width: 0.8, res: 0, airq: 0.55, atk: 0.4, bloom: 0.5, sus: 0.9, motion: 0.5, rate: 0.4, ens: 0.35, space: 0.55, tail: 0.65, shim: 0.1 },
  },
  "felt bars": {
    d: "marimba and vibraphone bars with the strike taken off, only the hum of them: warm, woody, plain",
    m: [0.8, 0.35, 0.35, 0.1], s: [0.2, 0.6, 0.35, 0.65],
    p: { srca: "mallet", srcb: "mallet", bint: "octave", shape: "hold", filt: "lp12", swarm: 0.2, drift: 0.3, width: 0.85, res: 0, airq: 0.6, atk: 0.2, bloom: 0.5, sus: 0.7, motion: 0.5, rate: 0.35, ens: 0.45, space: 0.5, tail: 0.6, shim: 0.1 },
  },
  "high steppe": {
    d: "a low buzz with a whistle walking up the harmonics above it: overtone singers in open air. One or two low notes",
    m: [0.7, 0.3, 0.4, 0.2], s: [0.35, 0.65, 0.4, 0.55],
    p: { srca: "throat", srcb: "vocal", bint: "unison", shape: "hold", filt: "lp12", swarm: 0.15, drift: 0.35, width: 0.7, res: 0.05, airq: 0.5, atk: 0.4, bloom: 0.6, sus: 1, motion: 0.8, rate: 0.35, ens: 0.25, space: 0.55, tail: 0.65, shim: 0 },
  },
};

export const AURORA_TONE_NAMES = Object.keys(AURORA_TONES);

/** One line saying what a patch is reaching for. @param {string} name */
export function auroraToneDescription(name) { return AURORA_TONES[name]?.d ?? ""; }

/**
 * A patch as a complete set of track params: the mixer, every panel control
 * and the four track sliders.
 * @param {string} name
 * @returns {Record<string, number|string>|null}
 */
export function auroraTone(name) {
  const v = AURORA_TONES[name];
  if (!v) return null;
  const out = { ...AURORA_DEFAULTS };
  for (const [k, val] of Object.entries(v.p)) out[`aur${k}`] = val;
  [out.osc1, out.osc2, out.osc3, out.osc4] = v.m;
  [out.harm, out.timb, out.morph, out.decay] = v.s;
  return out;
}

// ---- manifold (manifold.js) -------------------------------------------------
// The wave-scanning polysynth. The four track sliders are osc 1's scan, filter
// 1's cutoff, the mutate amount (all four mutators at once, 0.5 as the panel
// has them) and the decay; the osc-mix row is the three oscillators and the
// noise; the panel is the rest. Keys are `mfd` + short key ->
// `manifold_<short>` / `manifold.<short>`.

/** Numeric panel controls: [short key, min, max, default, label]. */
export const MANIFOLD_NUM_CTLS = [
  ["scan2",  0, 1, 0.3,    "scan 2"],
  ["tune2",  -24, 24, 0,   "osc 2 tune"],
  ["fine2",  -50, 50, 6,   "osc 2 fine"],
  ["tune3",  -24, 24, -12, "osc 3 tune"],
  ["mut1",   0, 1, 0.3,    "mutator 1"],
  ["mut2",   0, 1, 0,      "mutator 2"],
  ["mut3",   0, 1, 0.25,   "mutator 3"],
  ["mut4",   0, 1, 0,      "mutator 4"],
  ["ring",   0, 1, 0,      "ring mod"],
  ["drive",  0, 1, 0.15,   "drive"],
  ["reso",   0, 1, 0.2,    "resonance"],
  ["fenv",   -1, 1, 0.35,  "envelope to cutoff"],
  ["track",  0, 1, 0.3,    "key tracking"],
  ["cut2",   0, 1, 1,      "filter 2 cutoff"],
  ["reso2",  0, 1, 0.1,    "filter 2 resonance"],
  ["morph2", 0, 1, 0,      "filter 2 morph"],
  ["fatk",   0, 1, 0.05,   "filter attack"],
  ["fdec",   0, 1, 0.45,   "filter decay"],
  ["fsus",   0, 1, 0.3,    "filter sustain"],
  ["frel",   0, 1, 0.4,    "filter release"],
  ["escan",  -1, 1, 0,     "envelope to scan"],
  ["emut",   -1, 1, 0,     "envelope to mutate"],
  ["atk",    0, 1, 0.05,   "attack"],
  ["sus",    0, 1, 0.75,   "sustain"],
  ["rel",    0, 1, 0.35,   "release"],
  ["width",  0, 1, 0.4,    "width"],
];

const MANIFOLD_BANKS = ["analog", "drawbar", "glass", "vowel", "shard", "sweep", "brass", "reed", "strings", "tine", "chip"];

/** What each mutator does, for the status line and the builder. */
export const MANIFOLD_MUT_TIPS = {
  off: "nothing",
  fm: "a sine at the note bends the cycle: brighter and brassier with depth",
  fm2: "a sine an octave up bends the cycle: hollow, reedy, then hard",
  bell: "a sine at 3.5 times the note bends the cycle: metal and bells",
  cross: "oscillator 3 bends the cycle, so its tune and wave set the colour",
  stack: "five copies pulled apart in pitch, up to 60 cents: one voice becomes a section",
  phase: "the wave against a shifted copy of itself: a comb that hollows it, then an octave up",
  sync: "the wave run up to eight times faster but restarted every cycle: the tearing sweep",
  width: "the cycle's halves made unequal, as a pulse's width is, on any wave",
  squeeze: "the wave pressed into the start of the cycle with silence after: thin and nasal",
  mirror: "the wave played forwards then backwards within the cycle: rounder, then doubled",
};
const MANIFOLD_MUTS = Object.keys(MANIFOLD_MUT_TIPS);

/** Select controls: [short key, default, [values]]. */
export const MANIFOLD_SEL_CTLS = [
  ["mode",  "poly",   ["poly", "mono"]],
  ["bank1", "analog", MANIFOLD_BANKS],
  ["bank2", "glass",  MANIFOLD_BANKS],
  ["wave3", "sine",   ["sine", "tri", "saw", "square"]],
  ["type1", "stack",  MANIFOLD_MUTS],
  ["type2", "off",    MANIFOLD_MUTS],
  ["type3", "fm",     MANIFOLD_MUTS],
  ["type4", "off",    MANIFOLD_MUTS],
  ["ftype", "lp24",   ["lp24", "lp12", "bp", "hp", "vowel"]],
  ["route", "series", ["series", "parallel", "split"]],
];

export const MANIFOLD_MOD_KEYS = MANIFOLD_NUM_CTLS.map(c => c[0]);
export const MANIFOLD_NUM_KEYS = MANIFOLD_MOD_KEYS.map(k => `mfd${k}`);
export const MANIFOLD_SEL_KEYS = MANIFOLD_SEL_CTLS.map(c => `mfd${c[0]}`);

export const MANIFOLD_MOD_RANGE = Object.fromEntries(MANIFOLD_NUM_CTLS.map(c => [c[0], [c[1], c[2]]]));

export const MANIFOLD_MOD_LABELS = Object.fromEntries(
  MANIFOLD_NUM_CTLS.map(([k, , , , label]) => [k, `manifold ${label}`]));

export const MANIFOLD_DEFAULTS = {
  ...Object.fromEntries(MANIFOLD_NUM_CTLS.map(c => [`mfd${c[0]}`, c[3]])),
  ...Object.fromEntries(MANIFOLD_SEL_CTLS.map(c => [`mfd${c[0]}`, c[1]])),
};

/** A 0..1 lane value in this control's own units. @param {string} k short key */
export function manifoldFromUnit(k, u) {
  const [lo, hi] = MANIFOLD_MOD_RANGE[k] ?? [0, 1];
  return lo + Math.max(0, Math.min(1, u)) * (hi - lo);
}

// ---- the patches ------------------------------------------------------------
// Complete patches: a control one does not name is at its default, so nothing
// of the last one survives a load.
const MANIFOLD_TONES = {
  "slow prism": {
    d: "two stacked oscillators drifting through their waves as each note opens: the wide evolving pad",
    mix: { osc1: 0.5, osc2: 0.45, osc3: 0.25, osc4: 0.05 }, scan: 0.3, cutoff: 0.48, mutate: 0.5, decay: 0.8,
    p: { scan2: 0.2, fine2: 9, mut1: 0.35, mut3: 0.45, reso: 0.15, fenv: 0.25, fatk: 0.72, fdec: 0.8, fsus: 0.6, frel: 0.7, escan: 0.4, atk: 0.62, sus: 0.85, rel: 0.72, width: 0.9 },
    s: { bank1: "sweep", bank2: "drawbar", type1: "stack", type3: "stack" },
  },
  "wire choir": {
    d: "vowel waves through the formant filter, sliding from oo to ah: a choir that is not quite people",
    mix: { osc1: 0.6, osc2: 0.5, osc3: 0.2, osc4: 0.12 }, scan: 0.15, cutoff: 0.12, mutate: 0.5, decay: 0.7,
    p: { scan2: 0.35, fine2: -8, mut1: 0.4, mut3: 0.35, reso: 0.35, fenv: 0.7, fatk: 0.68, fdec: 0.75, fsus: 0.55, frel: 0.65, atk: 0.52, sus: 0.9, rel: 0.62, width: 0.8 },
    s: { bank1: "vowel", bank2: "vowel", type1: "stack", type3: "stack", ftype: "vowel" },
  },
  "tin rain": {
    d: "glass partials struck by the bell mutator, the envelope letting it go in a moment: bright plucked bells",
    mix: { osc1: 0.6, osc2: 0.35, osc3: 0, osc4: 0 }, scan: 0.2, cutoff: 0.62, mutate: 0.35, decay: 0.45,
    p: { scan2: 0.5, tune2: 12, fine2: 4, mut1: 0.35, mut3: 0.2, reso: 0.1, fenv: 0.4, fatk: 0, fdec: 0.5, fsus: 0, emut: 0.5, atk: 0, sus: 0, rel: 0.6, width: 0.7 },
    s: { bank1: "glass", bank2: "glass", type1: "bell", type3: "fm2" },
  },
  "torn edge": {
    d: "synced and stacked, the envelope dragging the sync down through every note: the lead that rips, mono and gliding",
    mix: { osc1: 0.65, osc2: 0.35, osc3: 0.2, osc4: 0 }, scan: 0.45, cutoff: 0.62, mutate: 0.4, decay: 0.6,
    p: { scan2: 0.45, fine2: 10, mut1: 0.5, mut2: 0.2, mut3: 0.35, drive: 0.4, reso: 0.25, fenv: 0.3, fatk: 0, fdec: 0.6, fsus: 0.35, emut: 0.4, atk: 0.02, sus: 0.85, rel: 0.3, width: 0 },
    s: { mode: "mono", bank1: "analog", bank2: "analog", wave3: "square", type1: "sync", type2: "stack", type3: "stack" },
  },
  "undertow": {
    d: "a squeezed saw over a clean sine an octave down, the filter shutting fast: the mono bass that growls and stays put",
    mix: { osc1: 0.6, osc2: 0.25, osc3: 0.7, osc4: 0 }, scan: 0.45, cutoff: 0.3, mutate: 0.5, decay: 0.45,
    p: { scan2: 0.5, tune2: 0, fine2: -7, mut1: 0.4, mut3: 0.3, drive: 0.45, reso: 0.3, fenv: 0.45, track: 0.4, fatk: 0, fdec: 0.42, fsus: 0.2, frel: 0.3, atk: 0, sus: 0.8, rel: 0.2, width: 0 },
    s: { mode: "mono", bank1: "analog", bank2: "sweep", type1: "squeeze", type3: "width" },
  },
  "static bloom": {
    d: "jagged waves through a hard bend and a band of filter 2: digital keys with grit in the attack",
    mix: { osc1: 0.55, osc2: 0.5, osc3: 0.2, osc4: 0.1 }, scan: 0.35, cutoff: 0.55, mutate: 0.5, decay: 0.4,
    p: { scan2: 0.7, tune2: 7, fine2: 3, mut1: 0.35, mut2: 0.4, mut3: 0.45, ring: 0.3, drive: 0.35, reso: 0.3, fenv: 0.35, cut2: 0.6, reso2: 0.35, morph2: 0.4, fatk: 0, fdec: 0.4, fsus: 0.15, escan: 0.45, atk: 0, sus: 0.35, rel: 0.4, width: 0.7 },
    s: { bank1: "shard", bank2: "shard", type1: "width", type2: "fm", type3: "mirror", route: "parallel" },
  },
  "hollow reed": {
    d: "a square against its own shadow, breathy and round: a soft lead or a flute for a machine",
    mix: { osc1: 0.65, osc2: 0.2, osc3: 0.25, osc4: 0.2 }, scan: 0.7, cutoff: 0.5, mutate: 0.5, decay: 0.5,
    p: { scan2: 0.1, fine2: 5, mut1: 0.3, mut3: 0.15, reso: 0.15, fenv: 0.2, track: 0.6, tune3: 0, fatk: 0.35, fdec: 0.5, fsus: 0.6, atk: 0.3, sus: 0.85, rel: 0.35, width: 0.3 },
    s: { bank1: "analog", bank2: "drawbar", wave3: "tri", type1: "phase", type3: "fm2", ftype: "lp12" },
  },
  "split tide": {
    d: "osc 1 through the lowpass and osc 2 through the other filter's highpass, both stacked: big chords with air on top",
    mix: { osc1: 0.6, osc2: 0.5, osc3: 0.3, osc4: 0 }, scan: 0.45, cutoff: 0.5, mutate: 0.55, decay: 0.5,
    p: { scan2: 0.6, tune2: 12, fine2: -6, mut1: 0.45, mut3: 0.5, drive: 0.2, reso: 0.2, fenv: 0.35, cut2: 0.62, reso2: 0.2, morph2: 0.95, fatk: 0, fdec: 0.5, fsus: 0.3, atk: 0.02, sus: 0.7, rel: 0.45, width: 0.9 },
    s: { bank1: "analog", bank2: "sweep", type1: "stack", type3: "stack", route: "split" },
  },
  "brass engine": {
    d: "a section of horns that opens as each note is leaned on: the big synth brass chord",
    mix: { osc1: 0.6, osc2: 0.45, osc3: 0.2, osc4: 0.03 }, scan: 0.35, cutoff: 0.52, mutate: 0.5, decay: 0.6,
    p: { scan2: 0.3, fine2: 8, mut1: 0.35, mut3: 0.3, drive: 0.25, reso: 0.1, fenv: 0.35, fatk: 0.42, fdec: 0.6, fsus: 0.6, escan: 0.35, atk: 0.28, sus: 0.85, rel: 0.4, width: 0.7 },
    s: { bank1: "brass", bank2: "brass", type1: "stack", type3: "stack" },
  },
  "paper reeds": {
    d: "a clarinet and an oboe leaning on each other, a little breath between them: a woody lead or a small chord",
    mix: { osc1: 0.65, osc2: 0.35, osc3: 0.1, osc4: 0.18 }, scan: 0.15, cutoff: 0.6, mutate: 0.5, decay: 0.5,
    p: { scan2: 0.55, fine2: 4, mut1: 0.12, mut3: 0.15, reso: 0.1, fenv: 0.15, track: 0.6, fatk: 0.35, fsus: 0.7, escan: 0.15, atk: 0.3, sus: 0.9, rel: 0.32, width: 0.35 },
    s: { bank1: "reed", bank2: "reed", type1: "width", type3: "phase", ftype: "lp12" },
  },
  "winter section": {
    d: "bowed waves in two crowds an octave apart, the notches sliding as they swell: strings with frost on them",
    mix: { osc1: 0.6, osc2: 0.4, osc3: 0.15, osc4: 0.08 }, scan: 0.25, cutoff: 0.56, mutate: 0.5, decay: 0.8,
    p: { scan2: 0.5, tune2: 12, fine2: -9, mut1: 0.4, mut3: 0.45, reso: 0.05, fenv: 0.2, fatk: 0.65, fdec: 0.7, fsus: 0.7, frel: 0.6, escan: 0.45, atk: 0.55, sus: 0.95, rel: 0.62, width: 0.95 },
    s: { bank1: "strings", bank2: "strings", type1: "stack", type3: "stack", ftype: "lp12" },
  },
  "soft hammer": {
    d: "tines struck and let ring, the chime gone before the note is: electric piano chords",
    mix: { osc1: 0.7, osc2: 0.3, osc3: 0.15, osc4: 0 }, scan: 0.25, cutoff: 0.6, mutate: 0.5, decay: 0.75,
    p: { scan2: 0.1, fine2: 5, mut1: 0.15, mut3: 0.25, drive: 0.25, reso: 0.05, fenv: 0.3, track: 0.5, fatk: 0, fdec: 0.5, fsus: 0.1, escan: 0.55, atk: 0, sus: 0.25, rel: 0.45, width: 0.6 },
    s: { bank1: "tine", bank2: "tine", type1: "fm", type3: "stack", ftype: "lp12" },
  },
  "pocket arcade": {
    d: "a sine in a handful of steps, the steps falling away under the note: the handheld console lead, mono and quick",
    mix: { osc1: 0.65, osc2: 0.3, osc3: 0, osc4: 0 }, scan: 0.55, cutoff: 0.78, mutate: 0.5, decay: 0.4,
    p: { scan2: 0.7, tune2: 12, fine2: 3, mut1: 0.25, mut3: 0.2, drive: 0.1, reso: 0.05, fenv: 0.1, fatk: 0, fdec: 0.4, fsus: 0.3, escan: 0.4, atk: 0, sus: 0.6, rel: 0.15, width: 0 },
    s: { mode: "mono", bank1: "chip", bank2: "chip", type1: "width", type3: "width", ftype: "lp12" },
  },
  "knuckle": {
    d: "a stepped wave synced and driven over a square an octave down, all in the first tenth of a second: the mono bass that knocks",
    mix: { osc1: 0.6, osc2: 0.3, osc3: 0.65, osc4: 0 }, scan: 0.7, cutoff: 0.32, mutate: 0.5, decay: 0.4,
    p: { scan2: 0.3, fine2: -5, mut1: 0.3, mut3: 0.3, drive: 0.5, reso: 0.35, fenv: 0.5, track: 0.4, fatk: 0, fdec: 0.35, fsus: 0.15, frel: 0.25, emut: 0.35, atk: 0, sus: 0.7, rel: 0.18, width: 0 },
    s: { mode: "mono", bank1: "chip", bank2: "brass", wave3: "square", type1: "sync", type3: "squeeze" },
  },
  "hornet": {
    d: "a reed torn by oscillator 3 and doubled: a thin, angry mono lead that cuts through a full mix",
    mix: { osc1: 0.65, osc2: 0.4, osc3: 0.1, osc4: 0.03 }, scan: 0.6, cutoff: 0.6, mutate: 0.45, decay: 0.6,
    p: { scan2: 0.4, fine2: -11, tune3: 7, mut1: 0.45, mut2: 0.25, mut3: 0.35, drive: 0.45, reso: 0.3, fenv: 0.3, fatk: 0.05, fdec: 0.55, fsus: 0.5, emut: 0.25, atk: 0.04, sus: 0.9, rel: 0.25, width: 0 },
    s: { mode: "mono", bank1: "reed", bank2: "brass", type1: "cross", type2: "stack", type3: "stack" },
  },
  "ghost mallet": {
    d: "a tine with nothing after the strike but its bell: a soft marimba for arps and offbeats",
    mix: { osc1: 0.75, osc2: 0.25, osc3: 0, osc4: 0.05 }, scan: 0.1, cutoff: 0.6, mutate: 0.3, decay: 0.3,
    p: { scan2: 0.3, tune2: 12, fine2: 2, mut1: 0.25, mut3: 0.2, reso: 0.1, fenv: 0.3, track: 0.6, fatk: 0, fdec: 0.35, fsus: 0, escan: 0.5, emut: 0.6, atk: 0, sus: 0, rel: 0.5, width: 0.6 },
    s: { bank1: "tine", bank2: "glass", type1: "bell", type3: "fm2" },
  },
  "worn cassette": {
    d: "coarse steps and bowed waves under a lowpass, never quite in tune: the lo-fi pad",
    mix: { osc1: 0.5, osc2: 0.5, osc3: 0.3, osc4: 0.22 }, scan: 0.4, cutoff: 0.44, mutate: 0.5, decay: 0.7,
    p: { scan2: 0.35, fine2: 16, mut1: 0.5, mut3: 0.4, drive: 0.35, reso: 0.15, fenv: 0.2, fatk: 0.4, fdec: 0.6, fsus: 0.6, frel: 0.5, atk: 0.35, sus: 0.85, rel: 0.55, width: 0.7 },
    s: { bank1: "chip", bank2: "strings", type1: "stack", type3: "stack" },
  },
  "ice lattice": {
    d: "glass and jagged waves ring modulated a fifth apart, high and brittle: arps and sparse single notes",
    mix: { osc1: 0.85, osc2: 0.7, osc3: 0, osc4: 0 }, scan: 0.55, cutoff: 0.6, mutate: 0.45, decay: 0.5,
    p: { scan2: 0.25, tune2: 19, fine2: 0, mut1: 0.35, mut3: 0.3, ring: 0.45, reso: 0.2, fenv: 0.25, track: 0.5, fatk: 0, fdec: 0.5, fsus: 0.1, escan: -0.4, atk: 0, sus: 0.1, rel: 0.65, width: 0.9 },
    s: { bank1: "glass", bank2: "shard", type1: "phase", type3: "mirror", ftype: "bp" },
  },
};

export const MANIFOLD_TONE_NAMES = Object.keys(MANIFOLD_TONES);

/** One line saying what a patch is reaching for. @param {string} name */
export function manifoldToneDescription(name) { return MANIFOLD_TONES[name]?.d ?? ""; }

/**
 * A patch as a complete set of track params: the mixer, every panel control
 * and the four track sliders.
 * @param {string} name
 * @returns {Record<string, number|string>|null}
 */
export function manifoldTone(name) {
  const v = MANIFOLD_TONES[name];
  if (!v) return null;
  const out = { ...MANIFOLD_DEFAULTS, ...v.mix };
  for (const [k, val] of Object.entries(v.p)) out[`mfd${k}`] = val;
  for (const [k, val] of Object.entries(v.s)) out[`mfd${k}`] = val;
  out.harm = v.scan; out.timb = v.cutoff; out.morph = v.mutate; out.decay = v.decay;
  return out;
}

// ---- leviathan (leviathan.js) --------------------------------------------------
// The wavetable bass monster's panel. The four track sliders are oscillator 1's
// place in its table, filter 1's cutoff, the wobble's depth and the decay, the
// mixer row the three oscillators and the noise; the rest is `lvn` + short key ->
// `leviathan_<short>` / `leviathan.<short>`.

/** Numeric panel controls: [short key, min, max, default, label]. */
export const LEVIATHAN_NUM_CTLS = [
  ["pos2",  -1, 1, 0.15, "osc 2 position"],
  ["tune2", -24, 24, 0, "osc 2 tune"],
  ["fine2", -50, 50, 7, "osc 2 fine"],
  ["pos3",  0, 1, 0, "osc 3 position"],
  ["tune3", -24, 24, -12, "osc 3 tune"],
  ["warp",  0, 1, 0, "warp"],
  ["uni",   1, 7, 3, "unison"],
  ["det",   0, 1, 0.25, "detune"],
  ["width", 0, 1, 0.5, "width"],
  ["mtune", -24, 36, 12, "mod osc tune"],
  ["pm",    0, 1, 0, "phase mod"],
  ["ring",  0, 1, 0, "ring mod"],
  ["reso",  0, 1, 0.2, "filter 1 resonance"],
  ["fenv",  -1, 1, 0.25, "envelope to cutoff"],
  ["fatk",  0, 1, 0, "filter attack"],
  ["fdec",  0, 1, 0.4, "filter decay"],
  ["epos",  -1, 1, 0, "envelope to position"],
  ["key",   0, 1, 0.3, "filter key follow"],
  ["cut2",  0, 1, 0.5, "filter 2 cutoff"],
  ["reso2", 0, 1, 0.1, "filter 2 resonance"],
  ["fb",    0, 1, 0, "feedback"],
  ["wcut",  0, 1, 0.7, "wobble to cutoff"],
  ["wpos",  -1, 1, 0.2, "wobble to position"],
  ["st1",   0, 1, 1, "wobble step 1"],
  ["st2",   0, 1, 0.3, "wobble step 2"],
  ["st3",   0, 1, 0.7, "wobble step 3"],
  ["st4",   0, 1, 0, "wobble step 4"],
  ["st5",   0, 1, 1, "wobble step 5"],
  ["st6",   0, 1, 0.5, "wobble step 6"],
  ["st7",   0, 1, 0.2, "wobble step 7"],
  ["st8",   0, 1, 0.8, "wobble step 8"],
  ["atk",   0, 1, 0, "attack"],
  ["sus",   0, 1, 0.8, "sustain"],
  ["rel",   0, 1, 0.2, "release"],
  ["vel",   0, 1, 0.5, "velocity amount"],
  ["drive", 0, 1, 0.2, "drive"],
];

/** The wavetables, and what a scan through each one does. */
export const LEVIATHAN_TABLE_TIPS = {
  plain: "sine, triangle, saw, square, thin pulse",
  growl: "phase modulation, deeper all the way: a throat opening",
  talk:  "two formants passing each other: vowels",
  rip:   "a hard sync sweep: tearing",
  grind: "a triangle folded over and over: metal and grit",
  shard: "a sine in fewer and fewer steps: digital edges",
  reed:  "one bump a cycle, narrowing: soft to buzzing",
  hive:  "a comb moving over a bright wave: phasing",
};
const LEVIATHAN_TABLES = Object.keys(LEVIATHAN_TABLE_TIPS);

/** Select controls: [short key, default, [values]]. */
export const LEVIATHAN_SEL_CTLS = [
  ["tab1",  "growl",  LEVIATHAN_TABLES],
  ["tab2",  "plain",  LEVIATHAN_TABLES],
  ["tab3",  "plain",  LEVIATHAN_TABLES],
  ["wmode", "bend",   ["bend", "sync", "squash"]],
  ["type1", "low",    ["low", "band", "high", "notch", "comb"]],
  ["type2", "off",    ["off", "low", "band", "high", "notch", "comb"]],
  ["route", "series", ["series", "parallel"]],
  ["wave",  "sine",   ["sine", "fall", "rise", "square", "steps"]],
  ["rate",  "1/8",    ["1/1", "1/2", "1/4", "1/4t", "1/8", "1/8t", "1/16", "1/16t", "1/32"]],
  ["mode",  "mono",   ["mono", "poly"]],
];

export const LEVIATHAN_MOD_KEYS = LEVIATHAN_NUM_CTLS.map(c => c[0]);
export const LEVIATHAN_NUM_KEYS = LEVIATHAN_MOD_KEYS.map(k => `lvn${k}`);
export const LEVIATHAN_SEL_KEYS = LEVIATHAN_SEL_CTLS.map(c => `lvn${c[0]}`);

export const LEVIATHAN_MOD_RANGE = Object.fromEntries(LEVIATHAN_NUM_CTLS.map(c => [c[0], [c[1], c[2]]]));

export const LEVIATHAN_MOD_LABELS = Object.fromEntries(
  LEVIATHAN_NUM_CTLS.map(([k, , , , label]) => [k, `leviathan ${label}`]));

export const LEVIATHAN_DEFAULTS = {
  ...Object.fromEntries(LEVIATHAN_NUM_CTLS.map(c => [`lvn${c[0]}`, c[3]])),
  ...Object.fromEntries(LEVIATHAN_SEL_CTLS.map(c => [`lvn${c[0]}`, c[1]])),
};

/** A 0..1 lane value in this control's own units. @param {string} k short key */
export function leviathanFromUnit(k, u) {
  const [lo, hi] = LEVIATHAN_MOD_RANGE[k] ?? [0, 1];
  return lo + Math.max(0, Math.min(1, u)) * (hi - lo);
}

// Each patch: a line about it, the four sliders [position, cutoff, wobble,
// decay], the mixer [osc 1, osc 2, osc 3, noise], and the panel where it
// differs from the defaults. leviathanTone fills the rest in.
const LEVIATHAN_TONES = {
  "deep wobble": {
    d: "a growl opening and closing on the eighths over a steady sub. Hold long notes",
    s: [0.45, 0.62, 0.9, 0.5], m: [0.6, 0.4, 0.5, 0], p: { tab2: "rip", wcut: 0.85, wpos: 0.35, reso: 0.35, sus: 1, drive: 0.4 },
  },
  "jaw": {
    d: "vowels chewing in triplets, fed back into themselves",
    s: [0.5, 0.66, 1, 0.5], m: [0.65, 0.3, 0.45, 0], p: { tab1: "talk", tab2: "growl", rate: "1/8t", wcut: 0.5, wpos: 0.8, fb: 0.35, uni: 1, sus: 1, drive: 0.55 },
  },
  "step beast": {
    d: "eight drawn steps moving the cutoff and the table on the sixteenths. Change the steps",
    s: [0.55, 0.7, 1, 0.5], m: [0.6, 0.45, 0.45, 0], p: { tab1: "grind", tab2: "talk", wave: "steps", rate: "1/16", wcut: 0.7, wpos: 0.5, reso: 0.4, sus: 1, drive: 0.5 },
  },
  "tar pit": {
    d: "the reese: detuned saws beating slowly behind a notch, a sine underneath",
    s: [0.4, 0.55, 0, 0.6], m: [0.6, 0.55, 0.5, 0], p: { tab1: "plain", pos2: 0, fine2: -18, uni: 2, det: 0.35, width: 0.4, type2: "notch", cut2: 0.52, reso2: 0.1, sus: 1, drive: 0.45 },
  },
  "torn sheet": {
    d: "a sync sweep falling through every note, mono, loud in the middle",
    s: [0.35, 0.8, 0, 0.5], m: [0.65, 0.35, 0.3, 0], p: { tab1: "rip", tab2: "rip", epos: 0.6, fdec: 0.5, fenv: 0.15, sus: 0.8, drive: 0.4 },
  },
  "iron throat": {
    d: "a folded wave through a comb filter tuned near the note: pipes and engines",
    s: [0.5, 0.6, 0.3, 0.5], m: [0.6, 0.3, 0.4, 0.15], p: { tab1: "grind", tab2: "hive", type2: "comb", cut2: 0.42, reso2: 0.7, rate: "1/4", wpos: 0.4, wcut: 0.3, sus: 1, drive: 0.4 },
  },
  "sub floor": {
    d: "oscillator 3 alone, with a little bump above it so a small speaker hears it",
    s: [0.1, 0.42, 0, 0.7], m: [0.18, 0, 0.9, 0], p: { tab1: "reed", uni: 1, tune3: 0, fenv: 0.15, fdec: 0.25, sus: 1, drive: 0.3 },
  },
  "short fuse": {
    d: "a plucked bass, the filter shut before the step is over",
    s: [0.45, 0.3, 0, 0.36], m: [0.6, 0.4, 0.5, 0], p: { tab1: "plain", tab2: "growl", fenv: 0.65, fdec: 0.28, reso: 0.35, sus: 0, rel: 0.15, uni: 1, drive: 0.35 },
  },
  "wide open": {
    d: "seven saws a side of the note, bright and level: the festival lead. Poly",
    s: [0.41, 0.88, 0, 0.6], m: [0.6, 0.5, 0.2, 0.1], p: { mode: "poly", tab1: "plain", pos2: 0, tune2: 12, uni: 7, det: 0.45, width: 1, fenv: 0.1, sus: 0.9, rel: 0.35, drive: 0.15 },
  },
  "hall of saws": {
    d: "a big chord stab, wide on top and solid underneath, gone in half a beat",
    s: [0.42, 0.45, 0, 0.42], m: [0.6, 0.5, 0.35, 0.1], p: { mode: "poly", tab1: "plain", tab2: "hive", uni: 5, det: 0.4, width: 0.9, fenv: 0.55, fdec: 0.4, sus: 0.15, rel: 0.35, drive: 0.3 },
  },
  "sleeping giant": {
    d: "a slow pad drifting through a comb over two bars, a wave a beat",
    s: [0.35, 0.55, 0.45, 0.8], m: [0.55, 0.5, 0.3, 0.12], p: { mode: "poly", tab1: "hive", tab2: "reed", uni: 5, det: 0.35, width: 1, rate: "1/1", wcut: 0.45, wpos: 0.6, atk: 0.68, rel: 0.7, fatk: 0.6, fdec: 0.8, sus: 0.9, drive: 0.1 },
  },
  "glass scales": {
    d: "a stepped sine with a phase mod two octaves up, plucked: cold bells",
    s: [0.25, 0.75, 0, 0.55], m: [0.6, 0.3, 0, 0], p: { mode: "poly", tab1: "shard", tab2: "plain", pos2: -0.25, tune2: 12, mtune: 24, pm: 0.5, uni: 2, det: 0.2, width: 0.8, fenv: 0.3, sus: 0, rel: 0.6, drive: 0 },
  },
  "gated tide": {
    d: "a held chord chopped by the steps, sixteenths, open or shut",
    s: [0.45, 0.72, 1, 0.8], m: [0.6, 0.5, 0.25, 0.1], p: { mode: "poly", tab1: "plain", tab2: "hive", wave: "steps", rate: "1/16", wcut: 1, wpos: 0, st1: 1, st2: 0, st3: 1, st4: 0.6, st5: 0, st6: 1, st7: 0, st8: 0.7, uni: 5, width: 0.9, sus: 1, rel: 0.3 },
  },
  "ring wraith": {
    d: "vowels ring modulated off the scale, highpassed: a thin, wrong lead",
    s: [0.6, 0.35, 0.4, 0.6], m: [0.65, 0.35, 0, 0.1], p: { tab1: "talk", tab2: "shard", type1: "high", mtune: 7, ring: 0.7, rate: "1/4t", wcut: 0.2, wpos: 0.6, sus: 0.9, rel: 0.4, drive: 0.35 },
  },
  "bent siren": {
    d: "one voice, a bandpass whistling through a bent wave. Overlap notes and add glide",
    s: [0.5, 0.62, 0.2, 0.6], m: [0.65, 0.45, 0, 0], p: { tab1: "rip", tab2: "reed", warp: 0.55, type1: "band", reso: 0.45, uni: 3, det: 0.3, width: 0.6, sus: 1, rel: 0.3, drive: 0.4 },
  },
  "howl": {
    d: "all the feedback, a comb, noise: a texture that dies with the step",
    s: [0.7, 0.55, 0.6, 0.7], m: [0.5, 0.4, 0.3, 0.5], p: { tab1: "grind", tab2: "rip", fb: 0.9, type1: "band", type2: "comb", cut2: 0.5, reso2: 0.6, route: "parallel", rate: "1/2", wpos: -0.5, reso: 0.5, sus: 1, rel: 0.4, drive: 0.6 },
  },
};

export const LEVIATHAN_TONE_NAMES = Object.keys(LEVIATHAN_TONES);

/** One line saying what a patch is reaching for. @param {string} name */
export function leviathanToneDescription(name) { return LEVIATHAN_TONES[name]?.d ?? ""; }

/**
 * A patch as a complete set of track params: every panel control, the four
 * track sliders and the mixer.
 * @param {string} name
 * @returns {Record<string, number|string>|null}
 */
export function leviathanTone(name) {
  const v = LEVIATHAN_TONES[name];
  if (!v) return null;
  const out = { ...LEVIATHAN_DEFAULTS };
  for (const [k, val] of Object.entries(v.p)) out[`lvn${k}`] = val;
  [out.harm, out.timb, out.morph, out.decay] = v.s;
  [out.osc1, out.osc2, out.osc3, out.osc4] = v.m;
  return out;
}

// ---- trellis (trellis.js) ---------------------------------------------------
// A chord synth: one note in, a chord out. The four track sliders are the
// voicing dial, the tone, the ensemble and the decay; the panel picks which
// of nine engines sounds, what chord a lone note becomes, how the chord is
// played (at once, strummed, arpeggiated...) and what the bass under it does.
// Keys are `trl` + short key -> `trellis_<short>` / `trellis.<short>`.

/** Numeric panel controls: [short key, min, max, default, label]. */
export const TRELLIS_NUM_CTLS = [
  ["time",  0, 1, 0.3,  "spread time"],
  ["bass",  0, 1, 0.5,  "bass level"],
  ["width", 0, 1, 0.5,  "width"],
  ["atk",   0, 1, 0.1,  "attack"],
  ["sus",   0, 1, 0.6,  "sustain"],
  ["rel",   0, 1, 0.5,  "release"],
];

/** Select controls: [short key, default, [values]]. */
export const TRELLIS_SEL_CTLS = [
  ["engine", "analog", ["analog", "fm", "reed", "pulse", "super", "organ", "sync", "pluck", "choir"]],
  ["chord",  "key",    ["key", "major", "minor", "sus", "dim", "off"]],
  ["ext",    "none",   ["none", "6", "7", "maj7", "9", "7+9", "maj7+9", "6+9"]],
  ["play",   "block",  ["block", "strum", "slop", "harp", "arp", "stabs"]],
  ["dir",    "up",     ["up", "down", "updown", "random"]],
  ["range",  "1",      ["1", "2", "3"]],
  ["rate",   "1/16",   ["1/4", "1/8", "1/8t", "1/16", "1/16t", "1/32"]],
  ["bmode",  "hold",   ["off", "hold", "pulse", "only"]],
];

/** What each engine is, for the status line. */
export const TRELLIS_ENGINE_TIPS = {
  analog: "two detuned saws through a filter",
  fm: "a two-operator fm voice with a bell in its attack",
  reed: "a struck reed over a pickup, an electric piano",
  pulse: "two pulse waves whose widths wander, through the filter: string machines and hollow pads",
  super: "five detuned saws through the filter: wide trance and house chords",
  organ: "drawbars, pulled out one after another by tone, with a knock on the front",
  sync: "a saw torn by hard sync, its bite falling as each note decays",
  pluck: "a plucked string: tone is how bright the pick is, decay how long it rings",
  choir: "a sung vowel, oo to oh to ah to eh as tone goes up",
};

/** What each way of playing the chord does, for the status line. */
export const TRELLIS_PLAY_TIPS = {
  block: "every note at once",
  strum: "one after another across the spread time",
  slop: "nearly at once, each note a little late and a little softer by chance, as hands land",
  harp: "a run up through the octaves, each note left ringing for as long as the step is held",
  arp: "one note at a time at the rate, for as long as the step is held",
  stabs: "the chord struck again in a 3-3-2 rhythm at the rate",
};

/** Beats between two performed notes, per rate. */
export const TRELLIS_RATE_BEATS = {
  "1/4": 1, "1/8": 0.5, "1/8t": 1 / 3, "1/16": 0.25, "1/16t": 1 / 6, "1/32": 0.125,
};

export const TRELLIS_MOD_KEYS = TRELLIS_NUM_CTLS.map(c => c[0]);
export const TRELLIS_NUM_KEYS = TRELLIS_MOD_KEYS.map(k => `trl${k}`);
export const TRELLIS_SEL_KEYS = TRELLIS_SEL_CTLS.map(c => `trl${c[0]}`);

export const TRELLIS_MOD_RANGE = Object.fromEntries(TRELLIS_NUM_CTLS.map(c => [c[0], [c[1], c[2]]]));

export const TRELLIS_MOD_LABELS = Object.fromEntries(
  TRELLIS_NUM_CTLS.map(([k, , , , label]) => [k, `trellis ${label}`]));

export const TRELLIS_DEFAULTS = {
  ...Object.fromEntries(TRELLIS_NUM_CTLS.map(c => [`trl${c[0]}`, c[3]])),
  ...Object.fromEntries(TRELLIS_SEL_CTLS.map(c => [`trl${c[0]}`, c[1]])),
};

/** A 0..1 lane value in this control's own units. @param {string} k short key */
export function trellisFromUnit(k, u) {
  const [lo, hi] = TRELLIS_MOD_RANGE[k] ?? [0, 1];
  return lo + Math.max(0, Math.min(1, u)) * (hi - lo);
}

// ---- the patches ------------------------------------------------------------
// Complete, as the hellsine's are. The chord stays "key" in all of them, so a
// patch changes the sound and the playing, not the song's harmony.
const TRELLIS_TONES = {
  "slow bloom": {
    d: "a wide analog pad with a soft attack, sevenths on top and the root held underneath",
    voicing: 0.5, tone: 0.4, ensemble: 0.7, decay: 0.7,
    p: { time: 0.3, bass: 0.45, width: 0.8, atk: 0.6, sus: 0.8, rel: 0.72 },
    s: { engine: "analog", ext: "7", play: "block", bmode: "hold" },
  },
  "front porch": {
    d: "a reed piano whose hands never quite land together: ballads, soul, anything slow",
    voicing: 0.5, tone: 0.45, ensemble: 0.25, decay: 0.8,
    p: { time: 0.35, bass: 0.4, width: 0.4, atk: 0, sus: 0.4, rel: 0.4 },
    s: { engine: "reed", ext: "7", play: "slop", bmode: "hold" },
  },
  "glass rake": {
    d: "an fm harp raked up two octaves with ninths: the swirl into a chorus",
    voicing: 0.56, tone: 0.45, ensemble: 0.4, decay: 0.7,
    p: { time: 0.35, bass: 0.35, width: 0.9, atk: 0, sus: 0.2, rel: 0.65 },
    s: { engine: "fm", ext: "7+9", play: "harp", range: "2", bmode: "hold" },
  },
  "climbing vine": {
    d: "a plucked analog arpeggio up and down two octaves over a pulsing root",
    voicing: 0.5, tone: 0.5, ensemble: 0.35, decay: 0.12,
    p: { time: 0.3, bass: 0.5, width: 0.7, atk: 0, sus: 0.15, rel: 0.35 },
    s: { engine: "analog", ext: "none", play: "arp", dir: "updown", range: "2", rate: "1/16", bmode: "pulse" },
  },
  "corner stabs": {
    d: "short bright chords in a 3-3-2 rhythm, for house and garage: hold one step for the whole bar",
    voicing: 0.56, tone: 0.65, ensemble: 0.3, decay: 0.1,
    p: { time: 0.3, bass: 0.45, width: 0.6, atk: 0, sus: 0.1, rel: 0.25 },
    s: { engine: "analog", ext: "7", play: "stabs", rate: "1/16", bmode: "pulse" },
  },
  "bell strum": {
    d: "fm bells strummed slowly downwards, long and clear",
    voicing: 0.62, tone: 0.6, ensemble: 0.45, decay: 0.8,
    p: { time: 0.6, bass: 0.3, width: 0.8, atk: 0, sus: 0.1, rel: 0.7 },
    s: { engine: "fm", ext: "9", play: "strum", dir: "down", bmode: "hold" },
  },
  "gritty reed": {
    d: "a reed piano hit hard, biting, strummed fast from the bottom",
    voicing: 0.44, tone: 0.85, ensemble: 0.15, decay: 0.6,
    p: { time: 0.2, bass: 0.5, width: 0.3, atk: 0, sus: 0.4, rel: 0.3 },
    s: { engine: "reed", ext: "7", play: "strum", bmode: "hold" },
  },
  "paper strings": {
    d: "a string machine: wandering pulses, a slow edge and a lot of ensemble",
    voicing: 0.56, tone: 0.5, ensemble: 0.85, decay: 0.7,
    p: { time: 0.3, bass: 0.35, width: 0.8, atk: 0.5, sus: 0.85, rel: 0.62 },
    s: { engine: "pulse", ext: "none", play: "block", bmode: "hold" },
  },
  "wide open": {
    d: "a wall of detuned saws, bright and held: the big chords of a trance or future house drop",
    voicing: 0.56, tone: 0.72, ensemble: 0.4, decay: 0.7,
    p: { time: 0.3, bass: 0.5, width: 1, atk: 0.05, sus: 0.85, rel: 0.4 },
    s: { engine: "super", ext: "9", play: "block", bmode: "hold" },
  },
  "side door": {
    d: "drawbars knocked in a 3-3-2 rhythm over a pulsing root: organ house",
    voicing: 0.5, tone: 0.5, ensemble: 0.2, decay: 0.3,
    p: { time: 0.3, bass: 0.55, width: 0.4, atk: 0, sus: 0.7, rel: 0.15 },
    s: { engine: "organ", ext: "7", play: "stabs", rate: "1/16", bmode: "pulse" },
  },
  "sunday pipes": {
    d: "an organ held, most of its drawbars out, turning slowly",
    voicing: 0.44, tone: 0.75, ensemble: 0.65, decay: 0.5,
    p: { time: 0.3, bass: 0.5, width: 0.5, atk: 0.12, sus: 0.95, rel: 0.4 },
    s: { engine: "organ", ext: "none", play: "block", bmode: "hold" },
  },
  "torn arp": {
    d: "a hard sync arpeggio, each note tearing down as it falls",
    voicing: 0.5, tone: 0.6, ensemble: 0.25, decay: 0.3,
    p: { time: 0.3, bass: 0.5, width: 0.6, atk: 0, sus: 0.25, rel: 0.3 },
    s: { engine: "sync", ext: "7", play: "arp", dir: "up", range: "2", rate: "1/16", bmode: "pulse" },
  },
  "nylon rake": {
    d: "plucked strings raked upwards and left to ring",
    voicing: 0.44, tone: 0.45, ensemble: 0.15, decay: 0.75,
    p: { time: 0.35, bass: 0.35, width: 0.6, atk: 0, sus: 1, rel: 0.6 },
    s: { engine: "pluck", ext: "7", play: "strum", dir: "up", range: "2", bmode: "hold" },
  },
  "wire harp": {
    d: "bright strings one at a time, up and down over two octaves",
    voicing: 0.56, tone: 0.8, ensemble: 0.3, decay: 0.55,
    p: { time: 0.3, bass: 0.35, width: 0.9, atk: 0, sus: 1, rel: 0.6 },
    s: { engine: "pluck", ext: "9", play: "arp", dir: "updown", range: "2", rate: "1/16", bmode: "hold" },
  },
  "back pew": {
    d: "a choir on ah, breathing in slowly with a ninth on top",
    voicing: 0.5, tone: 0.55, ensemble: 0.6, decay: 0.7,
    p: { time: 0.3, bass: 0.3, width: 0.8, atk: 0.55, sus: 0.9, rel: 0.65 },
    s: { engine: "choir", ext: "9", play: "slop", bmode: "hold" },
  },
  "root only": {
    d: "just the bass, round and dry: the same steps play the bassline",
    voicing: 0.5, tone: 0.4, ensemble: 0, decay: 0.5,
    p: { time: 0.3, bass: 0.85, width: 0, atk: 0, sus: 0.7, rel: 0.25 },
    s: { engine: "analog", ext: "none", play: "block", bmode: "only" },
  },
};

export const TRELLIS_TONE_NAMES = Object.keys(TRELLIS_TONES);

/** One line saying what a patch is reaching for. @param {string} name */
export function trellisToneDescription(name) { return TRELLIS_TONES[name]?.d ?? ""; }

/**
 * A patch as a complete set of track params: every panel control and the
 * four track sliders.
 * @param {string} name
 * @returns {Record<string, number|string>|null}
 */
export function trellisTone(name) {
  const v = TRELLIS_TONES[name];
  if (!v) return null;
  const out = { ...TRELLIS_DEFAULTS };
  for (const [k, val] of Object.entries(v.p)) out[`trl${k}`] = val;
  for (const [k, val] of Object.entries(v.s)) out[`trl${k}`] = val;
  out.harm = v.voicing; out.timb = v.tone; out.morph = v.ensemble; out.decay = v.decay;
  return out;
}

// ---- breath (breath.js) ------------------------------------------------------
// The wind instruments' panel. The four track sliders are the tone (where the
// harmonics start to fall away), the air, the vibrato depth and the release;
// the panel is the instrument (exciter, bore, the body's two formants, a
// mute), the breath (attack, tongue, how far blowing opens the tone, swell,
// growl, flutter), the pitch (vibrato rate and delay, scoop, fall, drift)
// and the section. Keys are `brt` + short key -> `breath_<short>` /
// `breath.<short>`. `brt`, not `b` or `bs`: the bass's prefix is `bs`.

/** The exciters, in the order the processor numbers them. */
export const BREATH_KINDS = ["reed", "lips", "jet"];

/** One line per exciter, for the status bar when it is picked. */
export const BREATH_KIND_TIPS = {
  reed: "a reed: saxes, clarinets (bore at the bottom), oboes and bassoons (edge up). Scoops, growls, a breathy subtone when blown softly",
  lips: "lips in a mouthpiece: trumpets, trombones, horns, tubas. Blowing harder brightens it further than anything else here",
  jet: "a jet of air over an edge: flutes, pipes, bottles. Near a sine when soft, onto its octave when overblown, a chiff on the attack",
};

/** Numeric panel controls: [short key, min, max, default, label]. */
export const BREATH_NUM_CTLS = [
  ["bore",    0, 1, 1,    "bore"],
  ["edge",    0, 1, 0.5,  "edge"],
  ["f1",      0, 1, 0.52, "formant 1"],
  ["f2",      0, 1, 0.44, "formant 2"],
  ["res",     0, 1, 0.5,  "formant depth"],
  ["mute",    0, 1, 0,    "mute"],
  ["atk",     0, 1, 0.4,  "attack"],
  ["tongue",  0, 1, 0.4,  "tongue"],
  ["dyn",     0, 1, 0.5,  "dynamics"],
  ["swell",   0, 1, 0.5,  "swell"],
  ["growl",   0, 1, 0,    "growl"],
  ["flutter", 0, 1, 0,    "flutter"],
  ["vrate",   0, 1, 0.45, "vibrato rate"],
  ["vdelay",  0, 1, 0.35, "vibrato delay"],
  ["scoop",   0, 1, 0.2,  "scoop"],
  ["fall",    0, 1, 0,    "fall"],
  ["drift",   0, 1, 0.3,  "drift"],
  ["players", 1, 4, 1,    "players"],
  ["detune",  0, 1, 0.3,  "section detune"],
  ["spread",  0, 1, 0.5,  "section spread"],
];

/** Select controls: [short key, default, [values]]. */
export const BREATH_SEL_CTLS = [
  ["kind", "reed", BREATH_KINDS],
  ["mode", "poly", ["poly", "mono"]],
];

export const BREATH_MOD_KEYS = BREATH_NUM_CTLS.map(c => c[0]);
export const BREATH_NUM_KEYS = BREATH_MOD_KEYS.map(k => `brt${k}`);
export const BREATH_SEL_KEYS = BREATH_SEL_CTLS.map(c => `brt${c[0]}`);

export const BREATH_MOD_RANGE = Object.fromEntries(BREATH_NUM_CTLS.map(c => [c[0], [c[1], c[2]]]));

export const BREATH_MOD_LABELS = Object.fromEntries(
  BREATH_NUM_CTLS.map(([k, , , , label]) => [k, `breath ${label}`]));

export const BREATH_DEFAULTS = {
  ...Object.fromEntries(BREATH_NUM_CTLS.map(c => [`brt${c[0]}`, c[3]])),
  ...Object.fromEntries(BREATH_SEL_CTLS.map(c => [`brt${c[0]}`, c[1]])),
};

/** A 0..1 lane value in this control's own units. @param {string} k short key */
export function breathFromUnit(k, u) {
  const [lo, hi] = BREATH_MOD_RANGE[k] ?? [0, 1];
  return lo + Math.max(0, Math.min(1, u)) * (hi - lo);
}

/** The formant knobs' positions for a frequency in Hz: formant 1 runs
 *  150Hz..2.5kHz, formant 2 500Hz..6kHz, both exponential (breath.js's
 *  buildBody is the other half of this). */
export function breathF1(hz) { return Math.round(1000 * Math.max(0, Math.min(1, Math.log(hz / 150) / Math.log(2500 / 150)))) / 1000; }
export function breathF2(hz) { return Math.round(1000 * Math.max(0, Math.min(1, Math.log(hz / 500) / Math.log(12)))) / 1000; }
/** And back: where a formant knob puts its peak, in Hz. */
export function breathF1Hz(k) { return 150 * Math.pow(2500 / 150, k); }
export function breathF2Hz(k) { return 500 * Math.pow(12, k); }

// ---- the instruments ---------------------------------------------------------
// Complete: the exciter, every panel control and the four track sliders, so
// nothing of the last one survives a load. `f1` / `f2` are written in Hz and
// turned into knob positions. The formant positions are the ones published
// for each family; everything else is set by what the instrument does.
const BREATH_TONES = {
  "alto sax": {
    d: "a reed on a cone with peaks at 650Hz and 1.5kHz: the alto, a little scoop into each note, vibrato late",
    kind: "reed", tone: 0.5, air: 0.45, vib: 0.5, rel: 0.35,
    p: { f1: 650, f2: 1500, res: 0.55, edge: 0.55, atk: 0.42, tongue: 0.45, dyn: 0.55, scoop: 0.3, vdelay: 0.4, vrate: 0.5, drift: 0.47 },
  },
  "tenor sax": {
    d: "the alto's body a fourth lower, breathier, a trace of growl: the tenor",
    kind: "reed", tone: 0.46, air: 0.55, vib: 0.5, rel: 0.35,
    p: { f1: 480, f2: 1300, res: 0.55, edge: 0.55, atk: 0.44, tongue: 0.45, dyn: 0.55, growl: 0.08, scoop: 0.35, vdelay: 0.4, vrate: 0.45, drift: 0.47 },
  },
  "bari sax": {
    d: "the low sax: peaks at 330Hz and 1kHz, more edge, a harder tongue. For honking bass lines",
    kind: "reed", tone: 0.45, air: 0.5, vib: 0.3, rel: 0.3,
    p: { f1: 330, f2: 1000, res: 0.5, edge: 0.6, atk: 0.42, tongue: 0.55, dyn: 0.6, growl: 0.1, scoop: 0.2, vdelay: 0.5, vrate: 0.4, drift: 0.4 },
  },
  "soprano sax": {
    d: "the straight one: peaks at 900Hz and 2.2kHz, less air, a quick vibrato",
    kind: "reed", tone: 0.55, air: 0.35, vib: 0.5, rel: 0.3,
    p: { f1: 900, f2: 2200, res: 0.5, edge: 0.5, atk: 0.4, tongue: 0.4, dyn: 0.5, scoop: 0.25, vdelay: 0.35, vrate: 0.55, drift: 0.4 },
  },
  "growl sax": {
    d: "a tenor blown hard with the growl up and a deep scoop: the rock and roll honk",
    kind: "reed", tone: 0.6, air: 0.5, vib: 0.4, rel: 0.3,
    p: { f1: 520, f2: 1400, res: 0.6, edge: 0.6, atk: 0.36, tongue: 0.6, dyn: 0.7, growl: 0.6, scoop: 0.5, vdelay: 0.3, vrate: 0.5, drift: 0.52 },
  },
  "subtone sax": {
    d: "a tenor barely blown: dark, half air, no tongue, a slow wide vibrato. The ballad",
    kind: "reed", tone: 0.3, air: 0.85, vib: 0.6, rel: 0.45,
    p: { f1: 480, f2: 1300, res: 0.5, edge: 0.45, atk: 0.55, tongue: 0.1, dyn: 0.4, scoop: 0.3, vdelay: 0.3, vrate: 0.35, drift: 0.52 },
  },
  "sax section": {
    d: "four saxes on every note, a few cents and a few milliseconds apart, across the stereo field",
    kind: "reed", tone: 0.5, air: 0.4, vib: 0.35, rel: 0.3,
    p: { f1: 550, f2: 1400, res: 0.5, edge: 0.55, atk: 0.4, tongue: 0.55, dyn: 0.6, scoop: 0.2, vdelay: 0.4, players: 4, detune: 0.5, spread: 0.7, drift: 0.4 },
  },
  "clarinet": {
    d: "a reed on a cylinder: the even harmonics gone below 1.8kHz, which is the hollow, woody sound. Clean attack, little vibrato",
    kind: "reed", tone: 0.5, air: 0.3, vib: 0.25, rel: 0.3,
    p: { bore: 0, f1: 1500, f2: 3700, res: 0.25, edge: 0.5, atk: 0.45, tongue: 0.3, dyn: 0.45, scoop: 0.05, vdelay: 0.5, drift: 0.32 },
  },
  "bass clarinet": {
    d: "the cylinder an octave down: hollow and dark, with more air in it",
    kind: "reed", tone: 0.42, air: 0.42, vib: 0.2, rel: 0.3,
    p: { bore: 0, f1: 600, f2: 2400, res: 0.3, edge: 0.55, atk: 0.48, tongue: 0.35, dyn: 0.5, scoop: 0.05, vdelay: 0.5, drift: 0.32 },
  },
  "oboe": {
    d: "a double reed: the edge most of the way up and strong peaks at 1.1kHz and 2.7kHz, so the fundamental is the quiet part. Nasal, penetrating",
    kind: "reed", tone: 0.6, air: 0.2, vib: 0.45, rel: 0.25,
    p: { f1: 1100, f2: 2700, res: 0.75, edge: 0.85, atk: 0.36, tongue: 0.5, dyn: 0.35, scoop: 0.05, vdelay: 0.4, vrate: 0.55, drift: 0.32 },
  },
  "bassoon": {
    d: "the low double reed: the same edge with its peaks at 470Hz and 1.2kHz. Dry and reedy",
    kind: "reed", tone: 0.45, air: 0.25, vib: 0.3, rel: 0.25,
    p: { f1: 470, f2: 1200, res: 0.7, edge: 0.8, atk: 0.4, tongue: 0.5, dyn: 0.4, scoop: 0.05, vdelay: 0.5, drift: 0.32 },
  },
  "trumpet": {
    d: "lips into a bell that peaks at 1.2kHz: mellow played softly, brilliant played hard, a tongued attack",
    kind: "lips", tone: 0.5, air: 0.2, vib: 0.4, rel: 0.3,
    p: { f1: 1200, f2: 2400, res: 0.55, edge: 0.5, atk: 0.36, tongue: 0.6, dyn: 0.7, scoop: 0.1, vdelay: 0.45, vrate: 0.5, drift: 0.37 },
  },
  "muted trumpet": {
    d: "the trumpet with the mute in: the lows gone, a nasal peak near 1.9kHz, quiet and close",
    kind: "lips", tone: 0.6, air: 0.25, vib: 0.3, rel: 0.25,
    p: { f1: 1200, f2: 2400, res: 0.5, edge: 0.55, mute: 0.85, atk: 0.36, tongue: 0.5, dyn: 0.5, scoop: 0.15, vdelay: 0.5, drift: 0.37 },
  },
  "flugelhorn": {
    d: "a wider, darker trumpet: the peak down at 800Hz, a soft tongue, some air",
    kind: "lips", tone: 0.38, air: 0.32, vib: 0.4, rel: 0.35,
    p: { f1: 800, f2: 1700, res: 0.45, edge: 0.45, atk: 0.45, tongue: 0.35, dyn: 0.5, scoop: 0.15, vdelay: 0.4, vrate: 0.4, drift: 0.37 },
  },
  "french horn": {
    d: "the round one: a peak at 420Hz, the tone held back, a slow attack and almost no vibrato",
    kind: "lips", tone: 0.33, air: 0.2, vib: 0.15, rel: 0.4,
    p: { f1: 420, f2: 1000, res: 0.5, edge: 0.45, atk: 0.55, tongue: 0.3, dyn: 0.6, scoop: 0.05, vdelay: 0.6, drift: 0.32 },
  },
  "trombone": {
    d: "the trumpet's body an octave down, peaks at 520Hz and 1.5kHz, with the slide's scoop into the note",
    kind: "lips", tone: 0.45, air: 0.2, vib: 0.35, rel: 0.3,
    p: { f1: 520, f2: 1500, res: 0.5, edge: 0.5, atk: 0.42, tongue: 0.5, dyn: 0.7, scoop: 0.25, vdelay: 0.45, vrate: 0.4, drift: 0.37 },
  },
  "tuba": {
    d: "the bottom of the brass: a peak at 230Hz, dark, a broad attack, steady. For bass lines an octave or two under middle C",
    kind: "lips", tone: 0.3, air: 0.3, vib: 0.1, rel: 0.3,
    p: { f1: 230, f2: 600, res: 0.5, edge: 0.5, atk: 0.5, tongue: 0.45, dyn: 0.55, scoop: 0.05, vdelay: 0.7, drift: 0.32 },
  },
  "brass section": {
    d: "four players on every note, spread wide and a few cents apart: trumpets and trombones together",
    kind: "lips", tone: 0.5, air: 0.2, vib: 0.25, rel: 0.3,
    p: { f1: 1000, f2: 2200, res: 0.5, edge: 0.5, atk: 0.36, tongue: 0.7, dyn: 0.75, scoop: 0.1, vdelay: 0.5, players: 4, detune: 0.45, spread: 0.7, drift: 0.4 },
  },
  "horn stabs": {
    d: "the section hit hard and let go: a hard tongue, the level dropping straight after it, and a fall off the end of every note",
    kind: "lips", tone: 0.55, air: 0.2, vib: 0.1, rel: 0.3,
    p: { f1: 900, f2: 2200, res: 0.5, edge: 0.55, atk: 0.3, tongue: 0.9, dyn: 0.85, swell: 0.2, scoop: 0.1, fall: 0.35, vdelay: 0.8, players: 4, detune: 0.5, spread: 0.7, drift: 0.4 },
  },
  "low brass": {
    d: "three players low down, trombones and a tuba: the peak at 350Hz, dark until pushed",
    kind: "lips", tone: 0.38, air: 0.22, vib: 0.15, rel: 0.35,
    p: { f1: 350, f2: 900, res: 0.5, edge: 0.5, atk: 0.48, tongue: 0.5, dyn: 0.7, scoop: 0.1, vdelay: 0.6, players: 3, detune: 0.4, spread: 0.6, drift: 0.4 },
  },
  "flute": {
    d: "a jet: nearly a sine with the air around it, a chiff as it speaks, a vibrato that is mostly breath",
    kind: "jet", tone: 0.5, air: 0.55, vib: 0.6, rel: 0.3,
    p: { f1: 800, f2: 2000, res: 0.25, edge: 0.3, atk: 0.5, tongue: 0.45, dyn: 0.5, scoop: 0, vdelay: 0.3, vrate: 0.5, drift: 0.37 },
  },
  "piccolo": {
    d: "the small flute: brighter, less air, for the top two octaves",
    kind: "jet", tone: 0.62, air: 0.45, vib: 0.5, rel: 0.25,
    p: { f1: 1700, f2: 3500, res: 0.25, edge: 0.3, atk: 0.44, tongue: 0.5, dyn: 0.5, scoop: 0, vdelay: 0.3, vrate: 0.55, drift: 0.32 },
  },
  "breathy flute": {
    d: "a low flute blown gently: dark, as much air as note, no tongue",
    kind: "jet", tone: 0.4, air: 0.9, vib: 0.55, rel: 0.4,
    p: { f1: 600, f2: 1600, res: 0.25, edge: 0.3, atk: 0.58, tongue: 0.2, dyn: 0.45, scoop: 0, vdelay: 0.3, vrate: 0.4, drift: 0.42 },
  },
  "pan flute": {
    d: "a stopped pipe: odd harmonics only, a lot of air, a strong chiff on every note",
    kind: "jet", tone: 0.45, air: 0.85, vib: 0.35, rel: 0.3,
    p: { bore: 0, f1: 800, f2: 2000, res: 0.2, edge: 0.35, atk: 0.42, tongue: 0.7, dyn: 0.5, scoop: 0.1, vdelay: 0.4, drift: 0.42 },
  },
  "recorder": {
    d: "a fipple flute: clean and plain, little air, hardly any vibrato, hardly any dynamics",
    kind: "jet", tone: 0.45, air: 0.25, vib: 0.15, rel: 0.2,
    p: { bore: 0.8, f1: 900, f2: 2200, res: 0.2, edge: 0.35, atk: 0.36, tongue: 0.5, dyn: 0.3, scoop: 0, vdelay: 0.6, drift: 0.27 },
  },
  "shakuhachi": {
    d: "bamboo, blown across the end: all the air, a hard chiff, a long scoop up into the note and a wide late vibrato",
    kind: "jet", tone: 0.5, air: 1, vib: 0.7, rel: 0.45,
    p: { f1: 700, f2: 1800, res: 0.3, edge: 0.35, atk: 0.5, tongue: 0.8, dyn: 0.8, scoop: 0.6, vdelay: 0.5, vrate: 0.35, drift: 0.52 },
  },
  "bottle": {
    d: "a breath across a bottle: one dark note inside a lot of air",
    kind: "jet", tone: 0.25, air: 0.9, vib: 0, rel: 0.3,
    p: { bore: 0, f1: 400, f2: 1200, res: 0.15, edge: 0.2, atk: 0.55, tongue: 0.5, dyn: 0.4, scoop: 0, drift: 0.42 },
  },
};

export const BREATH_TONE_NAMES = Object.keys(BREATH_TONES);

/** One line saying what an instrument is. @param {string} name */
export function breathToneDescription(name) { return BREATH_TONES[name]?.d ?? ""; }

/**
 * An instrument as a complete set of track params: the exciter, every panel
 * control and the four track sliders.
 * @param {string} name
 * @returns {Record<string, number|string>|null}
 */
export function breathTone(name) {
  const v = BREATH_TONES[name];
  if (!v) return null;
  const out = { ...BREATH_DEFAULTS, brtkind: v.kind };
  for (const [k, val] of Object.entries(v.p)) out[`brt${k}`] = k === "f1" ? breathF1(val) : k === "f2" ? breathF2(val) : val;
  out.harm = v.tone; out.timb = v.air; out.morph = v.vib; out.decay = v.rel;
  return out;
}

// ---- granular (voices.js) ---------------------------------------------------
// Musical division → beats (quarter note = 1 beat) for beat-synced grain rate.
export const GRAN_RATE_BEATS = {
  "1/64": 1 / 16, "1/32t": 1 / 12, "1/32": 1 / 8, "1/16t": 1 / 6, "1/16": 1 / 4,
  "1/8t": 1 / 3, "1/8": 1 / 2, "1/4t": 2 / 3, "1/4": 1, "1/2t": 4 / 3, "1/2": 2,
  "1bar": 4, "2bar": 8, "4bar": 16, "8bar": 32,
};

// gspeed is the play-head rate as a plain multiplier (1 = the sample's own
// speed). Sessions written before it went bipolar stored 0..1 for 0..2× —
// migrateGranularParams() converts those on load.
export const GRAN_DEFAULTS = {
  gplay: "fixed", gspeed: 1, gpitch: 0, gloop: "fwd", gwindow: 0.15, gjitter: 0.1,
  gdetune: 0, gpan: 0.3, gpattern: "none", gsync: false, grate: "1/16",
};

// Speed and pitch are signed, but automation lanes and the mod matrix both
// speak 0..1, so they convert through here — a lane sweeping 0→1 covers exactly
// the same ground as dragging the slider end to end.
// The rest of the grain controls are 0..1 sliders already, but they go through
// the same conversion so every mod/automation path is one code path.
export const GRAN_MOD_RANGE = {
  gspeed: [-2, 2], gpitch: [-24, 24],
  gwindow: [0, 1], gjitter: [0, 1], gdetune: [0, 1], gpan: [0, 1],
};
/** 0..1 → the param's own units. @param {string} key @param {number} v */
export function granFromUnit(key, v) {
  const [lo, hi] = GRAN_MOD_RANGE[key];
  return lo + Math.max(0, Math.min(1, Number(v) || 0)) * (hi - lo);
}
/** The param's own units → 0..1. @param {string} key @param {number} x */
export function granToUnit(key, x) {
  const [lo, hi] = GRAN_MOD_RANGE[key];
  return Math.max(0, Math.min(1, ((Number(x) || 0) - lo) / (hi - lo)));
}

// Granular params the track group / WAV modal drive, in UI order. The lists in
// render.js, session.js and stepEditor.js walk these.
export const GRAN_NUM_KEYS = ["gspeed", "gpitch", "gwindow", "gjitter", "gdetune", "gpan"];
export const GRAN_SEL_KEYS = ["gplay", "gloop", "gpattern", "grate"];

// ---- what each engine sounds like -----------------------------------------------
//
// describe_engine says what every knob does; this says what the engine is FOR,
// in musical terms, so an agent picks by sound rather than by the first key in
// the list. Read by songBuilder.describeEngine (as `character`) and
// list_engines (as `sound` and `kind`), and summarised in the compose guide.
//
//   kind     how recorded it sounds, from most to least:
//            "recorded" (a real recording), "modelled" (a physical or circuit
//            model that behaves like a played instrument), "analog" (a synth
//            with drift, a filter and an envelope of its own), "digital" (fm,
//            wavetable or resonator: clean and exact by nature), "raw" (a bare
//            oscillator with little shaping: needs the track's filter, an
//            envelope and the rack, or it sounds like a video game), "drum",
//            "utility".
//   basedOn  the instrument it is modelled on, where there is one, and where
//            ours differs: a model knows the real one's records and habits.
//   sound    what it sounds like.
//   use      what it is good at, and where it belongs.
//   human    the settings that make it sound played and produced.
//   cheap    what makes it sound like a computer or a game.
/** @type {Record<string, { kind: string, sound: string, use: string, human: string, cheap: string }>} */
export const ENGINE_CHARACTER = {
  "plaits:0": { kind: "raw", sound: "two detuned oscillators, a variable square and a saw: the plain analog-synth starting point", use: "chiptune leads, quick sketches, a buzzy layer under something richer", human: "the track filter well closed with an envelope, glide, chorus and a little drive, velocity on every note", cheap: "a bare square lead, short equal notes, no filter: the single most game-like sound in the app. For a synth lead reach for dm:ladder, dm:oracle or dm:contagion first" },
  "plaits:1": { kind: "raw", sound: "a wavefolder: soft and hollow at rest, metallic and buzzy as timb folds it", use: "west-coast bleeps and plucks, aggressive leads, a moving texture under a lane on timb", human: "a lane or LFO on timb so the tone moves, a short envelope, delay on a bus", cheap: "a static fold on every note, played as a sustained lead" },
  "plaits:2": { kind: "digital", sound: "two-operator fm: bells, glassy tines, clangs and metallic bass", use: "metallic stabs, idm blips, an inharmonic hit, screeches", human: "velocity driving the brightness, short notes with long reverb, a slow lane on the ratio", cheap: "fixed ratio and index for the whole song; as a melody it reads as a ringtone. dm:hexop is the fuller fm instrument" },
  "plaits:3": { kind: "digital", sound: "granular formants: vocal, nasal, buzzing and swarming", use: "textures, eerie vocal-like drones, glitch beds", human: "slow lanes on timb and morph, low in the mix, reverb", cheap: "used as a lead melody" },
  "plaits:4": { kind: "digital", sound: "additive harmonics: drawbar organ to hollow flute, very clean", use: "organ pads, soft background tones, a sine-like sub layer", human: "a slow LFO on timb, chorus, a gentle attack", cheap: "dry and unmoving, it sounds like a test tone" },
  "plaits:5": { kind: "digital", sound: "wavetable scanning: digital, glassy and shifting", use: "evolving digital pads, modern bass layers, idm", human: "lanes on timb and morph so the table moves, filter and chorus", cheap: "a parked wavetable played as a lead" },
  "plaits:6": { kind: "digital", sound: "a string machine: one note plays a whole chord, slightly organ-like", use: "quick chord pads, rave and trance chord stabs, ambient beds", human: "a slow attack, chorus and a long reverb, the track filter breathing", cheap: "short dry stabs with no envelope" },
  "plaits:7": { kind: "digital", sound: "robotic speech synthesis, a talking computer", use: "a vocoder-like hook, a robot voice, a scratch-like chop", human: "short words, effects on a bus, used as a feature rather than a part", cheap: "as a lead or a sung vocal: use dm:vox to sing" },
  "plaits:8": { kind: "digital", sound: "a swarm of eight detuned saws, wide and buzzing", use: "supersaw-ish pads and big stabs, noisy rises", human: "the track filter with an envelope, sidechain from the kick, reverb", cheap: "dry, unfiltered and full volume; dm:contagion with unison is the better supersaw" },
  "plaits:9": { kind: "utility", sound: "filtered noise, from hiss to a whistling resonant band", use: "risers, sweeps, wind, hiss beds, snare layers", human: "a cutoff lane for a riser, low level, reverb", cheap: "unshaped noise left on" },
  "plaits:10": { kind: "digital", sound: "dust and particles through a resonator: crackle, drips, rain", use: "texture, crackle beds, glitch ear candy", human: "quiet, panned, in the background", cheap: "featured up front" },
  "plaits:11": { kind: "modelled", sound: "a plucked string model: harp, koto, a muted pluck, struck metal at extremes", use: "harp arpeggios, plucked ostinatos, delicate melodies", human: "velocity varying, notes ringing their length, reverb on a bus; for guitar, use inst:guitar-nylon, inst:guitar-acoustic or dm:guitar instead", cheap: "fast equal-velocity runs" },
  "plaits:12": { kind: "digital", sound: "a modal resonator: struck bars, bells, a music box, wood blocks and small metal", use: "sparing: a bell, a music box, a mallet colour, a click in a glitch track. It is a sound effect more than an instrument", human: "few notes, uneven velocities, long reverb, space around it", cheap: "using it as the go-to melody, hook, pluck or arp: it reads instantly as a toy or a game chime. For a mallet choose dm:hexop/marimba, for a bell dm:hexop/bell, for a pluck inst:guitar-nylon or plaits:11, for a melody a real lead" },
  "plaits:13": { kind: "drum", sound: "a synthetic bass drum, tunable, drive on harm", use: "a quick electronic kick", human: "velocity accents, a little drive", cheap: "dm:siege or a sampler kit is better for a featured kick" },
  "plaits:14": { kind: "drum", sound: "a synthetic snare, tone against noise", use: "electronic snares and rims", human: "ghost notes at o, accents at X", cheap: "every hit the same; dm:lancet is the fuller snare" },
  "plaits:15": { kind: "drum", sound: "a synthetic hi-hat, closed to open on morph", use: "electronic hats", human: "alternate x and o, swing", cheap: "equal-velocity sixteenths; dm:halo is the fuller cymbal" },

  "dm:808-kick": { kind: "drum", sound: "the 808 bass drum: a long tuned boom", use: "hip hop, trap, electro, miami bass, house", human: "tune it to the key, drive a touch, velocity accents", cheap: "nothing much: it is the record" },
  "dm:808-snare": { kind: "drum", sound: "the 808 snare: a thin tone and a hiss", use: "electro, hip hop, 80s pop", human: "snappy balanced, ghost notes", cheap: "flat velocity" },
  "dm:808-chat": { kind: "drum", sound: "the 808 closed hat: short, metallic, tick", use: "hip hop, trap rolls, electro", human: "velocity swells, ratchets that start soft", cheap: "machine-gun equal sixteenths" },
  "dm:808-ohat": { kind: "drum", sound: "the 808 open hat: a short sizzle", use: "offbeat lifts", human: "on offbeats, not every bar", cheap: "on every offbeat all song" },
  "dm:808-clap": { kind: "drum", sound: "the 808 clap: a dry spread clap", use: "backbeats in electro, house, hip hop", human: "layered with a snare, a short reverb", cheap: "fine as it is" },
  "dm:808-cowbell": { kind: "drum", sound: "the 808 cowbell: two detuned squares, a clank", use: "electro, miami bass, phonk melodies, latin accents", human: "sparse, accented", cheap: "on every step" },
  "dm:909-kick": { kind: "drum", sound: "the 909 kick: punchy with a beater click", use: "house, techno, trance", human: "a touch of drive, sidechain other parts to it", cheap: "fine as it is" },
  "dm:909-snare": { kind: "drum", sound: "the 909 snare: bright, noisy, cracking", use: "house fills, trance rolls, techno", human: "rolls that rise in velocity", cheap: "flat velocity rolls" },
  "dm:909-chat": { kind: "drum", sound: "the 909 closed hat: crisp sampled metal", use: "house and techno hat lines", human: "x and o alternating, swing", cheap: "equal sixteenths" },
  "dm:909-ohat": { kind: "drum", sound: "the 909 open hat: the offbeat sizzle of house", use: "offbeats in house, techno, trance", human: "a little velocity movement", cheap: "fine as it is" },
  "dm:909-clap": { kind: "drum", sound: "the 909 clap: a bright layered clap", use: "house and techno backbeats", human: "a short room reverb, a flam before a drop", cheap: "fine as it is" },

  "dm:poly-saw": { kind: "raw", sound: "a bare polyphonic sawtooth with a plain envelope: no filter, no detune, no movement", use: "a quick stab only when the track filter and rack are set on it", human: "close the track filter and give it an envelope, chorus, a little drive, sidechain; better, use dm:oracle or dm:contagion", cheap: "used as it comes: a dry saw sounds like a computer demo" },
  "dm:fm-bell": { kind: "raw", sound: "a simple two-operator fm bell with a fixed patch", use: "a quick bell accent", human: "reverb, sparse notes; better, dm:hexop/bell", cheap: "as a melody or arp it sounds like a ringtone" },
  "dm:pad": { kind: "raw", sound: "a plain AM synth pad with a slow envelope, thin and static", use: "a placeholder pad", human: "chorus, filter movement and reverb; better, dm:aurora/first light, dm:oracle/warm pad, dm:oracle/strings or dm:drift", cheap: "left as it is under a song: thin and synthetic" },
  "dm:contagion": { kind: "analog", basedOn: "Access Virus: two filters with saturation between; no wavetables, hypersaw or built-in effects", sound: "a virtual analog powerhouse: two oscillators, two multimode filters with saturation between, unison to 8 for the supersaw", use: "supersaw chords and leads, trance, reese and neuro basses, plucks", human: "unison on with detune, the filter envelope doing the pluck, lanes on cutoff, chorus and reverb", cheap: "unison off with a bare pulse and no filter movement" },
  "dm:drift": { kind: "analog", basedOn: "Roland Juno: one DCO, sub, noise and the chorus", sound: "a chorused DCO poly: warm pulse, square sub, noise, a filter with its own envelope in every voice (drfcut, drfreso, drfenv; wide open until set), a built-in chorus, 80s", use: "80s pads and stabs, synthpop, house chords, grime leads", human: "chorus up, a slow pwm, the voice filter half closed and opening on each note", cheap: "chorus off with a narrow pulse and the filter wide open: bare and video-gamey" },
  "dm:snarl": { kind: "analog", basedOn: "Arturia MiniBrute: but four voices", sound: "an aggressive mono-ish synth: saw, ultrasaw, pwm pulse, a metallic fold, sub, soft clip, a dirty lp / bp / hp filter in every voice (snfcut, snfdrive; wide open until set)", use: "growling basses, screaming leads, techno and electro riffs", human: "snfcut down with its envelope moving, snfdrive, delay", cheap: "a raw pulse with nothing moving" },
  "dm:drone": { kind: "digital", basedOn: "Grone drone synth, with a Clouds-style grain stage", sound: "an equation oscillator into a screaming filter, a reverse delay and a granular cloud, notes latching on", use: "ambient, drone and dark ambient songs, where the held texture is the point; not a stock background layer for a song with a beat", human: "slow lanes on the filter and cloud, presets as a start", cheap: "as a melodic lead: it is a texture machine" },
  "dm:bass": { kind: "modelled", sound: "an electric bass rig: a stiff wound string, pickups, a compressor, an amp and a cab; fingers, picks and slap", use: "any bass that should sound played: funk, soul, rock, reggae, disco, jazz, pop", human: "ghost notes (velocity at or under 0.1), ties for hammer-ons and slides, bsfnoise for finger noise, notes held, a preset", cheap: "every note the same velocity and length" },
  "dm:guitar": { kind: "modelled", sound: "an electric guitar rig: six strings, a pickup, an amp, a cab and feedback; chords strummed, hammer-ons, vibrato, sympathy", use: "rock, funk, surf, blues, indie, metal, psych, any electric guitar", human: "a tone preset, chords left to ring, gtvib for vibrato, gtsymp for sympathetic strings, gtfnoise for finger squeaks, dead notes for chk", cheap: "single equal notes on a grid with no amp drive" },
  "dm:halo": { kind: "drum", sound: "a cymbal synthesizer: hats, rides, crashes, chinas, a gong, a shaker", use: "every hat and cymbal in any electronic style", human: "hlovary for per-hit variation, hlochoke so one track is a played hat", cheap: "equal-velocity sixteenths with hlovary at zero; the modal model, gong or ride bell in techno or house, where the metal model is the sound" },
  "dm:hexop": { kind: "digital", basedOn: "Yamaha DX7: its 32 algorithms; the presets here are our own, not its ROM voices, and each operator has a plain ADSR", sound: "a six-operator fm synth: electric piano, bass, bells, brass, marimba, organ, pads", use: "80s keys and basses, bells, mallets, organ, brass stabs", human: "a preset, velocity driving brightness (it does, through the modulators), chorus and reverb", cheap: "the init patch, or fm brass as a melody played dry" },
  "dm:ladder": { kind: "analog", basedOn: "Moog Grandmother: but it can also play chords (ldrmode)", sound: "a two-oscillator semi-modular after the moog grandmother: hard sync, linear fm, a mixer that overloads, the 24dB ladder, one ADSR, a modulation section on a wheel, a spring reverb", use: "fat basses, singing glide leads, sync leads, g-funk whines, pulse strings, analog brass, sample and hold burble", human: "a preset first (grand bass, funk lead, vibrato lead, sync lead), leads between C3 and C5, ldrmode mono with the track glide on tied notes, the filter half shut with the envelope opening it a little (morph 0.2..0.4, timb under 0.4, ldrsus 0.5 or more), vibrato as ldrmod 0.5 with ldrpitchamt about 0.06, ldrspring 0.1..0.3 on a lead", cheap: "a lead in octave 5 or above with the filter open, which beeps like a toy; the modulation deep on the pitch (ldrmod x ldrpitchamt over 0.1 swings notes by more than a semitone, a siren); poly mode with no glide; a bare square; a deep envelope onto a resonant filter (morph and timb both 0.5 or more with ldrsus low), which twangs on every long note and goes pew on every short one; the track glide up on a line of untied notes, which slides into each of them" },
  "dm:lancet": { kind: "drum", sound: "a snare synthesizer with seven models, from analog to physical to a granular rattle: tight, crushed, metallic or distorted hits", use: "the snare in any electronic kit, claps, rims, industrial metal hits", human: "lncdyn up so ghost notes are quieter and softer, lncrtimbre and lncrlevel around 0.2 so no two hits match", cheap: "one velocity and the randomizer off" },
  "dm:manifold": { kind: "digital", basedOn: "ASM Hydrasynth: the plan only (wave scanning, chained mutators, two filters); its waves, patches and names are our own, with no internal LFOs or effects", sound: "a wave-scanning polysynth: two oscillators moving through banks of waves, each bent by two chained mutators, ring mod and two filters, eight voices", use: "evolving pads, glassy plucks and bells, vocal textures, sync leads, modern digital basses and keys; ambient, synthwave, electronica, film score", human: "a preset first, then movement: an LFO or lane on the scan (harm) or mutate (morph), mfdescan so each note travels through the waves, velocity varied (it opens the filter envelope), chorus or reverb", cheap: "a scan that never moves, or mutate parked at full with fm and sync both on: a static buzz" },
  "dm:trellis": { kind: "analog", basedOn: "the idea of the Orchid ORC-1: chords from single notes, a voicing dial, performance modes; the sounds are our own", sound: "a chord synth: one note becomes a whole voiced chord with a bass under it, on one of nine engines (analog, fm, reed piano, pulse, supersaw, organ, sync, plucked string, choir), held, strummed, harped, arpeggiated or stabbed", use: "pads, keys, strums, arps and stabs from a line of roots; a whole harmony on one track", human: "write ROOTS only, long, one per chord, and set the song's scale; a lane on harm to move the voicing between chords; trlext 7 or 9; slop or strum for hands", cheap: "a chord written on the step as well as on the panel; the same voicing for every chord; its bass on while another bass plays the same roots (set trlbmode off)" },
  "dm:creature": { kind: "digital", sound: "a flock: up to forty-eight tiny creatures a note, each calling over and over (a glass ping, a sliding chirp, a buzz of wings, a patter), gathering on the note or scattering from it", use: "texture with a pitch in it: rain, insects and birds behind a verse, a cloud that snaps into a chord, firefly pulses in time, glittering arps, a buzzing drone; ambient, downtempo, idm, folktronica, film", human: "a preset first; long notes, so they have time to gather; a lane or slow lfo on timb (the flock); cretime with cresync up to put them on the grid; mono and a slow cregather, so the flock flies between notes", cheap: "as the only thing carrying the tune while timb is low; two flocks at once in the same octave; panic left on all the way through" },
  "dm:gloss": { kind: "digital", sound: "the hyperpop synth: a detuned supersaw, rubber and metal FM, a sub and noise, with pitch bends, song-timed stutters, vowels and a multiband squash into a clipper", use: "hyperpop, bubblegum bass, digicore, pc music, future bass and hard edm: chorus chords, sliding toplines, bubble pops, blown-out 808s, stuttered chops and risers", human: "a preset first; three or four different ones at once, each doing one short thing; glsstut on a held note before a drop with glsclimb; a lane on glsvowel or harm; velocity, which opens the filter; rests, so the loud parts are loud", cheap: "every track at full squash all the way through; long chords of saws with nothing bending or chopping; a stutter on every note" },
  "dm:cartridge": { kind: "digital", sound: "a game console's sound chip: two pulse waves, a stepped 4-bit wave, shift-register noise, sixteen steps of volume, and the arps, sweeps and echo that go with them", use: "chiptune, game soundtracks, bitpop, hyperpop and electro hooks: leads, chord arps, basses and whole chip drum kits", human: "a preset first; crtarp chord with the chord written on the step, so one voice races through it; delayed vibrato on long notes; crtecho in place of a reverb; a lane on harm to change the pulse width by section", cheap: "in a genre that is not after a game sound; a chord held in poly mode with no arp, where three square waves just buzz; vibrato on from the first instant of every short note" },
  "dm:hellsine": { kind: "digital", sound: "a sine wave torn through a pedal chain: folded, fuzzed, crushed, fed back and gated; from a clean sub to a screaming wall", use: "industrial and metal synth bass, djent-style chugs under guitars, aggressive game and film score riffs, dives into a drop", human: "a preset first, hsnmode mono with the track glide on tied notes, the gate up so stops are silent, hsndive on the first note of a phrase, velocity varied (it drives the chain harder)", cheap: "drive and fold at zero (a bare sine), or everything at full on every track at once: one wall of mush" },
  "dm:aurora": { kind: "digital", sound: "the pad synth: two morphing wavetable layers (analog, strings, vocal, glass, sweep) in a drifting swarm, tuned air, a warm stereo filter, swells drawn to the length of the note, its own ensemble and shimmering space", use: "lush pads, swells into a drop, reverse chords before a downbeat, cinematic and ambient beds, string and choir pads", human: "a preset first; long tied notes, a bar or more, chords spread between C3 and C5; aurshape hairpin or reverse for a swell that lands on the bar; slow lanes on the wave and the brightness; aurspace lower when the rack or a bus already has a reverb", cheap: "short steps with a long release (everything smears); space, shimmer and air all high under a busy mix; close triads in octave 5" },
  "dm:oracle": { kind: "analog", basedOn: "Sequential Prophet-6: no filter inside the voice (use the track's), no sync, poly mod or unison", sound: "a poly analog after the prophet: two morphing VCOs with slop, a sub, drive and chorus", use: "warm pads, strings, brass, keys, chords in almost any genre", human: "orcslop up for analog drift, orcchorus for width, a preset, chords voiced between C3 and C5 with notes spread rather than stacked tight", cheap: "slop and chorus at zero; close triads up in octave 5, which sound like a toy organ" },
  "dm:siege": { kind: "drum", sound: "the bass drum synth: a sine with a pitch envelope and a drive after it, from a clean thud to a distorted industrial rumble", use: "techno, industrial, house, hard dance and trap kicks, rumbles", human: "tune it, sgefloor under 1 so velocity matters, a preset", cheap: "fine as it is" },
  "dm:leviathan": { kind: "digital", basedOn: "Native Instruments Massive: the plan only (wavetable oscillators, a modulation oscillator, feedback, two filters, a synced stepper); its tables, patches and names are our own", sound: "a huge modern wavetable synth: growling, talking and tearing basses that wobble in time, wide saw leads, stabs and moving pads", use: "dubstep, drum and bass, electro house, trap and film score; one bass that carries a drop", human: "a different lvnrate or a lane on it per phrase, stepped lanes on harm, velocity, gaps between the growls", cheap: "the same eighth note wobble for the whole song, or two of them at once" },
  "dm:foundry": { kind: "digital", basedOn: "Elektron Monomachine: the plan only (one mono voice, swappable machines, a base and width filter, sample rate reduction); its machines, waves, patches and names are our own, and its LFOs, locks and delay are the studio's", sound: "a cold, precise digital mono synth with eight characters: saw swarm, pulse, one-finger chords, synced chip, digital waves, fm, struck fm, a robot throat, all through a sliding band filter", use: "electro, IDM, techno and synth pop basses, leads and stabs; lines whose sound changes on every step", human: "lanes on shape, edge and the filter base so no two steps match, ties for slides, velocity", cheap: "a static swarm with nothing moving, or rate reduction on every track" },
  "dm:squall": { kind: "drum", sound: "an analog and digital hybrid drum voice: two oscillators and two digital hits through a resonant ladder with feedback, then drive and squash. Kicks, snares, hats, toms, zaps, basses and stabs from one engine", use: "a whole kit that sounds like one machine, a track a drum; electro, techno, hip hop, synth pop; punchy basses and stabs", human: "velocity opens the filter as well as the level (squvel), a little squslop so no two hits match", cheap: "the same patch on every track, or squash and drive both full" },
  "dm:silverbox": { kind: "analog", basedOn: "Roland TB-303: the same filter, accent and slide", sound: "the acid box: a saw or square through a squelching diode ladder with accent and slide", use: "acid lines, techno basses, squelchy hooks", human: "accents (velocity over 0.6), slides (ties), lanes on cutoff and resonance that move every section", cheap: "no accents, no slides, a parked filter" },
  "dm:sub": { kind: "analog", sound: "the sub bass: an 808, a pure sine, a reese, a drill slide, with harmonics that make it heard on small speakers", use: "808 bass, trap and drill slides, dub and house subs, reese", human: "drive so it is heard on a phone, glide on legato notes, a preset", cheap: "a pure sine with no drive: inaudible on most speakers" },
  "dm:tines": { kind: "digital", basedOn: "Rhodes electric piano", sound: "an fm electric piano with a chorus, velocity making it bark", use: "soul, r&b, lo-fi, house and jazz chords", human: "real velocity variation, chords held, a little cassette or vinyl", cheap: "equal velocities: it loses the bark that makes it a piano" },
  "dm:breath": { kind: "modelled", sound: "wind instruments: saxes, clarinet, oboe, bassoon, trumpet, trombone, french horn, tuba, flutes, and sections of them, with breath, tongue, scoops, falls and growl", use: "horn lines and stabs, a sax or trumpet lead, a tuba or bari sax bass, flute melodies, brass pads", human: "a preset first; velocity is loudness AND brightness, so vary it; tie notes to slur them; brtscoop and brtfall on a lead, brtplayers 3-4 for a section", cheap: "every note at one velocity, or a solo sax playing six-note chords" },
  "dm:vox": { kind: "modelled", sound: "a singing voice: glottis, formants, consonants, a choir; it can sing words", use: "hooks, choirs, oohs and aahs, chants, a sung lyric", human: "sngtext with real syllables, sngvib and sngdrift up, notes held, a preset", cheap: "a robot choir as the main vocal of a warm genre" },
  "dm:granular": { kind: "recorded", sound: "a grain cloud read from a sample or a bundled texture", use: "ambient beds, frozen textures, glitch", human: "slow lanes on position and spray, reverb", cheap: "short grains on a melody" },
  "wt:akwf": { kind: "raw", sound: "single-cycle wavetables, morphable: anything from a sine to a buzzy chip wave", use: "digital and chip tones, a morphing layer", human: "the track filter and an envelope, chorus, a lane on the scan", cheap: "a bare single-cycle wave played as a lead" },
  "inst:guitar-acoustic": { kind: "recorded", sound: "a sampled steel-string acoustic guitar", use: "folk, singer-songwriter, pop strums, la pompe", human: "strums on chords, velocity varied, notes ringing", cheap: "fast single-note runs at one velocity" },
  "inst:guitar-nylon": { kind: "recorded", sound: "a sampled classical nylon guitar", use: "bossa, flamenco, lo-fi, trap melodies, ballads", human: "chords strummed gently, velocity and timing loose", cheap: "machine-gun arpeggios" },
  "inst:guitar-electric": { kind: "recorded", sound: "a sampled clean electric guitar", use: "clean jazz, funk and pop parts, chord stabs", human: "the rack for amp colour, velocity varied", cheap: "dry equal hits" },
  "inst:bass-electric": { kind: "recorded", sound: "a sampled picked electric bass", use: "rock, pop and funk bass that should sound recorded", human: "velocity varied, rests, notes held", cheap: "a note on every step" },
  sampler: { kind: "recorded", sound: "a sample: the bundled drum kits (three acoustic kits among them) or an upload", use: "acoustic drums, breaks, any recorded sound", human: "one acoustic kit per song, ghost notes, ride and hat carrying the time", cheap: "mixing kits from different rooms" },
  midi: { kind: "utility", sound: "no sound here: notes go out to a MIDI device", use: "driving external hardware", human: "", cheap: "" },
  bus: { kind: "utility", sound: "no instrument: a summing track other tracks route into", use: "a shared reverb or delay room, group compression", human: "put the parts in one room on it", cheap: "" },
};

/** An engine's character, or null. @param {string} key */
export function engineCharacter(key) { return ENGINE_CHARACTER[key] || null; }

const HEXOP_PRESET_DESCRIPTIONS = {
  init: "one sine carrier with a light modulator: a blank voice to build from, not a sound to use",
  "e.piano": "the 80s fm electric piano: a bark on the attack from a high-ratio modulator, a warm tine underneath, brighter the harder it is hit",
  bass: "a punchy fm bass with feedback grit: slap-like and present, for 80s pop, funk and house",
  bell: "inharmonic bells with a long tail: tubular bells, glass, a celesta; sparse notes and reverb",
  brass: "fm brass whose spectrum opens after the note: stabs and swells, 80s and new jack swing",
  marimba: "a wooden mallet: a quick knock that decays fully, for afro, latin and gentle hooks",
  organ: "a drawbar organ: six operators tuned in octaves and fifths, sustaining, for gospel, house and soul",
  pad: "a detuned feedback pad that opens slowly: soft 80s and ambient chords",
};
/** @param {string} name */
export function hexopPresetDescription(name) { return HEXOP_PRESET_DESCRIPTIONS[name] || ""; }
