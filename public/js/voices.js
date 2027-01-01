import { LiveKeys, keyTailSeconds, oneVoice } from "./keyTail.js";
import { applySampleFadeEnvelope, loadBuffer, makeShiftPlanner, oneShotStop, SHIFT_GRAIN, SHIFT_HOP, startSampleSource } from "./buffers.js";
import { bundledSampleUrl, engineByKey, instrumentNoteUrl, instrumentOf } from "./catalog.js";
// The Plaits WASM port is an ambient global (public/woscillators.js, loaded
// before the engine). Read here rather than in constants.js so that module
// stays importable outside a browser.
export const { wosc } = window.woscillators;
import { makeMetalizerCurve } from "./curves.js";
import { isMobileDevice } from "./dom.js";
import { sampleHitRate } from "./lfo.js";
import { setParam } from "./params.js";
import { fadeStop, holdParamAt, tieParams } from "./paramHold.js";
import { buildSilverboxVoice } from "./silverbox.js";
import { buildBassVoice, BASS_NUM_KEYS, BASS_SEL_KEYS } from "./bass.js";
import { buildSubBassVoice, SUB_NUM_KEYS, SUB_SEL_KEYS } from "./subbass.js";
import { buildDroneVoice, DRONE_NUM_KEYS, DRONE_SEL_KEYS } from "./drone.js";
import { buildVoxVoice, VOX_NUM_KEYS, VOX_SEL_KEYS, VOX_TEXT_KEYS } from "./vox.js";
import { buildLancetVoice, LANCET_NUM_KEYS, LANCET_SEL_KEYS } from "./lancet.js";
import { buildHaloVoice, HALO_NUM_KEYS, HALO_SEL_KEYS } from "./halo.js";
import { buildSiegeVoice, SIEGE_NUM_KEYS, SIEGE_SEL_KEYS } from "./siege.js";
import { buildSquallVoice, SQUALL_NUM_KEYS, SQUALL_SEL_KEYS } from "./squall.js";
import { buildFoundryVoice, FOUNDRY_NUM_KEYS, FOUNDRY_SEL_KEYS } from "./foundry.js";
import { buildLadderWorkletVoice, LADDER_NUM_KEYS, LADDER_SEL_KEYS } from "./ladder.js";
import { buildBreathVoice, BREATH_NUM_KEYS, BREATH_SEL_KEYS } from "./breath.js";
import { buildAuroraVoice, AURORA_NUM_KEYS, AURORA_SEL_KEYS } from "./aurora.js";
import { buildOracleWorkletVoice, ORACLE_NUM_KEYS, ORACLE_SEL_KEYS } from "./oracle.js";
import { buildHellsineVoice, HELLSINE_NUM_KEYS, HELLSINE_SEL_KEYS } from "./hellsine.js";
import { buildCartridgeVoice, CARTRIDGE_NUM_KEYS, CARTRIDGE_SEL_KEYS } from "./cartridge.js";
import { buildGlossVoice, GLOSS_NUM_KEYS, GLOSS_SEL_KEYS } from "./gloss.js";
import { buildCreatureVoice, CREATURE_NUM_KEYS, CREATURE_SEL_KEYS } from "./creature.js";
import { buildManifoldVoice, MANIFOLD_NUM_KEYS, MANIFOLD_SEL_KEYS } from "./manifold.js";
import { buildLeviathanVoice, LEVIATHAN_NUM_KEYS, LEVIATHAN_SEL_KEYS } from "./leviathan.js";
import { buildVoiceFilter } from "./voiceFilter.js";
import { VOICE_FILTER_NUM_KEYS, VOICE_FILTER_SEL_KEYS } from "./engineData.js";
import { buildTrellisVoice, TRELLIS_NUM_KEYS, TRELLIS_SEL_KEYS } from "./trellis.js";
import { buildHexopVoice, HEXOP_NUM_KEYS, HEXOP_SEL_KEYS } from "./hexop.js";
import { buildGuitarVoice, GUITAR_NUM_KEYS, GUITAR_SEL_KEYS } from "./guitar.js";
import { buildContagionVoice, CONTAGION_NUM_KEYS, CONTAGION_SEL_KEYS } from "./contagion.js";


/** @typedef {import("./types.js").Voice} Voice */
/** @typedef {import("./types.js").Track} Track */
/** @typedef {import("./types.js").TrackParams} TrackParams */
/** @typedef {import("./types.js").SampleOpts} SampleOpts */
export class PlaitsVoice {
  constructor(ctx, key, params) {
    this.ctx = ctx;
    this.type = "plaits";
    this.poly = true;                 // fan-out across a voice pool for chords
    this.glide = 0;
    this.setKey(key);
    // Pool oscillators render continuously from creation (WASM DSP per voice,
    // even when silent) — halve the pool on mobile to keep the render thread
    // from starving. Chords beyond the pool size steal the oldest voice.
    this.poolSize = isMobileDevice() ? 2 : 4;
    this.pool = [];
    this.voiceIdx = 0;
    this.output = ctx.createGain();
    this.output.gain.value = 1;
    for (let i = 0; i < this.poolSize; i++) {
      const node = wosc.createOscillator();
      node.modTriggerPatchedAudioParameter.value = 1;
      node.modLevelPatchedAudioParameter.value  = 1;
      node.modLevelAudioParameter.value = 0;
      node.engineAudioParameter.value = this.plaitsIdx;
      node.volumeAudioParameter.value = params.vol;
      node.harmonicsAudioParameter.value = params.harm;
      node.timbreAudioParameter.value = params.timb;
      node.morphAudioParameter.value = params.morph;
      node.decayAudioParameter.value = params.decay;
      node.noteAudioParameter.value = 60;
      node.connect(this.output);
      node.start();
      this.pool.push({ node, lastNote: null });
    }
    this.output.connect(ctx.destination);
  }
  getOutputNode() { return this.output; }
  setDestination(target) {
    try { this.output.disconnect(); } catch {}
    this.output.connect(target);
  }
  setKey(key) {
    this.key = key;
    this.plaitsIdx = Number(key.split(":")[1]);
  }
  canInPlaceChange(newKey) { return newKey.startsWith("plaits:"); }
  setEngine(key) {
    this.setKey(key);
    for (const v of this.pool) v.node.engineAudioParameter.value = this.plaitsIdx;
  }
  _paramName(key) {
    return {
      vol: "volumeAudioParameter", harm: "harmonicsAudioParameter",
      timb: "timbreAudioParameter", morph: "morphAudioParameter", decay: "decayAudioParameter",
    }[key];
  }
  setParam(key, val) {
    const name = this._paramName(key);
    if (!name) return;
    for (const v of this.pool) v.node[name].value = val;
  }
  getAudioParam(key) {
    // The first pool voice's param, with the other voices' tied to it
    // (paramHold.js): an LFO or a lane then reaches every voice, so a chord's
    // tones and a round-robin line all move together.
    if (key === "vol") return this.output.gain;
    const name = this._paramName(key);
    if (!name) return null;
    return tieParams(this.pool[0].node[name], this.pool.slice(1).map(v => v.node[name]));
  }
  hit(midiNote, time, duration, velocity = 1) {
    const v = this.pool[this.voiceIdx];
    this.voiceIdx = (this.voiceIdx + 1) % this.poolSize;
    const gateOff = Math.max(time + 0.002, time + duration - 0.004);
    const vel = Math.max(0, Math.min(1, velocity));
    const noteParam = v.node.noteAudioParameter;
    // Glide from where the pitch IS at `time`, not from the last note asked
    // for: with a ramp still in flight those differ, and snapping to the old
    // target before ramping was a pitch tick on fast legato lines.
    if (this.glide > 0 && v.lastNote != null && v.lastNote !== midiNote) {
      holdParamAt(noteParam, time);
      noteParam.linearRampToValueAtTime(midiNote, time + this.glide);
    } else {
      noteParam.cancelScheduledValues(time);
      noteParam.setValueAtTime(midiNote, time);
    }
    v.lastNote = midiNote;
    // The slot is round-robin, so its previous note may still have a gate-off
    // and a level decay scheduled in the future (chords, ratchets, the 2-voice
    // mobile pool). Left in place they land on top of THIS note and cut it
    // short — noteOn below always cancelled them; hit did not.
    v.node.modLevelAudioParameter.cancelScheduledValues(time);
    v.node.modTriggerAudioParameter.cancelScheduledValues(time);
    v.node.modLevelAudioParameter.setValueAtTime(vel, time);
    v.node.modTriggerAudioParameter.setValueAtTime(0, time);
    v.node.modTriggerAudioParameter.setValueAtTime(1, time + 0.001);
    v.node.modTriggerAudioParameter.setValueAtTime(0, gateOff);
    v.node.modLevelAudioParameter.setTargetAtTime(0, gateOff, 0.25);
  }
  // Held-note support for the computer keyboard: attack now, release on noteOff.
  noteOn(midiNote, time, velocity = 1) {
    if (!this._held) this._held = new Map();
    const v = this.pool[this.voiceIdx];
    this.voiceIdx = (this.voiceIdx + 1) % this.poolSize;
    const vel = Math.max(0, Math.min(1, velocity));
    const noteParam = v.node.noteAudioParameter;
    if (this.glide > 0 && v.lastNote != null && v.lastNote !== midiNote) {
      noteParam.cancelScheduledValues(time);
      noteParam.setValueAtTime(v.lastNote, time);
      noteParam.linearRampToValueAtTime(midiNote, time + this.glide);
    } else {
      noteParam.setValueAtTime(midiNote, time);
    }
    v.lastNote = midiNote;
    v.node.modLevelAudioParameter.cancelScheduledValues(time);
    v.node.modLevelAudioParameter.setValueAtTime(vel, time);
    v.node.modTriggerAudioParameter.cancelScheduledValues(time);
    v.node.modTriggerAudioParameter.setValueAtTime(0, time);
    v.node.modTriggerAudioParameter.setValueAtTime(1, time + 0.001);
    this._held.set(midiNote, v);
  }
  noteOff(midiNote, time) {
    const v = this._held?.get(midiNote);
    if (!v) return;
    this._held.delete(midiNote);
    try {
      v.node.modTriggerAudioParameter.cancelScheduledValues(time);
      v.node.modTriggerAudioParameter.setValueAtTime(0, time);
      v.node.modLevelAudioParameter.setTargetAtTime(0, time, 0.12);
    } catch {}
  }
  setGlide(seconds) { this.glide = Math.max(0, Number(seconds) || 0); }
  silence(now) {
    this._held?.clear();
    for (const v of this.pool) {
      try {
        v.node.modTriggerAudioParameter.cancelScheduledValues(now);
        v.node.modTriggerAudioParameter.setValueAtTime(0, now);
        v.node.modLevelAudioParameter.cancelScheduledValues(now);
        v.node.modLevelAudioParameter.setValueAtTime(0, now);
      } catch {}
    }
  }
  dispose() {
    for (const v of this.pool) {
      try { v.node.stop(); } catch {}
      try { v.node.dispose(); } catch {}
    }
    try { this.output.disconnect(); } catch {}
  }
}

// Wrap a mono voice-builder in a round-robin pool so chord tones don't stomp
// each other. Each voice in the pool is an independent copy of the same build;
// trigger routes successive hits across voices.
/**
 * Wrap `size` independent voices in a round-robin pool so chord tones spread
 * across them. getAudioParam returns voice 0's param with every other voice's
 * tied to it (paramHold.js's tieParams), so modulation reaches the whole pool.
 * @param {number} size
 * @param {() => any} buildOne  Builds one pooled voice.
 * @returns {{ trigger:Function, release:Function, setGlide:Function, setParam:Function, getAudioParam:(k:string)=>any }}
 */
export function makePolyPool(size, buildOne) {
  const voices = [];
  const nodes = [];
  for (let i = 0; i < size; i++) {
    const v = buildOne();
    voices.push(v);
    nodes.push(...v.nodes);
  }
  let idx = 0;
  return {
    nodes,
    trigger: (note, time, dur, vel) => {
      const v = voices[idx];
      idx = (idx + 1) % size;
      v.trigger(note, time, dur, vel);
    },
    release: (time) => voices.forEach(v => v.release?.(time)),
    setGlide: (g) => voices.forEach(v => v.setGlide?.(g)),
    setParam: (k, val) => voices.forEach(v => v.setParam?.(k, val)),
    // Voice 0's param, the rest of the pool's tied to it: whoever connects an
    // LFO to it or ramps it does the same to each (fanOf, paramHold.js).
    getAudioParam: (k) => tieParams(voices[0].getAudioParam?.(k) ?? null, voices.slice(1).map(v => v.getAudioParam?.(k) ?? null)),
  };
}

// ---- TR-808 voice models -------------------------------------------------
// These follow the machine's own circuits rather than generic drum presets: a
// bridged-T network rung by a trigger pulse for the drums (which is why an 808
// kick is a decaying sine with a short pitch drop, not a filtered noise thump),
// and the six-square-oscillator cluster the metal voices share. Native nodes
// are built per hit — cheap, and it means overlapping hits ring independently
// instead of stealing each other's envelope.
// Pitch: on the real machines only the bass drum is meaningfully tunable per hit
// (and people do play 808 kicks melodically), so the kicks track the step's note
// while every other voice sits at its fixed factory tuning with TUNE as its
// trimmer. That also keeps them right in normal use: an 808 track is a drum-kit
// track, so its steps are C2, and a voice that transposed from its own reference
// note would land octaves below where the circuit sits. TUNE is automatable
// per step if you do want a pitched hat or cowbell.
const rawCtx = () => Tone.getContext().rawContext;
// Tone wrappers don't accept a native connect() — unwrap to the node underneath.
const nativeIn = (node) => node?.input?.input ?? node?.input ?? node;

// The 808's cymbal/hi-hat section runs six square oscillators at these fixed
// frequencies. Their inharmonic beating *is* the 808 metal sound; a noise
// source can't stand in for it.
// The list used to carry 254.3 Hz, which is on neither machine, in place of
// 540 — and the cowbell below, which taps the 540 and 800 Hz pair out of this
// same bank, had both of its hard-coded beside it. So 540 was missing from the
// hats while being audibly present in the cowbell.
const TR808_METAL_HZ = [205.3, 304.4, 369.6, 522.7, 540, 800];

const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));
/** Map a 0..1 knob onto [lo, hi] exponentially (how a real pot feels on a rate). */
const knobExp = (v, lo, hi) => lo * Math.pow(hi / lo, clamp01(v));
const knobLin = (v, lo, hi) => lo + (hi - lo) * clamp01(v);

/**
 * A bridged-T drum voice: one sine rung by a trigger, decaying exponentially,
 * with the fast downward pitch bend the network's excitation produces.
 * Returns the oscillator so callers can add their own routing.
 */
function ringSine(ctx, dest, { freq, bend = 1, bendTime = 0.03, peak, decay, t0 }) {
  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq * bend, t0);
  if (bend !== 1) osc.frequency.exponentialRampToValueAtTime(freq, t0 + bendTime);
  const vca = ctx.createGain();
  vca.gain.setValueAtTime(0.0001, t0);
  vca.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + 0.002);
  vca.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
  osc.connect(vca).connect(dest);
  osc.start(t0);
  osc.stop(t0 + decay + 0.05);
  return osc;
}

// One two-second noise buffer per context, looped, for every burst. Each hit
// used to fill a fresh buffer the length of its decay — up to 60,000 randoms
// for a 909 open hat, four buffers for a clap — on the main thread, inside
// the transport callback, and then leave it to the collector. The VCA is
// what shapes the burst, so where the loop starts is immaterial.
const noiseBufs = new WeakMap();
function sharedNoise(ctx) {
  let buf = noiseBufs.get(ctx);
  if (!buf) {
    const len = Math.ceil(2 * ctx.sampleRate);
    buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    noiseBufs.set(ctx, buf);
  }
  return buf;
}

/** White-noise burst through `filters`, shaped by an exponential VCA. */
function noiseBurst(ctx, dest, { peak, decay, t0, attack = 0.001, filters = [] }) {
  const buf = sharedNoise(ctx);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  // Start somewhere different each hit, or every snare has the same grain.
  src.loopStart = 0;
  src.loopEnd = buf.duration;
  const vca = ctx.createGain();
  vca.gain.setValueAtTime(0.0001, t0);
  vca.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + attack);
  vca.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
  let node = src;
  for (const f of filters) { node.connect(f); node = f; }
  node.connect(vca).connect(dest);
  src.start(t0, Math.random() * (buf.duration - decay - 0.1));
  src.stop(t0 + decay + 0.05);
  return src;
}

/** Soft clipper standing in for the mixer saturation an 808 hits on the way out. */
// The curve is memoised per amount (to 1/128th): it was 1024 tanh calls per
// kick, on every kick.
const satCurves = new Map();
function saturator(ctx, amount) {
  const ws = ctx.createWaveShaper();
  const q = Math.round(clamp01(amount) * 128);
  let c = satCurves.get(q);
  if (!c) {
    // ODD length, and the input mapped over n-1 rather than n. A WaveShaper
    // reads its curve at index `(x + 1) / 2 * (n - 1)`, so a curve laid out
    // over `i * 2 / n - 1` is half a cell out: an input of zero landed between
    // c[511] and c[512] and came out at -0.004, which is DC the kick then
    // carried for as long as the shaper stayed connected — and it is connected
    // for the life of the voice. Odd length puts a sample exactly at zero.
    const n = 1025;
    c = new Float32Array(n);
    const k = 1 + (q / 128) * 12;
    const norm = Math.tanh(k);
    for (let i = 0; i < n; i++) c[i] = Math.tanh(((i * 2) / (n - 1) - 1) * k) / norm;
    satCurves.set(q, c);
  }
  ws.curve = c;
  ws.oversample = "2x";
  return ws;
}

/**
 * Shared scaffolding for the 808 voices: a native sum bus into the voice's Tone
 * output, plus the four track sliders kept as 0..1 knob values.
 * @param {*} output @param {Record<string, number>} defaults
 */
function drumMachineVoice(output, defaults, trigger) {
  const ctx = rawCtx();
  const bus = ctx.createGain();
  bus.gain.value = 1;
  bus.connect(nativeIn(output));
  const knobs = { ...defaults };
  // The track's four generic sliders drive the panel controls; params.js labels
  // them per engine so they read as the real knobs.
  const MAP = { harm: "tune", timb: "tone", morph: "colour", decay: "decay" };
  return {
    nodes: [],
    setParam: (key, val) => {
      const k = MAP[key];
      if (k && knobs[k] !== undefined) knobs[k] = clamp01(val);
    },
    trigger: (note, time, dur, vel) => {
      const t0 = Math.max(Number(time) || 0, ctx.currentTime + 0.001);
      trigger({ ctx, bus, knobs, note, t0, vel: Math.max(0.02, Math.min(1, vel ?? 1)), dur });
    },
    release: () => {},
  };
}

/**
 * The 808's metal voice: six square oscillators through a high-pass and a
 * resonant band-pass, shaped by one VCA. Both hats are this same source — only
 * the envelope differs, exactly as on the machine, where they share a circuit
 * (and why they cut each other off).
 */
function buildTr808Metal({ ctx, bus, knobs, note, t0, vel }, { decay, level }) {
  const ratio = knobExp(knobs.tune, 0.7, 1.4);   // fixed tuning; TUNE is the trimmer
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = knobExp(knobs.tone, 5000, 10000);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = knobExp(knobs.tone, 8000, 13000);
  bp.Q.value = 1.4;
  const vca = ctx.createGain();
  vca.gain.setValueAtTime(0.0001, t0);
  vca.gain.exponentialRampToValueAtTime(Math.max(0.0002, vel * level), t0 + 0.001);
  vca.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
  vca.connect(hp).connect(bp).connect(bus);
  for (const hz of TR808_METAL_HZ) {
    const osc = ctx.createOscillator();
    osc.type = "square";
    osc.frequency.value = hz * ratio;
    osc.connect(vca);
    osc.start(t0);
    osc.stop(t0 + decay + 0.05);
  }
}

