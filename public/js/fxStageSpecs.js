// ---- The worklet stages, as data ---------------------------------------------
// Fourteen rack stages share one path through the app (workletStages.js): each is
// an AudioWorklet node inside the rack's linear wet/dry crossfade, every knob a
// 0..1 k-rate AudioParam, every select a message. What each one IS lives here,
// once: its knobs (default, label, what it does), its selects, whether it takes
// the transport's step clock or the track's notes, its colour. Everything else
// (the panel row, the LFO and automation targets, the right-click menu, the
// song builder's checks, the rack's nodes) is made from this table.
//
// No imports, so the song builder and the tests read it from Node.
//
// Knob and select names are lowercase letters only: fxLanePath and the copy
// keys ("tapestop#2") parse them with [a-z]+.

export const WORKLET_STAGE_SPECS = {
  distortion: {
    label: "distortion", color: "#ff8a80",
    tip: "the distortion early 2000s sequencers came with: five models, from a soft crunch to all-out evil",
    knobs: {
      input:   [0.875, "input",   "how much of the track goes in, -24 to 0 dB. Less in is less distortion"],
      drive:   [0.25,  "drive",   "the amount of distortion. The level is made up as it goes, so it gets dirtier more than louder"],
      contour: [0.25,  "contour", "a lowpass with a slight peak after the distortion: zero is all the fizz, up is darker and woollier"],
      output:  [0.875, "output",  "the output level, -24 to 0 dB"],
    },
    selects: {
      model: [["soft", "crunchy", "dirty", "wracky", "evil"], "crunchy", "model",
        "five circuits: soft rounds off, crunchy leans to one side like a tube, dirty clips flat, wracky folds the wave back on itself, evil adds an octave and tears"],
      shape: [["linear", "non-linear 1", "non-linear 2"], "non-linear 1", "shape",
        "how much of the signal the distortion reaches: linear leaves the quiet parts be, non-linear 1 and 2 pull them up into it, 2 the strongest"],
    },
  },
  overdrive: {
    label: "overdrive", color: "#e57373",
    tip: "a small guitar amp in a box, after the overdrive early 2000s sequencers came with: six styles, a three-band tone and a speaker",
    knobs: {
      drive:  [0.46, "drive",  "how hard the amp is pushed. The level is made up as it goes, so it gets dirtier more than louder"],
      bass:   [0.5,  "bass",   "the bottom after the drive, fifteen dB either way"],
      mid:    [0.5,  "mid",    "the middle after the drive, fifteen dB either way"],
      hi:     [0.5,  "hi",     "the top after the drive, fifteen dB either way"],
      input:  [0.5,  "input",  "the level going into the amp, fifteen dB either way: down cleans it up"],
      output: [0.5,  "output", "the level coming out, fifteen dB either way"],
    },
    selects: {
      style: [["vocal", "smooth", "crunch", "bite", "heavy", "blown"], "vocal", "style",
        "six amps: vocal has a hump in the mids, like a mouth, smooth is round, crunch leans like a tube, bite clips flat and tight, heavy is two stages, blown is a torn speaker"],
      speaker: [["on", "off"], "on", "speaker", "the speaker cabinet after the amp: on rolls off the fizz and the rumble, off is the bare amp, bright and raw"],
    },
  },
  mutant: {
    label: "mutant", color: "#b2ff59", clock: true,
    tip: "a stereo analog filter box from the 90s: a resonant lowpass and a level on each side, moved by the track's own loudness and by an LFO",
    knobs: {
      cutoff:  [0.35, "cutoff",  "where the filter rests, 30 hz to 18 khz, before the envelope and the lfo move it"],
      reso:    [0.55, "reso",    "the peak at the cutoff. Near the top it whistles by itself, until the track goes quiet"],
      drive:   [0.2,  "drive",   "how hard the track goes into the filter: warmer, then squashed"],
      sens:    [0.5,  "sens",    "how loud the track has to be to open the envelope all the way; up for a quiet track"],
      attack:  [0.15, "attack",  "how fast the envelope rises, half a millisecond to half a second"],
      release: [0.45, "release", "how long the envelope takes to fall, 10 ms to 3 seconds"],
      env:     [0.72, "env",     "how far the envelope moves the cutoff, eight octaves either way: the middle is none, below it louder is darker"],
      lfo:     [0.15, "lfo",     "how far the lfo moves the cutoff, up to four octaves either side"],
      rate:    [0.5,  "rate",    "the lfo's speed: a note value on sync, 0.03 to 30 hz free"],
      gate:    [0,    "env vca", "the envelope on the level: up, the track only sounds while the envelope is open"],
      trem:    [0,    "lfo vca", "the lfo on the level: a tremolo, or a chopper with the square"],
      width:   [0,    "width",   "the right side's lfo against the left's: together at zero, opposite at the top"],
    },
    selects: {
      follow: [["follow", "gate"], "follow", "envelope",
        "follow: the envelope traces the track's loudness. gate: it opens fully on every hit over the threshold and shuts under it, whatever the level"],
      shape: [["triangle", "saw up", "saw down", "square", "random"], "triangle", "lfo shape",
        "triangle sweeps, the saws ramp one way, square jumps, random holds a new value each cycle. The same song gets the same ones on sync"],
      sync: [["sync", "free"], "sync", "timing", "sync: the lfo runs in note values on the sequencer's grid. free: in hertz"],
      link: [["linked", "dual"], "linked", "sides", "linked: one envelope moves both sides. dual: each side follows its own"],
    },
  },
  tapestop: {
    label: "tape stop", color: "#c9a227", clock: true,
    tip: "the track slows to a halt like a tape machine switched off, and spins back up",
    knobs: {
      every:  [0.75, "every",  "how often it stops by itself: off, or every 1, 2, 4 or 8 bars, landing on the bar line"],
      length: [0.43, "length", "how long the stop takes, 1 to 16 steps, ending on the bar line"],
      curve:  [0.5,  "curve",  "how the tape slows: straight down, or holding speed and then dropping fast"],
      spin:   [0.3,  "spin",   "how long it takes to spin back up after the stop; zero cuts straight back in"],
      chance: [1,    "chance", "how often a stop it could make is made. The same song stops in the same places"],
      brake:  [0,    "brake",  "pull it past halfway to stop the tape now, let it back to spin up. For a lane, a pad or a hand"],
    },
    selects: {},
  },
  pump: {
    label: "pump", color: "#4fc3f7", clock: true,
    tip: "the volume shaped on the beat: a sidechain duck without a kick, or a trance gate",
    knobs: {
      depth:   [0.8, "depth",   "how far the shape pulls the level down"],
      rate:    [0.5, "rate",    "how long one pump is: a sixteenth to a bar"],
      attack:  [0.1, "attack",  "how soft the edges are: zero is hard, up is smooth"],
      release: [0.5, "release", "duck: how long the level takes to come back"],
      offset:  [0,   "offset",  "where in the beat the shape starts"],
    },
    selects: {
      shape: [["duck", "gate", "saw", "ramp", "trance"], "duck", "shape",
        "duck pulls down on the beat and lets go, gate cuts each beat in half, saw falls, ramp rises, trance chops sixteenths in a fixed pattern"],
    },
  },
  flanger: {
    label: "flanger", color: "#7adfc8",
    tip: "two analog delay lines swept against the track: jets and hollow whooshes, or a doubler with the long delay",
    knobs: {
      rate:   [0.06, "rate",   "how fast it sweeps: one pass in twenty seconds up to four a second"],
      depth:  [0.8,  "depth",  "how far the sweep travels; zero parks it wherever manual is"],
      manual: [0.3,  "manual", "where the delay sits: short and metallic at the bottom, long and full at the top. Sweep it by hand with depth down"],
      fbk:    [0.55, "fbk",    "regeneration: how much goes round again, up to a howl that takes seconds to die"],
      width:  [0.5,  "width",  "the right side's sweep against the left's: together at zero, crossing over at the top"],
      follow: [0,    "follow", "the track's own level pushes the sweep upwards, so louder notes whoosh further"],
    },
    selects: {
      mode:  [["flange", "double"], "flange", "delay", "flange: the short delay. double: the long one, for doubling and slapback"],
      phase: [["plus", "minus"], "plus", "phase", "plus rings on the harmonics; minus turns the delayed signal over, hollow and thinner in the bass"],
    },
  },
  resonator: {
    label: "resonator", color: "#b388ff", notes: true,
    tip: "tuned strings the track rings: drums become chords, noise becomes a pad in key",
    knobs: {
      decay:  [0.5, "decay",  "how long the strings ring"],
      bright: [0.5, "bright", "how much top the strings keep: low is a wooden thud, high a metal ring"],
      pitch:  [0.5, "pitch",  "the strings moved up or down, two octaves either way; the middle is no change"],
      spread: [0.5, "spread", "the strings spread across the stereo field"],
      drive:  [0.2, "drive",  "how hard the track strikes the strings, into a soft clip"],
    },
    selects: {
      tune:  [["notes", "fixed"], "notes", "tune", "notes: the strings play the track's own notes. fixed: they sit on C3 (and pitch)"],
      chord: [["unison", "octaves", "fifths", "major", "minor", "sus"], "octaves", "chord", "the strings stacked on each note"],
    },
  },
  harmonizer: {
    label: "harmonizer", color: "#81c784", notes: true, scale: true,
    tip: "two pitched copies of the track, in the song's key on its own notes",
    knobs: {
      first:  [0.625, "first",  "the first voice: a third, a fifth, an octave, up or down. In key, a scale step; fixed, semitones"],
      second: [0.75,  "second", "the second voice, the same way; the middle of the knob is off"],
      blend:  [0.5,   "blend",  "the balance between the two voices"],
      level:  [0.7,   "level",  "how loud the voices are against the track"],
      spread: [0.5,   "spread", "the voices pulled out to either side"],
      detune: [0.2,   "detune", "the voices a few cents out, for width"],
    },
    selects: {
      mode: [["key", "fixed"], "key", "mode",
        "key: the voices move in steps of the song's scale on the track's notes (a major scale when none is on). fixed: in semitones"],
    },
  },
  ott: {
    label: "ott", color: "#ff7043",
    tip: "three-band compression up and down at once: loud, dense and modern",
    knobs: {
      depth: [0.6, "depth", "how much of it there is"],
      time:  [0.5, "time",  "how fast it moves: low is snappy, high is smooth"],
      up:    [0.6, "up",    "upward: quiet sounds and tails pulled up"],
      down:  [0.6, "down",  "downward: loud sounds pushed down"],
      low:   [0.5, "low",   "the low band's level after it, six dB either way"],
      mid:   [0.5, "mid",   "the mid band's level after it"],
      high:  [0.5, "high",  "the high band's level after it"],
      out:   [0.5, "out",   "the output level, twelve dB either way"],
    },
    selects: {},
  },
  granulator: {
    label: "granulator", color: "#64dfdf", clock: true,
    tip: "the last few seconds of the track played back as a cloud of short grains: smears, stutters, frozen pads",
    knobs: {
      size:     [0.6,  "size",     "how long each grain is, 15 to 500ms: short buzzes and crackles, long smears"],
      density:  [0.65, "density",  "how many grains: 2 to 100 a second. On sync, the note value they land on"],
      position: [0.1,  "position", "how far back in the track the grains are read, up to two seconds. On sync, up to 16 steps"],
      spray:    [0.25, "spray",    "how far each grain strays from the position, and from an even spacing. On sync, it jumps back whole steps and shuffles the beat"],
      pitch:    [0.5,  "pitch",    "the grains moved up or down, two octaves either way, without changing speed; the middle is no change"],
      scatter:  [0.15, "scatter",  "how often a grain jumps by an octave or a fifth"],
      reverse:  [0.15, "reverse",  "how often a grain plays backwards"],
      width:    [0.6,  "width",    "the grains scattered across the stereo field"],
      fbk:      [0.2,  "fbk",      "the cloud recorded back over the track, so it builds up and pitched grains keep climbing"],
      freeze:   [0,    "freeze",   "pull it past halfway to hold the sound it has and play the cloud from that. For a lane, a pad or a hand"],
    },
    selects: {
      sync:  [["free", "sync"], "free", "timing", "free: a cloud at its own pace. sync: a grain on every note value, on the sequencer's grid"],
      shape: [["smooth", "pluck", "swell", "flat"], "smooth", "shape",
        "each grain's envelope: smooth fades both ends, pluck starts hard, swell ends hard, flat is a clean slice"],
    },
  },
  rotary: {
    label: "rotary", color: "#a1887f",
    tip: "a rotating speaker: a horn and a drum spinning, with the speed's ramp in between",
    knobs: {
      speed:   [0.5, "speed",   "zero stops the rotors, the middle is slow (chorale), the top fast (tremolo); they speed up and slow down as rotors do"],
      accel:   [0.5, "accel",   "how long the rotors take to change speed"],
      drive:   [0.2, "drive",   "the amp in front of the speaker"],
      balance: [0.5, "balance", "horn against drum: treble against bass"],
      doppler: [0.5, "doppler", "how much the pitch wobbles as the horn turns"],
      width:   [0.7, "width",   "how far apart the two mics are"],
    },
    selects: {},
  },
  tapeecho: {
    label: "tape echo", color: "#d9a066", clock: true,
    tip: "a tape loop with three playback heads: echoes that get darker and rougher each time round, and bend in pitch when the time moves",
    knobs: {
      time:    [0.875, "time",    "how far head 1 is from the record head: a note value on sync, 40 to 600ms free. Heads 2 and 3 are twice and three times as far. Turn it while it plays and the pitch bends, as the motor changes speed"],
      repeats: [0.45,  "repeats", "how much goes round again: one echo at zero, a long trail in the middle, and past nine tenths it runs away and howls until the track goes quiet"],
      drive:   [0.25,  "drive",   "how hot the tape is recorded: warmer, then squashed and crunchy, a little more on every pass"],
      tone:    [0.55,  "tone",    "how much top each pass keeps: low is dark and distant, high is nearly clean"],
      lowcut:  [0.3,   "low cut", "how much bottom each pass loses, 30 to 600hz: up keeps a long trail out of the bass"],
      wow:     [0.3,   "wow",     "the tape's speed wandering, slow wow and quick flutter"],
      age:     [0.2,   "age",     "worn tape: hiss behind the echoes, and moments where the level drops out"],
      ping:    [0,     "ping",    "the echoes thrown from side to side; zero keeps the track's own stereo"],
      feed:    [1,     "feed",    "how much of the track goes onto the tape. A lane that opens it on one step throws that note into the echo; the trail carries on when it shuts"],
    },
    selects: {
      sync:  [["sync", "free"], "sync", "timing", "sync: the time is a note value at the song's tempo. free: in milliseconds"],
      heads: [["1", "2", "3", "1+2", "1+3", "2+3", "all"], "1", "heads", "which playback heads are on. More than one makes a rhythm: with time at 1/8, 1+3 answers on the eighth and the dotted quarter"],
    },
  },
  shimmer: {
    label: "shimmer", color: "#e1bee7",
    tip: "a reverb that climbs: its tail pitched up as it feeds back",
    knobs: {
      decay:    [0.6, "decay",    "how long the tail is, half a second to fifteen"],
      amount:   [0.6, "amount",   "how much of the tail is pitched up as it goes round"],
      interval: [0.5, "interval", "what the tail climbs by: a fourth, a fifth, an octave, an octave and a fifth, two octaves"],
      tone:     [0.5, "tone",     "how bright the tail stays"],
      predelay: [0.2, "predelay", "a gap before the tail, up to 200ms"],
      mod:      [0.3, "mod",      "the tail's lines wander, so it does not ring on its own modes"],
    },
    selects: {},
  },
  talkbox: {
    label: "talk box", color: "#ffd54f", clock: true,
    tip: "the track through a mouth: three formants, a vowel knob, and vowels that move on the steps",
    knobs: {
      vowel: [0.5, "vowel", "the vowel: u o a e i across the knob"],
      size:  [0.5, "size",  "the mouth: smaller up, bigger down"],
      q:     [0.5, "q",     "how sharp the formants are"],
      drive: [0.3, "drive", "how hard the track goes in, into a soft clip"],
      seq:   [0,    "seq",  "zero holds the vowel; up, every step picks a new vowel this far from it. The same song says the same thing"],
      glide: [0.4, "glide", "how long the mouth takes to move between vowels"],
    },
    selects: {},
  },
};

