// Which model a compose turn runs on.
//
// There is no choice in the panel: every turn runs on the deploy's model
// (ANTHROPIC_MODEL, else the default below). The browser never names one, so
// nothing it sends can pick what the site's key is billed for.
//
// Plain JS with no imports, for lib/composeJobs.js's reasons: it is read by a
// client component (bundled by Next), by the route, and by the compose job's
// Durable Object (bundled by wrangler, outside Next entirely), and nothing here
// may assume any of those three.

// What a turn uses when ANTHROPIC_MODEL is left unset on the deploy.
export const DEFAULT_COMPOSE_MODEL = "claude-sonnet-5-5";

// The models an account on the deploy's allow-list may pick instead
// (COMPOSE_MODEL_PICKERS). The route only ever runs one of these, whatever
// the browser sends.
export const COMPOSE_MODELS = [
  { id: "claude-haiku-5-5", label: "haiku 5.5" },
  { id: "claude-sonnet-5-5", label: "sonnet 5.5" },
  { id: "claude-opus-5-5", label: "opus 5.5" },
  { id: "claude-fable-5-2", label: "fable 5.2" },
];

/** Whether an account may pick its model: its email is on the deploy's
 *  COMPOSE_MODEL_PICKERS, a list split by commas, spaces or newlines, case
 *  ignored. Unset or empty, nobody may. */
export function canPickModel(email, pickers) {
  const e = String(email || "").trim().toLowerCase();
  if (!e) return false;
  return String(pickers || "")
    .split(/[\s,;]+/)
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean)
    .includes(e);
}

// What an unlock code adds (lib/unlock.js's UNLOCK_MODELS, spelled here too
// so this file keeps no imports; test/unlock.test.js holds the two together).
const UNLOCKED = ["claude-sonnet-5-5", "claude-opus-5-5"];

/** The models a visitor may pick to build a turn, as menu entries: every one
 *  for an account on COMPOSE_MODEL_PICKERS; the deploy's own plus sonnet and
 *  opus for an unlock code, plus a paid plan's own (`extra`, lib/plans.js);
 *  otherwise none (no menu, the deploy's model). */
export function allowedModels({ picker = false, unlocked = false, extra = /** @type {string[]} */ ([]), defaultModel = DEFAULT_COMPOSE_MODEL } = {}) {
  if (picker) return COMPOSE_MODELS;
  if (!unlocked && !extra.length) return [];
  const ids = [defaultModel, ...(unlocked ? UNLOCKED : []), ...extra];
  return ids
    .filter((id, i) => ids.indexOf(id) === i)
    .map((id) => COMPOSE_MODELS.find((m) => m.id === id) ?? { id, label: composeModelLabel(id) });
}

/** The model a turn runs on: the one asked for when it is among `allowed`
 *  (`true` for every model on the list, or a list of menu entries), else null
 *  (the deploy's own). */
export function pickedModel(requested, allowed) {
  if (!allowed || typeof requested !== "string") return null;
  const list = allowed === true ? COMPOSE_MODELS : Array.isArray(allowed) ? allowed : [];
  return list.some((m) => m.id === requested) ? requested : null;
}

// The critic turn (mcp/critic.mjs): the second reading of a finished song.
// It is one small request and it is the one judgement in a turn, so it runs
// on a strong model whatever wrote the song: a Haiku turn reviewed by Haiku
// is the same blind spots twice. Opus, and Fable only when the turn itself
// runs on Fable (it costs twice Opus and the turn's owner chose it).
export const CRITIC_MODEL = "claude-opus-5-5";

/** The model that reviews a turn written on `model`. `override` is the
 *  deploy's COMPOSE_CRITIC_MODEL: a model id, or "same" for the turn's own.
 *  A turn built from a plan is reviewed against it (mcp/critic.mjs), which is
 *  a simpler reading, so `planned` lets the deploy's COMPOSE_PLANNED_CRITIC_MODEL
 *  name a cheaper one for those. */
export function criticModelFor(model, override = "", { planned = false, plannedOverride = "" } = {}) {
  const o = String(override || "").trim();
  const po = String(plannedOverride || "").trim();
  if (planned && po) return po === "same" ? model : po;
  if (o === "same") return model;
  if (o) return o;
  return /^claude-fable-/.test(String(model || "")) ? model : CRITIC_MODEL;
}

// The planner (mcp/planner.mjs): a whole-song turn can have its song planned
// by a strong model first and built by the turn's own, cheaper one. Made
// fresh every turn, never kept. Opus by default, for everyone: a visitor
// without a planner menu (free accounts, free visitors, an unlock) is planned
// on opus and built on haiku. A visitor with one (pro, and the pickers)
// chooses: no plan, opus or fable, opus when they have not chosen. The
// deploy's COMPOSE_PLANNER overrides the default for those without a menu:
// "off" is no plan, a model id is that model.
export const PLANNER_MODEL = "claude-opus-5-5";
export const PLANNER_OFF = "off";
export const PLANNER_CHOICES = [
  { id: PLANNER_OFF, label: "no plan" },
  { id: "claude-opus-5-5", label: "opus 5.5" },
  { id: "claude-fable-5-2", label: "fable 5.2" },
];