/**
 * The 909 metal voice. Its hats were 6-bit samples of a real hi-hat rather than
 * an oscillator bank, so the model mixes broadband noise over the same square
 * cluster: the cluster keeps the metallic pitch, the noise supplies the sizzle
 * an oscillator bank can't.
 */
function build909Metal({ ctx, bus, knobs, note, t0, vel }, { decay, level }) {
  const ratio = knobExp(knobs.tune, 0.75, 1.35);
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = knobExp(knobs.tone, 4500, 9000);
  const peaking = ctx.createBiquadFilter();
  peaking.type = "peaking";
  peaking.frequency.value = 10000;
  peaking.Q.value = 1.2;
  peaking.gain.value = 6;
  hp.connect(peaking).connect(bus);
  const vca = ctx.createGain();
  vca.gain.setValueAtTime(0.0001, t0);
  vca.gain.exponentialRampToValueAtTime(Math.max(0.0002, vel * level), t0 + 0.001);
  vca.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
  vca.connect(hp);
  for (const hz of TR808_METAL_HZ) {
    const osc = ctx.createOscillator();
    osc.type = "square";
    osc.frequency.value = hz * ratio * 1.18;   // the 909's sample sits brighter
    osc.connect(vca);
    osc.start(t0);
    osc.stop(t0 + decay + 0.05);
  }
  noiseBurst(ctx, hp, { peak: vel * level * 1.1, decay, t0 });
}

export function buildDrumSynthNode(kind, output) {
  switch (kind) {
    // Bass drum: a 55 Hz bridged-T rung by the trigger. TONE mixes in the attack
    // click the pulse shaper produces, DECAY lengthens the ring by lowering the
    // network's damping — the two knobs that are actually on the machine.
    case "808-kick":
      return drumMachineVoice(output, { tune: 0.5, tone: 0.35, colour: 0.25, decay: 0.55 }, (v) => {
        const { ctx, bus, knobs, note, t0, vel } = v;
        const base = 55 * Math.pow(2, (note - 36) / 12) * knobExp(knobs.tune, 0.7, 1.45);
        const decay = knobExp(knobs.decay, 0.14, 1.5);
        const drive = saturator(ctx, knobs.colour);
        drive.connect(bus);
        // Body: the ring, with the short downward bend the excitation puts on it.
        ringSine(ctx, drive, { freq: base, bend: 1.42, bendTime: 0.035, peak: vel, decay, t0 });
        // Click: the attack transient, ~2 ms of bright noise through the same
        // path so it saturates with the body.
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 1200;
        noiseBurst(ctx, drive, { peak: vel * knobs.tone * 0.5, decay: 0.004, t0, filters: [hp] });
      });

    // Snare: two bridged-T shells (185 / 330 Hz) plus a noise "snare" band.
    // SNAPPY balances noise against the shells, TONE opens the noise band up.
    case "808-snare":
      return drumMachineVoice(output, { tune: 0.5, tone: 0.5, colour: 0.5, decay: 0.4 }, (v) => {
        const { ctx, bus, knobs, note, t0, vel } = v;
        const ratio = knobExp(knobs.tune, 0.7, 1.4);
        const shellDecay = knobLin(knobs.decay, 0.05, 0.25);
        const snappy = knobs.colour;                       // noise vs. shell balance
        ringSine(ctx, bus, { freq: 185 * ratio, bend: 1.1, bendTime: 0.008, peak: vel * (1 - snappy * 0.55) * 0.74, decay: shellDecay, t0 });
        ringSine(ctx, bus, { freq: 330 * ratio, bend: 1.1, bendTime: 0.008, peak: vel * (1 - snappy * 0.55) * 0.5, decay: shellDecay * 0.7, t0 });
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = knobExp(knobs.tone, 800, 4000);
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = knobExp(knobs.tone, 3000, 9000);
        bp.Q.value = 0.6;
        noiseBurst(ctx, bus, {
          peak: vel * (0.25 + snappy * 0.75) * 0.62,
          decay: knobLin(knobs.decay, 0.08, 0.4),
          t0, filters: [hp, bp],
        });
      });

    // Closed hat: the six-oscillator metal cluster, high-passed and cut short.
    case "808-chat":
      return drumMachineVoice(output, { tune: 0.5, tone: 0.5, colour: 0.5, decay: 0.3 }, (v) => {
        buildTr808Metal(v, { decay: knobExp(v.knobs.decay, 0.02, 0.12), level: 1.5 });
      });

    // Open hat: the same cluster held open — DECAY is the panel knob for it.
    case "808-ohat":
      return drumMachineVoice(output, { tune: 0.5, tone: 0.5, colour: 0.5, decay: 0.5 }, (v) => {
        buildTr808Metal(v, { decay: knobExp(v.knobs.decay, 0.12, 1.1), level: 1.25 });
      });

    // Hand clap: a band of noise struck three times ~10 ms apart, then the
    // longer "room" tail — the retrigger is what makes it read as hands.
    case "808-clap":
      return drumMachineVoice(output, { tune: 0.5, tone: 0.5, colour: 0.45, decay: 0.4 }, (v) => {
        const { ctx, bus, knobs, t0, vel } = v;
        const centre = knobExp(knobs.tune, 700, 1800);
        const mkBand = () => {
          const bp = ctx.createBiquadFilter();
          bp.type = "bandpass";
          bp.frequency.value = centre;
          bp.Q.value = knobLin(knobs.tone, 1.2, 4);
          return bp;
        };
        const gap = knobLin(knobs.colour, 0.006, 0.016);   // spacing of the three slaps
        for (let i = 0; i < 3; i++) {
          noiseBurst(ctx, bus, { peak: vel * 5.4, decay: 0.01, t0: t0 + i * gap, filters: [mkBand()] });
        }
        noiseBurst(ctx, bus, {
          peak: vel * 4.6, decay: knobExp(knobs.decay, 0.1, 0.6),
          t0: t0 + 3 * gap, attack: 0.002, filters: [mkBand()],
        });
      });

    // Cowbell: two of the cymbal section's square oscillators, 540 and 800 Hz —
    // a 1.48 ratio, which is what makes it clang rather than ring. The band-pass
    // has to stay near those fundamentals: park it up on their harmonics and the
    // bell turns thin and whistly. A gentle high-pass takes the square waves'
    // boxiness out instead, and the envelope is the 808's hard spike into a tail.
    case "808-cowbell":
      return drumMachineVoice(output, { tune: 0.5, tone: 0.5, colour: 0.5, decay: 0.45 }, (v) => {
        const { ctx, bus, knobs, note, t0, vel } = v;
        const ratio = knobExp(knobs.tune, 0.7, 1.4);
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 400;
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = knobExp(knobs.tone, 900, 2600);   // sits on the fundamentals
        bp.Q.value = 0.7;                                      // wide: both tones speak
        hp.connect(bp).connect(bus);
        const decay = knobExp(knobs.decay, 0.15, 0.9);
        const vca = ctx.createGain();
        vca.gain.setValueAtTime(0.0001, t0);
        vca.gain.exponentialRampToValueAtTime(vel * 0.5, t0 + 0.001);
        vca.gain.exponentialRampToValueAtTime(vel * 0.25, t0 + 0.04);   // clonk, then tail
        vca.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
        vca.connect(hp);
        for (const hz of [540, 800]) {
          const osc = ctx.createOscillator();
          osc.type = "square";
          osc.frequency.value = hz * ratio;
          osc.connect(vca);
          osc.start(t0);
          osc.stop(t0 + decay + 0.05);
        }
      });
    // TR-909 bass drum: same bridged-T idea as the 808, but the pitch envelope
    // sweeps far deeper and faster, and the beater click is a voice of its own —
    // that click is most of why a 909 kick cuts through where an 808 sits under.
    // Panel: TUNE, ATTACK, DECAY.
    case "909-kick":
      return drumMachineVoice(output, { tune: 0.5, tone: 0.55, colour: 0.3, decay: 0.35 }, (v) => {
        const { ctx, bus, knobs, note, t0, vel } = v;
        const base = 50 * Math.pow(2, (note - 36) / 12) * knobExp(knobs.tune, 0.75, 1.5);
        const decay = knobExp(knobs.decay, 0.1, 0.9);
        const drive = saturator(ctx, 0.15 + knobs.colour * 0.85);
        drive.connect(bus);
        ringSine(ctx, drive, { freq: base, bend: 4.2, bendTime: 0.028, peak: vel, decay, t0 });
        // Beater: a bandpassed noise crack, level set by ATTACK.
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = 2400;
        bp.Q.value = 0.8;
        noiseBurst(ctx, drive, { peak: vel * knobs.tone * 0.85, decay: 0.006, t0, filters: [bp] });
      });

    // TR-909 snare: the shells are shorter than the 808's and the noise carries
    // the sound. TONE opens the noise band, SNAPPY sets how much of it there is.
    case "909-snare":
      return drumMachineVoice(output, { tune: 0.5, tone: 0.55, colour: 0.65, decay: 0.35 }, (v) => {
        const { ctx, bus, knobs, note, t0, vel } = v;
        const ratio = knobExp(knobs.tune, 0.7, 1.4);
        const shell = knobLin(knobs.decay, 0.03, 0.12);
        const snappy = knobs.colour;
        ringSine(ctx, bus, { freq: 185 * ratio, bend: 1.08, bendTime: 0.006, peak: vel * (1 - snappy * 0.5) * 0.56, decay: shell, t0 });
        ringSine(ctx, bus, { freq: 330 * ratio, bend: 1.08, bendTime: 0.006, peak: vel * (1 - snappy * 0.5) * 0.4, decay: shell * 0.8, t0 });
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = knobExp(knobs.tone, 500, 6000);
        noiseBurst(ctx, bus, {
          peak: vel * (0.3 + snappy * 0.7) * 0.75,
          decay: knobLin(knobs.decay, 0.06, 0.35),
          t0, filters: [hp],
        });
      });

    // The 909's hats were samples of a real hi-hat, not the 808's oscillator
    // bank — hence the sizzle. Modelled as the metal cluster with noise mixed in
    // over the top, which is what separates it from the 808's purer ring.
    case "909-chat":
      return drumMachineVoice(output, { tune: 0.5, tone: 0.5, colour: 0.5, decay: 0.3 }, (v) => {
        build909Metal(v, { decay: knobExp(v.knobs.decay, 0.02, 0.1), level: 0.33 });
      });

    case "909-ohat":
      return drumMachineVoice(output, { tune: 0.5, tone: 0.5, colour: 0.5, decay: 0.5 }, (v) => {
        build909Metal(v, { decay: knobExp(v.knobs.decay, 0.12, 1.2), level: 0.31 });
      });

    // TR-909 clap: tighter slaps than the 808's and a noisier tail behind them.
    case "909-clap":
      return drumMachineVoice(output, { tune: 0.5, tone: 0.5, colour: 0.4, decay: 0.35 }, (v) => {
        const { ctx, bus, knobs, t0, vel } = v;
        const centre = knobExp(knobs.tune, 900, 2200);
        const mkBand = () => {
          const bp = ctx.createBiquadFilter();
          bp.type = "bandpass";
          bp.frequency.value = centre;
          bp.Q.value = knobLin(knobs.tone, 0.8, 2.5);
          return bp;
        };
        const gap = knobLin(knobs.colour, 0.005, 0.012);
        for (let i = 0; i < 3; i++) {
          noiseBurst(ctx, bus, { peak: vel * 1.5, decay: 0.008, t0: t0 + i * gap, filters: [mkBand()] });
        }
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = centre * 0.6;
        noiseBurst(ctx, bus, {
          peak: vel * 1.2, decay: knobExp(knobs.decay, 0.09, 0.5),
          t0: t0 + 3 * gap, attack: 0.002, filters: [hp],
        });
      });

    // Silverbox: a model of the machine's own circuits, in an AudioWorklet — see
    // silverbox.js. The fallback below only runs if the worklet failed to register,
    // so a track is never silent because of it.
    case "silverbox": {
      const v = buildSilverboxVoice(output);
      if (v) return v;
      const s = new Tone.MonoSynth({
        oscillator: { type: "sawtooth" },
        envelope: { attack: 0.002, decay: 0.2, sustain: 0.2, release: 0.1 },
        filter: { Q: 8, rolloff: -24, type: "lowpass" },
        filterEnvelope: { attack: 0.002, decay: 0.25, sustain: 0.15, release: 0.3, baseFrequency: 80, octaves: 4.5, exponent: 2 },
      });
      s.connect(output);
      return {
        nodes: [s],
        trigger: (note, time, dur, vel) => s.triggerAttackRelease(Tone.Frequency(note, "midi"), dur, time, vel),
        release: (time) => s.triggerRelease(time),
      };
    }
    case "poly-saw": {
      const s = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "sawtooth" },
        envelope: { attack: 0.005, decay: 0.2, sustain: 0.4, release: 0.4 },
      }).connect(output);
      return {
        nodes: [s],
        trigger: (note, time, dur, vel) => s.triggerAttackRelease(Tone.Frequency(note, "midi"), dur, time, vel),
        release: () => s.releaseAll(),
      };
    }
    case "fm-bell": {
      const s = new Tone.PolySynth(Tone.FMSynth, {
        harmonicity: 3, modulationIndex: 12,
        envelope: { attack: 0.001, decay: 0.6, sustain: 0.1, release: 1.2 },
        modulation: { type: "sine" },
        modulationEnvelope: { attack: 0.01, decay: 0.3, sustain: 0, release: 0.3 },
      }).connect(output);
      return {
        nodes: [s],
        trigger: (note, time, dur, vel) => s.triggerAttackRelease(Tone.Frequency(note, "midi"), dur, time, vel),
        release: () => s.releaseAll(),
      };
    }
    case "pad": {
      const s = new Tone.PolySynth(Tone.AMSynth, {
        envelope: { attack: 0.3, decay: 0.5, sustain: 0.7, release: 1.4 },
      }).connect(output);
      return {
        nodes: [s],
        trigger: (note, time, dur, vel) => s.triggerAttackRelease(Tone.Frequency(note, "midi"), Math.max(dur, 0.3), time, vel),
        release: () => s.releaseAll(),
      };
    }
    // Contagion: a model of the machine's architecture, in an AudioWorklet
    // that handles its own polyphony — see contagion.js. The fallback runs only if
    // the worklet failed to register, so a track is never silent because of it.
    case "contagion": {
      const v = buildContagionVoice(output);
      if (v) return v;
      const s = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "sawtooth" },
        envelope: { attack: 0.02, decay: 0.3, sustain: 0.6, release: 0.4 },
      }).connect(output);
      return {
        nodes: [s],
        trigger: (note, time, dur, vel) => s.triggerAttackRelease(Tone.Frequency(note, "midi"), dur, time, vel),
        release: () => s.releaseAll(),
      };
    }
    // Hexop: six sine operators through one of 32 algorithms, 16-voice, all
    // inside an AudioWorklet — see hexop.js. Falls back to Tone's FM synth (two
    // operators, one algorithm) if the worklet never registered.
    case "hexop": {
      const v = buildHexopVoice(output);
      if (v) return v;
      const s = new Tone.PolySynth(Tone.FMSynth, {
        harmonicity: 1, modulationIndex: 6,
        envelope: { attack: 0.01, decay: 0.4, sustain: 0.6, release: 0.4 },
        modulationEnvelope: { attack: 0.01, decay: 0.4, sustain: 0.4, release: 0.3 },
      }).connect(output);
      return {
        nodes: [s],
        trigger: (note, time, dur, vel) => s.triggerAttackRelease(Tone.Frequency(note, "midi"), dur, time, vel),
        release: () => s.releaseAll(),
      };
    }
    // Electric guitar: six strings and one amp inside an AudioWorklet — see
    // guitar.js. Falls back to Tone's Karplus-Strong pluck through a distortion
    // (which is what this engine used to be) if the worklet never registered.
    case "guitar": {
      const v = buildGuitarVoice(output);
      if (v) return v;
      return makePolyPool(6, () => buildPluckGuitarVoice(output));
    }
    case "snarl": return makePolyPool(4, () => buildSnarlVoice(output));
    // Ladder: the two-oscillator semi-modular, oscillators, mixer overload,
    // filter and contours in one AudioWorklet that voices itself — see
    // ladder.js. The fallback is the Tone oscillator pool this engine used to
    // be, with a 24dB lowpass standing in for the ladder, never a silent track.
    case "ladder": {
      const v = buildLadderWorkletVoice(output);
      if (v) return v;
      return makePolyPool(4, () => buildLadderVoice(output));
    }
    case "drift":       return makePolyPool(6, () => buildDriftVoice(output));
    // Electric bass: four strings, a parallel dirt path, a compressor and an
    // amp, all inside an AudioWorklet — see bass.js. Same fallback story as the
    // guitar's: the pluck-through-a-drive voice this engine used to be.
    case "bass": {
      const v = buildBassVoice(output);
      if (v) return v;
      return makePolyPool(4, () => buildPluckBassVoice(output));
    }
    // Subby: one monophonic voice in an AudioWorklet — see subbass.js. The
    // fallback is a plain sine with an amp envelope: no harmonics path, so it
    // is inaudible on a small speaker, but a track is never silent because a
    // worklet failed to register.
    case "sub": {
      const v = buildSubBassVoice(output);
      if (v) return v;
      const s = new Tone.MonoSynth({
        oscillator: { type: "sine" },
        envelope: { attack: 0.005, decay: 1.2, sustain: 0.4, release: 0.4 },
        filterEnvelope: { attack: 0, decay: 0, sustain: 1, release: 0, baseFrequency: 20000, octaves: 0 },
      }).connect(output);
      return {
        nodes: [s],
        trigger: (note, time, dur, vel) => s.triggerAttackRelease(Tone.Frequency(note, "midi"), dur, time, vel),
        release: (time) => s.triggerRelease(time),
        setGlide: (g) => { s.portamento = Math.max(0, Number(g) || 0); },
      };
    }
    // Drone: equation oscillators, a filter, a delay and a granular cloud in
    // one AudioWorklet — see drone.js. The fallback is a detuned saw pad with
    // a slow envelope: none of the character, but never a silent track.
    case "drone": {
      const v = buildDroneVoice(output);
      if (v) return v;
      const s = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "fatsawtooth", count: 3, spread: 20 },
        envelope: { attack: 0.8, decay: 0.2, sustain: 0.9, release: 2.5 },
      });
      s.volume.value = -14;
      s.connect(output);
      return {
        nodes: [s],
        trigger: (note, time, dur, vel) => s.triggerAttackRelease(Tone.Frequency(note, "midi"), dur, time, vel),
        release: (time) => s.releaseAll(time),
      };
    }
    // Vox: a glottal pulse through five formants, consonants and a choir, in
    // one AudioWorklet — see vox.js. The fallback is a soft triangle pad
    // through a fixed "ah" bandpass: no words, but never a silent track.
    case "vox": {
      const v = buildVoxVoice(output);
      if (v) return v;
      const f = new Tone.Filter({ type: "bandpass", frequency: 900, Q: 1.2 }).connect(output);
      const s = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "fattriangle", count: 3, spread: 18 },
        envelope: { attack: 0.08, decay: 0.1, sustain: 0.9, release: 0.4 },
      });
      s.volume.value = -6;
      s.connect(f);
      return {
        nodes: [s, f],
        trigger: (note, time, dur, vel) => s.triggerAttackRelease(Tone.Frequency(note, "midi"), dur, time, vel),
        release: (time) => s.releaseAll(time),
      };
    }
    // Breath: the wind instruments, additive, in one AudioWorklet — see
    // breath.js. The fallback is a filtered saw with a soft attack: a horn
    // patch, not the model, never a silent track.
    case "breath": {
      const v = buildBreathVoice(output);
      if (v) return v;
      const f = new Tone.Filter({ type: "lowpass", frequency: 1800, Q: 1 }).connect(output);
      const s = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "sawtooth" },
        envelope: { attack: 0.04, decay: 0.1, sustain: 0.85, release: 0.12 },
      });
      s.volume.value = -10;
      s.connect(f);
      return {
        nodes: [s, f],
        trigger: (note, time, dur, vel) => s.triggerAttackRelease(Tone.Frequency(note, "midi"), dur, time, vel),
        release: (time) => s.releaseAll(time),
      };
    }
    // Lancet: a snare synthesizer with seven models in one AudioWorklet — see
    // lancet.js. The fallback is the 808 snare, so a track is never silent.
    case "lancet": {
      const v = buildLancetVoice(output);
      if (v) return v;
      return buildDrumSynthNode("808-snare", output);
    }
    // Halo: a cymbal synthesizer with four models in one AudioWorklet — see
    // halo.js. The fallback is the 808's open hat, so a track is never silent.
    case "halo": {
      const v = buildHaloVoice(output);
      if (v) return v;
      return buildDrumSynthNode("808-ohat", output);
    }
    // Siege: the bass drum synth, one AudioWorklet — see siege.js. The fallback is
    // a sine with a pitch drop through a MembraneSynth: a kick, not the kick,
    // but never a silent track.
    case "siege": {
      const v = buildSiegeVoice(output);
      if (v) return v;
      const s = new Tone.MembraneSynth({
        pitchDecay: 0.04, octaves: 3,
        oscillator: { type: "sine" },
        envelope: { attack: 0.001, decay: 0.4, sustain: 0, release: 0.2 },
      }).connect(output);
      return {
        nodes: [s],
        trigger: (note, time, dur, vel) => s.triggerAttackRelease(Tone.Frequency(note, "midi"), dur, time, vel),
        release: (time) => s.triggerRelease(time),
      };
    }
    // Foundry: eight machines behind one filter, one AudioWorklet (see
    // foundry.js). The fallback is a saw PolySynth through a
    // lowpass, never a silent track.
    case "foundry": {
      const v = buildFoundryVoice(output);
      if (v) return v;
      const lp = new Tone.Filter({ type: "lowpass", frequency: 1800, rolloff: -24 }).connect(output);
      const s = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "sawtooth" },
        envelope: { attack: 0.005, decay: 0.4, sustain: 0.5, release: 0.15 },
      }).connect(lp);
      s.volume.value = -12;
      return {
        nodes: [s, lp],
        trigger: (note, time, dur, vel) => s.triggerAttackRelease(Tone.Frequency(note, "midi"), dur, time, vel),
        release: (time) => s.releaseAll(time),
      };
    }
    // Squall: the drum machine voice, one AudioWorklet (see squall.js). The
    // fallback is the 909's kick, so a track is never silent.
    case "squall": {
      const v = buildSquallVoice(output);
      if (v) return v;
      return buildDrumSynthNode("909-kick", output);
    }
    case "tines":     return makePolyPool(6, () => buildTinesVoice(output));
    // Oracle: the poly analog, six voices of morphing VCOs with slop, a drive
    // on the sum and a chorus, in one AudioWorklet — see oracle.js. The
    // fallback is the Tone oscillator pool this engine used to be, never a
    // silent track.
    case "oracle": {
      const v = buildOracleWorkletVoice(output);
      if (v) return v;
      return makePolyPool(6, () => buildOracleVoice(output));
    }
    // Aurora: the pad synth, eight voices of layered wavetables with an
    // ensemble and a space, in one AudioWorklet — see aurora.js. The fallback
    // is the plain Tone pad: thin, never a silent track.
    case "aurora": {
      const v = buildAuroraVoice(output);
      if (v) return v;
      return buildDrumSynthNode("pad", output);
    }
    // Manifold: wave-scanning oscillators through chained mutators and two
    // filters, eight voices in one AudioWorklet (see manifold.js). The fallback
    // is a detuned saw PolySynth through a lowpass, never a silent track.
    case "manifold": {
      const v = buildManifoldVoice(output);
      if (v) return v;
      const lp = new Tone.Filter({ type: "lowpass", frequency: 1800, rolloff: -24 }).connect(output);
      const s = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "fatsawtooth", count: 3, spread: 18 },
        envelope: { attack: 0.01, decay: 0.4, sustain: 0.7, release: 0.3 },
      }).connect(lp);
      s.volume.value = -12;
      return {
        nodes: [s, lp],
        trigger: (note, time, dur, vel) => s.triggerAttackRelease(Tone.Frequency(note, "midi"), dur, time, vel),
        release: (time) => s.releaseAll(time),
      };
    }
    // Leviathan: wavetables in unison, two filters and a synced wobble in one
    // AudioWorklet (see leviathan.js). The fallback
    // is a detuned saw PolySynth through a lowpass, never a silent track.
    case "leviathan": {
      const v = buildLeviathanVoice(output);
      if (v) return v;
      const lp = new Tone.Filter({ type: "lowpass", frequency: 1800, rolloff: -24 }).connect(output);
      const s = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "fatsawtooth", count: 3, spread: 18 },
        envelope: { attack: 0.01, decay: 0.4, sustain: 0.7, release: 0.3 },
      }).connect(lp);
      s.volume.value = -12;
      return {
        nodes: [s, lp],
        trigger: (note, time, dur, vel) => s.triggerAttackRelease(Tone.Frequency(note, "midi"), dur, time, vel),
        release: (time) => s.releaseAll(time),
      };
    }
    // Trellis: the chord synth, one note in and a chord out, in one
    // AudioWorklet — see trellis.js. The fallback is a plain PolySynth on the
    // step's own notes: no chords, but never a silent track.
    case "trellis": {
      const v = buildTrellisVoice(output);
      if (v) return v;
      const s = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "triangle" },
        envelope: { attack: 0.01, decay: 0.4, sustain: 0.6, release: 0.5 },
      }).connect(output);
      s.volume.value = -8;
      return {
        nodes: [s],
        trigger: (note, time, dur, vel) => s.triggerAttackRelease(Tone.Frequency(note, "midi"), dur, time, vel),
        release: (time) => s.releaseAll(time),
      };
    }
    // Creature: a flock of tiny calls in one AudioWorklet (creature.js). The
    // fallback is a short sine PolySynth: the note, and nobody else.
    case "creature": {
      const v = buildCreatureVoice(output);
      if (v) return v;
      const s = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "sine" },
        envelope: { attack: 0.002, decay: 0.12, sustain: 0.2, release: 0.2 },
      }).connect(output);
      s.volume.value = -14;
      return {
        nodes: [s],
        trigger: (note, time, dur, vel) => s.triggerAttackRelease(Tone.Frequency(note, "midi"), dur, time, vel),
        release: (time) => s.releaseAll(time),
      };
    }
    // Gloss: the hyperpop synth in one AudioWorklet (gloss.js). The fallback
    // is a fat saw PolySynth, without the bends, the stutter or the squash.
    case "gloss": {
      const v = buildGlossVoice(output);
      if (v) return v;
      const s = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "fatsawtooth", count: 5, spread: 30 },
        envelope: { attack: 0.002, decay: 0.2, sustain: 0.7, release: 0.1 },
      }).connect(output);
      s.volume.value = -14;
      return {
        nodes: [s],
        trigger: (note, time, dur, vel) => s.triggerAttackRelease(Tone.Frequency(note, "midi"), dur, time, vel),
        release: (time) => s.releaseAll(time),
      };
    }
    // Cartridge: a console's sound chip in one AudioWorklet (cartridge.js).
    // The fallback is a quarter-width pulse PolySynth.
    case "cartridge": {
      const v = buildCartridgeVoice(output);
      if (v) return v;
      const s = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "pulse", width: 0.5 },
        envelope: { attack: 0.001, decay: 0.15, sustain: 0.7, release: 0.03 },
      }).connect(output);
      s.volume.value = -14;
      return {
        nodes: [s],
        trigger: (note, time, dur, vel) => s.triggerAttackRelease(Tone.Frequency(note, "midi"), dur, time, vel),
        release: (time) => s.releaseAll(time),
      };
    }
    // Hellsine: sines through a fold, a drive, a crusher, feedback and a gate,
    // in one AudioWorklet — see hellsine.js. The fallback is a sine PolySynth
    // into a Tone distortion: the idea, without the chain.
    case "hellsine": {
      const v = buildHellsineVoice(output);
      if (v) return v;
      const dist = new Tone.Distortion({ distortion: 0.8, oversample: "2x" }).connect(output);
      const s = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "sine" },
        envelope: { attack: 0.005, decay: 0.3, sustain: 0.8, release: 0.2 },
      }).connect(dist);
      s.volume.value = -8;
      return {
        nodes: [s, dist],
        trigger: (note, time, dur, vel) => s.triggerAttackRelease(Tone.Frequency(note, "midi"), dur, time, vel),
        release: (time) => s.releaseAll(time),
      };
    }
  }
  throw new Error("unknown drum-synth kind: " + kind);
}