export const WORKLET_STAGE_KEYS = Object.keys(WORKLET_STAGE_SPECS);
export const workletStageKnobs = (key) => Object.keys(WORKLET_STAGE_SPECS[key]?.knobs || {});
export const workletStageSelects = (key) => Object.fromEntries(Object.entries(WORKLET_STAGE_SPECS[key]?.selects || {}).map(([k, v]) => [k, v[0]]));

/** Each stage's config at rest: off, every knob and select at its default. */
export function workletStageDefaults() {
  const out = {};
  for (const [key, s] of Object.entries(WORKLET_STAGE_SPECS)) {
    const c = { wet: 0 };
    for (const [k, v] of Object.entries(s.selects)) c[k] = v[1];
    for (const [k, v] of Object.entries(s.knobs)) c[k] = v[0];
    out[key] = c;
  }
  return out;
}

/** The LFO / lane label for a knob: "pump depth". */
export const workletKnobLabel = (key, k) => `${WORKLET_STAGE_SPECS[key].label} ${WORKLET_STAGE_SPECS[key].knobs[k]?.[1] ?? k}`;

/** The lists the discrete knobs pick from (a knob at v picks round(v * (n - 1))). */
export const TAPESTOP_EVERY = [0, 1, 2, 4, 8];            // bars; 0 is off
export const TAPESTOP_LENGTH = [1, 2, 3, 4, 6, 8, 12, 16];  // steps
export const PUMP_RATES = [1, 2, 4, 8, 16];                 // steps
export const PUMP_RATE_LABELS = ["1/16", "1/8", "1/4", "1/2", "1 bar"];
export const HARMONIZER_DEGREES = [-7, -5, -4, -2, 0, 2, 4, 5, 7];        // scale steps; 0 is off
export const HARMONIZER_SEMIS = [-12, -7, -5, -4, -3, 0, 3, 4, 5, 7, 12];  // semitones; 0 is off
/** The granulator: seconds a grain, grains a second, steps between synced
 *  grains, and the jumps a scattered one makes (semitones). */
