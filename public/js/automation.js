import { AUTOMATION_TARGETS, VOICE_AUTO_KEYS, afterPrefix as after, baseModKey, canAutomateKey, eqKeyOfTarget, fxLanePath, fxStageOfModKey, isFxInstanceId, splitFxInstanceKey, voiceAutoKeysForEngineKey } from "./constants.js";
import { FX_APPLY, driveGain } from "./fxRack.js";
import { controlForKey } from "./paramTargets.js";
import { makeFuzzCurve, shaperPreampGain } from "./curves.js";
import { VOICE_FILTER_MODS, auroraFromUnit, bassFromUnit, breathFromUnit, droneFromUnit, guitarFromUnit, haloFromUnit, hellsineFromUnit, cartridgeFromUnit, glossFromUnit, creatureFromUnit, manifoldFromUnit, leviathanFromUnit, hexopFromUnit, ladderFromUnit, lancetFromUnit, oracleFromUnit, siegeFromUnit, squallFromUnit, foundryFromUnit, subFromUnit, trellisFromUnit, voxFromUnit } from "./engineData.js";
import { euclidFromUnit, setEuclidLive } from "./euclid.js";
import { setChanceLive } from "./chance.js";
import { chanceFromUnit } from "./chanceGen.js";
import { canModulate, eqParam, fxCopyView } from "./lfo.js";
import { setParam } from "./params.js";
import { fanOf } from "./paramHold.js";
import { cutoffToHz, hasMasterFeed, masterFeedParam, releaseMasterFeed, releaseSendLane, resonToQ, sendKeyOrdinal, sendOrdinals, sendParam, setFilter } from "./signal.js";
import { eqFromUnit, eqValue } from "./soundDefaults.js";
import { granFromUnit } from "./voices.js";


/** @typedef {import("./types.js").Track} Track */

// The target table, the voice-key list and the two gates are pure and live in
// constants.js (readable from Node); re-exported here, and the two functions
// below hand the track's engine and its live generator flags to them.
export { AUTOMATION_TARGETS, AUTOMATION_KEYS, VOICE_AUTO_KEYS } from "./constants.js";

// Engine-aware list of voice/instrument keys that can be automated. Broader
// than canModulate because automation can drive params via setParam even when
// the voice doesn't expose an AudioParam (guitar/bass/tines timbre sliders).
export function voiceAutoKeysForEngine(t) {
  return voiceAutoKeysForEngineKey(t.engineKey);
}
export function canAutomate(t, key) {
  // A copy's lane exists only while the copy is on the track.
  if (splitFxInstanceKey(key) && !t.fxConfig?.[fxStageOfModKey(key)]) return false;
  return canAutomateKey(t.engineKey, key, { euclid: !!t.euclid?.on, chance: !!t.chance?.on, mfx: hasMasterFeed(t), sends: sendKeyOrdinal(key) ? sendOrdinals(t) : null });
}