// ---- snarl builder -------------------------------------------------
// One voice instance — see makePolyPool for the 4-voice pool used by the
// public engine entry. Oscillators: saw + detuned-saw (ultrasaw) + PWM pulse +
// metalized triangle + sub sine. All summed through a growl soft-clip
// and an amp envelope. The track-level filter + filter env provide the sweep.
export function buildSnarlVoice(output) {
  const freqSig = new Tone.Signal({ units: "frequency", value: 110 });
  const saw   = new Tone.Oscillator({ type: "sawtooth" }).start();
  const sawD  = new Tone.Oscillator({ type: "sawtooth", detune: 10 }).start();
  const pulse = new Tone.PulseOscillator({ width: 0 }).start();
  const tri   = new Tone.Oscillator({ type: "triangle" }).start();
  const sub   = new Tone.Oscillator({ type: "sine" }).start();
  const subMul = new Tone.Multiply(0.5);
  freqSig.connect(saw.frequency);
  freqSig.connect(sawD.frequency);
  freqSig.connect(pulse.frequency);
  freqSig.connect(tri.frequency);
  freqSig.chain(subMul, sub.frequency);

  let pwBaseVal = 0.5;
  let pwDepth   = 0;
  const pwmLfo = new Tone.LFO({ frequency: 0, min: 0.5, max: 0.5, type: "sine" }).start();
  pwmLfo.connect(pulse.width);
  const updatePW = () => {
    pwmLfo.min = Math.max(0.05, pwBaseVal - pwDepth * 0.4);
    pwmLfo.max = Math.min(0.95, pwBaseVal + pwDepth * 0.4);
  };

  const metal = new Tone.WaveShaper(makeMetalizerCurve(0), 2048);
  tri.connect(metal);

  const ultra = new Tone.Gain(0.35);
  sawD.connect(ultra);

  const fmOsc   = new Tone.Oscillator({ type: "sine" }).start();
  const fmMul   = new Tone.Multiply(2);
  freqSig.chain(fmMul, fmOsc.frequency);
  const fmDepth = new Tone.Gain(0);
  fmOsc.connect(fmDepth);
  fmDepth.connect(saw.detune);
  fmDepth.connect(sawD.detune);
  fmDepth.connect(pulse.detune);
  fmDepth.connect(tri.detune);

  const mixSaw   = new Tone.Gain(0.55);
  const mixPulse = new Tone.Gain(0.35);
  const mixTri   = new Tone.Gain(0.2);
  const mixSub   = new Tone.Gain(0.4);
  saw.connect(mixSaw);
  ultra.connect(mixSaw);
  pulse.connect(mixPulse);
  metal.connect(mixTri);
  sub.connect(mixSub);

  const growl = new Tone.Distortion({ distortion: 0.22, oversample: "2x", wet: 0.55 });
  const amp   = new Tone.AmplitudeEnvelope({ attack: 0.004, decay: 0.2, sustain: 0.7, release: 0.3 });
  const trim  = new Tone.Gain(0.38);
  mixSaw.connect(growl);
  mixPulse.connect(growl);
  mixTri.connect(growl);
  // The voice's own filter (voiceFilter.js), over the sub as well, a wire
  // while it is wide open.
  const vcf = buildVoiceFilter(rawCtx(), "dm:snarl");
  mixSub.connect(vcf.node);
  growl.connect(vcf.node);
  Tone.connect(vcf.node, amp);
  amp.connect(trim);
  trim.connect(output);

  let glideSec = 0.015;
  const setMBParam = (key, val) => {
    const v = Math.max(0, Math.min(1, Number(val) || 0));
    vcf.setParam(key, val);
    if (key === "osc1")         mixSaw.gain.value   = v;
    else if (key === "osc2")    mixPulse.gain.value = v;
    else if (key === "osc3")    mixTri.gain.value   = v;
    else if (key === "osc4")    mixSub.gain.value   = v;
    else if (key === "harm")    { pwmLfo.frequency.value = v * 8; pwDepth = v; updatePW(); }
    else if (key === "timb")    { pwBaseVal = 0.1 + v * 0.8; updatePW(); }
    else if (key === "metal")   metal.curve = makeMetalizerCurve(v);
    else if (key === "ultra")   ultra.gain.value = v;
    else if (key === "fm")      fmDepth.gain.value = v * 1800;
  };
  return {
    nodes: [saw, sawD, pulse, tri, sub, subMul, freqSig, pwmLfo, fmOsc, fmMul, fmDepth, metal, ultra, mixSaw, mixPulse, mixTri, mixSub, growl, vcf, amp, trim],
    setGlide: (g) => { glideSec = Math.max(0.002, Number(g) || 0); },
    setParam: setMBParam,
    getAudioParam: (key) => {
      switch (key) {
        case "osc1": return mixSaw.gain;
        case "osc2": return mixPulse.gain;
        case "osc3": return mixTri.gain;
        case "osc4": return mixSub.gain;
        case "ultra": return ultra.gain;
        case "fm":    return fmDepth.gain;
        case "harm":  return pwmLfo.frequency;
      }
      return vcf.getAudioParam(key);
    },
    trigger: (note, time, dur, vel) => {
      const f = Tone.Frequency(note, "midi").toFrequency();
      // Hold the pitch where it is at `time` and ramp from there (a ramp
      // still in flight used to be restarted from its TARGET: a pitch tick).
      if (glideSec > 0) { holdParamAt(freqSig, time); freqSig.linearRampToValueAtTime(f, time + glideSec); }
      else { freqSig.cancelScheduledValues(time); freqSig.setValueAtTime(f, time); }
      vcf.trigger(note, time, dur, vel);
      amp.triggerAttackRelease(Math.max(0.02, dur), time, vel);
    },
    release: (time) => { vcf.release(time); amp.triggerRelease(time); },
  };
}

// ---- ladder builder (the worklet's fallback) --------------------------------
// Two Tone oscillators with a waveform, a range and a tuning each, plus noise,
// through a lowpass and an amp envelope. Used only by a context whose worklet
// failed to register: the four sliders mean about what they mean on the
// worklet, and the sync, the modulation and the spring are not here.
export function buildLadderVoice(output) {
  const freqSig = new Tone.Signal({ units: "frequency", value: 110 });
  const osc1 = new Tone.Oscillator({ type: "sawtooth", detune: 0 }).start();
  const osc2 = new Tone.Oscillator({ type: "sawtooth", detune: 5 }).start();
  const mul1 = new Tone.Multiply(1);
  const mul2 = new Tone.Multiply(1);
  freqSig.chain(mul1, osc1.frequency);
  freqSig.chain(mul2, osc2.frequency);
  const mix1 = new Tone.Gain(0.55);
  const mix2 = new Tone.Gain(0.45);
  osc1.connect(mix1);
  osc2.connect(mix2);
  const noise = new Tone.Noise({ type: "white" }).start();
  const mixNoise = new Tone.Gain(0);
  noise.connect(mixNoise);

  const vcf = new Tone.Filter({ type: "lowpass", rolloff: -24, frequency: 780, Q: 1 });
  const amp = new Tone.AmplitudeEnvelope({ attack: 0.006, decay: 0.22, sustain: 0.6, release: 0.09 });
  const trim = new Tone.Gain(0.4);
  for (const m of [mix1, mix2, mixNoise]) m.connect(vcf);
  vcf.connect(amp);
  amp.connect(trim);
  trim.connect(output);
  const TONE_WAVE = { triangle: "triangle", sawtooth: "sawtooth", square: "square", pulse: "square" };

  let range1 = 0, range2 = 0, freq2 = 0;
  const updateMul = () => {
    mul1.factor.value = Math.pow(2, range1);
    mul2.factor.value = Math.pow(2, range2 + freq2 / 12);
  };
  updateMul();

  let glideSec = 0.02;
  const setLadderParam = (key, val) => {
    const u = Math.max(0, Math.min(1, Number(val) || 0));
    const fall = 0.006 * Math.pow(10, 3.3 * u);
    switch (key) {
      case "osc1":      mix1.gain.value = u; break;
      case "osc2":      mix2.gain.value = u; break;
      case "noise":     mixNoise.gain.value = u; break;
      case "harm":      vcf.frequency.value = 30 * Math.pow(2, u * 9.4); break;
      case "timb":      vcf.Q.value = 0.5 + u * 12; break;
      case "decay":     amp.decay = fall; break;
      case "ldrrel":    amp.release = fall; break;
      case "ldratk":    amp.attack = 0.001 * Math.pow(10, 4 * u); break;
      case "ldrsus":    amp.sustain = u; break;
      case "osc1wave":  if (TONE_WAVE[val]) osc1.type = TONE_WAVE[val]; break;
      case "osc2wave":  if (TONE_WAVE[val]) osc2.type = TONE_WAVE[val]; break;
      case "osc1range": range1 = Number(val) || 0; updateMul(); break;
      case "osc2range": range2 = Number(val) || 0; updateMul(); break;
      case "osc2freq":  freq2 = Number(val) || 0; updateMul(); break;
    }
  };
  return {
    nodes: [osc1, osc2, noise, mul1, mul2, freqSig, mix1, mix2, mixNoise, vcf, amp, trim],
    setGlide: (g) => { glideSec = Math.max(0.002, Number(g) || 0); },
    setParam: setLadderParam,
    getAudioParam: (key) => {
      switch (key) {
        case "osc1":  return mix1.gain;
        case "osc2":  return mix2.gain;
        case "noise": return mixNoise.gain;
      }
      return null;
    },
    trigger: (note, time, dur, vel) => {
      const f = Tone.Frequency(note, "midi").toFrequency();
      // Hold the pitch where it is at `time` and ramp from there (a ramp
      // still in flight used to be restarted from its TARGET: a pitch tick).
      if (glideSec > 0) { holdParamAt(freqSig, time); freqSig.linearRampToValueAtTime(f, time + glideSec); }
      else { freqSig.cancelScheduledValues(time); freqSig.setValueAtTime(f, time); }
      amp.triggerAttackRelease(Math.max(0.02, dur), time, vel);
    },
    release: (time) => amp.triggerRelease(time),
  };
}