export const granulatorSize = (v) => 0.015 * Math.pow(500 / 15, Math.min(1, Math.max(0, Number(v) || 0)));
export const granulatorRate = (v) => 2 * Math.pow(50, Math.min(1, Math.max(0, Number(v) || 0)));
export const GRANULATOR_DIVS = [8, 4, 2, 4 / 3, 1, 2 / 3, 1 / 2, 1 / 4];
export const GRANULATOR_DIV_LABELS = ["1/2", "1/4", "1/8", "1/8t", "1/16", "1/16t", "1/32", "1/64"];
export const GRANULATOR_JUMPS = [12, 12, -12, 7, 19];
export const SHIMMER_INTERVALS = [5, 7, 12, 19, 24];
export const RESONATOR_CHORDS = {
  unison: [0], octaves: [0, 12], fifths: [0, 7, 12], major: [0, 4, 7], minor: [0, 3, 7], sus: [0, 5, 7],
};
/** The tape echo: head 1's distance in steps on sync, in seconds free, and
 *  which of the three heads each select value turns on. */
export const TAPEECHO_STEPS = [1 / 2, 2 / 3, 1, 4 / 3, 3 / 2, 2, 8 / 3, 3, 4];
export const TAPEECHO_STEP_LABELS = ["1/32", "1/16t", "1/16", "1/8t", "1/16d", "1/8", "1/4t", "1/8d", "1/4"];
export const TAPEECHO_FREE = [0.04, 15];
export const tapeechoSec = (v) => TAPEECHO_FREE[0] * Math.pow(TAPEECHO_FREE[1], Math.min(1, Math.max(0, Number(v) || 0)));
export const TAPEECHO_HEADS = {
  1: [1, 0, 0], 2: [0, 1, 0], 3: [0, 0, 1], "1+2": [1, 1, 0], "1+3": [1, 0, 1], "2+3": [0, 1, 1], all: [1, 1, 1],
};
/** The mutant: its cutoff, its free LFO and its synced one (steps a cycle), and
 *  its envelope's times. */
