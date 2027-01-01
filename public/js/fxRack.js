import { SHAPER_MODES, makeCassetteSatCurve, makeFuzzCurve, makeShaperCurve, shaperPreampGain, tapeHissBuffer, vinylCrackleBuffer } from "./curves.js";
import { buildCrusherNode } from "./crusher.js";
import { buildReverbNode } from "./reverb.js";
import { buildPrismNode, prismNodeModes } from "./prism.js";
import { buildRepeatNode, repeatModeIndex } from "./repeat.js";
import { buildThrowsNode } from "./throws.js";
import { buildFuzzGunNode, fuzzgunPatternIndex } from "./fuzzgun.js";
import { WORKLET_STAGE_KEYS, WORKLET_STAGE_SPECS, buildStageNode, stageScaleMask, stageSelectSet, workletStageKnobs } from "./workletStages.js";
import { buildVocoderNode, vocoderNodeSet } from "./vocoder.js";
import { NAM_MIC, buildNamNode, namCabFor, namModelSane } from "./nam.js";
import { NAM_CABS, NAM_KNOBS, NAM_NODE_KNOBS, NAM_NORMS, PRISM_KNOBS, PRISM_SELECTS, REPEAT_KNOBS, REPEAT_MODES, FUZZGUN_KNOBS, FUZZGUN_PATTERN_NAMES, VOCODER_KNOBS, VOCODER_SELECTS, defaultFxConfig as freshFxConfig } from "./soundDefaults.js";
import { fxChainOrder, fxInstanceIds, fxStageLevel, fxStageOf } from "./constants.js";
import { makeSleepTap } from "./trackSleep.js";
import { currentBpm } from "./lfo.js";
import { setParam } from "./params.js";
// The rack's default config is data in soundDefaults.js (no imports, readable
// from Node); re-exported so the imports elsewhere hold.
export { defaultFxConfig } from "./soundDefaults.js";

// All three of these are for the FALLBACK reverb only — the Tone.Reverb the
// rack builds when the worklet is not registered (see reverb.js). The worklet's
// decay is a coefficient, so it needs no throttle at all: nothing below runs on
// the path anybody actually takes.
//
// Minimum gap between two impulse-response renders on one rack.
const REVERB_REGEN_MS = 400;
// ...and only one render in flight for the whole app: six racks each
// rendering their own eight-second tail at once, throttled or not, still
// measured as 180ms frames. Each rack's regeneration waits its turn.
let reverbRegenChain = Promise.resolve();
// ...with a breath between renders, so the main thread paints between them.
const REVERB_GLOBAL_GAP_MS = 120;

// LFO mod keys → the fx stage they touch (constants.js, where the song
// builder can read it too). Re-exported for the imports that hold.
export { FX_LFO_STAGE } from "./constants.js";

// fx stage → the rack method that installs its config.
export const FX_APPLY = {
  amp: "applyAmp", gain: "applyGain", pan: "applyPan", vinyl: "applyVinyl", cassette: "applyCassette", fuzz: "applyFuzz",
  ringmod: "applyRingMod", shaper: "applyWaveShaper", crush: "applyCrush",
  autowah: "applyAutoWah", chorus: "applyChorus", phaser: "applyPhaser",
  pitchshift: "applyPitchShift", vocoder: "applyVocoder", repeat: "applyRepeat", fuzzgun: "applyFuzzGun", prism: "applyPrism", nam: "applyNam",
  delay: "applyDelay", reverb: "applyReverb",
  ...Object.fromEntries(WORKLET_STAGE_KEYS.map(k => [k, `applyStage_${k}`])),
};

// The stages that run on the transport's clock, and those that play its notes.
const CLOCK_STAGES = ["repeat", "fuzzgun", ...WORKLET_STAGE_KEYS.filter(k => WORKLET_STAGE_SPECS[k].clock)];
const NOTE_STAGES = ["vocoder", ...WORKLET_STAGE_KEYS.filter(k => WORKLET_STAGE_SPECS[k].notes)];

// Tone wrappers don't accept a native connect() — unwrap to the node underneath.
const nativeInputOf = (node) => node?.input?.input ?? node?.input ?? node;

/**
 * Map a 0..1 amp knob to a gain multiplier: 0.5 is unity, the lower half fades
 * toward silence-ish and the upper half is exponential up to `top`, so the top
 * of the range reads as drive rather than a sudden jump.
 */
function ampGain(v, top) {
  const x = Math.max(0, Math.min(1, Number(v) || 0));
  return x <= 0.5 ? x * 2 : Math.pow(top, (x - 0.5) / 0.5);
}
/** The pan knob as the number under it: C, or how far left / right. */
export function panLabel(v) {
  const p = Math.round((Math.max(0, Math.min(1, Number(v) || 0)) * 2 - 1) * 100);
  return p === 0 ? "C" : p < 0 ? `L ${-p}` : `R ${p}`;
}
/** The gain stage's drive knob as a multiplier: 0.5 unity, up to 8x (+18dB). */
export function driveGain(v) { return ampGain(v, 8); }
/** ...and as the number under the knob. */
export function driveGainLabel(v) {
  const g = driveGain(v);
  if (g <= 0.0001) return "off";
  const db = 20 * Math.log10(g);
  return Math.abs(db) < 0.05 ? "0 dB" : `${db > 0 ? "+" : "\u2212"}${Math.abs(db).toFixed(1)} dB`;
}

// Base delay of the wow / flutter lines. The dry path is delayed to match (see
// the constructor), so the wet/dry mix stays phase-aligned.
const VINYL_WOW_BASE = 0.005;
const CASSETTE_FLUTTER_BASE = 0.003;