// ---- drift 60 builder ----------------------------------------------------
// Drift voice. Single DCO (pulse with LFO-driven PWM) + a sub
// square one octave below + a noise source, into HPF → soft-saturation → amp
// envelope → chorus (the iconic drift chorus), with a filter per voice before the
// amp envelope (voiceFilter.js).
export function buildDriftVoice(output) {
  const freqSig = new Tone.Signal({ units: "frequency", value: 110 });
  const dco  = new Tone.PulseOscillator({ width: 0 }).start();       // width driven by LFO below
  const sub  = new Tone.Oscillator({ type: "square" }).start();
  const subMul = new Tone.Multiply(0.5);
  freqSig.connect(dco.frequency);
  freqSig.chain(subMul, sub.frequency);

  // PWM LFO — min=max sits at base when depth = 0
  let pwBaseVal = 0.5;
  let pwDepth   = 0;
  const pwmLfo = new Tone.LFO({ frequency: 0, min: 0.5, max: 0.5, type: "sine" }).start();
  pwmLfo.connect(dco.width);
  const updatePW = () => {
    pwmLfo.min = Math.max(0.05, pwBaseVal - pwDepth * 0.4);
    pwmLfo.max = Math.min(0.95, pwBaseVal + pwDepth * 0.4);
  };

  let noise = new Tone.Noise({ type: "white" }).start();
  const mixNoise = new Tone.Gain(0);
  noise.connect(mixNoise);

  const mixDco = new Tone.Gain(0.55);
  const mixSub = new Tone.Gain(0.4);
  dco.connect(mixDco);
  sub.connect(mixSub);

  const hpf = new Tone.Filter({ type: "highpass", frequency: 60, rolloff: -12 });
  const amp = new Tone.AmplitudeEnvelope({ attack: 0.005, decay: 0.25, sustain: 0.75, release: 0.35 });
  // Classic drift stereo chorus — baked in since it defines the character.
  const chorus = new Tone.Chorus({ frequency: 0.5, delayTime: 3.5, depth: 0.35, feedback: 0, wet: 0.6, spread: 180 }).start();
  const trim = new Tone.Gain(0.4);
  mixDco.connect(hpf);
  mixSub.connect(hpf);
  mixNoise.connect(hpf);
  // The voice's own filter (voiceFilter.js), a wire while it is wide open.
  const vcf = buildVoiceFilter(rawCtx(), "dm:drift");
  hpf.connect(vcf.node);
  Tone.connect(vcf.node, amp);
  amp.connect(chorus);
  chorus.connect(trim);
  trim.connect(output);

  let glideSec = 0.015;
  const setDriftParam = (key, val) => {
    const v = Math.max(0, Math.min(1, Number(val) || 0));
    vcf.setParam(key, val);
    if (key === "osc1")         mixDco.gain.value   = v;                         // DCO level
    else if (key === "osc2")    mixSub.gain.value   = v;                         // sub level
    else if (key === "osc3")    mixNoise.gain.value = v;                         // noise level
    else if (key === "harm")    { pwmLfo.frequency.value = v * 8; pwDepth = v; updatePW(); }  // PWM rate + depth
    else if (key === "timb")    { pwBaseVal = 0.1 + v * 0.8; updatePW(); }        // pulse width
    else if (key === "morph")   { chorus.wet.value = v; chorus.depth = 0.2 + v * 0.6; }  // chorus intensity
    else if (key === "decay") {                                                   // amp decay + HPF freq
      amp.decay = 0.05 + v * 1.5;
      hpf.frequency.value = 30 + v * 180;
    }
    else if (key === "noisetype") {
      if (val === "white" || val === "pink") {
        try { noise.stop(); } catch {}
        try { noise.disconnect(); } catch {}
        try { noise.dispose(); } catch {}
        noise = new Tone.Noise({ type: val }).start();
        noise.connect(mixNoise);
      }
    }
  };
  return {
    nodes: [dco, sub, subMul, freqSig, pwmLfo, mixDco, mixSub, mixNoise, hpf, vcf, amp, chorus, trim],
    setGlide: (g) => { glideSec = Math.max(0.002, Number(g) || 0); },
    setParam: setDriftParam,
    getAudioParam: (key) => {
      switch (key) {
        case "osc1":  return mixDco.gain;
        case "osc2":  return mixSub.gain;
        case "osc3":  return mixNoise.gain;   // drift's osc3 slot is the noise mix
        case "noise": return mixNoise.gain;
        case "harm":  return pwmLfo.frequency;
      }
      return vcf.getAudioParam(key);
    },
    trigger: (note, time, dur, vel) => {
      const f = Tone.Frequency(note, "midi").toFrequency();
      // Hold the pitch where it is at `time` and ramp from there (a ramp
      // still in flight used to be restarted from its TARGET: a pitch tick).
      if (glideSec > 0) { holdParamAt(freqSig, time); freqSig.linearRampToValueAtTime(f, time + glideSec); }
      else { freqSig.cancelScheduledValues(time); freqSig.setValueAtTime(f, time); }
      vcf.trigger(note, time, dur, vel);
      amp.triggerAttackRelease(Math.max(0.02, dur), time, vel);
    },
    release: (time) => { vcf.release(time); amp.triggerRelease(time); },
  };
}

// ---- electric guitar: the fallback --------------------------------------
// The guitar engine is a worklet model of the whole rig now (string, pickup,
// amp, cab, feedback — see guitar.js). This is what it used to be, kept as the
// fallback for when that worklet fails to register: Tone's Karplus-Strong pluck
// into a drive and tone stage, six of them in a pool. It answers to the same
// four sliders so a track is never silent and never unrecognisable.
export function buildPluckGuitarVoice(output) {
  const pluck = new Tone.PluckSynth({
    attackNoise: 1,
    dampening: 4200,
    resonance: 0.92,
    release: 0.8,
  });
  // Drive stage — moderate distortion by default; controlled by the "dist" param.
  const drive = new Tone.Distortion({ distortion: 0.22, oversample: "2x", wet: 0.55 });
  // Tone shaping — boost mids + slight high roll for a rounded electric-guitar feel.
  const eq = new Tone.EQ3({ low: -2, mid: 2, high: -1 });
  // A little body + space via short reverb and a dash of chorus for chorus-pedal vibe.
  const chorus = new Tone.Chorus({ frequency: 0.7, delayTime: 2.5, depth: 0.25, wet: 0.25 }).start();
  const trim = new Tone.Gain(0.9);
  pluck.connect(drive);
  drive.connect(eq);
  eq.connect(chorus);
  chorus.connect(trim);
  trim.connect(output);

  let lastFreq = 110;
  let glideSec = 0.005;   // guitars don't really glide, but allow a tiny ramp
  const setGuitarParam = (key, val) => {
    const v = Math.max(0, Math.min(1, Number(val) || 0));
    if (key === "harm") {                                         // drive amount
      drive.distortion = 0.05 + v * 0.65;
      drive.wet.value = 0.15 + v * 0.7;
    }
    else if (key === "timb") pluck.dampening = 500 + v * 6500;     // brightness (Hz)
    else if (key === "morph") chorus.wet.value = v;                // chorus wet
    else if (key === "decay") pluck.release = 0.15 + v * 3.2;      // string sustain
  };
  return {
    nodes: [pluck, drive, eq, chorus, trim],
    setGlide: (g) => { glideSec = Math.max(0.002, Number(g) || 0); },
    setParam: setGuitarParam,
    trigger: (note, time, dur, vel) => {
      try {
        // Harder velocity → brighter pick. Tone's PluckSynth has no velocity arg
        // so we modulate output + dampening per hit.
        const v = Math.max(0.15, Math.min(1, vel || 0.8));
        trim.gain.setValueAtTime(0.9 * v * 1.4, time);
        pluck.triggerAttackRelease(Tone.Frequency(note, "midi"), Math.max(0.05, dur), time);
      } catch {}
      lastFreq = Tone.Frequency(note, "midi").toFrequency();
    },
    release: () => { try { pluck.triggerRelease?.(); } catch {} },
  };
}

// ---- electric bass: the fallback ---------------------------------------
// As with the guitar above, the bass engine is a worklet model of the whole rig
// now (bass.js) and this is what it used to be, kept for when that worklet
// fails to register: low-register Karplus-Strong with a darker pluck, a mild
// drive and a low-end boost, four in a pool.
export function buildPluckBassVoice(output) {
  const pluck = new Tone.PluckSynth({
    attackNoise: 0.6,        // softer attack than guitar — fingers, not a pick
    dampening: 2200,         // darker — bass sits below the fundamental guitar range
    resonance: 0.97,         // longer string ring
    release: 1.4,
  });
  const drive = new Tone.Distortion({ distortion: 0.12, oversample: "2x", wet: 0.4 });
  const eq = new Tone.EQ3({ low: 3, mid: 1, high: -4 });   // bass lift + upper cut
  const compGain = new Tone.Gain(1.5);                       // post-EQ makeup gain
  const trim = new Tone.Gain(1.8);
  pluck.connect(drive);
  drive.connect(eq);
  eq.connect(compGain);
  compGain.connect(trim);
  trim.connect(output);

  let lastFreq = 80;
  let glideSec = 0.005;
  const setBassParam = (key, val) => {
    const v = Math.max(0, Math.min(1, Number(val) || 0));
    if (key === "harm") {                           // drive amount (finger → pick → overdriven)
      drive.distortion = 0.03 + v * 0.55;
      drive.wet.value = 0.2 + v * 0.6;
    }
    else if (key === "timb")  pluck.dampening = 400 + v * 4000;    // brightness / pick position
    else if (key === "morph") pluck.resonance = 0.85 + v * 0.14;   // string resonance
    else if (key === "decay") pluck.release = 0.25 + v * 3.5;      // sustain
  };
  return {
    nodes: [pluck, drive, eq, compGain, trim],
    setGlide: (g) => { glideSec = Math.max(0.002, Number(g) || 0); },
    setParam: setBassParam,
    trigger: (note, time, dur, vel) => {
      try {
        const v = Math.max(0.15, Math.min(1, vel || 0.8));
        // Harder attack → fuller output; softer → more finger-style dynamic.
        trim.gain.setValueAtTime(1.8 * (0.7 + v * 0.5), time);
        pluck.triggerAttackRelease(Tone.Frequency(note, "midi"), Math.max(0.05, dur), time);
      } catch {}
      lastFreq = Tone.Frequency(note, "midi").toFrequency();
    },
    release: () => { try { pluck.triggerRelease?.(); } catch {} },
  };
}

// ---- tines piano builder ----------------------------------------------
// Tines electric piano — FM synthesis (modulator into sine carrier) is the
// classic Hexop "full tines" recipe. Harmonicity 3 + high modulation index +
// sharp modulation-envelope decay gives the bell-like attack; amp env long
// release carries the warm tail. Chorus adds the signature Tines warble.
export function buildTinesVoice(output) {
  const synth = new Tone.FMSynth({
    harmonicity: 3,
    modulationIndex: 14,
    oscillator: { type: "sine" },
    envelope: { attack: 0.002, decay: 1.2, sustain: 0, release: 1.6 },
    modulation: { type: "sine" },
    modulationEnvelope: { attack: 0.002, decay: 0.4, sustain: 0, release: 0.6 },
  });
  const chorus = new Tone.Chorus({ frequency: 1.2, delayTime: 2.8, depth: 0.4, wet: 0.3 }).start();
  const trim = new Tone.Gain(0.8);
  synth.connect(chorus);
  chorus.connect(trim);
  trim.connect(output);

  let lastFreq = 261.63;
  let glideSec = 0.002;
  // The bite slider scales what velocity asks for; the middle leaves it alone.
  // It has to act here, in the trigger: every note writes the index, so a
  // value set on the synth alone lasts until the next note and is not heard.
  let bite = 1;
  let struck = 20;
  const indexNow = () => Math.min(36, struck * bite);
  const setTinesParam = (key, val) => {
    const v = Math.max(0, Math.min(1, Number(val) || 0));
    if (key === "harm")      synth.harmonicity.value = 0.5 + v * 5;        // tine color (bell ↔ deep)
    else if (key === "timb") { bite = (2 + v * 28) / 16; synth.modulationIndex.value = indexNow(); }   // brightness / bite
    else if (key === "morph") chorus.wet.value = v;                        // chorus wet
    else if (key === "decay") {                                            // amp env decay + release
      synth.envelope.decay  = 0.1 + v * 3.5;
      synth.envelope.release = 0.3 + v * 4;
      synth.modulationEnvelope.decay = 0.1 + v * 1.2;
    }
  };
  return {
    nodes: [synth, chorus, trim],
    setGlide: (g) => { glideSec = Math.max(0.002, Number(g) || 0); },
    setParam: setTinesParam,
    trigger: (note, time, dur, vel) => {
      try {
        const v = Math.max(0.15, Math.min(1, vel || 0.8));
        // Softer keys = less modulation bite, harder keys = bright tine spank.
        // Modulate the mod index briefly during attack for velocity-sensitivity.
        struck = 6 + v * 20;
        synth.modulationIndex.cancelScheduledValues(time);
        synth.modulationIndex.setValueAtTime(indexNow(), time);
        synth.triggerAttackRelease(Tone.Frequency(note, "midi"), Math.max(0.08, dur), time, v);
      } catch {}
      lastFreq = Tone.Frequency(note, "midi").toFrequency();
    },
    release: () => { try { synth.triggerRelease?.(); } catch {} },
  };
}

// ---- oracle, the Tone fallback --------------------------------------------
// What the oracle was before oracle.js: two phase-locked Tone oscillators (VCO
// 2 a saw/pulse crossfade), a square sub, noise, a Tone.Distortion blended in
// parallel, an amp envelope and a fixed chorus. Kept only as the fallback when
// the worklet will not register, so a track is never silent; it reads the
// four sliders the old way and knows nothing of the panel.
export function buildOracleVoice(output) {
  const freqSig = new Tone.Signal({ units: "frequency", value: 220 });

  // VCO 1 — saw (the workhorse)
  const vco1 = new Tone.Oscillator({ type: "sawtooth", frequency: 220 }).start();
  freqSig.connect(vco1.frequency);

  // VCO 2 — saw/pulse crossfade controlled by `timb`; detuned by `harm`
  const vco2Saw   = new Tone.Oscillator({ type: "sawtooth", frequency: 220 }).start();
  const vco2Pulse = new Tone.PulseOscillator({ width: 0.5, frequency: 220 }).start();
  freqSig.connect(vco2Saw.frequency);
  freqSig.connect(vco2Pulse.frequency);

  // Sub — square at -1 octave
  const sub    = new Tone.Oscillator({ type: "square" }).start();
  const subMul = new Tone.Multiply(0.5);
  freqSig.chain(subMul, sub.frequency);

  // Noise
  const noise = new Tone.Noise({ type: "white" }).start();

  // Mixers
  const mixVco1   = new Tone.Gain(0.6);
  const mixVco2   = new Tone.Gain(0.5);
  const mixSub    = new Tone.Gain(0.25);
  const mixNoise  = new Tone.Gain(0);

  // VCO 2 shape crossfade (saw↔pulse)
  const vco2SawGain   = new Tone.Gain(1);
  const vco2PulseGain = new Tone.Gain(0);
  const vco2Sum       = new Tone.Gain(1);
  vco2Saw.connect(vco2SawGain);
  vco2Pulse.connect(vco2PulseGain);
  vco2SawGain.connect(vco2Sum);
  vco2PulseGain.connect(vco2Sum);
  vco2Sum.connect(mixVco2);

  vco1.connect(mixVco1);
  sub.connect(mixSub);
  noise.connect(mixNoise);

  // Summing bus → drive → amp envelope → chorus
  const preDrive = new Tone.Gain(1);
  mixVco1.connect(preDrive);
  mixVco2.connect(preDrive);
  mixSub.connect(preDrive);
  mixNoise.connect(preDrive);

  // Drive stage — wet controlled by `morph`; distortion kept at 0.5 so turning
  // morph up crossfades to a fixed-character saturation instead of ramping
  // harshness without limit.
  const drive = new Tone.Distortion({ distortion: 0.5, wet: 0 });
  preDrive.connect(drive);

  const amp = new Tone.AmplitudeEnvelope({ attack: 0.005, decay: 0.35, sustain: 0.7, release: 0.45 });
  drive.connect(amp);

  const chorus = new Tone.Chorus({ frequency: 0.45, delayTime: 2.8, depth: 0.3, feedback: 0, wet: 0.22, spread: 180 }).start();
  amp.connect(chorus);

  const trim = new Tone.Gain(0.5);
  chorus.connect(trim);
  trim.connect(output);

  let glideSec = 0.005;
  const setP6Param = (key, val) => {
    const v = Math.max(0, Math.min(1, Number(val) || 0));
    if (key === "osc1")       mixVco1.gain.value  = v;
    else if (key === "osc2")  mixVco2.gain.value  = v;
    else if (key === "osc3")  mixSub.gain.value   = v;
    else if (key === "osc4")  mixNoise.gain.value = v;
    else if (key === "noise") mixNoise.gain.value = v;
    else if (key === "harm") {
      // detune VCO2 ±30 cents; 0.5 = unison, extremes = fat chorus-y width
      const cents = (v - 0.5) * 60;
      vco2Saw.detune.value   = cents;
      vco2Pulse.detune.value = cents;
    }
    else if (key === "timb") {
      // saw↔pulse crossfade via equal-power; also sweep pulse width
      vco2SawGain.gain.value   = Math.cos(v * Math.PI / 2);
      vco2PulseGain.gain.value = Math.sin(v * Math.PI / 2);
      vco2Pulse.width.value    = 0.1 + v * 0.8;
    }
    else if (key === "morph") {
      drive.wet.value = v;
    }
    else if (key === "decay") {
      amp.decay   = 0.05 + v * 2;
      amp.release = 0.1  + v * 2.5;
    }
  };

  return {
    nodes: [vco1, vco2Saw, vco2Pulse, sub, noise, freqSig, subMul,
            mixVco1, mixVco2, mixSub, mixNoise,
            vco2SawGain, vco2PulseGain, vco2Sum,
            preDrive, drive, amp, chorus, trim],
    setGlide: (g) => { glideSec = Math.max(0.002, Number(g) || 0); },
    setParam: setP6Param,
    getAudioParam: (key) => {
      switch (key) {
        case "osc1":  return mixVco1.gain;
        case "osc2":  return mixVco2.gain;
        case "osc3":  return mixSub.gain;
        case "osc4":  return mixNoise.gain;
        case "noise": return mixNoise.gain;
        case "harm":  return vco2Saw.detune;
      }
      return null;
    },
    trigger: (note, time, dur, vel) => {
      const f = Tone.Frequency(note, "midi").toFrequency();
      // Hold the pitch where it is at `time` and ramp from there (a ramp
      // still in flight used to be restarted from its TARGET: a pitch tick).
      if (glideSec > 0) { holdParamAt(freqSig, time); freqSig.linearRampToValueAtTime(f, time + glideSec); }
      else { freqSig.cancelScheduledValues(time); freqSig.setValueAtTime(f, time); }
      amp.triggerAttackRelease(Math.max(0.05, dur), time, vel);
    },
    release: (time) => amp.triggerRelease(time),
  };
}