export const MUTANT_HZ = [30, 600];
export const MUTANT_RATE = [0.03, 1000];
export const MUTANT_ATTACK = [0.0005, 1000];
export const MUTANT_RELEASE = [0.01, 300];
export const MUTANT_STEPS = [64, 32, 16, 12, 8, 6, 4, 3, 2, 4 / 3, 1, 1 / 2];
export const MUTANT_STEP_LABELS = ["4 bars", "2 bars", "1 bar", "1/2d", "1/2", "1/4d", "1/4", "1/8d", "1/8", "1/8t", "1/16", "1/32"];
/** A knob on a [bottom, how many times that at the top] scale. */
export const expKnob = (range, v) => range[0] * Math.pow(range[1], Math.min(1, Math.max(0, Number(v) || 0)));
/** The flanger's two delay ranges, in seconds, and how much of each a full
 *  sweep covers (a doubler that swept its whole range would be a siren). */
export const FLANGER_RANGES = { flange: [0.00035, 0.012, 1], double: [0.012, 0.05, 0.15] };
/** The distortion's contour lowpass: Hz at full, and how many times that at zero. */
export const DISTORTION_CONTOUR = [500, 36];
/** The sweep's speed in Hz at a knob position: the knob it always had. */
export const flangerHz = (v) => 0.05 + 3.95 * Math.min(1, Math.max(0, Number(v) || 0));
export const pickFrom = (list, v) => list[Math.round(Math.min(1, Math.max(0, Number(v) || 0)) * (list.length - 1))];