// SP-404 "vinyl sim" crackle bed: base hiss with sparse impulsive crackles sprinkled in.
export class FXRack {
  constructor(ctx, config, opts) {
    this.ctx = ctx;
    this.config = config;
    // Make sure legacy configs (pre-SP-404 fx) don't crash.
    if (!config.amp)        config.amp        = { preamp: 0.5, level: 0.5 };
    if (!config.vinyl)      config.vinyl      = { amount: 0, warmth: 0.4, wow: 0.3 };
    if (!config.cassette)   config.cassette   = { amount: 0, flutter: 0.3, sat: 0.4 };
    if (!config.chorus)     config.chorus     = { wet: 0, rate: 0.5, depth: 0.5 };
    if (!config.crush)      config.crush      = { bits: 8, rate: 1, wet: 0 };
    // A song written before the converter clock existed was quantise-only, so it
    // loads with the clock off — it sounds exactly as it did.
    if (config.crush.rate == null) config.crush.rate = 1;
    if (!config.ringmod)    config.ringmod    = { wet: 0, freq: 0.35 };
    if (!config.autowah)    config.autowah    = { wet: 0, sens: 0.5, range: 0.5 };
    if (!config.phaser)     config.phaser     = { wet: 0, rate: 0.3, depth: 0.5 };
    if (!config.pitchshift) config.pitchshift = { wet: 0, semitones: 0 };
    // Filled field by field, not only when absent: a sparse song (the song
    // builder writes only what was set) can carry a prism with just its mix.
    config.prism = { ...freshFxConfig().prism, ...(config.prism || {}) };
    config.repeat = { ...freshFxConfig().repeat, ...(config.repeat || {}) };
    config.vocoder = { ...freshFxConfig().vocoder, ...(config.vocoder || {}) };
    config.nam = { ...freshFxConfig().nam, ...(config.nam || {}) };

    config.gain = { ...freshFxConfig().gain, ...(config.gain || {}) };
    config.pan = { ...freshFxConfig().pan, ...(config.pan || {}) };

    this.input = ctx.createGain();

    // ── gain stage: one clean gain, wherever the chain puts it ──
    this.gainStage = ctx.createGain();
    // ── pan stage: where in the stereo field, wherever the chain puts it ──
    this.panStage = ctx.createStereoPanner();

    // ── vinyl sim stage (parallel wet/dry + crackle bed) ──
    // wet path: lowpass (warmth) → wow (LFO-modulated delay)
    this.vinylDryBus = ctx.createGain();
    this.vinylWetBus = ctx.createGain();
    this.vinylSum    = ctx.createGain();
    this.vinylLP = ctx.createBiquadFilter();
    this.vinylLP.type = "lowpass";
    this.vinylLP.Q.value = 0.7;
    this.vinylWowDelay = ctx.createDelay(0.05);
    this.vinylWowDelay.delayTime.value = VINYL_WOW_BASE;
    this.vinylWowLFO = new Tone.LFO({ frequency: 0.45, min: 0.003, max: 0.007, type: "sine" }).start();
    this.vinylWowLFO.connect(this.vinylWowDelay.delayTime);
    // The wet path runs through the wow delay, so the dry path gets the same base
    // delay to keep the two time-aligned. Summing a 5 ms-delayed copy with the
    // original is a comb filter — that hollow, phasey tone the mix knob used to
    // sweep through, worst at 50/50. Aligned, the mix just blends tone + warble.
    this.vinylDryDelay = ctx.createDelay(0.05);
    this.vinylDryDelay.delayTime.value = VINYL_WOW_BASE;
    // crackle noise bed (level scales with vinyl amount)
    this.vinylNoiseSrc = ctx.createBufferSource();
    this.vinylNoiseSrc.buffer = vinylCrackleBuffer(ctx, 4);   // shared: curves.js
    this.vinylNoiseSrc.loop = true;
    this.vinylNoiseGain = ctx.createGain();
    this.vinylNoiseGain.gain.value = 0;
    // The bed is a looping source, so left to itself it plays whether or not
    // the track does: audible before the first play, after a keyboard note
    // reopens the master bus, and on a muted track while the transport runs.
    // This gate (see setNoiseBedActive) is what ties it to the track playing.
    // A separate node from vinylNoiseGain because the automation lanes ramp
    // that one's gain directly for the level.
    this.vinylNoiseGate = ctx.createGain();
    this.vinylNoiseGate.gain.value = 0;
    this.vinylLP.connect(this.vinylWowDelay);
    this.vinylWowDelay.connect(this.vinylWetBus);
    this.vinylNoiseSrc.connect(this.vinylNoiseGain);
    this.vinylNoiseGain.connect(this.vinylNoiseGate);
    this.vinylNoiseGate.connect(this.vinylSum);
    this.vinylDryBus.connect(this.vinylDryDelay);
    this.vinylDryDelay.connect(this.vinylSum);
    this.vinylWetBus.connect(this.vinylSum);
    try { this.vinylNoiseSrc.start(0, Math.random() * 4); } catch {}   // its own place in the shared loop

    // ── cassette stage (parallel wet/dry + flutter + sat + hiss) ──
    this.cassetteDryBus = ctx.createGain();
    this.cassetteWetBus = ctx.createGain();
    this.cassetteSum    = ctx.createGain();
    // tape bandwidth: gentle HPF + LPF sandwich
    this.cassetteHP = ctx.createBiquadFilter();
    this.cassetteHP.type = "highpass";
    this.cassetteHP.frequency.value = 60;
    this.cassetteLP = ctx.createBiquadFilter();
    this.cassetteLP.type = "lowpass";
    this.cassetteLP.frequency.value = 9500;
    // flutter: short LFO-modulated delay
    this.cassetteFlutter = ctx.createDelay(0.03);
    this.cassetteFlutter.delayTime.value = CASSETTE_FLUTTER_BASE;
    // Same time-alignment as vinyl above — the dry path matches the flutter line's
    // base delay so the wet/dry mix doesn't comb.
    this.cassetteDryDelay = ctx.createDelay(0.03);
    this.cassetteDryDelay.delayTime.value = CASSETTE_FLUTTER_BASE;
    this.cassetteFlutterLFO = new Tone.LFO({ frequency: 5.2, min: 0.002, max: 0.004, type: "sine" }).start();
    this.cassetteFlutterLFO.connect(this.cassetteFlutter.delayTime);
    // saturation
    this.cassetteSat = ctx.createWaveShaper();
    this.cassetteSat.oversample = "2x";
    // hiss (gain scales with cassette amount)
    this.cassetteHissSrc = ctx.createBufferSource();
    this.cassetteHissSrc.buffer = tapeHissBuffer(ctx, 4);
    this.cassetteHissSrc.loop = true;
    this.cassetteHissGain = ctx.createGain();
    this.cassetteHissGain.gain.value = 0;
    // Gated like the vinyl crackle (setNoiseBedActive): a looping hiss that
    // played whenever the master bus was open, playing or not.
    this.cassetteHissGate = ctx.createGain();
    this.cassetteHissGate.gain.value = 0;
    this.cassetteHP.connect(this.cassetteFlutter);
    this.cassetteFlutter.connect(this.cassetteSat);
    this.cassetteSat.connect(this.cassetteLP);
    this.cassetteLP.connect(this.cassetteWetBus);
    this.cassetteHissSrc.connect(this.cassetteHissGain);
    this.cassetteHissGain.connect(this.cassetteHissGate);
    this.cassetteHissGate.connect(this.cassetteSum);
    this.cassetteDryBus.connect(this.cassetteDryDelay);
    this.cassetteDryDelay.connect(this.cassetteSum);
    this.cassetteWetBus.connect(this.cassetteSum);
    try { this.cassetteHissSrc.start(0, Math.random() * 4); } catch {}

    // ── fuzz stage (DBA-style parallel wet/dry) ──
    this.dryBus = ctx.createGain();
    this.wetBus = ctx.createGain();
    this.fuzzDrive = ctx.createGain();
    this.fuzzShaper = ctx.createWaveShaper();
    this.fuzzShaper.oversample = "4x";
    this.fuzzFilter = ctx.createBiquadFilter();
    this.fuzzFilter.type = "lowpass";
    this.fuzzFilter.Q.value = 2.2;
    this.fuzzLevel = ctx.createGain();
    this.fuzzDrive.connect(this.fuzzShaper);
    this.fuzzShaper.connect(this.fuzzFilter);
    this.fuzzFilter.connect(this.fuzzLevel);
    this.fuzzLevel.connect(this.wetBus);
    this.postFuzz = ctx.createGain();
    this.dryBus.connect(this.postFuzz);
    this.wetBus.connect(this.postFuzz);

    // ── ring mod stage (native: carrier-modulated gain, parallel wet/dry) ──
    // Standard trick: set gain.value = 0, connect carrier osc to gain.gain → output = input * carrier.
    this.ringDry = ctx.createGain();
    this.ringWet = ctx.createGain();
    this.ringSum = ctx.createGain();
    this.ringMult = ctx.createGain();
    this.ringMult.gain.value = 0;
    this.ringCarrier = ctx.createOscillator();
    this.ringCarrier.type = "sine";
    this.ringCarrier.frequency.value = 220;
    this.ringCarrier.connect(this.ringMult.gain);
    this.ringMult.connect(this.ringWet);
    this.ringDry.connect(this.ringSum);
    this.ringWet.connect(this.ringSum);
    try { this.ringCarrier.start(); } catch {}

    // ── wave shaper (native waveshaper, parallel wet/dry crossfade) ──
    // Mode picks the nonlinearity (saturate / softclip / clip / serge / fold /
    // wrap); amount is the drive baked into the curve; preamp is a clean
    // input boost (0..1 → 0.25x..8x) BEFORE the curve, controllable
    // independently. Sits between ring mod and crusher.
    if (!config.shaper) config.shaper = { wet: 0, preamp: 0.5, amount: 0.5, mode: "fold" };
    if (!config.shaper.mode) config.shaper.mode = "fold";
    if (config.shaper.preamp == null) config.shaper.preamp = 0.5;
    this.shaperDryBus = ctx.createGain();
    this.shaperWetBus = ctx.createGain();
    this.shaperSum    = ctx.createGain();
    this.shaperPreamp = ctx.createGain();
    this.shaperPreamp.gain.value = shaperPreampGain(config.shaper.preamp);
    this.shaperNode   = ctx.createWaveShaper();
    this.shaperNode.curve = makeShaperCurve(config.shaper.mode, config.shaper.amount ?? 0.5);
    this.shaperNode.oversample = "2x";
    this.shaperPost = ctx.createGain();
    this.shaperPost.gain.value = 0.85;  // small trim — the curve outputs already clamp to ±1
    this.shaperPreamp.connect(this.shaperNode);
    this.shaperNode.connect(this.shaperPost);
    this.shaperPost.connect(this.shaperWetBus);
    this.shaperDryBus.connect(this.shaperSum);
    this.shaperWetBus.connect(this.shaperSum);
    this.shaperDryBus.gain.value = 1 - (config.shaper.wet ?? 0);
    this.shaperWetBus.gain.value = config.shaper.wet ?? 0;

    // ── bitcrush (crusher.js): a lo-fi converter — a sample-and-hold clock and
    //    a quantiser that clips at full scale. Parallel wet/dry like the rack's
    //    other nonlinear stages, so the crossfade is ours rather than a Tone
    //    effect's and the wet gain is a plain AudioParam an LFO can reach. ──
    this.crushDryBus = ctx.createGain();
    this.crushWetBus = ctx.createGain();
    this.crushSum    = ctx.createGain();
    this.crushIn     = ctx.createGain();
    this.crushNode   = buildCrusherNode(ctx);
    if (this.crushNode) {
      this.crushBitsParam = this.crushNode.parameters.get("bits");
      this.crushRateParam = this.crushNode.parameters.get("rate");
      this.crushIn.connect(this.crushNode);
      this.crushNode.connect(this.crushWetBus);
    } else {
      // Worklet registration failed (the whole engine's worklets would be down
      // with it). Tone's crusher quantises and nothing else — no converter
      // clock — which is exactly what this stage used to be, so the track keeps
      // an effect instead of going quiet.
      this.crusherFallback = new Tone.BitCrusher({
        bits: Math.max(1, Math.min(16, config.crush?.bits ?? 8)),
        wet: 1,
      });
      this.crushBitsParam = this.crusherFallback.bits;
      this.crushRateParam = null;
      this.crushIn.connect(nativeInputOf(this.crusherFallback));
      this.crusherFallback.connect(this.crushWetBus);
    }
    this.crushDryBus.connect(this.crushSum);
    this.crushWetBus.connect(this.crushSum);
    // The knobs themselves are installed by applyCrush at the end of the
    // constructor, with everything else.

    // ── Tone stages: autowah → chorus → phaser → flanger → pitchshift → delay → reverb ──
    this.autowah = new Tone.AutoWah({
      baseFrequency: 100,
      octaves: 1 + (config.autowah.range ?? 0.5) * 4,
      sensitivity: -10 - (config.autowah.sens ?? 0.5) * 30,
      Q: 2,
      gain: 2,
      wet: config.autowah.wet ?? 0,
    });
    this.chorus = new Tone.Chorus({
      frequency: 0.5 + (config.chorus.rate ?? 0.5) * 4.5,
      delayTime: 3.2,
      depth: config.chorus.depth ?? 0.5,
      feedback: 0,
      wet: config.chorus.wet ?? 0,
      spread: 180,
    }).start();
    this.phaser = new Tone.Phaser({
      frequency: 0.05 + (config.phaser.rate ?? 0.3) * 3.95,
      octaves: 1 + (config.phaser.depth ?? 0.5) * 5,
      baseFrequency: 350,
      Q: 10,
      wet: config.phaser.wet ?? 0,
    });

    this.pitchshift = new Tone.PitchShift({
      pitch: config.pitchshift.semitones ?? 0,
      windowSize: 0.1,
      delayTime: 0,
      feedback: 0,
      wet: config.pitchshift.wet ?? 0,
    });

    // ── vocoder (vocoder.js): the track as the voice, a carrier made in the
    // node on the notes the transport posts (notes()). A parallel stage: the
    // rack's linear crossfade around the node, like crush.
    this.vocoderDryBus = ctx.createGain();
    this.vocoderWetBus = ctx.createGain();
    this.vocoderSum    = ctx.createGain();
    this.vocoderIn     = ctx.createGain();
    // another track as the carrier (signal.js's syncVocoderCarriers connects
    // that track's rack here): the node's second input
    this.vocoderCarrierIn = ctx.createGain();
    this.vocoderNode   = buildVocoderNode(ctx, config.vocoder);
    this.vocoderParams = {};
    this._vocoderSet = JSON.stringify(vocoderNodeSet(config.vocoder));
    if (this.vocoderNode) {
      for (const k of VOCODER_KNOBS) this.vocoderParams[k] = this.vocoderNode.parameters.get(k);
      this.vocoderIn.connect(this.vocoderNode);
      this.vocoderCarrierIn.connect(this.vocoderNode, 0, 1);
      this.vocoderNode.connect(this.vocoderWetBus);
    } else {
      this.vocoderIn.connect(this.vocoderWetBus);
    }
    this.vocoderDryBus.connect(this.vocoderSum);
    this.vocoderWetBus.connect(this.vocoderSum);

    // ── repeat (repeat.js): a beat repeat / slicer on the transport's clock ──
    // The rack's linear crossfade around the node, like crush and prism. The
    // node's own output is the input except while a repeat holds, so wet 1 is
    // an insert (the repeat replaces the beat) and less is a mix over it.
    this.repeatDryBus = ctx.createGain();
    this.repeatWetBus = ctx.createGain();
    this.repeatSum    = ctx.createGain();
    this.repeatIn     = ctx.createGain();
    this.repeatNode   = buildRepeatNode(ctx, config.repeat);
    this.repeatParams = {};
    this._repeatMode = repeatModeIndex(config.repeat);
    if (this.repeatNode) {
      for (const k of REPEAT_KNOBS) this.repeatParams[k] = this.repeatNode.parameters.get(k);
      this.repeatIn.connect(this.repeatNode);
      this.repeatNode.connect(this.repeatWetBus);
    } else {
      this.repeatIn.connect(this.repeatWetBus);
    }
    this.repeatDryBus.connect(this.repeatSum);
    this.repeatWetBus.connect(this.repeatSum);

    // ── fuzz gun (fuzzgun.js): shots of fuzz on the transport's clock ──
    // The rack's linear crossfade around the node, as the repeat's. The node
    // is silent between shots, so wet 1 is the gun alone.
    this.fuzzgunDryBus = ctx.createGain();
    this.fuzzgunWetBus = ctx.createGain();
    this.fuzzgunSum    = ctx.createGain();
    this.fuzzgunIn     = ctx.createGain();
    this.fuzzgunNode   = buildFuzzGunNode(ctx, config.fuzzgun);
    this.fuzzgunParams = {};
    this._fuzzgunPattern = fuzzgunPatternIndex(config.fuzzgun);
    if (this.fuzzgunNode) {
      for (const k of FUZZGUN_KNOBS) this.fuzzgunParams[k] = this.fuzzgunNode.parameters.get(k);
      this.fuzzgunIn.connect(this.fuzzgunNode);
      this.fuzzgunNode.connect(this.fuzzgunWetBus);
    } else {
      this.fuzzgunIn.connect(this.fuzzgunWetBus);
    }
    this.fuzzgunDryBus.connect(this.fuzzgunSum);
    this.fuzzgunWetBus.connect(this.fuzzgunSum);

    // ── the worklet stages (workletStages.js): one shape for all of them ──
    // in → node → wet, beside a dry bus, both into a sum; `wet` the linear
    // crossfade. With no node (not registered yet) the input goes straight
    // to the wet bus and the stage passes its signal.
    this.ws = {};
    for (const key of WORKLET_STAGE_KEYS) {
      const w = { dry: ctx.createGain(), wet: ctx.createGain(), sum: ctx.createGain(), in: ctx.createGain(), params: {}, set: "" };
      w.node = buildStageNode(ctx, key, config[key]);
      w.set = JSON.stringify(stageSelectSet(key, config[key]));
      if (w.node) {
        for (const k of workletStageKnobs(key)) w.params[k] = w.node.parameters.get(k);
        w.in.connect(w.node);
        w.node.connect(w.wet);
      } else {
        w.in.connect(w.wet);
      }
      w.dry.connect(w.sum);
      w.wet.connect(w.sum);
      this.ws[key] = w;
    }

    // ── prism (prism.js): four modules and a tilt in one worklet ──
    // Parallel wet/dry around the node, the rack's own linear crossfade, like
    // crush: `prism` (the LFO) and `fx.prism` (the lane) drive prismWetBus.
    this.prismDryBus = ctx.createGain();
    this.prismWetBus = ctx.createGain();
    this.prismSum    = ctx.createGain();
    this.prismIn     = ctx.createGain();
    this.prismNode   = buildPrismNode(ctx, config.prism);
    this.prismParams = {};
    this._prismModes = prismNodeModes(config.prism).join();
    if (this.prismNode) {
      for (const k of PRISM_KNOBS) this.prismParams[k] = this.prismNode.parameters.get(k);
      this.prismIn.connect(this.prismNode);
      this.prismNode.connect(this.prismWetBus);
    } else {
      // Worklet not registered: the stage passes the signal through rather
      // than going silent, and the knobs have nothing to move.
      this.prismIn.connect(this.prismWetBus);
    }
    this.prismDryBus.connect(this.prismSum);
    this.prismWetBus.connect(this.prismSum);

    // ── nam (nam.js): a Neural Amp Modeler capture ──
    // The rack's linear crossfade around the node, like prism. With no
    // capture loaded the node passes its input, so the stage is a wire.
    this.namDryBus = ctx.createGain();
    this.namWetBus = ctx.createGain();
    this.namSum    = ctx.createGain();
    this.namIn     = ctx.createGain();
    this.namNode   = buildNamNode(ctx, config.nam);
    this.namParams = {};
    this._namModelKey = "";
    this._namNorm = config.nam.norm !== "off";
    this.namInfo = null;
    if (this.namNode) {
      for (const k of NAM_NODE_KNOBS) this.namParams[k] = this.namNode.parameters.get(k);
      this.namNode.port.onmessage = (e) => {
        if (e.data?.type !== "info") return;
        this.namInfo = e.data;
        try { window.dispatchEvent(new CustomEvent("seqbaby:naminfo", { detail: { rack: this, info: e.data } })); } catch {}
      };
      this.namIn.connect(this.namNode);
      this.namNode.connect(this.namWetBus);
    } else {
      this.namIn.connect(this.namWetBus);
    }
    // The cab after the capture: in → convolver → mic (presence bell, then a
    // lowpass) → blend, beside the uncabbed signal. The convolver is made
    // when a cab is asked for; with none, the capture goes straight to the
    // wet bus. The mic and the blend are each a ConstantSource whose offset
    // is the knob (0..1), wired into the filters and gains so the knob is an
    // AudioParam an LFO, a lane or a pad can drive: the lowpass corner moves
    // linearly in Hz from 1.5kHz, the bell ±6dB, the blend a linear crossfade.
    this.namCab = null;
    this._namCabKey = "";
    this.namCabIn = ctx.createGain();
    this.namMicPres = ctx.createBiquadFilter();
    this.namMicPres.type = "peaking";
    this.namMicPres.frequency.value = NAM_MIC.presF;
    this.namMicPres.Q.value = NAM_MIC.presQ;
    this.namMicPres.gain.value = -NAM_MIC.presDb / 2;
    this.namMicLP = ctx.createBiquadFilter();
    this.namMicLP.type = "lowpass";
    this.namMicLP.Q.value = 0.6;
    this.namMicLP.frequency.value = NAM_MIC.lpBase;
    this.namCabWet = ctx.createGain(); this.namCabWet.gain.value = 0;
    this.namCabDry = ctx.createGain(); this.namCabDry.gain.value = 1;
    this.namMicSrc = ctx.createConstantSource();
    this.namMixSrc = ctx.createConstantSource();
    const lpSpan = ctx.createGain(); lpSpan.gain.value = NAM_MIC.lpSpan;
    const presSpan = ctx.createGain(); presSpan.gain.value = NAM_MIC.presDb;
    const mixInv = ctx.createGain(); mixInv.gain.value = -1;
    this.namMicSrc.connect(lpSpan); lpSpan.connect(this.namMicLP.frequency);
    this.namMicSrc.connect(presSpan); presSpan.connect(this.namMicPres.gain);
    this.namMixSrc.connect(this.namCabWet.gain);
    this.namMixSrc.connect(mixInv); mixInv.connect(this.namCabDry.gain);
    this._namCtl = [lpSpan, presSpan, mixInv];
    this.namMicSrc.offset.value = config.nam.mic;
    this.namMixSrc.offset.value = config.nam.cabmix;
    try { this.namMicSrc.start(); this.namMixSrc.start(); } catch {}
    this.namParams.mic = this.namMicSrc.offset;
    this.namParams.cabmix = this.namMixSrc.offset;
    this.namMicPres.connect(this.namMicLP);
    this.namMicLP.connect(this.namCabWet);
    this.namCabWet.connect(this.namWetBus);
    this.namCabIn.connect(this.namCabDry);
    this.namCabDry.connect(this.namWetBus);
    this.namDryBus.connect(this.namSum);
    this.namWetBus.connect(this.namSum);

    this.delay = new Tone.FeedbackDelay({
      delayTime: config.delay.time,
      feedback: config.delay.fbk,
      wet: config.delay.wet,
      maxDelay: 2,
    });
    // ── reverb: a feedback delay network in a worklet (reverb.js) ──
    // The wet/dry stays a Tone.CrossFade, deliberately: `wet` is then the same
    // equal-power Tone.Param an LFO connected to and an automation lane ramped
    // before, so every saved song's reverb balance is exactly what it was.
    // Only the box between a and b changed.
    this.reverbIn = ctx.createGain();
    this.reverbCross = new Tone.CrossFade(config.reverb.wet ?? 0);
    this.reverbNode = buildReverbNode(ctx);
    if (this.reverbNode) {
      this.reverbDecayParam = this.reverbNode.parameters.get("decay");
      try { this.reverbDecayParam.value = config.reverb.decay; } catch {}
      this.reverbIn.connect(this.reverbNode);
      this.reverbNode.connect(nativeInputOf(this.reverbCross.b));
    } else {
      // Worklet registration failed (the whole engine's worklets would be down
      // with it). Tone's convolution reverb is what this stage used to be, so
      // the track keeps its tail — and with it the impulse-response throttle,
      // which is the entire reason the worklet exists.
      this.reverbFallback = new Tone.Reverb({
        decay: config.reverb.decay, wet: 1, preDelay: 0.02,
      });
      this.reverbDecayParam = null;
      this.reverbIn.connect(nativeInputOf(this.reverbFallback));
      this.reverbFallback.connect(nativeInputOf(this.reverbCross.b));
      this.reverbFallback.generate().catch(() => {});
    }
    this.reverbIn.connect(nativeInputOf(this.reverbCross.a));
    // The impulse response the fallback convolver holds, the one asked for
    // since, and the regeneration in flight — see _requestReverb.
    this._reverbHave = config.reverb.decay;
    this._reverbDecaySet = config.reverb.decay;
    this._reverbWant = null;
    this._reverbBusy = false;
    this._reverbTimer = null;
    this._reverbLast = 0;

    this.output = ctx.createGain();
    // The end of the serial chain lands here, and this is what softSwitch
    // ducks around a graph edit (see there). Its own node so the duck never
    // touches the amp level on `output`, which is a knob and a mod target.
    this.switchGain = ctx.createGain();
    // The cue's gate (cue.js): shut, the track is out of the mix while its
    // cue tap, taken off switchGain, still hears it.
    this.gate = ctx.createGain();
    this.switchGain.connect(this.gate);
    this.gate.connect(this.output);
    // A silent track's chain is cut here (trackSleep.js); a sub-rack goes with
    // the rack it is spliced into.
    this._asleep = false;
    if (!opts?.sub) this._sleep = makeSleepTap(ctx, this.switchGain);
    // Native GainNode.connect() in Tone.js 15 rejects Tone wrappers — unwrap to
    // the underlying native input node before connecting from a native source.
    const toneIn = (node) => node.input?.input ?? node.input ?? node;

    // ── dynamic serial chain with per-stage bypass ──
    // Every stage's DSP (convolver reverb, granular pitch shift, worklet
    // crusher, noise beds, LFO-modulated delays) runs even at wet 0 — the
    // wet control is a crossfade after the effect, not a bypass. Thirteen
    // always-on stages per track starve the render thread on mobile. So the
    // serial chain only wires in engaged stages; a bypassed stage is
    // unreachable from the destination and the browser skips it entirely.
    // A stage engages when its wet/amount goes above 0 or an LFO holds it
    // (opts.isStageHeld); it disengages a few seconds after both stop being
    // true — the debounce rides out per-step automation flapping.
    this._stages = [
      { key: "gain",       ins: [this.gainStage],                       out: this.gainStage },
      { key: "vinyl",      ins: [this.vinylDryBus, this.vinylLP],       out: this.vinylSum },
      { key: "cassette",   ins: [this.cassetteDryBus, this.cassetteHP], out: this.cassetteSum },
      { key: "fuzz",       ins: [this.dryBus, this.fuzzDrive],          out: this.postFuzz },
      { key: "ringmod",    ins: [this.ringDry, this.ringMult],          out: this.ringSum },
      { key: "shaper",     ins: [this.shaperDryBus, this.shaperPreamp], out: this.shaperSum },
      { key: "crush",      ins: [this.crushDryBus, this.crushIn],       out: this.crushSum },
      { key: "autowah",    ins: [toneIn(this.autowah)],                 out: this.autowah },
      { key: "chorus",     ins: [toneIn(this.chorus)],                  out: this.chorus },
      { key: "phaser",     ins: [toneIn(this.phaser)],                  out: this.phaser },
      { key: "pitchshift", ins: [toneIn(this.pitchshift)],              out: this.pitchshift },
      { key: "vocoder",    ins: [this.vocoderDryBus, this.vocoderIn],   out: this.vocoderSum },
      { key: "repeat",     ins: [this.repeatDryBus, this.repeatIn],     out: this.repeatSum },
      { key: "fuzzgun",    ins: [this.fuzzgunDryBus, this.fuzzgunIn],   out: this.fuzzgunSum },
      ...WORKLET_STAGE_KEYS.map(key => ({ key, ins: [this.ws[key].dry, this.ws[key].in], out: this.ws[key].sum })),
      { key: "prism",      ins: [this.prismDryBus, this.prismIn],       out: this.prismSum },
      { key: "nam",        ins: [this.namDryBus, this.namIn],           out: this.namSum },
      { key: "pan",        ins: [this.panStage],                        out: this.panStage },
      { key: "delay",      ins: [toneIn(this.delay)],                   out: this.delay },
      { key: "reverb",     ins: [this.reverbIn],                        out: this.reverbCross },
    ];
    this._stageById = Object.fromEntries(this._stages.map(s => [s.key, s]));
    this._isStageHeld = opts?.isStageHeld ?? null;
    this._active = {};
    this._bypassTimers = {};
    this._clockLog = [];
    this._noteLog = [];
    for (const s of this._stages) {
      this._active[s.key] = this._stageLevel(s.key) > 0 || !!this._isStageHeld?.(s.key);
    }
    // A stage added a second (third...) time is a rack of its own, spliced
    // into this one's chain where config.order puts it (see syncChain). Only
    // its one stage is ever engaged, and a stage that is not engaged is
    // unreachable from the destination, so the rest of it costs nothing but
    // the memory. Keyed by instance id ("delay#2").
    this._extra = {};
    this._sub = !!opts?.sub;
    this._buildExtras();
    this._rewire();
    if (!this._sub) this.output.connect(ctx.destination);

    this.applyAmp(config.amp);
    this.applyGain(config.gain);
    this.applyPan(config.pan);
    this.applyVinyl(config.vinyl);
    this.applyCassette(config.cassette);
    this.applyFuzz(config.fuzz);
    this.applyRingMod(config.ringmod);
    this.applyWaveShaper(config.shaper);
    this.applyAutoWah(config.autowah);
    this.applyChorus(config.chorus);
    this.applyPhaser(config.phaser);
    this.applyPitchShift(config.pitchshift);
    this.applyCrush(config.crush);
    this.applyRepeat(config.repeat);
    this.applyFuzzGun(config.fuzzgun);
    for (const key of WORKLET_STAGE_KEYS) this.applyStage(key, config[key]);
    this.applyVocoder(config.vocoder);
    this.applyPrism(config.prism);
    this.applyNam(config.nam);
  }