export class DrumSynthVoice {
  constructor(ctx, key, params) {
    this.ctx = ctx;
    this.type = "drum-synth";
    const e = engineByKey(key);
    this.poly = !!e?.poly;
    this.key = key;
    this.glide = 0;
    this.output = new Tone.Gain(params.vol).toDestination();
    this.kind = key.split(":")[1];
    this.params = { ...params };
    this.built = buildDrumSynthNode(this.kind, this.output);
    this._applyParams();
  }
  _applyParams() {
    if (!this.built.setParam) return;
    for (const k of ["harm", "timb", "morph", "decay",
                     "osc1", "osc2", "osc3", "osc4",
                     "ultra", "fm", "metal",
                     "osc1wave", "osc2wave",
                     "osc1range", "osc2range",
                     "osc2freq", "noise",
                     "sbwave", "sbaccent", "sbtune",
                     ...CONTAGION_NUM_KEYS, ...CONTAGION_SEL_KEYS,
                     ...HEXOP_NUM_KEYS, ...HEXOP_SEL_KEYS,
                     ...GUITAR_NUM_KEYS, ...GUITAR_SEL_KEYS,
                     ...BASS_NUM_KEYS, ...BASS_SEL_KEYS,
                     ...SUB_NUM_KEYS, ...SUB_SEL_KEYS,
                     ...DRONE_NUM_KEYS, ...DRONE_SEL_KEYS,
                     ...VOX_NUM_KEYS, ...VOX_SEL_KEYS, ...VOX_TEXT_KEYS,
                     ...SIEGE_NUM_KEYS, ...SIEGE_SEL_KEYS,
                     ...SQUALL_NUM_KEYS, ...SQUALL_SEL_KEYS,
                     ...FOUNDRY_NUM_KEYS, ...FOUNDRY_SEL_KEYS,
                     ...LADDER_NUM_KEYS, ...LADDER_SEL_KEYS,
                     ...ORACLE_NUM_KEYS, ...ORACLE_SEL_KEYS,
                     ...AURORA_NUM_KEYS, ...AURORA_SEL_KEYS,
                     ...HELLSINE_NUM_KEYS, ...HELLSINE_SEL_KEYS,
                     ...CARTRIDGE_NUM_KEYS, ...CARTRIDGE_SEL_KEYS,
                     ...GLOSS_NUM_KEYS, ...GLOSS_SEL_KEYS,
                     ...CREATURE_NUM_KEYS, ...CREATURE_SEL_KEYS,
                     ...MANIFOLD_NUM_KEYS, ...MANIFOLD_SEL_KEYS,
                     ...LEVIATHAN_NUM_KEYS, ...LEVIATHAN_SEL_KEYS,
                     ...TRELLIS_NUM_KEYS, ...TRELLIS_SEL_KEYS,
                     ...BREATH_NUM_KEYS, ...BREATH_SEL_KEYS,
                     ...LANCET_NUM_KEYS, ...LANCET_SEL_KEYS,
                     ...HALO_NUM_KEYS, ...HALO_SEL_KEYS,
                     ...VOICE_FILTER_NUM_KEYS, ...VOICE_FILTER_SEL_KEYS]) {
      if (this.params?.[k] != null) this.built.setParam(k, this.params[k]);
    }
  }
  getOutputNode() { return this.output.output ?? this.output.input; }
  setDestination(target) {
    try { this.output.disconnect(); } catch {}
    this.output.connect(target);
  }
  setGlide(seconds) {
    this.glide = Math.max(0, Number(seconds) || 0);
    // Tone.MonoSynth has a portamento property
    for (const n of this.built.nodes) {
      if (n instanceof Tone.MonoSynth) n.portamento = this.glide;
    }
    // Custom voices (e.g. snarl) can opt in via built.setGlide
    this.built.setGlide?.(this.glide);
  }
  canInPlaceChange(newKey) { return false; }
  setEngine(key) {
    this.rebuild(key);
  }
  rebuild(key) {
    for (const n of this.built.nodes) { try { n.dispose(); } catch {} }
    this.kind = key.split(":")[1];
    this.key = key;
    const e = engineByKey(key);
    this.poly = !!e?.poly;
    this.built = buildDrumSynthNode(this.kind, this.output);
    this._applyParams();
    if (this._rigDi) this.built.setRigDi?.(true);
  }
  // A guitar or bass played into the rack's nam stage, as a DI (namRig.js).
  setRigBypass(on) { this._rigDi = !!on; this.built?.setRigDi?.(this._rigDi); }
  setParam(key, val) {
    if (key === "vol") this.output.gain.value = val;
    else {
      if (!this.params) this.params = {};
      this.params[key] = val;
      this.built.setParam?.(key, val);
    }
  }
  getAudioParam(key) {
    if (key === "vol") return this.output.gain;
    return this.built?.getAudioParam?.(key) ?? null;
  }
  // `opts` carries the step's written span, which the silverbox needs to tell a tie
  // (which slides into the next note) from a plain step. Other builders ignore it.
  hit(midiNote, time, duration, velocity = 1, opts = null) {
    try { this.built.trigger(midiNote, time, duration, Math.max(0, Math.min(1, velocity)), opts); }
    catch (e) { console.warn("drum-synth trigger", e); }
  }
  // Held-note support for the computer keyboard: attack with a long duration so
  // the envelope sustains, then release once no keyboard keys remain held. (The
  // Tone builders expose only a synth-wide release, so a held chord releases when
  // the last key lifts — fine for playing, and it also releases any sequencer
  // notes if you play while the transport runs.) The worklet synths with a
  // decay release each note by itself, once the decay is heard: keyTail.js.
  noteOn(midiNote, time, velocity = 1, opts = null) {
    const live = this._liveKeys(), mono = !!live && oneVoice(this.kind, this.params);
    live?.before(midiNote, time, mono);
    if (!this._heldNotes) this._heldNotes = new Set();
    this._heldNotes.add(midiNote);
    try { this.built.trigger(midiNote, time, 30, Math.max(0, Math.min(1, velocity)), opts?.stack ? { stack: opts.stack } : undefined); }
    catch (e) { console.warn("drum-synth noteOn", e); }
    live?.press(midiNote, time, mono);
  }
  _liveKeys() {
    // A latched drone ends only with the synth-wide release.
    if (!this.built?.releaseNote || this.built.latches?.()) return null;
    if (this._live?.built !== this.built) this._live = new LiveKeys(this.built);
    return this._live;
  }
  noteOff(midiNote, time) {
    this._heldNotes?.delete(midiNote);
    const live = this._liveKeys();
    if (live) {
      // The chord arp plays every key it holds, so its keys end together.
      const back = oneVoice(this.kind, this.params) && !(this.kind === "cartridge" && this.params?.crtarp === "chord");
      live.release(midiNote, time, keyTailSeconds(this.kind, this.params), back);
      return;
    }
    if (!this._heldNotes || this._heldNotes.size === 0) { try { this.built.release?.(time); } catch {} }
  }
  silence(now) {
    this._heldNotes?.clear();
    this._live?.clear();
    // A builder can tell a stop from a key let go (the halo: a key closes a
    // choked hat, a stop fades a crash too); the rest release either way.
    try { if (this.built.silence) this.built.silence(now); else this.built.release?.(now); } catch {}
  }
  // Latched notes only (releaseSilencedTracks, signal.js): a builder whose
  // notes end on their own has nothing to let go of.
  releaseHeld(now) { try { this.built.releaseHeld?.(now); } catch {} }
  dispose() {
    for (const n of this.built.nodes) { try { n.dispose(); } catch {} }
    try { this.output.dispose(); } catch {}
  }
}

// Build a ping-pong buffer from a sub-region of an input buffer: [forward | reversed].
// Caches per (buffer, startFrac, endFrac) so step-loop playback doesn't rebuild it each hit.
// The grain windows of the sampler's pitch shift (two Hann halves that sum to
// one at the hop; the first grain starts full, so a hit keeps its attack).
const SHIFT_HANN = Float32Array.from({ length: 65 }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / 64));
const SHIFT_HEAD = SHIFT_HANN.map((v, i) => (i <= 32 ? 1 : v));
// The one unified sampler voice. Source is either a user upload
// (track.uploadBuffer, base64-persisted) or a bundled sample (loaded by id from
// track.sampleSource). Replaces the old SampleVoice / UploadVoice / ElevenVoice.
// Region/fade/loop come from the track-level sample settings via opts; the
// note-triggered slicer (Stage 3) overrides the region per note.
export class SamplerVoice {
  constructor(ctx, key, params, track) {
    this.ctx = ctx;
    this.type = "sampler";
    this.poly = true;
    this.key = key;
    this.track = track || null;
    this.boost = ctx.createGain();
    this.boost.gain.value = 1;                    // user samples are usually already hot
    this.output = ctx.createGain();
    this.output.gain.value = params.vol ?? 0.8;
    this.boost.connect(this.output);
    this.output.connect(ctx.destination);
    this.active = new Set();
    this.baseRate = 1;
    this.buffer = track?.uploadBuffer ?? null;
    // Bundled source with no decoded buffer yet → fetch it.
    if (!this.buffer && track?.sampleSource?.kind === "bundled" && track.sampleSource.id) {
      this.loadBundled(track.sampleSource.id);
    }
  }
  loadBundled(id) {
    const url = bundledSampleUrl(id);
    loadBuffer(this.ctx, url).then(buf => {
      if (this.track?.sampleSource?.id === id) { this.buffer = buf; if (this.track) this.track.uploadBuffer = buf; }
    }).catch(err => console.warn("sample load", err));
  }
  getOutputNode() { return this.output; }
  setDestination(target) {
    try { this.output.disconnect(); } catch {}
    this.output.connect(target);
  }
  canInPlaceChange(newKey) { return newKey === "sampler"; }
  setEngine() {}
  setBuffer(buf) { this.buffer = buf; }
  setBaseRate(rate) { this.baseRate = Math.max(0.01, Number(rate) || 1); }
  setParam(key, val) { if (key === "vol") this.output.gain.value = val; }
  getAudioParam(key) { return key === "vol" ? this.output.gain : null; }
  hit(midiNote, time, duration, velocity = 1, opts = null) {
    if (!this.buffer) return;
    // Slicer: the note selects a slice (chromatic from sliceBase); the slice
    // plays at natural rate (no transpose) as a one-shot region, with the
    // track-level fades. Region ends at the next marker, or the sample end when
    // slicePlayMode is "toend". Out-of-range notes are silent.
    const tr = this.track;
    if (tr?.sliceOn && Array.isArray(tr.slices) && tr.slices.length) {
      const idx = Math.round(midiNote) - (tr.sliceBase ?? 60);
      if (idx < 0 || idx >= tr.slices.length) return;
      const sd = tr.sampleDefaults || {};
      const start = Math.max(0, Math.min(1, tr.slices[idx]));
      const rawEnd = (tr.slicePlayMode === "toend") ? (sd.end ?? 1) : (tr.slices[idx + 1] ?? sd.end ?? 1);
      const end = Math.max(start + 0.001, Math.min(1, rawEnd));
      const sopts = { startOffset: start, endOffset: end, fadeIn: sd.fadeIn ?? 0, fadeOut: sd.fadeOut ?? 0, loopMode: "off" };
      const regionWall = ((end - start) * this.buffer.duration) / Math.max(0.01, this.baseRate);
      // A slice plays through (it is a trigger) unless the track is set to gate.
      const sliceDur = sd.play === "gate" ? Math.min(regionWall, Math.max(0.02, duration)) : Math.max(0.05, regionWall);
      const { src, stopTime } = startSampleSource(this.ctx, this.buffer, this.baseRate, time, sliceDur, sopts);
      const g = this.ctx.createGain();
      applySampleFadeEnvelope(g, time, stopTime, Math.max(0, Math.min(1, velocity)), sopts);
      src.connect(g).connect(this.boost);
      src._g = g;                    // for silence(): fade, then stop
      src.stop(stopTime + 0.01);
      this.active.add(src);
      src.onended = () => this.active.delete(src);
      return;
    }
    if (this._hitShifted(midiNote, time, duration, velocity, opts)) return;
    const rate = sampleHitRate(this.baseRate, midiNote, opts);
    const { src, stopTime } = startSampleSource(this.ctx, this.buffer, rate, time, duration, opts);
    const g = this.ctx.createGain();
    applySampleFadeEnvelope(g, time, stopTime, Math.max(0, Math.min(1, velocity)), opts);
    src.connect(g).connect(this.boost);
    src._g = g;                    // for silence(): fade, then stop
    src.stop(stopTime + 0.01);
    this.active.add(src);
    src.onended = () => this.active.delete(src);
  }
  // The pitch select's "shift": the note changes the pitch and the sample
  // keeps its length (buffers.js makeShiftPlanner). Grains are built a quarter
  // second ahead off a timer the hit owns, as the granular voice builds its
  // own, so a long loop is not hundreds of nodes made inside the transport's
  // callback. Returns the hit's record, or null when this hit is not shifted
  // (another mode, or a note at the sample's own pitch).
  _hitShifted(midiNote, time, duration, velocity, opts) {
    if (!opts?.pitchShift) return null;
    const pitchBase = Number.isFinite(opts.pitchBase) ? opts.pitchBase : 60;
    const ratio = Math.pow(2, (midiNote - pitchBase) / 12);
    if (Math.abs(ratio - 1) < 1e-4) return null;
    const buf = this.buffer, ctx = this.ctx;
    const fit = sampleHitRate(this.baseRate, midiNote, { ...opts, pitchLocked: true });
    const startSec = Math.max(0, Math.min(1, opts.startOffset ?? 0)) * buf.duration;
    const endSec = Math.max(startSec + 0.001, Math.min(1, opts.endOffset ?? 1) * buf.duration);
    const loop = (opts.loopMode || "off") !== "off";
    const wall = (endSec - startSec) / Math.max(0.01, fit);
    const stopTime = loop ? time + Math.max(0.1, duration) : oneShotStop(time, wall, duration, opts);
    const g = ctx.createGain();
    applySampleFadeEnvelope(g, time, stopTime, Math.max(0, Math.min(1, velocity)), opts);
    g.connect(this.boost);
    const plan = makeShiftPlanner(buf.getChannelData(0), buf.sampleRate, { startSec, endSec, fit, ratio, loop });
    const rho = fit * ratio;
    const rec = { g, srcs: new Set(), timer: null, end: stopTime, dead: false };
    const finish = () => {
      if (rec.dead) return;
      rec.dead = true;
      if (rec.timer != null) clearTimeout(rec.timer);
      this._shifted?.delete(rec);
      setTimeout(() => { try { g.disconnect(); } catch {} }, Math.max(0, (rec.end - ctx.currentTime) * 1000) + 200);
    };
    // what noteOff and silence() call: fade from here, and no more grains
    rec.src = { stop: (at) => { rec.end = Math.min(rec.end, at); for (const x of rec.srcs) { try { x.stop(at); } catch {} } finish(); } };
    const drain = () => {
      rec.timer = null;
      const until = ctx.currentTime + 0.25;
      for (;;) {
        if (rec.pending == null) rec.pending = plan.next();
        const gr = rec.pending;
        if (!gr || time + gr.t >= rec.end) { finish(); return; }
        if (time + gr.t > until) break;
        rec.pending = null;
        const at = time + gr.t;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = rho;
        const wg = ctx.createGain();
        wg.gain.setValueCurveAtTime(gr.first ? SHIFT_HEAD : SHIFT_HANN, at, SHIFT_GRAIN);
        src.connect(wg).connect(g);
        const room = (loop ? buf.duration : endSec) - gr.pos;
        src.start(at, gr.pos, Math.max(0.001, Math.min(SHIFT_GRAIN * rho, room)));
        src.stop(Math.min(at + SHIFT_GRAIN, rec.end) + 0.01);
        rec.srcs.add(src);
        src.onended = () => { rec.srcs.delete(src); try { wg.disconnect(); } catch {} };
      }
      rec.timer = setTimeout(drain, 80);
    };
    (this._shifted ||= new Set()).add(rec);
    drain();
    return rec;
  }
  // Held-note support for the computer keyboard: start the region/slice with a
  // long duration (loops sustain; one-shots play through) and fade it out on
  // noteOff. Resolves the slice/region exactly like hit().
  noteOn(midiNote, time, velocity = 1, opts = null) {
    if (!this.buffer) return;
    if (!this._held) this._held = new Map();
    const tr = this.track;
    let start, end, fadeIn, fadeOut, loopMode, rate;
    if (tr?.sliceOn && Array.isArray(tr.slices) && tr.slices.length) {
      const idx = Math.round(midiNote) - (tr.sliceBase ?? 60);
      if (idx < 0 || idx >= tr.slices.length) return;
      const sd = tr.sampleDefaults || {};
      start = Math.max(0, Math.min(1, tr.slices[idx]));
      const rawEnd = (tr.slicePlayMode === "toend") ? (sd.end ?? 1) : (tr.slices[idx + 1] ?? sd.end ?? 1);
      end = Math.max(start + 0.001, Math.min(1, rawEnd));
      fadeIn = sd.fadeIn ?? 0; fadeOut = sd.fadeOut ?? 0; loopMode = "off"; rate = this.baseRate;
    } else {
      start = opts?.startOffset ?? 0; end = opts?.endOffset ?? 1;
      fadeIn = opts?.fadeIn ?? 0; fadeOut = opts?.fadeOut ?? 0; loopMode = opts?.loopMode ?? "off";
      rate = sampleHitRate(this.baseRate, midiNote, opts);
    }
    const sopts = { startOffset: start, endOffset: end, fadeIn, fadeOut, loopMode };
    const sliced = !!(tr?.sliceOn && Array.isArray(tr.slices) && tr.slices.length);
    const shifted = sliced ? null : this._hitShifted(midiNote, time, 30, velocity, { ...opts, ...sopts, playMode: "trigger" });
    if (shifted) {
      const was = this._held.get(midiNote);
      if (was) this._stopHeld(was, time);
      this._held.set(midiNote, { src: shifted.src, g: shifted.g, oneShot: loopMode === "off" });
      return;
    }
    const { src, stopTime } = startSampleSource(this.ctx, this.buffer, rate, time, 30, sopts);
    const g = this.ctx.createGain();
    applySampleFadeEnvelope(g, time, stopTime, Math.max(0, Math.min(1, velocity)), sopts);
    src.connect(g).connect(this.boost);
    src._g = g;                    // for silence(): fade, then stop
    src.stop(stopTime + 0.01);
    this.active.add(src);
    src.onended = () => this.active.delete(src);
    const prev = this._held.get(midiNote);
    if (prev) this._stopHeld(prev, time);
    this._held.set(midiNote, { src, g, oneShot: loopMode === "off" });
  }
  noteOff(midiNote, time) {
    const rec = this._held?.get(midiNote);
    if (!rec) return;
    this._held.delete(midiNote);
    // Set to trigger, a key let go leaves a one-shot to play out (a loop has
    // no end of its own, so it still stops with the key).
    if (rec.oneShot && this.track?.sampleDefaults?.play === "trigger") return;
    this._stopHeld(rec, time);
  }
  _stopHeld(rec, time) {
    try {
      rec.g.gain.cancelScheduledValues(time);
      rec.g.gain.setValueAtTime(rec.g.gain.value, time);
      rec.g.gain.linearRampToValueAtTime(0.0001, time + 0.03);
    } catch {}
    try { rec.src.stop(time + 0.05); } catch {}
  }
  silence(now) {
    this._held?.clear();
    // A sample stopped mid-wave at full level is a click. The stop button hid
    // that behind the master ramp; a session load did not.
    for (const s of this.active) fadeStop(s, s._g || null, now);
    this.active.clear();
    for (const rec of [...(this._shifted || [])]) {
      try { rec.g.gain.cancelScheduledValues(now); rec.g.gain.setValueAtTime(rec.g.gain.value, now); rec.g.gain.linearRampToValueAtTime(0, now + 0.006); } catch {}
      rec.src.stop(now + 0.01);
    }
  }
  dispose() {
    this.silence(this.ctx.currentTime);
    try { this.boost.disconnect(); } catch {}
    try { this.output.disconnect(); } catch {}
  }
}

