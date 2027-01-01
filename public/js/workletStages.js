// ---- The worklet stages: one path into the rack for fourteen effects -------------
// distortion, overdrive, mutant, tape stop, pump, resonator, harmonizer, ott, flanger, granulator, rotary, tape echo, shimmer, talk box. What
// each one is (knobs, selects, clock, notes) is fxStageSpecs.js; their DSP is
// stageSources.js. This is the browser half: registering the processors (one
// Blob URL for all of them), building a stage's node, the select messages, the
// knobs' readouts, and putting their rows into the track template.
//
// In the rack each stage is the shape crush and prism have: an input gain into
// the node, the node into a wet bus, a dry bus beside it, both into a sum, and
// `wet` the linear crossfade between them. A node that fails to build leaves
// the input wired to the wet bus, so the stage passes its signal.

import {
  GRANULATOR_DIVS, GRANULATOR_DIV_LABELS, HARMONIZER_DEGREES, HARMONIZER_SEMIS, MUTANT_ATTACK, MUTANT_HZ, MUTANT_RATE, MUTANT_RELEASE, MUTANT_STEPS, MUTANT_STEP_LABELS, PUMP_RATE_LABELS, PUMP_RATES, SHIMMER_INTERVALS, TAPEECHO_STEPS, TAPEECHO_STEP_LABELS, TAPESTOP_EVERY, TAPESTOP_LENGTH,
  WORKLET_STAGE_KEYS, WORKLET_STAGE_SPECS, expKnob, flangerHz, granulatorRate, granulatorSize, pickFrom, tapeechoSec, workletStageKnobs, workletStageRowHtml, workletStageSelects,
} from "./fxStageSpecs.js";
import { allStagesSource } from "./stageSources.js";

export { WORKLET_STAGE_KEYS, WORKLET_STAGE_SPECS, workletStageKnobs, workletStageSelects } from "./fxStageSpecs.js";

const _loads = new WeakMap();
const _ready = new WeakSet();

/** Register every stage's processor on a context. Single-flight per context. */
export function loadWorkletStages(ctx) {
  if (!ctx?.audioWorklet) return Promise.reject(new Error("no AudioWorklet"));
  let p = _loads.get(ctx);
  if (!p) {
    const url = URL.createObjectURL(new Blob([allStagesSource()], { type: "text/javascript" }));
    p = ctx.audioWorklet.addModule(url)
      .then(() => { URL.revokeObjectURL(url); _ready.add(ctx); })
      .catch((e) => { URL.revokeObjectURL(url); _loads.delete(ctx); throw e; });
    _loads.set(ctx, p);
  }
  return p;
}

/** The selects of a stage's config, as the processor takes them. */
export function stageSelectSet(key, cfg) {
  const out = {};
  for (const [k, opts] of Object.entries(workletStageSelects(key))) out[k] = opts.includes(cfg?.[k]) ? cfg[k] : WORKLET_STAGE_SPECS[key].selects[k][1];
  return out;
}

/** A stage's node, or null when the processors aren't registered yet. */
export function buildStageNode(ctx, key, config) {
  if (!ctx || !_ready.has(ctx)) { if (ctx) loadWorkletStages(ctx).catch(() => {}); return null; }
  try {
    return new AudioWorkletNode(ctx, `sq-ws-${key}`, {
      numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
      processorOptions: { set: stageSelectSet(key, config) },
    });
  } catch (e) {
    console.warn(`${key} worklet node failed`, e);
    return null;
  }
}

// The song's scale, for the harmonizer: a 12-bit mask of pitch classes, or -1
// with no scale on. Handed in by transport.js, which knows the session.
let _scaleMask = () => -1;
export function setStageScaleSource(fn) { _scaleMask = typeof fn === "function" ? fn : () => -1; }
export function stageScaleMask() { try { return _scaleMask(); } catch { return -1; } }

// ---- readouts ------------------------------------------------------------------
const pct = (v) => `${Math.round(Math.min(1, Math.max(0, Number(v) || 0)) * 100)}%`;
const steps = (n) => `${n} step${n === 1 ? "" : "s"}`;
const db = (v, span) => { const d = Math.round((Number(v) - 0.5) * span * 10) / 10; return `${d > 0 ? "+" : d < 0 ? "\u2212" : ""}${Math.abs(d)} dB`; };
const hz = (f) => (f >= 1000 ? `${(f / 1000).toFixed(1)} khz` : f < 10 ? `${f.toFixed(2)} hz` : `${Math.round(f)} hz`);
const ms = (s) => (s >= 1 ? `${s.toFixed(1)} s` : s < 0.01 ? `${(s * 1000).toFixed(1)} ms` : `${Math.round(s * 1000)} ms`);
const semiName = (s) => s === 0 ? "off" : `${s > 0 ? "+" : "\u2212"}${Math.abs(s)} st`;
const degName = (d) => {
  if (d === 0) return "off";
  const names = { 2: "3rd", 4: "5th", 5: "6th", 7: "oct" };
  return `${d > 0 ? "+" : "\u2212"}${names[Math.abs(d)] || Math.abs(d)}`;
};