  // The wet/amount level that decides whether a stage needs to be in the chain.
  _stageLevel(key) {
    return fxStageLevel(this.config, key);
  }

  // Rebuild the serial chain from only the engaged stages. Chain edges are the
  // ONLY outgoing connections of this.input and each stage's out node, so a
  // blanket disconnect() is safe — stage-internal wiring is untouched.
  // this.output is never disconnected here (master bus + meter tap live on it).
  //
  // The order is the track's (config.order, in the order the stages were put
  // on it, rearranged by hand since); a song written before it has none and
  // plays in the order the stages are listed above, as it always did.
  _rewire() {
    try { this.input.disconnect(); } catch {}
    for (const s of this._stages) { try { s.out.disconnect(); } catch {} }
    for (const id in this._extra) { try { this._extra[id].output.disconnect(); } catch {} }
    let prev = this.input;
    const ids = this._sub ? this._stages.map(s => s.key) : fxChainOrder(this.config);
    for (const id of ids) {
      if (!this._active[id]) continue;
      const sub = this._extra[id];
      const s = sub ? { ins: [sub.input], out: sub.output } : this._stageById[id];
      if (!s) continue;
      for (const dest of s.ins) { try { prev.connect(dest); } catch {} }
      prev = s.out;
    }
    // Any edit of the chain wakes the track (trackSleep.js).
    if (this._asleep) this._sleep?.hold(false);
    this._asleep = false;
    this._chainEnd = prev;
    try { prev.connect(this.switchGain); } catch {}
  }