// A multisampled instrument (`inst:<id>`, engineData.js INSTRUMENTS): a real
// recording every few notes, each note played from the nearest one by
// resampling, so nothing is transposed more than a couple of semitones. All of
// an instrument's notes are fetched when the voice is built (a few hundred KB
// for a guitar); a note asked for before its sample has arrived plays the
// nearest one that has, and is silent only until the first does.
// timb is a lowpass after it (300Hz at 0, open from 0.6 up); decay is how long
// a note rings past its step (50ms damped to 3s let ring).
const NOTE_INDEX = { C: 0, "C#": 1, D: 2, "D#": 3, E: 4, F: 5, "F#": 6, G: 7, "G#": 8, A: 9, "A#": 10, B: 11 };
function noteNameToMidi(n) {
  const m = /^([A-G]#?)(-?\d)$/.exec(n);
  return m ? (Number(m[2]) + 1) * 12 + NOTE_INDEX[m[1]] : null;
}
export class InstrumentVoice {
  constructor(ctx, key, params) {
    this.ctx = ctx;
    this.type = "instrument";
    this.poly = true;
    this.key = key;
    this.tone = ctx.createBiquadFilter();
    this.tone.type = "lowpass";
    this.tone.Q.value = 0.5;
    this.output = ctx.createGain();
    this.output.gain.value = params.vol ?? 0.8;
    this.tone.connect(this.output);
    this.output.connect(ctx.destination);
    this.active = new Set();
    this._held = new Map();
    this.release = 0.5;
    this.zones = [];            // [{ midi, buf }] once loaded, sorted by midi
    this.setEngine(key);
    this.setParam("timb", params.timb ?? 0.5);
    this.setParam("decay", params.decay ?? 0.4);
  }
  setEngine(key) {
    this.key = key;
    const inst = instrumentOf(key);
    this.zones = [];
    if (!inst) return;
    const want = key;
    for (const name of inst.notes) {
      const midi = noteNameToMidi(name);
      if (midi == null) continue;
      loadBuffer(this.ctx, instrumentNoteUrl(inst.id, name)).then(buf => {
        if (this.key !== want) return;
        this.zones.push({ midi, buf });
        this.zones.sort((a, b) => a.midi - b.midi);
      }).catch(err => console.warn("instrument sample", name, err));
    }
  }
  canInPlaceChange(newKey) { return String(newKey).startsWith("inst:"); }
  getOutputNode() { return this.output; }
  setDestination(target) {
    try { this.output.disconnect(); } catch {}
    this.output.connect(target);
  }
  setParam(key, val) {
    const v = Number(val);
    if (key === "vol") this.output.gain.value = v;
    else if (key === "timb") {
      const x = Math.max(0, Math.min(1, v / 0.6));
      const hz = x >= 1 ? 20000 : 300 * Math.pow(20000 / 300, x);
      holdParamAt(this.tone.frequency, this.ctx.currentTime);
      this.tone.frequency.linearRampToValueAtTime(hz, this.ctx.currentTime + 0.02);
    } else if (key === "decay") {
      const d = Math.max(0, Math.min(1, v));
      this.release = 0.05 + 3 * d * d;
    }
  }
  getAudioParam(key) {
    if (key === "vol") return this.output.gain;
    return null;
  }
  _zoneFor(midi) {
    let best = null;
    for (const z of this.zones) if (!best || Math.abs(z.midi - midi) < Math.abs(best.midi - midi)) best = z;
    return best;
  }
  _start(midi, time, velocity) {
    const z = this._zoneFor(midi);
    if (!z) return null;
    const src = this.ctx.createBufferSource();
    src.buffer = z.buf;
    src.playbackRate.value = Math.pow(2, (midi - z.midi) / 12);
    const g = this.ctx.createGain();
    const level = 0.2 + 0.8 * Math.pow(Math.max(0, Math.min(1, velocity)), 1.3);
    g.gain.setValueAtTime(0, time);
    g.gain.linearRampToValueAtTime(level, time + 0.003);
    src.connect(g).connect(this.tone);
    src._g = g;
    src.start(time);
    this.active.add(src);
    src.onended = () => { this.active.delete(src); try { g.disconnect(); } catch {} };
    return { src, g, level, end: time + z.buf.duration / src.playbackRate.value };
  }
  _releaseAt(rec, at) {
    const stop = Math.min(rec.end, at + this.release);
    if (stop <= at) return;
    try {
      holdParamAt(rec.g.gain, at);
      rec.g.gain.setTargetAtTime(0, at, this.release / 5);
      rec.src.stop(stop + 0.01);
    } catch {}
  }
  hit(midi, time, duration, velocity = 1) {
    const rec = this._start(midi, time, velocity);
    if (rec) this._releaseAt(rec, time + Math.max(0.02, duration));
  }
  noteOn(midi, time, velocity = 1) {
    const rec = this._start(midi, time, velocity);
    if (!rec) return;
    const prev = this._held.get(midi);
    if (prev) this._releaseAt(prev, time);
    this._held.set(midi, rec);
  }
  noteOff(midi, time) {
    const rec = this._held.get(midi);
    if (!rec) return;
    this._held.delete(midi);
    this._releaseAt(rec, Math.max(time, this.ctx.currentTime));
  }
  silence(now) {
    this._held.clear();
    for (const s of this.active) fadeStop(s, s._g || null, now);
    this.active.clear();
  }
  dispose() {
    this.silence(this.ctx.currentTime);
    try { this.tone.disconnect(); } catch {}
    try { this.output.disconnect(); } catch {}
  }
}

export class CustomToneVoice {
  constructor(ctx, key, params, config) {
    this.ctx = ctx;
    this.type = "custom";
    this.key = key;
    this.config = config;
    this.poly = !!config?.poly;
    this.output = new Tone.Gain(params.vol).toDestination();
    this.build();
  }
  getOutputNode() { return this.output.output ?? this.output.input; }
  setDestination(target) {
    try { this.output.disconnect(); } catch {}
    this.output.connect(target);
  }
  build() {
    const cfg = this.config;
    if (!cfg) { this.synth = null; this.effectNodes = []; return; }
    try {
      const ToneClass = Tone[cfg.synth];
      if (!ToneClass) throw new Error("no Tone class " + cfg.synth);
      const opts = cfg.options || {};
      const effects = (cfg.effects || []).map(e => {
        const EffectClass = Tone[e.type];
        if (!EffectClass) return null;
        try { return new EffectClass(e.options || {}); } catch { return null; }
      }).filter(Boolean);
      const synth = cfg.poly
        ? new Tone.PolySynth(ToneClass, opts)
        : new ToneClass(opts);
      // chain: synth -> effects... -> output
      let last = synth;
      for (const fx of effects) {
        last.connect(fx);
        last = fx;
      }
      last.connect(this.output);
      this.synth = synth;
      this.effectNodes = effects;
    } catch (err) {
      console.warn("custom voice build failed:", err);
      this.synth = null;
      this.effectNodes = [];
    }
  }
  canInPlaceChange(newKey) { return newKey === "custom"; }
  setEngine(key) { this.key = key; }
  applyConfig(newConfig) {
    this.teardown();
    this.config = newConfig;
    this.poly = !!newConfig?.poly;
    this.build();
  }
  setParam(key, val) { if (key === "vol") this.output.gain.value = val; }
  getAudioParam(key) { return key === "vol" ? this.output.gain : null; }
  hit(midiNote, time, duration, velocity = 1) {
    if (!this.synth) return;
    try {
      this.synth.triggerAttackRelease(
        Tone.Frequency(midiNote, "midi"),
        Math.max(0.02, duration),
        time,
        Math.max(0, Math.min(1, velocity))
      );
    } catch (e) { console.warn("custom hit", e); }
  }
  // Keyboard gate: hold on keydown, release on keyup.
  noteOn(midiNote, time, velocity = 1) {
    if (!this.synth) return;
    try { this.synth.triggerAttack(Tone.Frequency(midiNote, "midi"), time, Math.max(0, Math.min(1, velocity))); }
    catch (e) { console.warn("custom noteOn", e); }
  }
  noteOff(midiNote, time) {
    if (!this.synth) return;
    try {
      if (this.poly) this.synth.triggerRelease(Tone.Frequency(midiNote, "midi"), time);
      else this.synth.triggerRelease(time);
    } catch (e) { console.warn("custom noteOff", e); }
  }
  silence() {
    try { this.synth?.releaseAll?.(); } catch {}
    try { this.synth?.triggerRelease?.(); } catch {}
  }
  teardown() {
    for (const fx of this.effectNodes || []) { try { fx.dispose(); } catch {} }
    try { this.synth?.dispose(); } catch {}
    this.synth = null;
    this.effectNodes = [];
  }
  dispose() {
    this.teardown();
    try { this.output.dispose(); } catch {}
  }
}

// Loudness-normalize an AudioBuffer in place using an RMS target, capped at a safe peak
// so transients don't clip. Target is -14 dBFS RMS (≈0.2), matching typical loud-but-not-
// crushed sample levels. Tapers the last ~5ms to zero to kill end-of-sample clicks.
// Return a new AudioBuffer with leading + trailing silence trimmed.
// Uses a short (~10ms) sliding-window RMS to find the first/last above-threshold
// region; preserves a small pad on each side so transients aren't clipped.
// (ElevenVoice + UploadVoice removed — both collapsed into SamplerVoice above.)

// Amp contour for a granular note: quick attack, full level through the note,
// then a linear release tail. Returns 0..1 at grain-onset offset `dt` seconds.
function envAt(dt, noteDur, attackT, releaseT) {
  if (dt < attackT) return dt / attackT;
  if (dt <= noteDur) return 1;
  const rt = dt - noteDur;
  if (rt >= releaseT) return 0;
  return 1 - rt / releaseT;
}

// ---- granular voice -----------------------------------------------------
// A true granular synth modeled on the 1010music nanobox | lemondrop grain
// engine. It granulates the track's uploaded sample (`track.uploadBuffer`).
// Every note sprays a cloud of short, Hann-windowed grains, each a
// BufferSourceNode reading a small slice of the sample, pitched to the note and
// panned across the stereo field.
//
// The play head is either Fixed (grains drawn from a window around `pos`) or
// Moving (the head scans through the buffer at `speed`, wrapping per `loop`).
// Window spreads the read position, Detune adds per-grain random pitch, Jitter
// randomizes grain timing, Pan randomizes stereo placement, and Pattern layers
// octave/fifth pitch jumps. Grain rate follows `density` grains/sec, or a
// tempo-locked musical division when `sync` is on. No sample → silent.
//
// Speed and pitch are independent, which is the whole point of granulating:
// `gspeed` is how fast the play head travels through the sample (0 = frozen,
// negative = backwards, ±2× either way) and changes duration without touching
// pitch; `gpitch` transposes every grain ±24 semitones without changing how
// fast the sample plays through.
//
// Macro params (track sliders): harm → grain size, timb → density,
// morph → play position, decay → spray (a global diffusion macro that boosts
// window + detune + jitter together). Detailed params (granular group):
// gplay, gspeed, gpitch, gloop, gwindow, gjitter, gdetune, gpan, gpattern,
// gsync, grate.

// The grain controls' defaults, ranges and key lists are data in engineData.js
// (readable from Node); re-exported so the imports elsewhere hold.
import { GRAN_DEFAULTS, GRAN_MOD_RANGE, GRAN_NUM_KEYS, GRAN_RATE_BEATS, GRAN_SEL_KEYS, granFromUnit, granToUnit } from "./engineData.js";
export { GRAN_RATE_BEATS, GRAN_DEFAULTS, GRAN_MOD_RANGE, granFromUnit, granToUnit, GRAN_NUM_KEYS, GRAN_SEL_KEYS } from "./engineData.js";

/**
 * One-shot migration of a serialized params blob: legacy `gspeed` was a 0..1
 * slider meaning 0..2×, it is now the multiplier itself (so it can go past 1
 * and reverse). Old blobs carry no marker and their range overlaps the new
 * one, so stamp `gspeedV` once converted.
 * @param {Record<string, any>} params
 */
export function migrateGranularParams(params) {
  if (!params || params.gspeed == null) return;
  if (params.gspeedV !== 2) params.gspeed = (Number(params.gspeed) || 0) * 2;
  params.gspeedV = 2;
}

/**
 * The write side of that migration: mark a params blob as already using the
 * current gspeed semantics, so loading it back doesn't convert it again.
 * @param {Record<string, any>} params @returns {Record<string, any>}
 */
export function stampGranularParams(params) {
  if (params && params.gspeed != null) params.gspeedV = 2;
  return params;
}

// WaveShaper curve: tanh(drive·x). High drive strongly amplifies the (quiet)
// grain sum near 0 while smoothly saturating peaks toward ±1 — makeup gain
// without hard clipping.
function makeGranularDriveCurve(drive = 12, n = 2048) {
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(drive * x);
  }
  return curve;
}

export class GranularVoice {
  constructor(ctx, key, params, track) {
    this.ctx = ctx;
    this.type = "granular";
    this.poly = true;
    this.key = key;
    this.output = ctx.createGain();
    this.output.gain.value = params.vol ?? 0.8;
    this.output.connect(ctx.destination);
    // Two-stage makeup amp: the overlap normalization leaves the grain sum far
    // quieter than the other engines and its level swings a lot with density, so
    // a linear pre-gain lifts it hard, then a tanh shaper gives a soft ceiling —
    // loud without hard-clipping, robust across sparse/dense clouds + quiet samples.
    this.boost = ctx.createGain();
    this.boost.gain.value = 12;
    this.shaper = ctx.createWaveShaper();
    this.shaper.curve = makeGranularDriveCurve(4);
    this.boost.connect(this.shaper);
    this.shaper.connect(this.output);
    this.buffer = track?.uploadBuffer ?? null;
    this.params = { ...params };
    this.active = new Set();
    // macro params (0..1 slider values mapped in setParam)
    this.grainSize = 0.16;  // seconds  (harm)
    this.density   = 49;    // grains/sec (timb)
    this.pos       = 0;     // 0..1 scan position into the buffer (morph)
    this.spray     = 0.2;   // global diffusion macro (decay)
    // detailed grain params (granular group) — seeded from defaults
    this.gplay    = GRAN_DEFAULTS.gplay;
    this.gspeed   = GRAN_DEFAULTS.gspeed;
    this.gpitch   = GRAN_DEFAULTS.gpitch;
    this.gloop    = GRAN_DEFAULTS.gloop;
    this.gwindow  = GRAN_DEFAULTS.gwindow;
    this.gjitter  = GRAN_DEFAULTS.gjitter;
    this.gdetune  = GRAN_DEFAULTS.gdetune;
    this.gpan     = GRAN_DEFAULTS.gpan;
    this.gpattern = GRAN_DEFAULTS.gpattern;
    this.gsync    = GRAN_DEFAULTS.gsync;
    this.grate    = GRAN_DEFAULTS.grate;
    // WAV-modal visualization state (populated during hit()).
    this.grainViz = [];   // [{ s: startT, e: endT, p: posFrac }]
    this.headViz  = null; // last note's scan params for the moving play head
    this._applyParams();
  }
  _applyParams() {
    for (const k of ["harm", "timb", "morph", "decay", "gplay", "gspeed", "gpitch", "gloop",
                     "gwindow", "gjitter", "gdetune", "gpan", "gpattern", "gsync", "grate"]) {
      if (this.params?.[k] != null) this.setParam(k, this.params[k]);
    }
  }
  getOutputNode() { return this.output; }
  setDestination(target) {
    try { this.output.disconnect(); } catch {}
    this.output.connect(target);
  }
  // A granular track keeps its sample across engine no-ops but rebuilds on any
  // real change, same as the sample voices.
  canInPlaceChange(newKey) { return newKey === this.key; }
  setEngine() {}
  setBuffer(buf) { this.buffer = buf; }
  setGlide() {}
  setParam(key, val) {
    if (key === "vol") { this.output.gain.value = val; return; }
    if (!this.params) this.params = {};
    this.params[key] = val;
    const v = Math.max(0, Math.min(1, Number(val) || 0));
    switch (key) {
      case "harm":  this.grainSize = 0.02 + v * 0.98; break;  // 20 ms ↔ ~1 s
      case "timb":  this.density   = 8 + v * 82;       break;  // sparse ↔ dense
      case "morph": this.pos       = v;                break;  // play position
      case "decay": this.spray     = v;                break;  // diffusion macro
      // speed + pitch are the two signed controls here, so they read `val`
      // rather than the 0..1-clamped `v`.
      case "gspeed":  this.gspeed  = Math.max(-4, Math.min(4, Number(val) || 0)); break;
      case "gpitch":  this.gpitch  = Math.max(-24, Math.min(24, Number(val) || 0)); break;
      case "gwindow": this.gwindow = v; break;
      case "gjitter": this.gjitter = v; break;
      case "gdetune": this.gdetune = v; break;
      case "gpan":    this.gpan    = v; break;
      case "gplay":    this.gplay    = String(val); break;
      case "gloop":    this.gloop    = String(val); break;
      case "gpattern": this.gpattern = String(val); break;
      case "grate":    this.grate    = String(val); break;
      case "gsync":    this.gsync    = !!val; break;
    }
  }
  getAudioParam(key) { return key === "vol" ? this.output.gain : null; }
  // Map a fraction along the scan to a wrapped play position per the loop mode.
  _scanPos(startPos, advance, loop = this.gloop) {
    if (loop === "none") return Math.max(0, Math.min(1, startPos + advance));
    const x = startPos + advance;
    if (loop === "bidir") {
      const m = ((x % 2) + 2) % 2;            // triangle 0..1..0
      return m <= 1 ? m : 2 - m;
    }
    return ((x % 1) + 1) % 1;                  // forward wrap
  }
  // How far a grain may stray from the play head, as a half-width in 0..1 of
  // the buffer — a fraction of the sample, not a span in seconds, so window at
  // 100% covers the whole sample whatever its length. Spray widens it further.
  // The one place this relation lives: grain scheduling, the WAV modal's band
  // and its resize drag all read it from here.
  _windowFrac() {
    return Math.min(1, this.gwindow + this.spray * 0.5) * 0.5;
  }
  // Snapshot for the WAV modal: the current play-head position, the window
  // half-width (as a 0..1 fraction), and the read positions of every grain
  // playing at `now`. Grain + head records are stamped during hit().
  vizFrame(now) {
    const t = Number.isFinite(now) ? now : this.ctx.currentTime;
    const bufDur = this.buffer?.duration || 1;
    const windowFrac = this._windowFrac();
    let head = this.pos;
    const h = this.headViz;
    if (h && h.moving && t <= h.until) {
      head = this._scanPos(h.startPos, (h.speed * (t - h.t0)) / bufDur, h.loop);
    }
    const grains = [];
    const keep = [];
    for (const g of this.grainViz) {
      if (g.e < t) continue;                  // expired → drop
      keep.push(g);
      if (g.s <= t) grains.push(g.p);
    }
    if (keep.length !== this.grainViz.length) this.grainViz = keep;
    return { head, windowFrac, grains };
  }
  hit(midiNote, time, duration, velocity = 1, opts = null) {
    if (!this.buffer) return;
    const bufDur = this.buffer.duration;
    if (!(bufDur > 0)) return;
    // Pitch relative to opts.pitchBase (60 = C4 plays the sample at natural rate).
    const pitchBase = Number.isFinite(opts?.pitchBase) ? opts.pitchBase : 60;
    const baseRate = Math.pow(2, (midiNote - pitchBase) / 12);
    const t0 = Math.max(time, this.ctx.currentTime + 0.005);
    const noteDur = Math.max(0.05, duration);
    const attackT = 0.01, releaseT = 0.15;
    const span = noteDur + releaseT;
    const gs = this.grainSize;

    // Grain trigger interval: tempo-locked division when synced, else density.
    let interval;
    if (this.gsync) {
      const bpm = (typeof Tone !== "undefined" && Tone.getTransport?.()?.bpm?.value) || 120;
      const beats = GRAN_RATE_BEATS[this.grate] ?? 0.25;
      interval = Math.max(0.01, beats * (60 / bpm));
    } else {
      interval = 1 / this.density;
    }

    // spray (decay macro) boosts window / detune / jitter together.
    const spray = this.spray;
    const windowFrac = this._windowFrac();
    const jitterAmt = Math.min(1, this.gjitter + spray * 0.4);
    const detuneCents = this.gdetune * 100 + spray * 50;
    const moving = this.gplay === "moving";
    const speed = this.gspeed;                // ±2×, 0 = frozen head
    const pitchMul = Math.pow(2, this.gpitch / 12);

    // Sum overlapping grains toward unity rather than clipping.
    const overlap = Math.max(1, (1 / interval) * gs);
    const grainAmp = (0.9 / Math.sqrt(overlap)) * Math.max(0.05, Math.min(1, velocity));
    const n = Math.min(200, Math.ceil(span / interval));
    // Stamp the play-head scan for the WAV modal (moving head sweeps over `span`).
    this.headViz = { t0, startPos: this.pos, speed, moving, loop: this.gloop, until: t0 + span };
    // Decide every grain now (cheap: numbers), build them into the graph just
    // ahead of when they play (see _enqueueGrains).
    const plan = [];
    for (let i = 0; i < n; i++) {
      const dt = i * interval + (Math.random() - 0.5) * interval * jitterAmt * 2;
      if (dt < 0) continue;
      const env = envAt(dt, noteDur, attackT, releaseT);
      if (env < 0.02) continue;
      // Play-head center: fixed at `pos`, or scanning while moving.
      const center = moving ? this._scanPos(this.pos, (speed * dt) / bufDur) : this.pos;
      const winJit = (Math.random() * 2 - 1) * windowFrac;
      const posFrac = ((center + winJit) % 1 + 1) % 1;
      // Per-grain pitch: random detune + optional octave/fifth pattern jump.
      const cents = (Math.random() * 2 - 1) * detuneCents;
      let semis = 0;
      if (this.gpattern === "oct")   semis = (Math.floor(Math.random() * 3) - 1) * 12;
      else if (this.gpattern === "fifth") semis = (Math.floor(Math.random() * 3) - 1) * 7;
      const rate = baseRate * pitchMul * Math.pow(2, semis / 12 + cents / 1200);
      const pan = (Math.random() * 2 - 1) * this.gpan;
      plan.push([t0 + dt, posFrac * bufDur, gs, rate, grainAmp * env, pan]);
      this.grainViz.push({ s: t0 + dt, e: t0 + dt + gs, p: posFrac });
    }
    // Bound the viz log so long held notes don't grow it without limit.
    if (this.grainViz.length > 600) this.grainViz.splice(0, this.grainViz.length - 600);
    this._enqueueGrains(plan);
  }
  // A long note at high density is hundreds of grains, and each one is three
  // nodes. Building them all at trigger time — synchronously, inside the
  // transport callback — overran it, after which every other track's notes
  // that tick were clamped to "now": one granular pad made the drums late.
  // So a note's grains are built in slices, each a quarter second ahead of
  // the clock, off a timer the note owns (silence() drops what is left).
  _enqueueGrains(plan) {
    if (!plan.length) return;
    if (!this._grainQueues) this._grainQueues = new Set();
    const q = { plan, i: 0, timer: null };
    this._grainQueues.add(q);
    const LOOK = 0.25, TICK_MS = 80;
    const drain = () => {
      q.timer = null;
      const until = this.ctx.currentTime + LOOK;
      while (q.i < q.plan.length && q.plan[q.i][0] <= until) {
        const g = q.plan[q.i++];
        this._scheduleGrain(g[0], g[1], g[2], g[3], g[4], g[5]);
      }
      if (q.i >= q.plan.length) { this._grainQueues.delete(q); return; }
      q.timer = setTimeout(drain, TICK_MS);
    };
    drain();
  }
  // Keyboard gate: keep spraying grains while the key is held (a lookahead
  // scheduler tops up the cloud), stop scheduling on release so the last grains
  // ring out naturally. Live param tweaks apply mid-note since params are read
  // each scheduler tick.
  noteOn(midiNote, time, velocity = 1, opts = null) {
    if (!this.buffer || !(this.buffer.duration > 0)) return;
    const pitchBase = Number.isFinite(opts?.pitchBase) ? opts.pitchBase : 60;
    const t0 = Math.max(time, this.ctx.currentTime + 0.005);
    const rec = {
      baseRate: Math.pow(2, (midiNote - pitchBase) / 12),
      velocity: Math.max(0.05, Math.min(1, velocity)),
      startT: t0, nextGrain: t0, movingBase: this.pos, timer: null, released: false,
    };
    this.headViz = { t0, startPos: this.pos, speed: this.gspeed, moving: this.gplay === "moving", loop: this.gloop, until: t0 + 3600 };
    const LOOKAHEAD = 0.12;
    const tick = () => { if (!rec.released) this._spraySustainGrains(rec, this.ctx.currentTime + LOOKAHEAD); };
    tick();
    rec.timer = setInterval(tick, 50);
    if (!this._grainHeld) this._grainHeld = new Map();
    let arr = this._grainHeld.get(midiNote);
    if (!arr) { arr = []; this._grainHeld.set(midiNote, arr); }
    arr.push(rec);
  }
  noteOff(midiNote, time) {
    const arr = this._grainHeld?.get(midiNote);
    if (!arr) return;
    this._grainHeld.delete(midiNote);
    for (const rec of arr) { rec.released = true; if (rec.timer != null) { clearInterval(rec.timer); rec.timer = null; } }
  }
  // Schedule grains from rec.nextGrain up to `until`, reading live params each call.
  _spraySustainGrains(rec, until) {
    const bufDur = this.buffer?.duration;
    if (!(bufDur > 0)) return;
    const gs = this.grainSize;
    let interval;
    if (this.gsync) {
      const bpm = (typeof Tone !== "undefined" && Tone.getTransport?.()?.bpm?.value) || 120;
      const beats = GRAN_RATE_BEATS[this.grate] ?? 0.25;
      interval = Math.max(0.01, beats * (60 / bpm));
    } else {
      interval = 1 / this.density;
    }
    const spray = this.spray;
    const windowFrac = this._windowFrac();
    const jitterAmt = Math.min(1, this.gjitter + spray * 0.4);
    const detuneCents = this.gdetune * 100 + spray * 50;
    const moving = this.gplay === "moving";
    const speed = this.gspeed;
    const pitchMul = Math.pow(2, this.gpitch / 12);
    const overlap = Math.max(1, (1 / interval) * gs);
    const grainAmp = (0.9 / Math.sqrt(overlap)) * rec.velocity;
    let guard = 0;
    while (rec.nextGrain < until && guard++ < 400) {
      const jit = (Math.random() - 0.5) * interval * jitterAmt * 2;
      const at = rec.nextGrain + Math.max(0, jit);
      const dt = at - rec.startT;
      const atkScale = Math.min(1, dt / 0.02);   // brief note-onset fade-in
      const center = moving ? this._scanPos(rec.movingBase, (speed * dt) / bufDur) : this.pos;
      const winJit = (Math.random() * 2 - 1) * windowFrac;
      const posFrac = ((center + winJit) % 1 + 1) % 1;
      const cents = (Math.random() * 2 - 1) * detuneCents;
      let semis = 0;
      if (this.gpattern === "oct") semis = (Math.floor(Math.random() * 3) - 1) * 12;
      else if (this.gpattern === "fifth") semis = (Math.floor(Math.random() * 3) - 1) * 7;
      const rate = rec.baseRate * pitchMul * Math.pow(2, semis / 12 + cents / 1200);
      const pan = (Math.random() * 2 - 1) * this.gpan;
      this._scheduleGrain(at, posFrac * bufDur, gs, rate, grainAmp * atkScale, pan);
      this.grainViz.push({ s: at, e: at + gs, p: posFrac });
      rec.nextGrain += interval;
    }
    if (this.grainViz.length > 600) this.grainViz.splice(0, this.grainViz.length - 600);
  }
  _scheduleGrain(startT, offset, gs, rate, amp, pan) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffer;
    src.playbackRate.value = rate;
    // clamp so the grain doesn't read past the buffer end
    const consumed = gs * rate;
    const off = Math.max(0, Math.min(offset, this.buffer.duration - consumed - 0.001));
    const g = this.ctx.createGain();
    const half = gs * 0.5;
    g.gain.setValueAtTime(0.0001, startT);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, amp), startT + half);
    g.gain.exponentialRampToValueAtTime(0.0001, startT + gs);
    let tail = g;
    if (pan) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p);
      tail = p;
      src._pan = p;
    }
    src.connect(g);
    src._g = g;                    // for silence(): fade, then stop
    tail.connect(this.boost);
    src.onended = () => {
      try { src.disconnect(); } catch {}
      try { g.disconnect(); } catch {}
      try { src._pan?.disconnect(); } catch {}
      this.active.delete(src);
    };
    try { src.start(startT, off); } catch { return; }
    src.stop(startT + gs + 0.02);
    this.active.add(src);
  }
  silence(now) {
    const at = Math.max(this.ctx.currentTime, Number(now) || this.ctx.currentTime);
    if (this._grainQueues) {
      for (const q of this._grainQueues) if (q.timer != null) clearTimeout(q.timer);
      this._grainQueues.clear();
    }
    for (const s of this.active) fadeStop(s, s._g || null, at);
    if (this._grainHeld) {
      for (const arr of this._grainHeld.values()) for (const rec of arr) { rec.released = true; if (rec.timer != null) clearInterval(rec.timer); }
      this._grainHeld.clear();
    }
  }
  dispose() {
    this.silence(this.ctx.currentTime);
    try { this.boost.disconnect(); } catch {}
    try { this.shaper.disconnect(); } catch {}
    try { this.output.disconnect(); } catch {}
  }
}

