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

// The planner and critic picks (pro and the pickers), one store each.
const ROLE_STORE = { planner: "seqbaby.composePlanner.v1", critic: "seqbaby.composeCritic.v1" } as const;
export type PickRole = keyof typeof ROLE_STORE;

/** A remembered planner or critic pick, or the fallback when there is none
 *  or it is not on `allowed`. */
export function readRolePref(role: PickRole, fallback: string, allowed: string[]): string {
  try {
    const saved = window.localStorage.getItem(ROLE_STORE[role]);
    if (saved && allowed.includes(saved)) return saved;
  } catch {
    /* blocked storage: the fallback stands */
  }
  return fallback;
}

export function writeRolePref(role: PickRole, id: string) {
  try {
    window.localStorage.setItem(ROLE_STORE[role], id);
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