  /**
   * Cut the chain off from the output, or put it back (trackSleep.js, which
   * says when). Not under softSwitch: there is only silence to cut, and a wake
   * has to be in place before the note that asked for it.
   */
  setAsleep(on) {
    if (this._disposed || this._asleep === on) return;
    this._asleep = on;
    // the chain edge is the end's only outgoing connection (see _rewire)
    try {
      if (on) { this._sleep?.hold(true); this._chainEnd.disconnect(); }
      else { this._chainEnd.connect(this.switchGain); this._sleep?.hold(false); }
    } catch (e) { console.warn("fx rack sleep", e); }
  }
  /** Is there a stage in the chain (one that may still be echoing)? */
  fxEngaged() { return Object.values(this._active).some(Boolean); }
  /** Is a crackle or hiss bed playing, on this rack or a copy's? */
  noiseBedOpen() {
    return (!!this._noiseBedOn && !!(this._active.vinyl || this._active.cassette))
      || Object.values(this._extra).some(x => x.noiseBedOpen());
  }

  /** Build the sub-racks config holds instances for, drop the ones it no longer does (unless `addOnly`). */
  _buildExtras(addOnly = false) {
    if (this._sub) return false;
    let changed = false;
    const want = new Set(fxInstanceIds(this.config));
    for (const id of Object.keys(this._extra)) {
      if (want.has(id) || addOnly) continue;
      const sub = this._extra[id];
      delete this._extra[id];
      delete this._active[id];
      if (this._bypassTimers[id]) { clearTimeout(this._bypassTimers[id]); delete this._bypassTimers[id]; }
      try { sub.output.disconnect(); } catch {}
      try { sub.dispose(); } catch {}
      changed = true;
    }
    for (const id of want) {
      if (this._extra[id]) continue;
      const stage = fxStageOf(id);
      const own = freshFxConfig();
      own[stage] = this.config[id];
      // Held by whatever holds the copy (an LFO or a pad on it), so its stage
      // stays wired at a level of 0 just as a stage's own does.
      const sub = new FXRack(this.ctx, own, { sub: true, isStageHeld: () => !!this._isStageHeld?.(id) });
      // The sub-rack filled any field the instance left out; from here on the
      // two are one object, so the panel's writes and the rack's agree.
      this.config[id] = sub.config[stage];
      if (this._noiseBedOn) sub.setNoiseBedActive(true);
      try { this.vocoderCarrierIn.connect(sub.vocoderCarrierIn); } catch {}
      this._extra[id] = sub;
      this._active[id] = this._stageLevel(id) > 0;
      changed = true;
    }
    return changed;
  }

  /**
   * Make the chain match the config: instances built or dropped, the stages
   * re-wired in config.order. Called after anything that changes either (the
   * fx picker, a stage moved or taken off, a sound recalled or merged in).
   */
  syncChain() {
    if (this._sub) return;
    // A new copy is built now, out of the chain (so an LFO on it has its
    // param to connect to straight away); wiring it in, and dropping one
    // that went, happen under the fade.
    this._buildExtras(true);
    this.softSwitch(() => { this._buildExtras(); this._rewire(); });
  }

  /**
   * Push the whole of this.config onto the nodes: every stage FX_APPLY knows,
   * then the chain (order and copies), then each copy's own config. For a
   * config written onto a rack that already exists (a song or patch loaded
   * after the first play, a duplicate): the constructor applied the defaults
   * it was built with, and a hand-kept list of stages here is how gain, pan
   * and amp kept coming out at their defaults.
   */
  applyConfig() {
    for (const [stage, fn] of Object.entries(FX_APPLY)) {
      const cfg = this.config[stage];
      if (!cfg) continue;
      try { this[fn]({ ...cfg }); } catch (e) { console.warn("fx " + stage, e); }
    }
    if (this._sub) return;
    this.syncChain();
    for (const id of fxInstanceIds(this.config)) this.applyInstance(id, this.config[id]);
  }

  /** Apply an instance's config to its sub-rack (the panel already wrote it). */
  applyInstance(id, cfg) {
    let sub = this._extra[id];
    if (!sub) { if (cfg) this.config[id] = cfg; this._buildExtras(); this._rewire(); sub = this._extra[id]; }
    if (!sub) return;
    const stage = fxStageOf(id);
    if (cfg && cfg !== this.config[id]) Object.assign(this.config[id], cfg);
    sub.config[stage] = this.config[id];
    const fn = FX_APPLY[stage];
    try { sub[fn]({ ...this.config[id] }); } catch (e) { console.warn("fx instance " + id, e); }
    this._updateStage(id);
  }