/** The planners a visitor may pick, as menu entries ("no plan" first), or
 *  none: every one for the pickers, a paid plan's (`extra`) otherwise. */
export function allowedPlanners({ picker = false, extra = /** @type {string[]} */ ([]) } = {}) {
  if (picker) return PLANNER_CHOICES;
  if (!extra.length) return [];
  return [PLANNER_CHOICES[0], ...extra.map((id) => PLANNER_CHOICES.find((m) => m.id === id) ?? { id, label: composeModelLabel(id) })];
}

/** What a turn plans on, as runComposeTurn's `planner` setting: with a menu,
 *  the pick when it is on it, else the default planner; without one, the
 *  deploy's COMPOSE_PLANNER, else the default planner. */
export function plannerSetting(requested, allowed, deploy = "") {
  if (!allowed?.length) return String(deploy || "").trim() || PLANNER_MODEL;
  return allowed.some((m) => m.id === requested) ? requested : PLANNER_MODEL;
}

/** The model that plans a turn written on `model`, or null for no plan.
 *  `setting` is the deploy's COMPOSE_PLANNER. A turn already on the planner's
 *  model plans for itself and gets none. */
export function plannerModelFor(model, setting = "") {
  const s = String(setting || "").trim();
  if (!s || /^(off|0|false|no)$/i.test(s)) return null;
  const planner = /^(on|1|true|yes)$/i.test(s) ? PLANNER_MODEL : s;
  return planner === model ? null : planner;
}

// The critic's menu: pro and the pickers may choose which model reviews a
// finished song, or no review. Unchosen, criticModelFor's rule (opus).
export const CRITIC_OFF = "off";
const CRITIC_CHOICES = [{ id: CRITIC_OFF, label: "no review" }, ...COMPOSE_MODELS];

/** The critics a visitor may pick ("no review" first), or none. */
export function allowedCritics({ picker = false, extra = /** @type {string[]} */ ([]) } = {}) {
  if (picker) return CRITIC_CHOICES;
  if (!extra.length) return [];
  return [CRITIC_CHOICES[0], ...extra.map((id) => CRITIC_CHOICES.find((m) => m.id === id) ?? { id, label: composeModelLabel(id) })];
}

/** The critic a turn asked for, when it may: a model id, "off", or null for
 *  the deploy's rule. */
export function criticSetting(requested, allowed) {
  return allowed?.some((m) => m.id === requested) ? requested : null;
}

// How hard a turn works (output_config.effort). A whole song is the turn
// where more thought per reply shows: a plan held across sections, parts
// written against each other. An edit or a loop is not, and is quicker at
// the lower level. Either is the deploy's to change.
// Both are medium by default, whatever the model: at high a whole song wrote
// twice the tokens (40-50k to 60-108k a Haiku genre build) and a build went
// from about 3.5 minutes to as long as 9, with the critic and the listen
// already doing the checking a higher effort was meant to buy.
// COMPOSE_SONG_EFFORT=high puts it back for whole songs.
export const DEFAULT_EFFORT = "medium";
export const SONG_EFFORT = "medium";

// A request for a whole song: the genre picker's own opening line, or a song,
// track or tune asked for whole or with its sections named.
const SONG_RE = /^build a complete\b|\b(whole|full|complete|entire|finished)\s+(song|track|tune|arrangement)\b|\b(song|track|tune)\b[^.]*\b(intro|outro|verse|chorus|drop|breakdown|bridge|sections?)\b|\b(write|make|compose|build|create)\s+(me\s+)?(a|an)\s+(\w+\s+){0,4}song\b/i;

/** Whether a message asks for a whole song rather than an edit or a loop. */
export const wantsSong = (message) => SONG_RE.test(String(message || ""));

/** The effort a turn runs at. `env` is the deploy's two overrides. */
export function effortFor(message, { effort = "", songEffort = "" } = {}) {
  return wantsSong(message) ? songEffort || SONG_EFFORT : effort || DEFAULT_EFFORT;
}

// Short names for the transcript. Older ids stay, because a saved
// conversation still says which model wrote each of its turns.
const LABELS = {
  "claude-haiku-5-5": "haiku 5.5",
  "claude-sonnet-5-5": "sonnet 5.5",
  "claude-opus-5-5": "opus 5.5",
  "claude-fable-5-2": "fable 5.2",
  "claude-opus-5": "opus 5",
  "claude-sonnet-5": "sonnet 5",
  "claude-haiku-4-5-20251001": "haiku 4.5",
};

/** The short name a model goes by in the transcript, or its id when it has
 *  none (ANTHROPIC_MODEL can name anything). */
export const composeModelLabel = (id) => LABELS[id] ?? id;