// ---- wavetable voice ----------------------------------------------------
// A wavetable oscillator built from single-cycle AKWF waveforms (CC0, bundled
// in public/wavetables/akwf/). Each note loops one cycle at the pitched rate
// (loop frequency = 1 / cycleDuration), so the "wave" param scans a palette of
// timbres from clean basic shapes to instrument models. Per-voice lowpass
// ("warm") and 2-osc unison detune ("detune") round it out; standard amp env
// on "decay". Cycles load once and cache by URL (shared across all voices).
// Param map: harm → wave (table position), timb → warm, morph → detune,
// decay → amp decay/release.
export const WAVETABLE_WAVES = [
  { name: "bw_sin", label: "sine" }, { name: "bw_tri", label: "tri" },
  { name: "bw_sawrounded", label: "saw soft" }, { name: "bw_saw", label: "saw" },
  { name: "bw_sawbright", label: "saw bright" }, { name: "bw_squrounded", label: "squ soft" },
  { name: "bw_squ", label: "square" }, { name: "eorgan", label: "organ" },
  { name: "epiano", label: "e.piano" }, { name: "piano", label: "piano" },
  { name: "cello", label: "cello" }, { name: "violin", label: "violin" },
  { name: "flute", label: "flute" }, { name: "oboe", label: "oboe" },
  { name: "clarinett", label: "clarinet" }, { name: "altosax", label: "sax" },
  { name: "ebass", label: "e.bass" }, { name: "eguitar", label: "e.guitar" },
  { name: "theremin", label: "theremin" }, { name: "fmsynth", label: "fm" },
  { name: "overtone", label: "overtone" }, { name: "distorted", label: "distort" },
  { name: "oscchip", label: "chip" }, { name: "vgame", label: "vgame" },
];
let _wtBuffers = null;
let _wtLoading = null;
function loadWavetable(ctx) {
  if (_wtBuffers) return Promise.resolve(_wtBuffers);
  if (_wtLoading) return _wtLoading;
  _wtLoading = Promise.all(
    WAVETABLE_WAVES.map(w => loadBuffer(ctx, `/wavetables/akwf/${w.name}.wav`).catch(() => null))
  ).then(bufs => { _wtBuffers = bufs; return bufs; });
  return _wtLoading;
}

// Single-cycle frame length for custom wavetables built in the editor.
export const WT_FRAME_LEN = 256;