/**
 * The row a stage has on the rack panel, as markup: the title, wet, the
 * selects, the knobs. The engine puts these into the track template before the
 * first track is drawn (workletStages.js), so the markup has one source.
 */
export function workletStageRowHtml(key) {
  const s = WORKLET_STAGE_SPECS[key];
  const esc = (x) => String(x).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const knob = (k, val, label, tip) =>
    `<label class="sq-fx__ctl" title="${esc(tip)}"><span>${esc(label)}</span><input class="fx-${key}-${k}" type="range" min="0" max="1" step="0.01" value="${val}" /></label>`;
  let h = `<div class="sq-fx__row" data-fx="${key}"><span class="sq-fx__title" title="${esc(s.tip)}">${esc(s.label)}</span>`;
  h += knob("wet", 0, "wet", `how much of the ${s.label} is in the signal`);
  for (const [k, [opts, def, label, tip]] of Object.entries(s.selects)) {
    h += `<label class="sq-fx__ctl" title="${esc(tip)}"><span>${esc(label)}</span><select class="fx-${key}-${k}">` +
      opts.map((o) => `<option value="${o}"${o === def ? " selected" : ""}>${o}</option>`).join("") + `</select></label>`;
  }
  for (const [k, [def, label, tip]] of Object.entries(s.knobs)) h += knob(k, def, label, tip);
  return h + `</div>`;
}
