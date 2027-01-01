// How long a note played on a key goes on after the key is let go, so a tap
// hears the sound's decay. Pure: no imports but the engine data.
//
// A key let go used to send the envelope to its release wherever it was, so a
// plucked patch (a decay, no sustain) tapped for 80ms was 80ms of pluck. Now
// the release waits for the decay to come down to the sustain level. A sound
// that holds at its sustain has next to nothing to wait for, and a key held
// past the decay ends when it is let go, both as before. Only live keys: a
// step's length still gates it, so no song changes.
import {
  CARTRIDGE_DEFAULTS, CONTAGION_DEFAULTS, FOUNDRY_DEFAULTS, GLOSS_DEFAULTS, HELLSINE_DEFAULTS, HEXOP_DEFAULTS,
  LADDER_DEFAULTS, LEVIATHAN_DEFAULTS, MANIFOLD_DEFAULTS, ORACLE_DEFAULTS, hexopCarriers,
} from "./engineData.js";

// A slower attack than this is a swell, and a swell is played by holding it.
const SWELL_S = 0.1;

/** Seconds for a fall from 1 towards `sus` (time constant `tau`) to be as good as there. */
function fallTime(tau, sus) {
  const near = 0.01 + 0.1 * sus;
  return 1 - sus <= near ? 0 : tau * Math.log((1 - sus) / near);
}

/** attack + decay, or 0 where the key is the gate. Each time is as its processor reads the knob. */
function adsr(atk, tau, sus, hold = 0) {
  const fall = fallTime(tau, sus);
  return atk > SWELL_S || !fall ? 0 : atk + hold + fall;
}

const TAILS = {
  cartridge: [CARTRIDGE_DEFAULTS, (p) => adsr(0.0005 * 2000 ** p.crtatk, 0.02 * 100 ** p.decay / 4, p.crtsus)],
  contagion: [CONTAGION_DEFAULTS, (p) => adsr(3 * 0.001 * 4000 ** p.vatk, 0.004 * 1200 ** p.decay, p.vsus)],
  gloss: [GLOSS_DEFAULTS, (p) => adsr(0.001 * 1000 ** p.glsatk, 0.03 * 100 ** p.decay / 4, p.glssus)],
  hellsine: [HELLSINE_DEFAULTS, (p) => adsr(0.001 * 1000 ** p.hsnatk, (0.05 + 2 * p.decay) / 4, p.hsnsus)],
  oracle: [ORACLE_DEFAULTS, (p) => adsr(0.001 * 10000 ** p.orcatk, (0.05 + 2 * p.decay) / 4, p.orcsus)],
  manifold: [MANIFOLD_DEFAULTS, (p) => adsr(0.001 * 10000 ** p.mfdatk, (0.05 + 2 * p.decay) / 4, p.mfdsus)],
  leviathan: [LEVIATHAN_DEFAULTS, (p) => adsr(0.001 * 3000 ** p.lvnatk, 0.03 * 150 ** p.decay / 4, p.lvnsus)],
  // With the VCA on the key or droning, the envelope is the filter's alone.
  ladder: [LADDER_DEFAULTS, (p) => (p.ldrvca !== "env" ? 0
    : adsr(0.001 * 10 ** (4 * p.ldratk), 0.006 * 10 ** (3.3 * p.decay) / 4, p.ldrsus))],
  // No sustain: a hold, then a decay to nothing. At the top it never decays.
  foundry: [FOUNDRY_DEFAULTS, (p) => (p.decay >= 0.99 ? 0
    : adsr(0.0008 * 2500 ** p.fdyatk, 0.03 * 200 ** p.decay / 4, 0, p.fdyhold > 0 ? 0.005 * 400 ** p.fdyhold : 0))],
  // The carriers are what is heard: the longest of them.
  hexop: [HEXOP_DEFAULTS, (p) => Math.max(0, ...hexopCarriers(p.dalg).filter(i => p[`d${i}lvl`] > 0.004).map(i =>
    adsr(4 * 0.0008 * 3000 ** p[`d${i}atk`], 0.004 * 1500 ** p[`d${i}dec`] * 2 ** ((p.decay - 0.5) * 5), p[`d${i}sus`])))],
};

/**
 * Seconds from a key's press before which letting it go does not release the
 * note. 0: the key is the gate.
 * @param {string} kind the engine, without its `dm:`
 * @param {Object} params the track's params @returns {number}
 */
export function keyTailSeconds(kind, params) {
  const row = TAILS[kind];
  if (!row) return 0;
  const s = row[1]({ decay: 0.5, ...row[0], ...params });
  return Number.isFinite(s) ? Math.max(0, s) : 0;
}

/** One voice for every key (mono, or the cartridge's chord arp): a new note replaces a tail. */
export function oneVoice(kind, params) {
  const p = { ...TAILS[kind]?.[0], ...params };
  switch (kind) {
    case "cartridge": return p.crtmode === "mono" || p.crtarp === "chord";
    case "gloss": return p.glsmode === "mono";
    case "hellsine": return p.hsnmode === "mono";
    case "manifold": return p.mfdmode === "mono";
    case "ladder": return p.ldrmode === "mono" || p.ldrvca === "drone";
    case "leviathan": return p.lvnmode !== "poly";
    case "foundry": return p.fdymode !== "poly";
  }
  return false;
}

/**
 * The live keys down on a voice, and what each is released by: a note's own
 * release rather than the whole synth's, so letting go of a key leaves the
 * other keys, and the notes the pattern is playing, alone.
 */
export class LiveKeys {
  /** @param {{lastNoteId: () => number, releaseNote: (id: number, time: number) => void}} built */
  constructor(built) { this.built = built; this.down = new Map(); this.tails = []; }

  /** Before the note goes out: a tail this note takes over from ends here. */
  before(midi, time, mono) {
    this.tails = this.tails.filter(x => {
      if (x.until <= time) return false;
      if (!mono && x.midi !== midi) return true;
      this.built.releaseNote(x.id, time);
      return false;
    });
    const again = this.down.get(midi);
    if (again) { this.built.releaseNote(again.id, time); this.down.delete(midi); }
  }

  /** The note went out. Legato in mono is the envelope already running, not a new one. */
  press(midi, time, mono) {
    const from = mono && this.down.size ? Math.min(...[...this.down.values()].map(x => x.at)) : time;
    this.down.set(midi, { id: this.built.lastNoteId(), at: from });
  }

  /** @param {number} tail keyTailSeconds @param {boolean} back mono: another key down takes the pitch back at once */
  release(midi, time, tail, back) {
    const k = this.down.get(midi);
    if (!k) return;
    this.down.delete(midi);
    const until = back && this.down.size ? time : Math.max(time, k.at + tail);
    this.built.releaseNote(k.id, until);
    if (until > time) this.tails.push({ id: k.id, midi, until });
  }

  clear() { this.down.clear(); this.tails = []; }
}