  /**
   * Run a graph edit (a stage wired in or out, the output re-pointed) under a
   * short fade instead of on a live signal. A disconnect takes effect at the
   * next render quantum whatever the signal is doing, so engaging a stage by
   * turning its wet knob off zero, or the bypass timer dropping one 2.5s later
   * in the middle of a bar, was a step — small, but on every such edit.
   * Two ramps and a timer: 4ms down, the edit once the fade has landed, 6ms
   * back up. Edits asked for while one is pending join it.
   * @param {() => void} fn
   */
  softSwitch(fn) {
    if (this._disposed) return;
    (this._softQueue || (this._softQueue = [])).push(fn);
    if (this._softTimer) return;
    const ctx = this.ctx, g = this.switchGain.gain;
    const now = ctx.currentTime;
    try {
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(0, now + 0.004);
    } catch {}
    this._softTimer = setTimeout(() => {
      this._softTimer = null;
      const q = this._softQueue || [];
      this._softQueue = null;
      for (const f of q) { try { f(); } catch (e) { console.warn("fx rack switch failed", e); } }
      const t1 = ctx.currentTime + 0.003;
      try {
        g.cancelScheduledValues(t1);
        g.setValueAtTime(0, t1);
        g.linearRampToValueAtTime(1, t1 + 0.006);
      } catch {}
    }, 8);
  }

  _updateStage(key) {
    const want = this._stageLevel(key) > 0 || !!this._isStageHeld?.(key);
    if (want) {
      if (this._bypassTimers[key]) { clearTimeout(this._bypassTimers[key]); delete this._bypassTimers[key]; }
      if (!this._active[key]) { this._active[key] = true; this._catchUp(key); this.softSwitch(() => this._rewire()); }
      return;
    }
    if (!this._active[key] || this._bypassTimers[key]) return;
    this._bypassTimers[key] = setTimeout(() => {
      delete this._bypassTimers[key];
      const still = this._stageLevel(key) > 0 || !!this._isStageHeld?.(key);
      if (!still && this._active[key]) { this._active[key] = false; this.softSwitch(() => this._rewire()); }
    }, 2500);
  }

  // Re-evaluate every stage's engagement. Poked by lfo.js whenever an LFO is
  // (de)configured — a stage targeted by an LFO must stay wired at wet 0.
  refreshStageActivity() {
    for (const s of this._stages) this._updateStage(s.key);
    for (const id in this._extra) { this._updateStage(id); this._extra[id].refreshStageActivity(); }
  }

  /** The gain stage. In the chain only when off unity (FX_STAGE_NEUTRAL). */
  applyGain({ drive } = {}) {
    const c = this.config.gain || (this.config.gain = { drive: 0.5 });
    if (drive !== undefined && Number.isFinite(Number(drive))) c.drive = Math.max(0, Math.min(1, Number(drive)));
    this.gainStage.gain.value = driveGain(c.drive);
    this._updateStage("gain");
  }
  /**
   * Rack output level: the rack's own output gain doubles as the amp's out
   * knob, trimming what comes back from the whole chain. 0..1, 0.5 = unity.
   * `preamp` is the rack's input gain; the panel no longer has a knob for it
   * (the gain stage is that, placeable), and a song that used it has it moved
   * there on load (migrateAmpDrive), so it sits at unity.
   */
  /** The pan stage: 0..1 knob, 0.5 centre. In the chain only when off centre (or an LFO holds it). */
  applyPan({ pos } = {}) {
    const c = this.config.pan || (this.config.pan = { pos: 0.5 });
    if (pos !== undefined && Number.isFinite(Number(pos))) c.pos = Math.max(0, Math.min(1, Number(pos)));
    this.panStage.pan.value = c.pos * 2 - 1;
    this._updateStage("pan");
  }
  applyAmp({ preamp, level }) {
    const c = this.config.amp || (this.config.amp = { preamp: 0.5, level: 0.5 });
    if (preamp !== undefined) c.preamp = preamp;
    if (level  !== undefined) c.level = level;
    this.input.gain.value  = ampGain(c.preamp ?? 0.5, 8);    // 0.25x .. 8x  (-12..+18 dB)
    this.output.gain.value = ampGain(c.level ?? 0.5, 2);     // silent .. 2x (   ..+6 dB)
  }