// Schedule a value change at `time`, linearly ramping to `vNext` over `stepDur`
// for targets backed by an AudioParam/Signal. For params that require a
// rebuild (waveshaper curve, IR, integer quantization) the change stays
// stepwise at `time`.
export function applyAutomationAtStep(t, key, v, time, vNext, stepDur) {
  // A copy's lane is its stage's lane, played onto the copy's sub-rack.
  if (splitFxInstanceKey(key)) {
    const view = fxCopyView(t, key);
    if (view) applyAutomationAtStep(view, baseModKey(key), v, time, vNext, stepDur);
    return;
  }
  const vv = Math.max(0, Math.min(1, Number(v) || 0));
  const vn = vNext == null ? vv : Math.max(0, Math.min(1, Number(vNext) || 0));
  const sdur = Math.max(0.005, Number(stepDur) || 0.02);
  const endT = time + sdur;

  // Helper: cancel any in-flight automation at or after `time`, pin the current
  // segment start, and ramp to the next step's physical value by the end.
  const ramp = (param, physFrom, physTo) => {
    // every copy of it: a pooled voice has one per voice (paramHold.js)
    for (const p of fanOf(param)) {
      try {
        p.cancelScheduledValues(time);
        p.setValueAtTime(physFrom, time);
        p.linearRampToValueAtTime(physTo, endT);
      } catch {
        try { p.value = physTo; } catch {}
      }
    }
  };

  // A deck's wet / dry into the master fx bus: the feed's own param, nothing
  // stored (handed back like an eq band, releaseEqLane).
  if (key === "mfx") { const p = masterFeedParam(t); if (p) ramp(p, vv, vn); return; }
  // A send's amount, in the knob's own travel (signal.js): nothing stored either.
  if (sendKeyOrdinal(key)) { const p = sendParam(t, key); if (p) ramp(p, vv, vn); return; }
  if (VOICE_AUTO_KEYS.includes(key)) {
    const param = t.voice?.getAudioParam?.(key);
    if (param && param.linearRampToValueAtTime) {
      ramp(param, vv, vn);
      return;
    }
    // fallback for voices without AudioParam (guitar/bass/tines timbre, snarl metal, etc.)
    try { t.voice?.setParam?.(key, vv); } catch {}
    if (t.params) t.params[key] = vv;
    return;
  }
  if (key === "cutoff") {
    t.filter.cutoff = vv;
    ramp(t.filterNode?.frequency, cutoffToHz(vv), cutoffToHz(vn));
    return;
  }
  if (key === "reson") {
    t.filter.reson = vv;
    ramp(t.filterNode?.Q, resonToQ(vv), resonToQ(vn));
    return;
  }
  // The eq: the band's biquad only, never `t.eq`, so the panel stays the base
  // the lane plays around (and is what the band goes back to when the lane
  // lets go, releaseEqLanes). A frequency or Q lane is in octaves.
  const eqKey = eqKeyOfTarget(key);
  if (eqKey) {
    ramp(eqParam(t, eqKey), eqFromUnit(eqKey, vv), eqFromUnit(eqKey, vn));
    return;
  }
  // Euclid: the lane drives the generator's live override, never the stored
  // knob, and the transport reads it a few lines further down the same step —
  // so a lane on `rotate` turns the ring in time rather than rewriting the
  // pattern. No ramp: these are counts.
  if (key.startsWith("euclid.")) {
    const k = key.slice(7);
    setEuclidLive(t, k, euclidFromUnit(t, k, vv));
    return;
  }
  // Chance: the same arrangement. A lane on `rest` thins the part out over the
  // bar, and one on `lo`/`hi` walks the register — without touching a knob, and
  // without writing a note anywhere. No ramp: these are the odds a throw is
  // built from, read once when it is built.
  if (key.startsWith("chance.")) {
    const k = key.slice(7);
    setChanceLive(t, k, chanceFromUnit(k, vv));
    return;
  }
  // Wave-scan window: no AudioParam behind it, so write the voice's live scan
  // object directly (the stored slider values stay untouched).
  if (key === "wt.scan.start" || key === "wt.scan.range") {
    const sc = t.voice?.scan;
    if (sc) sc[key === "wt.scan.start" ? "start" : "range"] = vv;
    return;
  }
  // Granular: same idea — the lane drives the live voice across the slider's
  // full range and the stored slider value is left alone. The step's grains are
  // scheduled right after this, so they pick the new value up. No ramp: a grain
  // cloud reads these once when it's scheduled, not per sample.
  if (key.startsWith("gran.")) {
    const p = "g" + key.slice(5);          // gran.window → gwindow
    try { t.voice?.setParam?.(p, granFromUnit(p, vv)); } catch {}
    return;
  }
  // silverbox accent / tune are real AudioParams on the worklet node, so they ramp
  // like any other. Tune's lane spans the tune slider's own range, ±50 cents.
  if (key === "silverbox.accent" || key === "silverbox.tune") {
    const tune = key === "silverbox.tune";
    const map = tune ? (u) => u - 0.5 : (u) => u;
    ramp(t.voice?.getAudioParam?.(tune ? "sbtune" : "sbaccent"), map(vv), map(vn));
    return;
  }
  // Waveform is a switch, not a value — flip at the halfway point. Written to
  // the live voice only, so the track's own select stays where the user left it.
  if (key === "silverbox.wave") {
    try { t.voice?.setParam?.("sbwave", vv >= 0.5 ? "square" : "saw"); } catch {}
    return;
  }
  // Contagion panel controls are all AudioParams on its worklet node, so they ramp
  // like any other. cut2 and envamt are bipolar; the lane spans their full range.
  if (key.startsWith("contagion.")) {
    const which = after(key, "contagion.");
    // Most are 0..1; cut2 / env amount / the sustain slopes are bipolar, and
    // osc2 semi is in semitones — each lane spans the slider's own range.
    const map = which === "osc2semi" ? (u) => u * 48 - 24
              : (which === "cut2" || which === "envamt" || which === "slope" || which === "fslope") ? (u) => u * 2 - 1
              : (u) => u;
    // `sat` is the saturation amount, which the voice calls `vsatamt` (`vsat`
    // is the curve select beside it) — see getModTarget for the same aliasing.
    ramp(t.voice?.getAudioParam?.("v" + (which === "sat" ? "satamt" : which)), map(vv), map(vn));
    return;
  }
  // Hexop panel controls are AudioParams on its worklet node too. Each lane spans
  // the control's own range — a ratio lane sweeps 0..31, a detune lane ±7 — so
  // a step's value means the same thing here as on the slider it came from.
  if (key.startsWith("hexop.")) {
    const which = after(key, "hexop.");
    ramp(t.voice?.getAudioParam?.("d" + which), hexopFromUnit(which, vv), hexopFromUnit(which, vn));
    return;
  }
  // The guitar rig, same again: every knob on it is an AudioParam, and each
  // lane spans that knob's own range — a pick-position lane sweeps 0.02..0.5
  // (bridge to twelfth fret), not 0..1.
  if (key.startsWith("gtr.")) {
    const which = after(key, "gtr.");
    ramp(t.voice?.getAudioParam?.("gt" + which), guitarFromUnit(which, vv), guitarFromUnit(which, vn));
    return;
  }
  if (key.startsWith("bas.")) {
    const which = after(key, "bas.");
    ramp(t.voice?.getAudioParam?.("bs" + which), bassFromUnit(which, vv), bassFromUnit(which, vn));
    return;
  }
  // Subby, same again. Every one of its numeric controls is 0..1, so the
  // mapping is the identity — it goes through subFromUnit anyway so there is
  // one code path if a range is ever widened.
  if (key.startsWith("sub.")) {
    const which = after(key, "sub.");
    ramp(t.voice?.getAudioParam?.("sub" + which), subFromUnit(which, vv), subFromUnit(which, vn));
    return;
  }
  // The drone, same again: every numeric control is an AudioParam, all 0..1.
  if (key.startsWith("drone.")) {
    const which = after(key, "drone.");
    ramp(t.voice?.getAudioParam?.("drn" + which), droneFromUnit(which, vv), droneFromUnit(which, vn));
    return;
  }
  // The vox, same again; `voices` is 1..8, so it maps through its range.
  if (key.startsWith("vox.")) {
    const which = after(key, "vox.");
    ramp(t.voice?.getAudioParam?.("sng" + which), voxFromUnit(which, vv), voxFromUnit(which, vn));
    return;
  }
  // The lancet, same again; `tune` is -12..12, so it maps through its range.
  if (key.startsWith("lancet.")) {
    const which = after(key, "lancet.");
    ramp(t.voice?.getAudioParam?.("lnc" + which), lancetFromUnit(which, vv), lancetFromUnit(which, vn));
    return;
  }
  // The halo, same again; `tune` is -12..12, so it maps through its range.
  if (key.startsWith("halo.")) {
    const which = after(key, "halo.");
    ramp(t.voice?.getAudioParam?.("hlo" + which), haloFromUnit(which, vv), haloFromUnit(which, vn));
    return;
  }
  // The siege, same again: tune and floor are k-rate AudioParams, read per hit.
  if (key.startsWith("siege.")) {
    const which = after(key, "siege.");
    ramp(t.voice?.getAudioParam?.("sge" + which), siegeFromUnit(which, vv), siegeFromUnit(which, vn));
    return;
  }
  // The squall, same again; its tunings are in semitones, so they map through their ranges.
  if (key.startsWith("squall.")) {
    const which = after(key, "squall.");
    ramp(t.voice?.getAudioParam?.("squ" + which), squallFromUnit(which, vv), squallFromUnit(which, vn));
    return;
  }
  // The foundry, same again; its tune is in semitones, so they map through their ranges.
  if (key.startsWith("foundry.")) {
    const which = after(key, "foundry.");
    ramp(t.voice?.getAudioParam?.("fdy" + which), foundryFromUnit(which, vv), foundryFromUnit(which, vn));
    return;
  }
  // The ladder, same again; `tune` is -1..1 semitones, so it maps through its range.
  // The filters inside a voice (voiceFilter.js).
  const vf = VOICE_FILTER_MODS.find(m => key === `${m.ns}.${m.k}`);
  if (vf) {
    ramp(t.voice?.getAudioParam?.(vf.param), vf.lo + vv * (vf.hi - vf.lo), vf.lo + vn * (vf.hi - vf.lo));
    return;
  }
  // The breath, same again; `players` is 1..4, so it maps through its range.
  if (key.startsWith("breath.")) {
    const which = after(key, "breath.");
    ramp(t.voice?.getAudioParam?.("brt" + which), breathFromUnit(which, vv), breathFromUnit(which, vn));
    return;
  }
  if (key.startsWith("oracle.")) {
    const which = after(key, "oracle.");
    ramp(t.voice?.getAudioParam?.("orc" + which), oracleFromUnit(which, vv), oracleFromUnit(which, vn));
    return;
  }
  if (key.startsWith("trellis.")) {
    const which = after(key, "trellis.");
    ramp(t.voice?.getAudioParam?.("trl" + which), trellisFromUnit(which, vv), trellisFromUnit(which, vn));
    return;
  }
  if (key.startsWith("aurora.")) {
    const which = after(key, "aurora.");
    ramp(t.voice?.getAudioParam?.("aur" + which), auroraFromUnit(which, vv), auroraFromUnit(which, vn));
    return;
  }
  if (key.startsWith("hellsine.")) {
    const which = after(key, "hellsine.");
    ramp(t.voice?.getAudioParam?.("hsn" + which), hellsineFromUnit(which, vv), hellsineFromUnit(which, vn));
    return;
  }
  if (key.startsWith("cartridge.")) {
    const which = after(key, "cartridge.");
    ramp(t.voice?.getAudioParam?.("crt" + which), cartridgeFromUnit(which, vv), cartridgeFromUnit(which, vn));
    return;
  }
  if (key.startsWith("gloss.")) {
    const which = after(key, "gloss.");
    ramp(t.voice?.getAudioParam?.("gls" + which), glossFromUnit(which, vv), glossFromUnit(which, vn));
    return;
  }
  if (key.startsWith("creature.")) {
    const which = after(key, "creature.");
    ramp(t.voice?.getAudioParam?.("cre" + which), creatureFromUnit(which, vv), creatureFromUnit(which, vn));
    return;
  }
  if (key.startsWith("manifold.")) {
    const which = after(key, "manifold.");
    ramp(t.voice?.getAudioParam?.("mfd" + which), manifoldFromUnit(which, vv), manifoldFromUnit(which, vn));
    return;
  }
  if (key.startsWith("leviathan.")) {
    const which = after(key, "leviathan.");
    ramp(t.voice?.getAudioParam?.("lvn" + which), leviathanFromUnit(which, vv), leviathanFromUnit(which, vn));
    return;
  }
  if (key.startsWith("ladder.")) {
    const which = after(key, "ladder.");
    ramp(t.voice?.getAudioParam?.("ldr" + which), ladderFromUnit(which, vv), ladderFromUnit(which, vn));
    return;
  }
  const rack = t.fxRack;
  if (!rack || !key.startsWith("fx.")) return;
  // The prism: every knob is a 0..1 AudioParam, so a lane ramps it as it is.
  // The repeat stage the same: the discrete knobs pick from lists inside the
  // node, so a ramp on one only moves the pick when it crosses an entry.
  if (key.startsWith("fx.vocoder.")) {
    const which = after(key, "fx.vocoder.");
    if (rack.config.vocoder) rack.config.vocoder[which] = vv;
    ramp(rack.vocoderParams?.[which], vv, vn);
    return;
  }
  if (key.startsWith("fx.repeat.")) {
    const which = after(key, "fx.repeat.");
    if (rack.config.repeat) rack.config.repeat[which] = vv;
    ramp(rack.repeatParams?.[which], vv, vn);
    return;
  }
  if (rack.ws) {
    const m = /^fx\.([a-z]+)(?:\.([a-z]+))?$/.exec(key);
    const w = m && rack.ws[m[1]];
    if (w) {
      const cfg = rack.config[m[1]];
      if (m[2]) { if (cfg) cfg[m[2]] = vv; ramp(w.params[m[2]], vv, vn); }
      else { if (cfg) cfg.wet = vv; ramp(w.wet.gain, vv, vn); ramp(w.dry.gain, 1 - vv, 1 - vn); }
      return;
    }
  }
  if (key.startsWith("fx.fuzzgun.")) {
    const which = after(key, "fx.fuzzgun.");
    if (rack.config.fuzzgun) rack.config.fuzzgun[which] = vv;
    ramp(rack.fuzzgunParams?.[which], vv, vn);
    return;
  }
  if (key.startsWith("fx.nam.")) {
    const which = after(key, "fx.nam.");
    if (rack.config.nam) rack.config.nam[which] = vv;
    ramp(rack.namParams?.[which], vv, vn);
    return;
  }
  if (key.startsWith("fx.prism.")) {
    const which = after(key, "fx.prism.");
    if (rack.config.prism) rack.config.prism[which] = vv;
    ramp(rack.prismParams?.[which], vv, vn);
    return;
  }

  switch (key) {
    // The gain stage: its knob is a curve (unity in the middle), so the ramp
    // runs between the two steps' multipliers.
    case "fx.gain":
      rack.applyGain({ drive: vv });
      ramp(rack.gainStage?.gain, driveGain(vv), driveGain(vn));
      return;
    case "fx.pan":
      rack.applyPan({ pos: vv });
      ramp(rack.panStage?.pan, vv * 2 - 1, vn * 2 - 1);
      return;
    // ── top-level wet/amt targets (crossfade fx: ramp both dry+wet) ──
    case "fx.vinyl":
      // applyVinyl also moves the tone/warble with the amount; the ramps then
      // smooth the gains across the step.
      rack.applyVinyl({ amount: vv });
      ramp(rack.vinylWetBus?.gain, vv, vn);
      ramp(rack.vinylDryBus?.gain, 1 - vv, 1 - vn);
      ramp(rack.vinylNoiseGain?.gain, vv * vv * 0.12, vn * vn * 0.12);
      return;
    case "fx.cassette":
      rack.applyCassette({ amount: vv });
      ramp(rack.cassetteWetBus?.gain, vv, vn);
      ramp(rack.cassetteDryBus?.gain, 1 - vv, 1 - vn);
      ramp(rack.cassetteHissGain?.gain, vv * vv * 0.09, vn * vn * 0.09);
      return;
    case "fx.fuzz":
      rack.config.fuzz.amount = vv;
      ramp(rack.wetBus?.gain, vv, vn);
      ramp(rack.dryBus?.gain, 1 - vv, 1 - vn);
      return;
    case "fx.ringmod":
      rack.config.ringmod.wet = vv;
      ramp(rack.ringWet?.gain, vv, vn);
      ramp(rack.ringDry?.gain, 1 - vv, 1 - vn);
      return;
    case "fx.shaper":
      if (!rack.config.shaper) rack.config.shaper = { wet: 0, preamp: 0.5, amount: 0.5, mode: "fold" };
      rack.config.shaper.wet = vv;
      ramp(rack.shaperWetBus?.gain, vv, vn);
      ramp(rack.shaperDryBus?.gain, 1 - vv, 1 - vn);
      return;
    case "fx.shaper.preamp":
      if (!rack.config.shaper) rack.config.shaper = { wet: 0, preamp: 0.5, amount: 0.5, mode: "fold" };
      rack.config.shaper.preamp = vv;
      ramp(rack.shaperPreamp?.gain, shaperPreampGain(vv), shaperPreampGain(vn));
      return;
    case "fx.crush":
      rack.config.crush.wet = vv;
      ramp(rack.crushWetBus?.gain, vv, vn);
      ramp(rack.crushDryBus?.gain, 1 - vv, 1 - vn);
      return;
    case "fx.vocoder":
      if (rack.config.vocoder) rack.config.vocoder.wet = vv;
      ramp(rack.vocoderWetBus?.gain, vv, vn);
      ramp(rack.vocoderDryBus?.gain, 1 - vv, 1 - vn);
      return;
    case "fx.repeat":
      if (rack.config.repeat) rack.config.repeat.wet = vv;
      ramp(rack.repeatWetBus?.gain, vv, vn);
      ramp(rack.repeatDryBus?.gain, 1 - vv, 1 - vn);
      return;
    case "fx.fuzzgun":
      if (rack.config.fuzzgun) rack.config.fuzzgun.wet = vv;
      ramp(rack.fuzzgunWetBus?.gain, vv, vn);
      ramp(rack.fuzzgunDryBus?.gain, 1 - vv, 1 - vn);
      return;
    case "fx.prism":
      if (rack.config.prism) rack.config.prism.wet = vv;
      ramp(rack.prismWetBus?.gain, vv, vn);
      ramp(rack.prismDryBus?.gain, 1 - vv, 1 - vn);
      return;
    case "fx.autowah":    rack.config.autowah.wet = vv;    ramp(rack.autowah?.wet, vv, vn); return;
    case "fx.chorus":     rack.config.chorus.wet = vv;     ramp(rack.chorus?.wet, vv, vn); return;
    case "fx.phaser":     rack.config.phaser.wet = vv;     ramp(rack.phaser?.wet, vv, vn); return;
    case "fx.pitchshift": rack.config.pitchshift.wet = vv; ramp(rack.pitchshift?.wet, vv, vn); return;
    case "fx.delay":      rack.config.delay.wet = vv;      ramp(rack.delay?.wet, vv, vn); return;
    case "fx.reverb":     rack.config.reverb.wet = vv;     ramp(rack.reverbCross?.fade, vv, vn); return;

    // ── sub-params with AudioParam/Signal targets — ramp directly ──
    case "fx.fuzz.drive":
      rack.config.fuzz.drive = vv;
      ramp(rack.fuzzDrive?.gain, 1 + vv * 30, 1 + vn * 30);
      // waveshaper curve rebuilds at step boundaries; mid-ramp keeps prior curve.
      try { rack.fuzzShaper.curve = makeFuzzCurve(vv); } catch {}
      return;
    case "fx.fuzz.tone":
      rack.config.fuzz.tone = vv;
      ramp(rack.fuzzFilter?.frequency, 200 + vv * 7800, 200 + vn * 7800);
      return;
    case "fx.fuzz.level":
      rack.config.fuzz.level = vv;
      ramp(rack.fuzzLevel?.gain, vv * 0.9, vn * 0.9);
      return;
    case "fx.vinyl.warmth":
      rack.config.vinyl.warmth = vv;
      ramp(rack.vinylLP?.frequency, 9000 - vv * 7200, 9000 - vn * 7200);
      return;
    case "fx.crush.rate":
      rack.config.crush.rate = vv;
      ramp(rack.crushRateParam, vv, vn);
      return;
    case "fx.ringmod.freq":
      rack.config.ringmod.freq = vv;
      ramp(rack.ringCarrier?.frequency, 20 * Math.pow(150, vv), 20 * Math.pow(150, vn));
      return;
    case "fx.chorus.rate":
      rack.config.chorus.rate = vv;
      ramp(rack.chorus?.frequency, 0.1 + vv * 4.9, 0.1 + vn * 4.9);
      return;
    case "fx.phaser.rate":
      rack.config.phaser.rate = vv;
      ramp(rack.phaser?.frequency, 0.05 + vv * 3.95, 0.05 + vn * 3.95);
      return;
    case "fx.delay.time":
      // The time only: a synced delay stays synced, so the next write through
      // applyDelay (a tempo change, a turn of its knobs, a load) puts it back
      // on the beat. This used to switch sync off for good.
      rack.config.delay.time = 0.05 + vv * 0.95;
      ramp(rack.delay?.delayTime, 0.05 + vv * 0.95, 0.05 + vn * 0.95);
      return;
    case "fx.delay.fbk":
      rack.config.delay.fbk = vv * 0.95;
      ramp(rack.delay?.feedback, vv * 0.95, vn * 0.95);
      return;

    // ── stepwise-only: integer-quantized or IR/curve-rebuild targets ──
    case "fx.vinyl.wow":        try { rack.applyVinyl({ wow: vv }); } catch {} return;
    case "fx.cassette.flutter": try { rack.applyCassette({ flutter: vv }); } catch {} return;
    case "fx.cassette.sat":     try { rack.applyCassette({ sat: vv }); } catch {} return;
    case "fx.shaper.amt":       try { rack.applyWaveShaper({ amount: vv }); } catch {} return;
    case "fx.crush.bits":       try { rack.applyCrush({ bits: 1 + vv * 15 }); } catch {} return;
    case "fx.autowah.sens":     try { rack.applyAutoWah({ sens: vv }); } catch {} return;
    case "fx.autowah.range":    try { rack.applyAutoWah({ range: vv }); } catch {} return;
    case "fx.chorus.depth":     try { rack.applyChorus({ depth: vv }); } catch {} return;
    case "fx.phaser.depth":     try { rack.applyPhaser({ depth: vv }); } catch {} return;
    case "fx.pitchshift.semi":  try { rack.applyPitchShift({ semitones: Math.round(vv * 24 - 12) }); } catch {} return;
    // Used to be gated behind a 0.15s deadband, because every write rendered an
    // impulse response — which meant the lane had a visible dead zone and
    // stepped in 0.15s jumps. The worklet's decay is a coefficient, so the lane
    // is now as smooth as any other. (The Tone.Reverb fallback keeps its own
    // throttle inside the rack, so it is still protected.)
    case "fx.reverb.decay":     try { rack.applyReverb({ decay: 0.2 + vv * 7.8 }); } catch {} return;
  }
}