/** `(value, config) -> text` for the knobs that read out in units; the rest read as a percent. */
export const STAGE_READOUTS = {
  distortion: { input: (v) => db(Number(v) - 0.5, 24), output: (v) => db(Number(v) - 0.5, 24) },
  overdrive: {
    bass: (v) => db(v, 30), mid: (v) => db(v, 30), hi: (v) => db(v, 30), input: (v) => db(v, 30), output: (v) => db(v, 30),
  },
  mutant: {
    cutoff: (v) => hz(expKnob(MUTANT_HZ, v)),
    attack: (v) => ms(expKnob(MUTANT_ATTACK, v)),
    release: (v) => ms(expKnob(MUTANT_RELEASE, v)),
    env: (v) => { const o = Math.round((Number(v) - 0.5) * 160) / 10; return o ? `${o > 0 ? "+" : "\u2212"}${Math.abs(o)} oct` : "none"; },
    lfo: (v) => `\u00b1${(4 * Number(v)).toFixed(1)} oct`,
    rate: (v, cfg) => (cfg?.sync === "free" ? hz(expKnob(MUTANT_RATE, v)) : MUTANT_STEP_LABELS[MUTANT_STEPS.indexOf(pickFrom(MUTANT_STEPS, v))]),
  },
  tapestop: {
    every: (v) => { const b = pickFrom(TAPESTOP_EVERY, v); return b ? `${b} bar${b === 1 ? "" : "s"}` : "off"; },
    length: (v) => steps(pickFrom(TAPESTOP_LENGTH, v)),
    spin: (v) => `${(Number(v) * 1.5).toFixed(2)} s`,
    brake: (v) => (Number(v) > 0.5 ? "stopped" : "running"),
  },
  pump: { rate: (v) => PUMP_RATE_LABELS[PUMP_RATES.indexOf(pickFrom(PUMP_RATES, v))] },
  resonator: {
    pitch: (v) => semiName(Math.round((Number(v) - 0.5) * 48)),
    decay: (v) => `${(0.1 * Math.pow(80, Number(v))).toFixed(1)} s`,
  },
  harmonizer: {
    first: (v, cfg) => (cfg?.mode === "fixed" ? semiName(pickFrom(HARMONIZER_SEMIS, v)) : degName(pickFrom(HARMONIZER_DEGREES, v))),
    second: (v, cfg) => (cfg?.mode === "fixed" ? semiName(pickFrom(HARMONIZER_SEMIS, v)) : degName(pickFrom(HARMONIZER_DEGREES, v))),
  },
  ott: { low: (v) => db(v, 12), mid: (v) => db(v, 12), high: (v) => db(v, 12), out: (v) => db(v, 24) },
  flanger: { rate: (v) => { const hz = flangerHz(v); return hz < 1 ? `${(1 / hz).toFixed(1)} s` : `${hz.toFixed(1)} hz`; } },
  granulator: {
    size: (v) => `${Math.round(granulatorSize(v) * 1000)} ms`,
    density: (v, cfg) => (cfg?.sync === "sync" ? GRANULATOR_DIV_LABELS[GRANULATOR_DIVS.indexOf(pickFrom(GRANULATOR_DIVS, v))] : `${Math.round(granulatorRate(v))}/s`),
    position: (v, cfg) => (cfg?.sync === "sync" ? steps(Math.round(Number(v) * 16)) : `${(2 * v * v).toFixed(2)} s`),
    pitch: (v) => semiName(Math.round((Number(v) - 0.5) * 48)),
    freeze: (v) => (Number(v) > 0.5 ? "held" : "live"),
  },
  rotary: { speed: (v) => (Number(v) < 0.02 ? "stopped" : Number(v) < 0.5 ? "slow-" : Number(v) < 0.52 ? "slow" : Number(v) > 0.98 ? "fast" : "fast-") },
  tapeecho: {
    time: (v, cfg) => (cfg?.sync === "free" ? `${Math.round(tapeechoSec(v) * 1000)} ms` : TAPEECHO_STEP_LABELS[TAPEECHO_STEPS.indexOf(pickFrom(TAPEECHO_STEPS, v))]),
    repeats: (v) => (Number(v) > 0.9 ? "runaway" : pct(v)),
    lowcut: (v) => `${Math.round(30 * Math.pow(20, Number(v)))} hz`,
  },
  shimmer: {
    decay: (v) => `${(0.5 * Math.pow(30, Number(v))).toFixed(1)} s`,
    interval: (v) => ({ 5: "+4th", 7: "+5th", 12: "+oct", 19: "+oct 5th", 24: "+2 oct" })[pickFrom(SHIMMER_INTERVALS, v)],
    predelay: (v) => `${Math.round(Number(v) * 200)} ms`,
  },
  talkbox: { vowel: (v) => "uoaei"[Math.min(4, Math.round(Number(v) * 4))] },
};
export function stageReadout(key, k) {
  return STAGE_READOUTS[key]?.[k] || pct;
}

/**
 * Put each stage's row into the track template's rack panel, before the
 * first track is drawn: the markup has one source, fxStageSpecs.js. Each goes
 * where the chain puts it, after the row of the stage before it.
 */
export function installStageRows(tpl, order) {
  const panel = tpl?.content?.querySelector(".sq-track__fx-panel");
  if (!panel || panel.dataset.stagesInstalled) return;
  panel.dataset.stagesInstalled = "1";
  for (const key of WORKLET_STAGE_KEYS) {
    if (panel.querySelector(`.sq-fx__row[data-fx="${key}"]`)) continue;
    const wrap = document.createElement("div");
    wrap.innerHTML = workletStageRowHtml(key);
    const row = wrap.firstElementChild;
    const i = order.indexOf(key);
    let before = null;
    for (let j = i - 1; j >= 0 && !before; j--) before = panel.querySelector(`.sq-fx__row[data-fx="${order[j]}"]`);
    if (before) before.after(row);
    else panel.appendChild(row);
  }
}