  /**
   * A three-band split between the chain and `output`, for the mix's
   * crossfader (mix.js), which moves the bass, mids and highs of a deck bus
   * separately. Built the first time a band is asked for something other than
   * unity. The low band is two 250Hz lowpasses, the high two 4kHz highpasses
   * (Linkwitz-Riley), and the mids are what is left: the output is
   *   mid · in + (lo - mid) · L + (hi - mid) · H
   * which is lo · L + mid · (in - L - H) + hi · H, so with every band at the
   * same gain it is exactly that gain times the input, whatever the filters'
   * phase. `at` is an audio time; the gains glide there.
   */
  setBands(lo, mid, hi, at) {
    const ctx = this.ctx;
    if (!this._bands) {
      if (lo === mid && hi === mid && mid === 1) return;
      const biq = (type, f) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = Math.SQRT1_2; return b; };
      const l1 = biq("lowpass", 250), l2 = biq("lowpass", 250), h1 = biq("highpass", 4000), h2 = biq("highpass", 4000);
      const direct = ctx.createGain(), dLo = ctx.createGain(), dHi = ctx.createGain();
      dLo.gain.value = 0; dHi.gain.value = 0;
      try { this.gate.disconnect(this.output); } catch {}
      this.gate.connect(direct); direct.connect(this.output);
      this.gate.connect(l1); l1.connect(l2); l2.connect(dLo); dLo.connect(this.output);
      this.gate.connect(h1); h1.connect(h2); h2.connect(dHi); dHi.connect(this.output);
      this._bands = { direct, dLo, dHi, nodes: [l1, l2, h1, h2, direct, dLo, dHi] };
    }
    const b = this._bands;
    const now = ctx.currentTime, when = Math.max(now, at ?? now);
    const go = (prm, v) => { try { prm.cancelScheduledValues(when); prm.setTargetAtTime(v, when, 0.012); } catch { try { prm.value = v; } catch {} } };
    go(b.direct.gain, mid);
    go(b.dLo.gain, lo - mid);
    go(b.dHi.gain, hi - mid);
  }

  // Both tape/vinyl stages scale their *character* with amount, not just the
  // wet/dry mix: at 10% you want a hint of a worn record, not 10% of a destroyed
  // one. So the tone rolls off from clean, the warble opens up from none, and the
  // noise bed — by far the most obtrusive part — follows amount squared.
  applyVinyl({ amount, warmth, wow }) {
    const c = this.config.vinyl;
    if (amount !== undefined) c.amount = amount;
    if (warmth !== undefined) c.warmth = warmth;
    if (wow    !== undefined) c.wow = wow;
    const a = Math.max(0, Math.min(1, c.amount ?? 0));
    this.vinylDryBus.gain.value = 1 - a;
    this.vinylWetBus.gain.value = a;
    // warmth 0 → 9 kHz (bright), warmth 1 → 1.8 kHz (dull), reached at amount 1
    const warmTarget = 9000 - (c.warmth ?? 0.4) * 7200;
    this.vinylLP.frequency.value = 18000 - a * (18000 - warmTarget);
    const span = (0.0008 + (c.wow ?? 0.3) * 0.006) * a;   // up to ±6.8 ms
    this.vinylWowLFO.min = VINYL_WOW_BASE - span;
    this.vinylWowLFO.max = VINYL_WOW_BASE + span;
    this.vinylNoiseGain.gain.value = a * a * 0.12;
    this._updateStage("vinyl");
  }

  /**
   * Open or close the noise beds — the vinyl crackle and the cassette hiss.
   * The levels are applyVinyl's / applyCassette's business (and the automation
   * lanes'); this only says whether the track is playing, which signal.js's
   * refreshNoiseBeds decides from the transport and the track's mute / solo
   * state. Short ramp so a bed fades rather than clicks.
   * @param {boolean} on
   */
  setNoiseBedActive(on) {
    const want = on ? 1 : 0;
    for (const id in this._extra || {}) this._extra[id].setNoiseBedActive(on);
    if (this._noiseBedOn === want) return;
    this._noiseBedOn = want;
    const now = this.ctx.currentTime;
    for (const g of [this.vinylNoiseGate.gain, this.cassetteHissGate.gain]) {
      try {
        g.cancelScheduledValues(now);
        g.setValueAtTime(g.value, now);
        g.linearRampToValueAtTime(want, now + 0.02);
      } catch { g.value = want; }
    }
  }

  applyCassette({ amount, flutter, sat }) {
    const c = this.config.cassette;
    if (amount  !== undefined) c.amount = amount;
    if (flutter !== undefined) c.flutter = flutter;
    if (sat     !== undefined) c.sat = sat;
    const a = Math.max(0, Math.min(1, c.amount ?? 0));
    this.cassetteDryBus.gain.value = 1 - a;
    this.cassetteWetBus.gain.value = a;
    // Tape bandwidth closes in as the amount rises (full range → 60 Hz / 9.5 kHz).
    this.cassetteHP.frequency.value = 20 + a * 40;
    this.cassetteLP.frequency.value = 18000 - a * (18000 - 9500);
    const span = (0.0004 + (c.flutter ?? 0.3) * 0.004) * a;
    this.cassetteFlutterLFO.min = CASSETTE_FLUTTER_BASE - span;
    this.cassetteFlutterLFO.max = CASSETTE_FLUTTER_BASE + span;
    this.cassetteSat.curve = makeCassetteSatCurve((c.sat ?? 0.4) * a);
    this.cassetteHissGain.gain.value = a * a * 0.09;
    this._updateStage("cassette");
  }

  applyChorus({ wet, rate, depth }) {
    if (wet !== undefined) {
      this.config.chorus.wet = wet;
      try { this.chorus.wet.value = wet; } catch {}
    }
    if (rate !== undefined) {
      this.config.chorus.rate = rate;
      try { this.chorus.frequency.value = 0.1 + rate * 4.9; } catch {}
    }
    if (depth !== undefined) {
      this.config.chorus.depth = depth;
      try { this.chorus.depth = depth; } catch {}
    }
    this._updateStage("chorus");
  }

  applyRingMod({ wet, freq }) {
    if (wet !== undefined) {
      this.config.ringmod.wet = wet;
      this.ringDry.gain.value = 1 - wet;
      this.ringWet.gain.value = wet;
    }
    if (freq !== undefined) {
      this.config.ringmod.freq = freq;
      // log map slider 0..1 → 20..3000 Hz
      const hz = 20 * Math.pow(150, Math.max(0, Math.min(1, freq)));
      try { this.ringCarrier.frequency.value = hz; } catch {}
    }
    this._updateStage("ringmod");
  }

  applyWaveShaper({ wet, preamp, amount, mode }) {
    if (!this.config.shaper) this.config.shaper = { wet: 0, preamp: 0.5, amount: 0.5, mode: "fold" };
    if (wet !== undefined) {
      this.config.shaper.wet = wet;
      this.shaperDryBus.gain.value = 1 - wet;
      this.shaperWetBus.gain.value = wet;
    }
    if (preamp !== undefined) {
      this.config.shaper.preamp = preamp;
      try { this.shaperPreamp.gain.value = shaperPreampGain(preamp); } catch {}
    }
    if (amount !== undefined) this.config.shaper.amount = amount;
    if (mode !== undefined && SHAPER_MODES.includes(mode)) this.config.shaper.mode = mode;
    if (amount !== undefined || mode !== undefined) {
      try {
        this.shaperNode.curve = makeShaperCurve(this.config.shaper.mode, this.config.shaper.amount);
      } catch {}
    }
    this._updateStage("shaper");
  }

  applyAutoWah({ wet, sens, range }) {
    if (wet !== undefined) {
      this.config.autowah.wet = wet;
      try { this.autowah.wet.value = wet; } catch {}
    }
    if (sens !== undefined) {
      this.config.autowah.sens = sens;
      // higher slider = more sensitive (more negative dB threshold)
      try { this.autowah.sensitivity = -10 - sens * 30; } catch {}
    }
    if (range !== undefined) {
      this.config.autowah.range = range;
      try { this.autowah.octaves = 1 + range * 4; } catch {}
    }
    this._updateStage("autowah");
  }

  applyPhaser({ wet, rate, depth }) {
    if (wet !== undefined) {
      this.config.phaser.wet = wet;
      try { this.phaser.wet.value = wet; } catch {}
    }
    if (rate !== undefined) {
      this.config.phaser.rate = rate;
      try { this.phaser.frequency.value = 0.05 + rate * 3.95; } catch {}
    }
    if (depth !== undefined) {
      this.config.phaser.depth = depth;
      try { this.phaser.octaves = 1 + depth * 5; } catch {}
    }
    this._updateStage("phaser");
  }

  applyPitchShift({ wet, semitones }) {
    if (wet !== undefined) {
      this.config.pitchshift.wet = wet;
      try { this.pitchshift.wet.value = wet; } catch {}
    }
    if (semitones !== undefined) {
      this.config.pitchshift.semitones = semitones;
      try { this.pitchshift.pitch = semitones; } catch {}
    }
    this._updateStage("pitchshift");
  }

  applyFuzz({ amount, drive, tone, level }) {
    if (amount !== undefined) {
      this.config.fuzz.amount = amount;
      this.dryBus.gain.value = 1 - amount;
      this.wetBus.gain.value = amount;
    }
    if (drive !== undefined) {
      this.config.fuzz.drive = drive;
      this.fuzzDrive.gain.value = 1 + drive * 30;
      this.fuzzShaper.curve = makeFuzzCurve(drive);
    }
    if (tone !== undefined) {
      this.config.fuzz.tone = tone;
      this.fuzzFilter.frequency.value = 200 + tone * 7800;
    }
    if (level !== undefined) {
      this.config.fuzz.level = level;
      this.fuzzLevel.gain.value = level * 0.9;
    }
    this._updateStage("fuzz");
  }
  applyCrush({ bits, rate, wet }) {
    if (!this.config.crush) this.config.crush = { bits: 8, rate: 1, wet: 0 };
    if (bits !== undefined) {
      const b = Math.max(1, Math.min(16, Math.round(bits)));
      this.config.crush.bits = b;
      try { this.crushBitsParam.value = b; } catch { try { this.crusherFallback?.set({ bits: b }); } catch {} }
    }
    if (rate !== undefined && Number.isFinite(Number(rate))) {
      const r = Math.max(0, Math.min(1, Number(rate)));
      this.config.crush.rate = r;
      // Null on the fallback, which has no converter clock to set.
      try { if (this.crushRateParam) this.crushRateParam.value = r; } catch {}
    }
    if (wet !== undefined && Number.isFinite(Number(wet))) {
      const w = Math.max(0, Math.min(1, Number(wet)));
      this.config.crush.wet = w;
      this.crushWetBus.gain.value = w;
      this.crushDryBus.gain.value = 1 - w;
    }
    this._updateStage("crush");
  }
  /** Partial configs welcome, filled from the defaults as applyPrism does. */
  applyRepeat(c = {}) {
    const d = freshFxConfig().repeat;
    const cfg = this.config.repeat || (this.config.repeat = {});
    const fill = {};
    for (const k of Object.keys(d)) if (cfg[k] === undefined) cfg[k] = fill[k] = d[k];
    c = { ...fill, ...c };
    for (const k of REPEAT_KNOBS) {
      if (c[k] === undefined || !Number.isFinite(Number(c[k]))) continue;
      const v = Math.max(0, Math.min(1, Number(c[k])));
      cfg[k] = v;
      try { if (this.repeatParams[k]) this.repeatParams[k].value = v; } catch {}
    }
    if (c.mode !== undefined && REPEAT_MODES.includes(c.mode)) cfg.mode = c.mode;
    // Compared with what the node was last told, not with the config: the
    // panel writes the config (this same object) before it calls in.
    const mode = repeatModeIndex(cfg);
    if (mode !== this._repeatMode) {
      this._repeatMode = mode;
      try { this.repeatNode?.port.postMessage({ type: "mode", mode }); } catch {}
    }
    if (c.wet !== undefined && Number.isFinite(Number(c.wet))) {
      const w = Math.max(0, Math.min(1, Number(c.wet)));
      cfg.wet = w;
      this.repeatWetBus.gain.value = w;
      this.repeatDryBus.gain.value = 1 - w;
    }
    this._updateStage("repeat");
  }
  /**
   * A worklet stage's config (partial welcome, filled from the defaults as
   * applyPrism does): the knobs to the node's params, the selects as a `set`
   * message when they differ from what the node was last told, wet to the
   * crossfade.
   */
  applyStage(key, c = {}) {
    const w = this.ws[key];
    if (!w) return;
    const d = freshFxConfig()[key];
    const cfg = this.config[key] || (this.config[key] = {});
    const fill = {};
    for (const k of Object.keys(d)) if (cfg[k] === undefined) cfg[k] = fill[k] = d[k];
    c = { ...fill, ...c };
    for (const k of workletStageKnobs(key)) {
      if (c[k] === undefined || !Number.isFinite(Number(c[k]))) continue;
      const v = Math.max(0, Math.min(1, Number(c[k])));
      cfg[k] = v;
      try { if (w.params[k]) w.params[k].value = v; } catch {}
    }
    const sel = WORKLET_STAGE_SPECS[key].selects;
    for (const k of Object.keys(sel)) if (c[k] !== undefined && sel[k][0].includes(c[k])) cfg[k] = c[k];
    const set = stageSelectSet(key, cfg), s = JSON.stringify(set);
    if (s !== w.set) { w.set = s; try { w.node?.port.postMessage({ type: "set", set }); } catch {} }
    if (c.wet !== undefined && Number.isFinite(Number(c.wet))) {
      const v = Math.max(0, Math.min(1, Number(c.wet)));
      cfg.wet = v;
      w.wet.gain.value = v;
      w.dry.gain.value = 1 - v;
    }
    this._updateStage(key);
  }
  /** Partial configs welcome, filled from the defaults as applyPrism does. */
  applyFuzzGun(c = {}) {
    const d = freshFxConfig().fuzzgun;
    const cfg = this.config.fuzzgun || (this.config.fuzzgun = {});
    const fill = {};
    for (const k of Object.keys(d)) if (cfg[k] === undefined) cfg[k] = fill[k] = d[k];
    c = { ...fill, ...c };
    for (const k of FUZZGUN_KNOBS) {
      if (c[k] === undefined || !Number.isFinite(Number(c[k]))) continue;
      const v = Math.max(0, Math.min(1, Number(c[k])));
      cfg[k] = v;
      try { if (this.fuzzgunParams[k]) this.fuzzgunParams[k].value = v; } catch {}
    }
    if (c.pattern !== undefined && FUZZGUN_PATTERN_NAMES.includes(c.pattern)) cfg.pattern = c.pattern;
    // Compared with what the node was last told, as the repeat's mode is.
    const pattern = fuzzgunPatternIndex(cfg);
    if (pattern !== this._fuzzgunPattern) {
      this._fuzzgunPattern = pattern;
      try { this.fuzzgunNode?.port.postMessage({ type: "pattern", pattern }); } catch {}
    }
    if (c.wet !== undefined && Number.isFinite(Number(c.wet))) {
      const w = Math.max(0, Math.min(1, Number(c.wet)));
      cfg.wet = w;
      this.fuzzgunWetBus.gain.value = w;
      this.fuzzgunDryBus.gain.value = 1 - w;
    }
    this._updateStage("fuzzgun");
  }
  /** Partial configs welcome, filled from the defaults as applyPrism does. */
  applyVocoder(c = {}) {
    const d = freshFxConfig().vocoder;
    const cfg = this.config.vocoder || (this.config.vocoder = {});
    const fill = {};
    for (const k of Object.keys(d)) if (cfg[k] === undefined) cfg[k] = fill[k] = d[k];
    c = { ...fill, ...c };
    for (const k of VOCODER_KNOBS) {
      if (c[k] === undefined || !Number.isFinite(Number(c[k]))) continue;
      const v = Math.max(0, Math.min(1, Number(c[k])));
      cfg[k] = v;
      try { if (this.vocoderParams[k]) this.vocoderParams[k].value = v; } catch {}
    }
    for (const k of Object.keys(VOCODER_SELECTS)) {
      if (c[k] !== undefined && VOCODER_SELECTS[k].includes(c[k])) cfg[k] = c[k];
    }
    // Compared with what the node was last told, as the repeat's mode is.
    const set = vocoderNodeSet(cfg);
    const key = JSON.stringify(set);
    if (key !== this._vocoderSet) {
      this._vocoderSet = key;
      try { this.vocoderNode?.port.postMessage({ type: "set", ...set }); } catch {}
    }
    if (c.wet !== undefined && Number.isFinite(Number(c.wet))) {
      const w = Math.max(0, Math.min(1, Number(c.wet)));
      cfg.wet = w;
      this.vocoderWetBus.gain.value = w;
      this.vocoderDryBus.gain.value = 1 - w;
    }
    this._updateStage("vocoder");
  }
  /**
   * The notes the track just fired (midi numbers, audio time), for the
   * vocoder's carrier. Posted for every note whether or not the stage is in
   * the chain, so it knows the chord the moment it is switched on.
   */
  notes(midis, time) {
    for (const id in this._extra) this._extra[id].notes(midis, time);
    const m = { type: "notes", time, midis, scale: stageScaleMask() };
    this._tell(NOTE_STAGES, this._noteLog, m, 8);
  }
  /**
   * Send a clock or note message to the stages that take it AND are in the
   * chain, and keep it for the ones that are not (_catchUp). Each message is a
   * task and garbage on the audio thread: sent to every stage of every rack it
   * was ~150 a step on a twenty-track song, nearly all to stages switched off.
   */
  _tell(keys, log, m, keep) {
    log.push(m);
    if (log.length > keep) log.shift();
    for (const key of keys) if (this._active[key]) this._post(key, m);
  }
  _post(key, m) {
    const node = this.ws[key]?.node ?? this[key + "Node"];
    try { node?.port.postMessage(m); } catch {}
  }
  /** A stage coming into the chain hears what it missed: where the bar is, what chord is on. */
  _catchUp(key) {
    if (CLOCK_STAGES.includes(key)) for (const m of this._clockLog) this._post(key, m);
    if (NOTE_STAGES.includes(key)) for (const m of this._noteLog) this._post(key, m);
  }
  /**
   * The transport's step, for the repeat stage's clock: when it lands (audio
   * time), which global tick it is, how long a step is. A stage out of the
   * chain is told when it comes in (_catchUp), so it knows where the bar is
   * the moment it is switched on.
   */
  clockStep(time, step, stepDur) {
    for (const id in this._extra) this._extra[id].clockStep(time, step, stepDur);
    this._throws?.port.postMessage({ type: "clock", time, step, stepDur });
    // sixteen steps: more than the longest lookahead (lookahead.js) at any tempo
    this._tell(CLOCK_STAGES, this._clockLog, { type: "clock", time, step, stepDur }, 16);
  }
  /** The transport stopped: the repeat stage lets go of whatever it holds. */
  clockStop() {
    this._throws?.port.postMessage({ type: "stop" });
    for (const id in this._extra) this._extra[id].clockStop();
    this._clockLog.length = 0;
    for (const key of CLOCK_STAGES) this._post(key, { type: "stop" });
  }
  /**
   * The throws insert (throws.js), between the chain and the gate, in or out.
   * With nothing held it is the input exactly, so the new path is connected
   * and the old one cut in one task and neither is heard. Taken out a moment
   * after its last throw is let go, for the fade. Runtime only: no config.
   * @returns {boolean} whether it is as asked
   */
  setThrows(on, stepDur = 0.125) {
    if (this._sub || this._disposed) return false;
    clearTimeout(this._throwsTimer);
    if (!on) {
      const node = this._throws;
      if (!node) return true;
      node.port.postMessage({ type: "release" });
      this._throwsTimer = setTimeout(() => {
        if (this._throws !== node) return;
        this._throws = null;
        try { this.switchGain.connect(this.gate); this.switchGain.disconnect(node); node.port.postMessage({ type: "dispose" }); node.disconnect(); } catch {}
      }, 150);
      return true;
    }
    if (this._throws) return true;
    const node = buildThrowsNode(this.ctx, stepDur);
    if (!node) return false;
    this._throws = node;
    try { node.connect(this.gate); this.switchGain.connect(node); this.switchGain.disconnect(this.gate); } catch {}
    return true;
  }
  /** A throw held or let go: { type: "hold", kind, grid, on }, or its pressure. */
  throwMessage(msg) { this._throws?.port.postMessage(msg); }

  /**
   * Partial configs welcome, as applyPrism. The capture (`model`, packed by
   * nam.js) goes to the node only when it is a different one: it is tens of
   * kilobytes and the processor rebuilds and settles the network on it.
   */
  applyNam(c = {}) {
    const d = freshFxConfig().nam;
    const cfg = this.config.nam || (this.config.nam = {});
    const fill = {};
    for (const k of Object.keys(d)) if (cfg[k] === undefined) cfg[k] = fill[k] = d[k];
    c = { ...fill, ...c };
    for (const k of NAM_KNOBS) {
      if (c[k] === undefined || !Number.isFinite(Number(c[k]))) continue;
      const v = Math.max(0, Math.min(1, Number(c[k])));
      cfg[k] = v;
      try { if (this.namParams[k]) this.namParams[k].value = v; } catch {}
    }
    if (c.norm !== undefined && NAM_NORMS.includes(c.norm)) cfg.norm = c.norm;
    const norm = cfg.norm !== "off";
    if (norm !== this._namNorm) {
      this._namNorm = norm;
      try { this.namNode?.port.postMessage({ type: "norm", on: norm }); } catch {}
    }
    // a capture is its weights: one without them plays nothing and is dropped
    // ... and one whose numbers do not add up (a hand-made song) would hang
    // the audio thread building it (namModelSane)
    if ("model" in c) cfg.model = namModelSane(c.model) ? c.model : null;
    this._namSyncModel();
    if (c.cab !== undefined && NAM_CABS.includes(c.cab)) cfg.cab = c.cab;
    if ("ir" in c) cfg.ir = c.ir && typeof c.ir === "object" && typeof c.ir.w === "string" ? c.ir : null;
    this._namSyncCab();
    if (c.wet !== undefined && Number.isFinite(Number(c.wet))) {
      const w = Math.max(0, Math.min(1, Number(c.wet)));
      cfg.wet = w;
      this.namWetBus.gain.value = w;
      this.namDryBus.gain.value = 1 - w;
    }
    this._updateStage("nam");
  }
  /** The config's capture to the node when it changes. */
  _namSyncModel() {
    const cfg = this.config.nam;
    if (!cfg) return;
    const r = cfg.model && typeof cfg.model.w === "string" ? cfg.model : null;
    const key = r ? `${r.name}:${r.n}:${r.w.length}:${r.w.slice(0, 48)}:${r.w.slice(-48)}` : "";
    if (key !== this._namModelKey) {
      this._namModelKey = key;
      if (!r) this.namInfo = null;
      try { this.namNode?.port.postMessage({ type: "model", model: r }); } catch {}
    }
  }

  /**
   * The cab the config asks for, between the capture and the wet bus: a new
   * ConvolverNode (normalize off: nam.js scales every response to unit energy)
   * swapped in under the rack's fade when the stage is playing.
   */
  _namSyncCab() {
    const want = namCabFor(this.config.nam, this.ctx.sampleRate);
    const key = want?.key ?? "";
    if (key === this._namCabKey) return;
    this._namCabKey = key;
    let next = null;
    if (want) {
      try {
        const h = want.h();
        if (h?.length) {
          next = this.ctx.createConvolver();
          next.normalize = false;
          const b = this.ctx.createBuffer(1, h.length, this.ctx.sampleRate);
          b.copyToChannel(h, 0);
          next.buffer = b;
        }
      } catch (e) { console.warn("nam cab", e); next = null; }
    }
    const swap = () => {
      const src = this.namNode || this.namIn;
      try { src.disconnect(this.namWetBus); } catch {}
      try { src.disconnect(this.namCabIn); } catch {}
      if (this.namCab) { try { this.namCabIn.disconnect(this.namCab); } catch {} try { this.namCab.disconnect(); } catch {} }
      this.namCab = next;
      if (next) { src.connect(this.namCabIn); this.namCabIn.connect(next); next.connect(this.namMicPres); }
      else src.connect(this.namWetBus);
    };
    if (this._active?.nam && this.softSwitch && this.switchGain) this.softSwitch(swap); else swap();
  }
  /** Partial configs welcome: the automation lanes send one knob at a time. */
  applyPrism(c = {}) {
    // A config written sparsely (the song builder writes only what was set,
    // and a session load assigns a stage whole) is filled from the defaults
    // here, and the filled fields go to the node too: what the panel shows and
    // what the node plays have to be the same numbers.
    const d = freshFxConfig().prism;
    const cfg = this.config.prism || (this.config.prism = {});
    const fill = {};
    for (const k of Object.keys(d)) {
      if (cfg[k] !== undefined) continue;
      cfg[k] = fill[k] = d[k];
    }
    c = { ...fill, ...c };
    for (const k of PRISM_KNOBS) {
      if (c[k] === undefined || !Number.isFinite(Number(c[k]))) continue;
      const v = Math.max(0, Math.min(1, Number(c[k])));
      cfg[k] = v;
      try { if (this.prismParams[k]) this.prismParams[k].value = v; } catch {}
    }
    for (const k of Object.keys(PRISM_SELECTS)) {
      if (c[k] === undefined || !PRISM_SELECTS[k].includes(c[k])) continue;
      cfg[k] = c[k];
    }
    // Compared with what the node was last told, not with the config: the
    // panel writes the config (this same object) before it calls in, so a
    // comparison against it never saw a character change.
    const modes = prismNodeModes(cfg);
    if (modes.join() !== this._prismModes) {
      this._prismModes = modes.join();
      try { this.prismNode?.port.postMessage({ type: "modes", modes }); } catch {}
    }
    if (c.wet !== undefined && Number.isFinite(Number(c.wet))) {
      const w = Math.max(0, Math.min(1, Number(c.wet)));
      cfg.wet = w;
      this.prismWetBus.gain.value = w;
      this.prismDryBus.gain.value = 1 - w;
    }
    this._updateStage("prism");
  }
  applyDelay({ time, fbk, wet, sync, div }) {
    if (sync !== undefined) this.config.delay.sync = sync;
    if (div !== undefined) this.config.delay.div = div;
    if (time !== undefined && !this.config.delay.sync) this.config.delay.time = time;
    if (fbk !== undefined)  { this.config.delay.fbk = fbk; this.delay.feedback.value = fbk; }
    if (wet !== undefined)  { this.config.delay.wet = wet; this.delay.wet.value = wet; }
    // recompute effective delay time
    const secPerBeat = 60 / currentBpm();
    const eff = this.config.delay.sync
      ? secPerBeat * this.config.delay.div
      : this.config.delay.time;
    this.delay.delayTime.value = Math.max(0.02, Math.min(2, eff));
    this._updateStage("delay");
  }
  applyReverb({ decay, wet }) {
    if (decay !== undefined) {
      this.config.reverb.decay = decay;
      this._setReverbDecay(decay);
    }
    if (wet !== undefined) { this.config.reverb.wet = wet; this.reverbCross.fade.value = wet; }
    this._updateStage("reverb");
  }

  /**
   * A modulated decay (LFO or automation lane) — changes the tail without
   * touching the stored knob, so the slider stays the base.
   */
  setReverbDecayLive(decay) { this._setReverbDecay(decay); }

  // Where the whole fix lands: on the worklet this is one write to one
  // AudioParam, so a lane every step and a setter LFO every frame cost nothing
  // and the knob answers immediately. Only the fallback has an impulse
  // response to re-render, and only it takes the throttle below.
  _setReverbDecay(decay) {
    if (this._disposed) return;
    const d = Math.max(0.1, Math.min(12, Number(decay) || 0.1));
    // A setter LFO asks 60 times a second and a p-lock recall asks every bar,
    // usually for the value already in place.
    if (d === this._reverbDecaySet) return;
    this._reverbDecaySet = d;
    if (this.reverbDecayParam) { try { this.reverbDecayParam.value = d; } catch {} return; }
    this._requestReverb(d);
  }

  // FALLBACK ONLY. A convolution reverb's decay IS its impulse response, and
  // Tone.Reverb regenerates that by rendering `decay` seconds of noise through
  // an OfflineAudioContext — a multi-megabyte buffer plus the convolver's FFT
  // partitioning every time. Reached from a lane every step and from a setter
  // LFO every frame, that was six racks each re-rendering an eight-second IR
  // several times a second: measured, it took the transport callback from
  // ~1ms to ~16ms and the main thread to 180ms frames. So it is throttled here:
  // one regeneration in flight per rack, at most one every REVERB_REGEN_MS,
  // always the LATEST value asked for, and skipped altogether when the change
  // is below what a tail length can be heard to differ by. Never synchronous
  // from the caller either — the transport callback is the caller.
  _requestReverb(decay) {
    if (this._disposed) return;
    this._reverbWant = decay;
    if (this._reverbTimer || this._reverbBusy) return;
    const since = performance.now() - this._reverbLast;
    const wait = Math.max(0, REVERB_REGEN_MS - since);
    this._reverbTimer = setTimeout(() => { this._reverbTimer = null; this._regenReverb(); }, wait);
  }
  async _regenReverb() {
    const want = this._reverbWant;
    this._reverbWant = null;
    if (want == null || this._disposed || !this.reverbFallback) return;
    const have = this._reverbHave;
    if (have != null && Math.abs(want - have) <= Math.max(0.1, have * 0.12)) return;
    this._reverbBusy = true;
    const turn = reverbRegenChain.then(async () => {
      if (this._disposed) return;
      this._reverbLast = performance.now();
      try {
        this.reverbFallback.decay = want;
        await this.reverbFallback.generate();
        this._reverbHave = want;
      } catch {}
    });
    reverbRegenChain = turn.catch(() => {}).then(() => new Promise(r => setTimeout(r, REVERB_GLOBAL_GAP_MS)));
    await turn;
    this._reverbBusy = false;
    // Something asked for a different tail while this one rendered.
    if (this._reverbWant != null && !this._disposed) this._requestReverb(this._reverbWant);
  }
  dispose() {
    this._disposed = true;
    for (const id in this._extra) { try { this._extra[id].dispose(); } catch {} }
    this._extra = {};
    if (this._reverbTimer) { try { clearTimeout(this._reverbTimer); } catch {} this._reverbTimer = null; }
    if (this._softTimer) { try { clearTimeout(this._softTimer); } catch {} this._softTimer = null; this._softQueue = null; }
    this._sleep?.dispose();
    clearTimeout(this._throwsTimer);
    if (this._throws) { try { this._throws.port.postMessage({ type: "dispose" }); this._throws.disconnect(); } catch {} this._throws = null; }
    try { this.switchGain.disconnect(); } catch {}
    try { this.gate.disconnect(); } catch {}
    if (this._bands) { for (const n of this._bands.nodes) { try { n.disconnect(); } catch {} } this._bands = null; }
    for (const k in this._bypassTimers) { try { clearTimeout(this._bypassTimers[k]); } catch {} }
    this._bypassTimers = {};
    try { this.input.disconnect(); } catch {}
    try { this.gainStage.disconnect(); } catch {}
    try { this.panStage.disconnect(); } catch {}
    try { this.vinylDryBus.disconnect(); } catch {}
    try { this.vinylWetBus.disconnect(); } catch {}
    try { this.vinylLP.disconnect(); } catch {}
    try { this.vinylWowDelay.disconnect(); } catch {}
    try { this.vinylSum.disconnect(); } catch {}
    try { this.vinylNoiseSrc.stop(); } catch {}
    try { this.vinylNoiseSrc.disconnect(); } catch {}
    try { this.vinylNoiseGain.disconnect(); } catch {}
    try { this.vinylNoiseGate.disconnect(); } catch {}
    try { this.vinylWowLFO.stop(); } catch {}
    try { this.vinylWowLFO.dispose(); } catch {}
    try { this.cassetteDryBus.disconnect(); } catch {}
    try { this.cassetteWetBus.disconnect(); } catch {}
    try { this.cassetteHP.disconnect(); } catch {}
    try { this.cassetteFlutter.disconnect(); } catch {}
    try { this.cassetteSat.disconnect(); } catch {}
    try { this.cassetteLP.disconnect(); } catch {}
    try { this.cassetteSum.disconnect(); } catch {}
    try { this.cassetteHissSrc.stop(); } catch {}
    try { this.cassetteHissSrc.disconnect(); } catch {}
    try { this.cassetteHissGain.disconnect(); } catch {}
    try { this.cassetteHissGate.disconnect(); } catch {}
    try { this.cassetteFlutterLFO.stop(); } catch {}
    try { this.cassetteFlutterLFO.dispose(); } catch {}
    try { this.dryBus.disconnect(); } catch {}
    try { this.wetBus.disconnect(); } catch {}
    try { this.fuzzDrive.disconnect(); } catch {}
    try { this.fuzzShaper.disconnect(); } catch {}
    try { this.fuzzFilter.disconnect(); } catch {}
    try { this.fuzzLevel.disconnect(); } catch {}
    try { this.postFuzz.disconnect(); } catch {}
    try { this.ringDry.disconnect(); } catch {}
    try { this.ringWet.disconnect(); } catch {}
    try { this.ringMult.disconnect(); } catch {}
    try { this.ringSum.disconnect(); } catch {}
    try { this.ringCarrier.stop(); } catch {}
    try { this.ringCarrier.disconnect(); } catch {}
    try { this.shaperDryBus.disconnect(); } catch {}
    try { this.shaperWetBus.disconnect(); } catch {}
    try { this.shaperSum.disconnect(); } catch {}
    try { this.shaperPreamp.disconnect(); } catch {}
    try { this.shaperNode.disconnect(); } catch {}
    try { this.shaperPost.disconnect(); } catch {}
    try { this.output.disconnect(); } catch {}
    try { this.autowah.dispose(); } catch {}
    try { this.chorus.dispose(); } catch {}
    try { this.phaser.dispose(); } catch {}
    try { this.pitchshift.dispose(); } catch {}
    try { this.delay.dispose(); } catch {}
    try { this.reverbIn.disconnect(); } catch {}
    try { this.reverbNode?.port.postMessage({ type: "dispose" }); } catch {}
    try { this.reverbNode?.disconnect(); } catch {}
    try { this.reverbFallback?.dispose(); } catch {}
    try { this.reverbCross.dispose(); } catch {}
    try { this.crushIn.disconnect(); } catch {}
    try { this.crushNode?.port.postMessage({ type: "dispose" }); } catch {}
    try { this.crushNode?.disconnect(); } catch {}
    try { this.crushDryBus.disconnect(); } catch {}
    try { this.crushWetBus.disconnect(); } catch {}
    try { this.crushSum.disconnect(); } catch {}
    try { this.crusherFallback?.dispose(); } catch {}
    try { this.vocoderIn.disconnect(); } catch {}
    try { this.vocoderCarrierIn.disconnect(); } catch {}
    try { this.vocoderNode?.port.postMessage({ type: "dispose" }); } catch {}
    try { this.vocoderNode?.disconnect(); } catch {}
    try { this.vocoderDryBus.disconnect(); } catch {}
    try { this.vocoderWetBus.disconnect(); } catch {}
    try { this.vocoderSum.disconnect(); } catch {}
    try { this.repeatIn.disconnect(); } catch {}
    try { this.repeatNode?.port.postMessage({ type: "dispose" }); } catch {}
    try { this.repeatNode?.disconnect(); } catch {}
    try { this.repeatDryBus.disconnect(); } catch {}
    try { this.repeatWetBus.disconnect(); } catch {}
    try { this.repeatSum.disconnect(); } catch {}
    try { this.fuzzgunIn.disconnect(); } catch {}
    try { this.fuzzgunNode?.port.postMessage({ type: "dispose" }); } catch {}
    try { this.fuzzgunNode?.disconnect(); } catch {}
    try { this.fuzzgunDryBus.disconnect(); } catch {}
    try { this.fuzzgunWetBus.disconnect(); } catch {}
    try { this.fuzzgunSum.disconnect(); } catch {}
    for (const w of Object.values(this.ws || {})) {
      try { w.in.disconnect(); } catch {}
      try { w.node?.port.postMessage({ type: "dispose" }); } catch {}
      try { w.node?.disconnect(); } catch {}
      try { w.dry.disconnect(); } catch {}
      try { w.wet.disconnect(); } catch {}
      try { w.sum.disconnect(); } catch {}
    }
    try { this.prismIn.disconnect(); } catch {}
    try { this.prismNode?.port.postMessage({ type: "dispose" }); } catch {}
    try { this.prismNode?.disconnect(); } catch {}
    try { this.prismDryBus.disconnect(); } catch {}
    try { this.prismWetBus.disconnect(); } catch {}
    try { this.prismSum.disconnect(); } catch {}
    try { this.namIn.disconnect(); } catch {}
    try { this.namNode?.port.postMessage({ type: "dispose" }); } catch {}
    try { this.namNode?.disconnect(); } catch {}
    try { this.namDryBus.disconnect(); } catch {}
    try { this.namWetBus.disconnect(); } catch {}
    try { this.namSum.disconnect(); } catch {}
    try { this.namCab?.disconnect(); } catch {}
    for (const n of [this.namCabIn, this.namMicPres, this.namMicLP, this.namCabWet, this.namCabDry, ...(this._namCtl || [])]) { try { n.disconnect(); } catch {} }
    for (const s of [this.namMicSrc, this.namMixSrc]) { try { s.stop(); s.disconnect(); } catch {} }
  }
}

// ---- voices -------------------------------------------------------------

// Voice interface:
//   type: "plaits" | "drum-synth" | "sample" | "midi"
//   poly: bool — whether to trigger all chord tones
//   hit(midiNote, time, duration, velocity)
//   setParam(key, val)        // vol/harm/timb/morph/decay
//   getAudioParam(key)        // for LFO modulation, may return null
//   setEngine(engineKey)      // in-place if possible, else caller recreates
//   canInPlaceChange(newKey)  // can swap to this key without rebuild
//   silence(now)              // stop any currently-sounding note
//   dispose()


// FX_APPLY names a method per stage: the worklet stages' all go to applyStage.
for (const key of WORKLET_STAGE_KEYS) {
  FXRack.prototype[`applyStage_${key}`] = function (c) { return this.applyStage(key, c); };
}