// Apply every enabled lane at the given audio time, smoothing from the current
// step's value to the next step's value over `stepDur` seconds.
/**
 * Apply every enabled automation lane for one step at hit time.
 * @param {Track} t @param {number} stepIdx @param {number} time @param {number} stepDur
 */
export function runAutomationForStep(t, stepIdx, time, stepDur) {
  const auto = t.automation;
  if (!auto) { if (t._eqLanes) releaseEqLanes(t); return; }
  const rec = t._autRec;
  let eqNow = null;
  for (const key in auto) {
    const lane = auto[key];
    if (!lane || !lane.enabled) continue;
    const values = lane.values;
    if (!values || values.length === 0) continue;
    const len = values.length;
    // A knob held while recording (knobRecord.js): the lane records where it
    // is instead of playing, so this step holds the knob's value, flat.
    const held = rec ? rec[key] : undefined;
    if (held != null) values[stepIdx % len] = held;
    const v = values[stepIdx % len];
    if (v == null) continue;
    const next = held != null ? held : values[(stepIdx + 1) % len];
    // Remember the segment this step just scheduled, so the knob behind the
    // lane can show where it is being moved to (modMotion.js). Recorded here
    // rather than inside applyAutomationAtStep because a macro pad calls that
    // too, and a pad moves the real knob — it has nothing to shadow.
    (t._autoLive || (t._autoLive = {}))[key] = { from: v, to: next, t0: time, t1: time + stepDur };
    applyAutomationAtStep(t, key, v, time, next, stepDur);
    if (eqKeyOfTarget(key) || key === "mfx" || sendKeyOrdinal(key)) (eqNow || (eqNow = new Set())).add(key);
  }
  // An eq lane writes the biquad and nothing else, so a lane that has stopped
  // playing (switched off, removed, or not on the pattern this step is in)
  // would leave its band wherever it last put it. Hand those back.
  if (t._eqLanes) for (const key of t._eqLanes) if (!eqNow?.has(key)) releaseEqLane(t, key);
  t._eqLanes = eqNow;
}

