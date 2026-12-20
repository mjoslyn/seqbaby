// The model an account on COMPOSE_MODEL_PICKERS has picked, shared by the two
// panels that offer the menu: compose and groove. One choice, remembered per
// browser, so picking in either is picking in both. The route checks the
// account and the model again; this is only what to ask for.
import { COMPOSE_MODELS } from "@/lib/composeModels.js";

const STORE = "seqbaby.composeModel.v1";
export const MODEL_EVENT = "seqbaby:composemodel";

/** The remembered pick, or the fallback when there is none (or it is not on
 *  the menu this visitor gets: `allowed`, every model when left out). */
export function readModelPref(fallback: string, allowed?: string[]): string {
  try {
    const saved = window.localStorage.getItem(STORE);
    const ok = allowed ? allowed : COMPOSE_MODELS.map((m) => m.id);
    if (saved && ok.includes(saved)) return saved;
  } catch {
    /* blocked storage: the fallback stands */
  }
  return fallback;
}

// An admin's model per step (lib/composeModels.js's stepModels), remembered
// the same way. "" is a step left to the usual rule.
const STEPS_STORE = "seqbaby.composeSteps.v1";
export type StepPicks = { plan: string; build: string; review: string };
export const NO_STEPS: StepPicks = { plan: "", build: "", review: "" };

/** The remembered picks, each kept only while it is "off" or still on the menu. */
export function readStepPrefs(allowed: string[]): StepPicks {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STEPS_STORE) || "{}");
    const ok = (v: unknown, off: boolean) => (typeof v === "string" && ((off && v === "off") || allowed.includes(v)) ? v : "");
    return { plan: ok(saved.plan, true), build: ok(saved.build, false), review: ok(saved.review, true) };
  } catch {
    return NO_STEPS;
  }
}

export function writeStepPrefs(picks: StepPicks) {
  try {
    window.localStorage.setItem(STEPS_STORE, JSON.stringify(picks));
  } catch {
    /* blocked storage: it holds for this page */
  }
}

/** Remember a pick and tell the other panel. */
export function writeModelPref(id: string) {
  try {
    window.localStorage.setItem(STORE, id);
  } catch {
    /* blocked storage: it holds for this page */
  }
  window.dispatchEvent(new CustomEvent(MODEL_EVENT, { detail: { model: id } }));
}