export class WavetableVoice {
  constructor(ctx, key, params, track) {
    this.ctx = ctx;
    this.type = "wavetable";
    this.poly = true;
    this.key = key;
    this.output = ctx.createGain();
    this.output.gain.value = params.vol ?? 0.8;
    this.output.connect(ctx.destination);
    this.active = new Set();
    this.params = { ...params };
    this.wavePos = 0;     // 0..1 index into the table (harm)
    this.warm = 0.7;      // lowpass amount (timb)
    this.detune = 0;      // unison detune spread (the "detune" slider = morph param)
    // Unison voice count. Each note plays this many copies of the wave, spread
    // symmetrically across ±detune cents — 1 is a single clean voice, higher
    // counts thicken it supersaw-style. Level is compensated so stacking voices
    // doesn't just get louder.
    this.unison = 2;
    this.ampDecay = 0.3;  // (unused directly; kept for parity)
    this.ampRelease = 0.3;
    this.buffers = null;
    // Custom multi-frame wavetable (built in the editor). When present it replaces
    // the AKWF palette; the wave knob morphs (crossfades) across the frames.
    this.frameBufs = null;   // AudioBuffer[] — one single-cycle buffer per frame
    // Wave-scan modulator: automatically sweeps the table position over time so
    // the timbre cycles through the frames. null when off. See setScan().
    this.scan = null;
    this.scanPhase = 0;      // advances at scan.hz cycles/sec (free-running)
    this.scanPos = 0;        // resolved 0..1 table position
    this._scanRaf = null;
    this._scanRecs = new Set();  // per-note morph records (frame crossfader)
    // Interpolation state for the "random" direction — one per independent
    // sweep: the shared free-running one, plus a private one per retriggered note.
    this._rand = { cycle: -1, from: 0, to: 0 };
    this._held = new Map();  // midi -> [handle] for keyboard gate (noteOn/noteOff)
    loadWavetable(ctx).then(b => { this.buffers = b; }).catch(e => console.warn("wavetable load", e));
    if (track?.wavetable?.frames?.length) this.setWavetable(track.wavetable.frames);
    if (track?.wavetable?.unison != null) this.setUnison(track.wavetable.unison);
    this._applyParams();
  }
  /** Set the unison voice count (1–7). */
  setUnison(n) {
    this.unison = Math.max(1, Math.min(7, Math.round(Number(n) || 1)));
  }
  /**
   * Per-voice detune offsets in cents for one note, spread evenly across the
   * unison stack (…−d, 0, +d…), plus the gain each copy gets so the stack sums
   * to roughly the level of a single voice.
   */
  _unisonSpread() {
    const n = Math.max(1, this.unison | 0);
    const cents = this.detune * this.detune * 30;   // "detune" slider → up to ±30 cents
    const offsets = [];
    for (let u = 0; u < n; u++) offsets.push(n === 1 ? 0 : ((u / (n - 1)) * 2 - 1) * cents);
    // Gain compensation depends on how correlated the copies are: at zero detune
    // they're identical and sum coherently (1/n keeps the level), and by a few
    // cents apart they drift out of phase and sum like noise (1/√n). Anything
    // fixed would make the stack jump in level as the detune knob leaves zero.
    const decorrelated = Math.min(1, cents / 6);
    return { offsets, gain: 1 / Math.pow(n, 0.5 + 0.5 * (1 - decorrelated)) };
  }
  /** The frame buffers the scan sweeps across: custom table if built, else AKWF palette. */
  _frameList() {
    if (this.frameBufs && this.frameBufs.length) return this.frameBufs;
    if (this.buffers && this.buffers.length) return this.buffers.filter(Boolean);
    return [];
  }
  /**
   * Configure (or clear) the wave-scan modulator.
   * @param {?{enabled:boolean,dir:string,start:number,range:number,retrig:boolean}} cfg
   * @param {number} hz cycles per second (resolved from rate or bpm-sync by the caller)
   */
  setScan(cfg, hz) {
    if (!cfg?.enabled) {
      this.scan = null;
      if (this._scanRecs.size) this._startScanLoop();  // keep draining any ringing notes
      return;
    }
    const clamp01 = (x) => Math.max(0, Math.min(1, Number(x) || 0));
    this.scan = {
      enabled: true,
      hz: Math.max(0.0001, Number(hz) || 0.0001),
      dir: cfg.dir || "up",
      start: clamp01(cfg.start ?? 0),
      range: clamp01(cfg.range ?? 1),
      retrig: !!cfg.retrig,
    };
    this.scanPos = this._scanPosition();
    this._startScanLoop();
  }
  /**
   * Resolve a 0..1 table position from a sweep phase + direction.
   * @param {number} [phase] sweep phase in cycles — the free-running one by
   *   default, or a note's own (retriggered) phase.
   * @param {{cycle:number,from:number,to:number}} [rand] that sweep's "random"
   *   interpolation state, so retriggered notes pick their own targets.
   */
  _scanPosition(phase = this.scanPhase, rand = this._rand) {
    const sc = this.scan;
    if (!sc) return this.scanPos;
    const r = phase - Math.floor(phase);  // 0..1 within this cycle
    let s;
    switch (sc.dir) {
      case "down":   s = 1 - r; break;
      case "updown": s = r < 0.5 ? r * 2 : 2 - r * 2; break;
      case "random": {
        const cyc = Math.floor(phase);
        if (cyc !== rand.cycle) {
          rand.cycle = cyc;
          rand.from = rand.to;
          rand.to = Math.random();
        }
        s = rand.from + (rand.to - rand.from) * r;
        break;
      }
      default: s = r;  // up
    }
    let pos = sc.start + s * sc.range;
    pos -= Math.floor(pos);  // wrap into 0..1 so it keeps cycling
    return pos;
  }
  /**
   * A note's own scan sweep state. With retrig off every note shares the
   * free-running sweep (phase offset 0); with it on the note zeroes its phase at
   * note-on, so each hit starts the sweep from the scan's start position.
   */
  _newScanSweep() {
    return this.scan?.retrig
      ? { phase0: this.scanPhase, rand: { cycle: -1, from: 0, to: 0 } }
      : { phase0: 0, rand: this._rand };
  }
  /** Advance a note record's resolved table position from the current phase. */
  _updateRecPos(rec) {
    rec.pos = this._scanPosition(this.scanPhase - (rec.phase0 || 0), rec.rand || this._rand);
    return rec.pos;
  }
  _startScanLoop() {
    if (this._scanRaf != null) return;
    let last = this.ctx.currentTime;
    const tick = () => {
      const now = this.ctx.currentTime;
      const dt = Math.max(0, Math.min(0.1, now - last)); last = now;
      if (this.scan?.enabled) {
        this.scanPhase += dt * this.scan.hz;
        this.scanPos = this._scanPosition();
        for (const rec of this._scanRecs) { this._updateRecPos(rec); this._applyScanToRec(rec, now); }
      }
      this._pruneScanRecs(now);   // keep pruning even when off so ringing notes drain
      this._scanRaf = (this.scan?.enabled || this._scanRecs.size) ? requestAnimationFrame(tick) : null;
    };
    this._scanRaf = requestAnimationFrame(tick);
  }
  _stopScanLoop() {
    if (this._scanRaf != null) { try { cancelAnimationFrame(this._scanRaf); } catch {} this._scanRaf = null; }
  }
  /** Create the phase-aligned looping source(s) for one frame of a morph record. */
  _makeFrameSlot(rec, idx, now, initGain) {
    const buf = rec.frames[idx];
    if (!buf || !(buf.duration > 0)) return null;
    const gain = this.ctx.createGain();
    gain.gain.value = Math.max(0, initGain || 0);
    gain.connect(rec.mix);
    const startAt = Math.max(now, rec.t0);
    // Align to the note's global loop phase so frames sum without comb filtering.
    const phase = (startAt - rec.t0) * rec.targetFreq;
    const offset = (phase - Math.floor(phase)) * buf.duration;
    // One source per unison voice, all sharing this frame's crossfade gain.
    const { offsets, gain: uniGain } = rec.unison || { offsets: [0], gain: 1 };
    const srcs = [];
    for (const cents of offsets) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf; src.loop = true; src.loopStart = 0; src.loopEnd = buf.duration;
      src.playbackRate.value = rec.targetFreq * buf.duration;   // loop at the note's pitch
      src.detune.value = cents;
      if (uniGain !== 1) {
        const ug = this.ctx.createGain();
        ug.gain.value = uniGain;
        src.connect(ug); ug.connect(gain);
      } else src.connect(gain);
      try { src.start(startAt, offset); } catch { try { src.start(startAt); } catch {} }
      if (Number.isFinite(rec.stopAt)) { try { src.stop(rec.stopAt); } catch {} }  // held notes stop on release
      srcs.push(src);
    }
    if (!srcs.length) { try { gain.disconnect(); } catch {} return null; }
    const slot = { src: srcs[0], srcs, gain, idx, retireAt: null };
    srcs[0].onended = () => {
      for (const s of srcs) { try { s.disconnect(); } catch {} }
      try { gain.disconnect(); } catch {}
      if (rec.slots.get(idx) === slot) rec.slots.delete(idx);
    };
    rec.slots.set(idx, slot);
    return slot;
  }
  /** Set each frame's crossfade gain for one note record from its scan position. */
  _applyScanToRec(rec, now) {
    const n = rec.n;
    const fp = Math.max(0, Math.min(1, rec.pos ?? this.scanPos)) * (n - 1);
    const i0 = Math.floor(fp), i1 = Math.min(n - 1, i0 + 1), frac = fp - i0;
    const targets = new Map();
    targets.set(i0, 1 - frac);
    if (i1 !== i0) targets.set(i1, frac);
    for (const [idx, g] of targets) {
      const slot = rec.slots.get(idx);
      if (slot) { slot.retireAt = null; slot.gain.gain.setTargetAtTime(g, now, 0.02); }
      else {
        // New frame always fades up from 0 so the table wrap (n-1 → 0) crossfades
        // click-free instead of the incoming source snapping to full gain.
        const ns = this._makeFrameSlot(rec, idx, now, 0);
        if (ns) ns.gain.gain.setTargetAtTime(g, now, 0.02);
      }
    }
    for (const [idx, slot] of rec.slots) {
      if (targets.has(idx)) continue;
      slot.gain.gain.setTargetAtTime(0, now, 0.02);
      if (slot.retireAt == null) slot.retireAt = now + 0.15;   // stop once faded out
    }
  }
  _pruneScanRecs(now) {
    for (const rec of this._scanRecs) {
      for (const [, slot] of rec.slots) {
        if (slot.retireAt != null && now >= slot.retireAt) {
          slot.retireAt = null;
          for (const sc of slot.srcs) { try { sc.stop(now); } catch {} }   // onended disconnects + removes the slot
        }
      }
      if (now >= rec.stopAt + 0.06) {
        for (const [, slot] of rec.slots) {
          for (const sc of slot.srcs) { try { sc.stop(); } catch {} try { sc.disconnect(); } catch {} }
          try { slot.gain.disconnect(); } catch {}
        }
        rec.slots.clear();
        try { rec.mix.disconnect(); } catch {}
        try { rec.filt && rec.filt.disconnect(); } catch {}
        try { rec.amp.disconnect(); } catch {}
        this._scanRecs.delete(rec);
      }
    }
  }
  /** Build per-frame single-cycle AudioBuffers from raw sample arrays. */
  setWavetable(frames) {
    if (!Array.isArray(frames) || !frames.length) { this.frameBufs = null; return; }
    const sr = this.ctx.sampleRate;
    this.frameBufs = frames.map(fr => {
      const N = fr.length || WT_FRAME_LEN;
      const b = this.ctx.createBuffer(1, N, sr);
      b.getChannelData(0).set(Float32Array.from(fr));
      return b;
    });
  }
  /** Interpolate the two frames bracketing wavePos into one single-cycle buffer. */
  _morphBuffer(pos) {
    const bufs = this.frameBufs;
    const n = bufs.length;
    if (n === 1) return bufs[0];
    const f = Math.max(0, Math.min(1, pos)) * (n - 1);
    const i0 = Math.floor(f), i1 = Math.min(n - 1, i0 + 1), frac = f - i0;
    if (frac < 1e-4) return bufs[i0];
    const a = bufs[i0].getChannelData(0), b = bufs[i1].getChannelData(0);
    const N = a.length;
    const out = this.ctx.createBuffer(1, N, this.ctx.sampleRate);
    const d = out.getChannelData(0);
    for (let i = 0; i < N; i++) d[i] = a[i] * (1 - frac) + b[i] * frac;
    return out;
  }
  _applyParams() {
    for (const k of ["harm", "timb", "morph", "decay"]) {
      if (this.params?.[k] != null) this.setParam(k, this.params[k]);
    }
  }
  getOutputNode() { return this.output; }
  setDestination(target) {
    try { this.output.disconnect(); } catch {}
    this.output.connect(target);
  }
  canInPlaceChange(newKey) { return newKey === this.key; }
  setEngine() {}
  setGlide() {}
  setParam(key, val) {
    if (key === "vol") { this.output.gain.value = val; return; }
    if (!this.params) this.params = {};
    this.params[key] = val;
    const v = Math.max(0, Math.min(1, Number(val) || 0));
    if (key === "harm")       this.wavePos = v;
    else if (key === "timb")  this.warm = v;
    else if (key === "morph") this.detune = v;
    else if (key === "decay") { this.ampDecay = 0.03 + v * 1.2; this.ampRelease = 0.05 + v * 1.5; }
  }
  getAudioParam(key) { return key === "vol" ? this.output.gain : null; }
  hit(midiNote, time, duration, velocity = 1) {
    if (this.scan?.enabled && this._frameList().length) {
      this._hitScan(midiNote, time, duration, velocity);
      return;
    }
    let buf;
    if (this.frameBufs && this.frameBufs.length) {
      buf = this._morphBuffer(this.wavePos);       // custom wavetable: morph frames
    } else if (this.buffers && this.buffers.length) {
      const idx = Math.min(this.buffers.length - 1, Math.max(0, Math.round(this.wavePos * (this.buffers.length - 1))));
      buf = this.buffers[idx];                      // AKWF palette fallback
    }
    if (!buf || !(buf.duration > 0)) return;
    const loopFreq = 1 / buf.duration;                       // Hz the raw cycle loops at
    const targetFreq = Tone.Frequency(midiNote, "midi").toFrequency();
    const rate = targetFreq / loopFreq;
    const t0 = Math.max(time, this.ctx.currentTime + 0.002);
    const noteDur = Math.max(0.03, duration);
    const peak = Math.max(0.0001, Math.min(1, velocity)) * 0.5;
    const atk = 0.005;
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(peak, t0 + atk);
    const relStart = Math.max(t0 + atk, t0 + noteDur);
    amp.gain.setValueAtTime(peak, relStart);
    amp.gain.exponentialRampToValueAtTime(0.0001, relStart + this.ampRelease);
    // Per-voice lowpass for "warm" (independent of the track filter).
    let tail = amp, filt = null;
    if (this.warm < 0.99) {
      filt = this.ctx.createBiquadFilter();
      filt.type = "lowpass";
      filt.frequency.value = 200 * Math.pow(2, this.warm * 7);   // ~200Hz..25kHz
      filt.Q.value = 0.3;
      amp.connect(filt);
      tail = filt;
    }
    tail.connect(this.output);
    const stopAt = relStart + this.ampRelease + 0.02;
    const { offsets, gain: uniGain } = this._unisonSpread();
    const srcs = [];
    for (const cents of offsets) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.loopStart = 0;
      src.loopEnd = buf.duration;
      src.playbackRate.value = rate;
      src.detune.value = cents;
      if (uniGain !== 1) {
        const g = this.ctx.createGain();
        g.gain.value = uniGain;
        src.connect(g); g.connect(amp);
      } else src.connect(amp);
      src.start(t0);
      src.stop(stopAt);
      srcs.push(src);
    }
    const rec = { srcs, amp };
    srcs[0].onended = () => {
      for (const s of srcs) { try { s.disconnect(); } catch {} }
      try { amp.disconnect(); } catch {}
      try { filt && filt.disconnect(); } catch {}
      this.active.delete(rec);
    };
    this.active.add(rec);
  }
  /**
   * Scan-mode note: a bank of phase-aligned looping frame sources crossfaded by
   * the wave-scan modulator, so the timbre morphs across the table while the
   * note sustains (and every new note picks up the sweep's current position).
   */
  _hitScan(midiNote, time, duration, velocity = 1) {
    const frames = this._frameList();
    if (!frames.length) return;
    const targetFreq = Tone.Frequency(midiNote, "midi").toFrequency();
    const t0 = Math.max(time, this.ctx.currentTime + 0.002);
    const noteDur = Math.max(0.03, duration);
    const peak = Math.max(0.0001, Math.min(1, velocity)) * 0.5;
    const atk = 0.005;
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(peak, t0 + atk);
    const relStart = Math.max(t0 + atk, t0 + noteDur);
    amp.gain.setValueAtTime(peak, relStart);
    amp.gain.exponentialRampToValueAtTime(0.0001, relStart + this.ampRelease);
    let tail = amp, filt = null;
    if (this.warm < 0.99) {
      filt = this.ctx.createBiquadFilter();
      filt.type = "lowpass";
      filt.frequency.value = 200 * Math.pow(2, this.warm * 7);
      filt.Q.value = 0.3;
      amp.connect(filt);
      tail = filt;
    }
    tail.connect(this.output);
    const mix = this.ctx.createGain();
    mix.gain.value = 1;
    mix.connect(amp);
    const stopAt = relStart + this.ampRelease + 0.02;
    const rec = { frames, n: frames.length, targetFreq, t0, amp, filt, mix, stopAt, slots: new Map(), unison: this._unisonSpread(), ...this._newScanSweep() };
    this._scanRecs.add(rec);
    this._updateRecPos(rec);
    this._applyScanToRec(rec, t0);   // seed the initial frame pair so sound starts immediately
    this._startScanLoop();
  }
  // ---- keyboard gate: sustain while held, release on noteOff ----
  _addHeld(midi, handle) {
    let arr = this._held.get(midi);
    if (!arr) { arr = []; this._held.set(midi, arr); }
    arr.push(handle);
  }
  noteOn(midiNote, time, velocity = 1) {
    if (this.scan?.enabled && this._frameList().length) { this._noteOnScan(midiNote, time, velocity); return; }
    let buf;
    if (this.frameBufs && this.frameBufs.length) buf = this._morphBuffer(this.wavePos);
    else if (this.buffers && this.buffers.length) {
      const idx = Math.min(this.buffers.length - 1, Math.max(0, Math.round(this.wavePos * (this.buffers.length - 1))));
      buf = this.buffers[idx];
    }
    if (!buf || !(buf.duration > 0)) return;
    const targetFreq = Tone.Frequency(midiNote, "midi").toFrequency();
    const rate = targetFreq * buf.duration;               // loop the single cycle at pitch
    const t0 = Math.max(time, this.ctx.currentTime + 0.002);
    const peak = Math.max(0.0001, Math.min(1, velocity)) * 0.5;
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(peak, t0 + 0.005);   // attack, then sustain until release
    let tail = amp, filt = null;
    if (this.warm < 0.99) {
      filt = this.ctx.createBiquadFilter();
      filt.type = "lowpass";
      filt.frequency.value = 200 * Math.pow(2, this.warm * 7);
      filt.Q.value = 0.3;
      amp.connect(filt);
      tail = filt;
    }
    tail.connect(this.output);
    const { offsets, gain: uniGain } = this._unisonSpread();
    const srcs = [];
    for (const cents of offsets) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf; src.loop = true; src.loopStart = 0; src.loopEnd = buf.duration;
      src.playbackRate.value = rate;
      src.detune.value = cents;
      if (uniGain !== 1) {
        const g = this.ctx.createGain();
        g.gain.value = uniGain;
        src.connect(g); g.connect(amp);
      } else src.connect(amp);
      src.start(t0);
      srcs.push(src);
    }
    this._addHeld(midiNote, { srcs, amp, filt, released: false });
  }
  /** Held note in scan mode: a sustaining crossfader that keeps sweeping until release. */
  _noteOnScan(midiNote, time, velocity = 1) {
    const frames = this._frameList();
    if (!frames.length) return;
    const targetFreq = Tone.Frequency(midiNote, "midi").toFrequency();
    const t0 = Math.max(time, this.ctx.currentTime + 0.002);
    const peak = Math.max(0.0001, Math.min(1, velocity)) * 0.5;
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(peak, t0 + 0.005);
    let tail = amp, filt = null;
    if (this.warm < 0.99) {
      filt = this.ctx.createBiquadFilter();
      filt.type = "lowpass";
      filt.frequency.value = 200 * Math.pow(2, this.warm * 7);
      filt.Q.value = 0.3;
      amp.connect(filt);
      tail = filt;
    }
    tail.connect(this.output);
    const mix = this.ctx.createGain();
    mix.gain.value = 1;
    mix.connect(amp);
    // stopAt Infinity → frame sources loop open-endedly; release() sets it finite.
    const rec = { frames, n: frames.length, targetFreq, t0, amp, filt, mix, stopAt: Infinity, slots: new Map(), unison: this._unisonSpread(), ...this._newScanSweep() };
    this._scanRecs.add(rec);
    this._updateRecPos(rec);
    this._applyScanToRec(rec, t0);
    this._startScanLoop();
    this._addHeld(midiNote, { rec, released: false });
  }
  noteOff(midiNote, time) {
    const arr = this._held.get(midiNote);
    if (!arr) return;
    this._held.delete(midiNote);
    for (const h of arr) h.rec ? this._releaseScanNote(h, time) : this._releaseStaticNote(h, time);
  }
  _releaseStaticNote(h, time) {
    if (h.released) return; h.released = true;
    const now = Math.max(this.ctx.currentTime, Number(time) || 0);
    try {
      h.amp.gain.cancelScheduledValues(now);
      h.amp.gain.setValueAtTime(Math.max(0.0001, h.amp.gain.value), now);
      h.amp.gain.exponentialRampToValueAtTime(0.0001, now + this.ampRelease);
    } catch {}
    const stopAt = now + this.ampRelease + 0.02;
    for (const s of h.srcs) { try { s.stop(stopAt); } catch {} }
    const first = h.srcs[0];
    if (first) first.onended = () => {
      for (const s of h.srcs) { try { s.disconnect(); } catch {} }
      try { h.amp.disconnect(); } catch {}
      try { h.filt && h.filt.disconnect(); } catch {}
    };
  }
  _releaseScanNote(h, time) {
    if (h.released) return; h.released = true;
    const rec = h.rec;
    const now = Math.max(this.ctx.currentTime, Number(time) || 0);
    try {
      rec.amp.gain.cancelScheduledValues(now);
      rec.amp.gain.setValueAtTime(Math.max(0.0001, rec.amp.gain.value), now);
      rec.amp.gain.exponentialRampToValueAtTime(0.0001, now + this.ampRelease);
    } catch {}
    const stopAt = now + this.ampRelease + 0.02;
    rec.stopAt = stopAt;                                   // let _pruneScanRecs finalize it
    for (const [, slot] of rec.slots) for (const sc of slot.srcs) { try { sc.stop(stopAt); } catch {} }
    this._startScanLoop();
  }
  silence(now) {
    const at = Math.max(this.ctx.currentTime, Number(now) || this.ctx.currentTime);
    // These are looped oscillators, often at full sustain — the worst hard
    // cut of the three voices that had one. Fade the note's own amp first.
    for (const rec of this.active) {
      // One fade on the note's amp, then every unison source stops behind it.
      const g = rec.amp?.gain;
      if (g) {
        try { g.cancelScheduledValues(at); g.setValueAtTime(g.value, at); g.linearRampToValueAtTime(0.0001, at + 0.006); } catch {}
      }
      for (const s of rec.srcs) { try { s.stop(at + (g ? 0.007 : 0)); } catch {} }
    }
    for (const rec of this._scanRecs) {
      rec.stopAt = Math.min(rec.stopAt, at);
      for (const [, slot] of rec.slots) for (const sc of slot.srcs) { try { sc.stop(at); } catch {} }
    }
    for (const arr of this._held.values()) {
      for (const h of arr) {
        if (h.rec) { h.rec.stopAt = Math.min(h.rec.stopAt, at); }
        else for (const s of h.srcs) { try { s.stop(at); } catch {} }
      }
    }
    this._held.clear();
  }
  dispose() {
    this.silence(this.ctx.currentTime);
    this._stopScanLoop();
    for (const rec of this._scanRecs) {
      for (const [, slot] of rec.slots) for (const sc of slot.srcs) { try { sc.stop(); } catch {} try { sc.disconnect(); } catch {} }
    }
    this._scanRecs.clear();
    try { this.output.disconnect(); } catch {}
  }
}

export class MidiVoice {
  constructor(ctx, key, params) {
    this.ctx = ctx;
    this.type = "midi";
    this.poly = true;
    this.key = key;
    this.output = null;
    this.channel = 0;
    this.pending = [];
  }
  canInPlaceChange() { return true; }
  setEngine() {}
  setParam() {}
  getAudioParam() { return null; }
  getOutputNode() { return null; }
  setDestination() {}
  setOutput(out) { this.output = out; }
  setChannel(ch) { this.channel = Math.max(0, Math.min(15, (ch | 0) - 1)); }
  _audioTimeToPerf(time) {
    return performance.now() + (time - this.ctx.currentTime) * 1000;
  }
  hit(midiNote, time, duration, velocity = 1) {
    if (!this.output) return;
    // MIDI is integer-noted; microtonal pitches round to the nearest semitone here.
    // Real microtonal MIDI output would need per-note pitch-bend or MPE.
    const n = Math.max(0, Math.min(127, Math.round(midiNote)));
    const v = Math.max(1, Math.min(127, Math.round(velocity * 127)));
    const onMs = this._audioTimeToPerf(time);
    const offMs = this._audioTimeToPerf(time + Math.max(0.02, duration - 0.01));
    try {
      this.output.send([0x90 | this.channel, n, v], onMs);
      this.output.send([0x80 | this.channel, n, 0], offMs);
    } catch (e) { console.warn("midi send", e); }
  }
  // Held-note support for the computer keyboard: real MIDI note-on / note-off.
  noteOn(midiNote, time, velocity = 1) {
    if (!this.output) return;
    const n = Math.max(0, Math.min(127, Math.round(midiNote)));
    const v = Math.max(1, Math.min(127, Math.round(velocity * 127)));
    try { this.output.send([0x90 | this.channel, n, v], this._audioTimeToPerf(time)); } catch (e) { console.warn("midi noteOn", e); }
  }
  noteOff(midiNote, time) {
    if (!this.output) return;
    const n = Math.max(0, Math.min(127, Math.round(midiNote)));
    try { this.output.send([0x80 | this.channel, n, 0], this._audioTimeToPerf(time)); } catch (e) { console.warn("midi noteOff", e); }
  }
  silence() {
    if (!this.output) return;
    try { this.output.send([0xB0 | this.channel, 123, 0]); } catch {}
  }
  dispose() { this.silence(); }
}

/**
 * The fx bus. Not an instrument: a summing point other tracks are routed into,
 * so one filter / eq / comp / fx rack — and one mod matrix, and one set of
 * automation lanes — shapes all of them together.
 *
 * Everything past the summing gain is the ordinary per-track chain, because a
 * bus IS an ordinary track; `routeVoiceToRack` wires it exactly as it wires a
 * synth. Two gains rather than one: `input` carries the bus fader (so `vol` is
 * a real AudioParam the LFO and the automation lanes can ramp), and `muteGain`
 * carries the mute, which on a bus really has to cut the audio — a bus plays no
 * notes, so the transport's mute (which only withholds triggers) would do
 * nothing at all.
 */
export class BusVoice {
  constructor(ctx, key, params) {
    this.ctx = ctx;
    this.type = "bus";
    this.poly = true;
    this.key = key;
    this.input = ctx.createGain();
    this.input.gain.value = params?.vol ?? 0.8;
    this.muteGain = ctx.createGain();
    this.muteGain.gain.value = 1;
    this.input.connect(this.muteGain);
  }
  canInPlaceChange(key) { return key === "bus"; }
  setEngine() {}
  setParam(key, val) {
    if (key !== "vol") return;   // a bus has no timbre — the rack downstream is its sound
    const v = Math.max(0, Math.min(2, Number(val) || 0));
    try { this.input.gain.setTargetAtTime(v, this.ctx.currentTime, 0.01); }
    catch { this.input.gain.value = v; }
  }
  getAudioParam(key) { return key === "vol" ? this.input.gain : null; }
  /** Where feeder tracks connect — ahead of the fader, so it rides the sum. */
  getInputNode() { return this.input; }
  /** Post-fader, pre-rack: what a sidechain compressor on another track reads. */
  getOutputNode() { return this.muteGain; }
  setDestination(node) {
    try { this.muteGain.disconnect(); } catch {}
    if (node) { try { this.muteGain.connect(node); } catch {} }
  }
  setMuted(on) {
    const g = this.muteGain.gain;
    const now = this.ctx.currentTime;
    // Ramped, not switched: a bus can be carrying the whole mix, and a step
    // change on that would click.
    try {
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(on ? 0 : 1, now + 0.02);
    } catch { g.value = on ? 0 : 1; }
  }
  hit() {}        // no notes of its own
  noteOn() {}
  noteOff() {}
  silence() {}    // nothing to stop here — the feeding tracks get silenced themselves
  dispose() {
    try { this.input.disconnect(); } catch {}
    try { this.muteGain.disconnect(); } catch {}
  }
}

/**
 * Construct the runtime voice for an engine key. Dispatches on engine type
 * (plaits / drum-synth / sample / custom / eleven / upload / midi).
 * @param {AudioContext} ctx
 * @param {string} key         Engine key, the source of truth.
 * @param {TrackParams} params
 * @param {Track} track
 * @returns {Voice}
 */
export function buildVoiceForEngine(ctx, key, params, track) {
  const e = engineByKey(key);
  if (!e) throw new Error("no such engine: " + key);
  switch (e.type) {
    case "plaits":     return new PlaitsVoice(ctx, key, params);
    case "drum-synth": return new DrumSynthVoice(ctx, key, params);
    case "sampler":    return new SamplerVoice(ctx, key, params, track);
    case "midi":       return new MidiVoice(ctx, key, params);
    case "custom":     return new CustomToneVoice(ctx, key, params, track?.customConfig ?? null);
    case "saved":      return new CustomToneVoice(ctx, key, params, e.config);
    case "granular":   return new GranularVoice(ctx, key, params, track);
    case "wavetable":  return new WavetableVoice(ctx, key, params, track);
    case "instrument": return new InstrumentVoice(ctx, key, params);
    case "bus":        return new BusVoice(ctx, key, params);
  }
  throw new Error("unknown engine type: " + e.type);
}

// ---- LFOs ---------------------------------------------------------------