/** Put a band an eq lane was driving back on the panel's value. */
function releaseEqLane(t, key) {
  if (key === "mfx") releaseMasterFeed(t);
  if (sendKeyOrdinal(key)) releaseSendLane(t, key);
  const eqKey = eqKeyOfTarget(key);
  if (eqKey) { try { t.eqNode?.setBand(eqKey, eqValue(t.eq, eqKey)); } catch {} }
  if (t._autoLive) delete t._autoLive[key];
}
/** Every band an eq lane was driving, back on the panel: the transport has
 *  stopped. @param {Track} t */
export function releaseEqLanes(t) {
  if (!t._eqLanes) return;
  for (const key of t._eqLanes) releaseEqLane(t, key);
  t._eqLanes = null;
}

// ---- track params / randomize ------------------------------------------


// ---- the base a lane plays around -----------------------------------------
//
// A lane writes the stored field it automates (the cutoff, a voice param with
// no AudioParam behind it, an fx stage's config, which the rack reads to decide
// whether a stage is wired in), and leaves the knob's slider where it was: the
// slider is the base, the needle beside it is the lane (modMotion.js). So
// the slider is what a save writes while the lane runs (serializeTrack), and
// what the stored field goes back to when the transport stops; before, the
// lane's last value was left in the song, and a reload put the knob there.

/** The stored field a lane writes, as a path into the track, or null. */
export function laneStorePath(key) {
  if (key === "cutoff" || key === "reson") return ["filter", key];
  if (VOICE_AUTO_KEYS.includes(key)) return ["params", key];
  return fxLanePath(key);
}

/**
 * Every enabled lane on the pattern this track is on that writes a stored
 * field, with that field's base read off its control: [[path, value], ...].
 * @param {Track} t
 */
export function laneBases(t) {
  const out = [];
  for (const [key, lane] of Object.entries(t.automation || {})) {
    if (!lane?.enabled) continue;
    const path = laneStorePath(key);
    if (!path) continue;
    const el = controlForKey(t, key);
    if (!el || el.type !== "range") continue;
    const v = Number(el.value);
    if (Number.isFinite(v)) out.push([path, v]);
  }
  return out;
}

/** Put every lane-owned field back on its knob's value, stored and sounding:
 *  the transport has stopped and the lanes have let go. @param {Track} t */
export function restoreLaneBases(t) {
  releaseEqLanes(t);
  for (const [[group, a, b], v] of laneBases(t)) {
    try {
      if (group === "filter") setFilter(t, a, v);
      else if (group === "params") setParam(t, a, v);
      else {
        const cfg = t.fxConfig?.[a];
        if (!cfg || cfg[b] === v) continue;
        cfg[b] = v;
        if (isFxInstanceId(a)) t.fxRack?.applyInstance(a, cfg);
        else t.fxRack?.[FX_APPLY[a]]?.({ ...cfg });
      }
    } catch (e) { console.warn("lane base " + a, e); }
  }
}
