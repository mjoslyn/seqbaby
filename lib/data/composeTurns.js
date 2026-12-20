// The record of how compose turns went (compose_turns): what a turn cost, what
// the checks found, and whether the person kept what it made.
//
// Written by the job when a turn ends and answered by the panel when its
// review bar is. Read only by whoever runs the site (`composeReport`, or the
// same SQL through `wrangler d1 execute`): there is no route that lists it.
// Never the words of a turn, only numbers and the genre picker's choice.
//
// The one access rule: a turn's OUTCOME is set by whoever started it, proved
// by the account that owns the row or by the job's view token (all an
// unlocked visitor has). Held by test/data.test.js.

import { createHash } from "node:crypto";
import { all, run } from "./db.js";
import { turnCost } from "../composePricing.js";

export const tokenHash = (token) => createHash("sha256").update(String(token || "")).digest("base64url");

export const OUTCOMES = ["kept", "discarded", "superseded", "dropped"];

const int = (v) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);
const flag = (v) => (v == null ? null : v ? 1 : 0);

/** Why a listen went as it did, as the table holds it: a short code. */
export const hearWhy = (v) => (typeof v === "string" && /^[a-z]{1,16}(:[a-z]{1,16})?(\+[a-z]{1,16}(:[a-z]{1,16})?)?$/.test(v) ? v : null);
// A model id: Anthropic's, or OpenRouter's vendor/model[:variant].
const modelId = (v) => (typeof v === "string" && /^[A-Za-z0-9._:\/-]{1,80}$/.test(v) ? v : null);
const word = (v, max = 40) => (typeof v === "string" && new RegExp(`^[a-z0-9.-]{1,${max}}$`).test(v) ? v : null);

/** A turn's tokens and cost with its critic's and its planner's added in:
 *  each runs on a model of its own (lib/composeModels.js), so each is priced
 *  apart. */
export function turnSpend(model, usage) {
  if (!usage) return { in: null, out: null, cacheRead: null, cacheWrite: null, usd: null, criticUsd: null, plannerUsd: null };
  const c = usage.critic || null;
  const p = usage.planner || null;
  const sum = (k) => (int(usage[k]) ?? 0) + (int(c?.[k]) ?? 0) + (int(p?.[k]) ?? 0);
  const own = turnCost(model, usage);
  const criticUsd = c ? turnCost(c.model, c) : null;
  const plannerUsd = p ? turnCost(p.model, p) : null;
  const usd = own == null && criticUsd == null && plannerUsd == null ? null : Math.round(((own ?? 0) + (criticUsd ?? 0) + (plannerUsd ?? 0)) * 1e6) / 1e6;
  return { in: sum("in"), out: sum("out"), cacheRead: sum("cacheRead"), cacheWrite: sum("cacheWrite"), usd, criticUsd, plannerUsd };
}

/** Which tools failed: names and counts, at most forty of them. */
export function toolFails(raw) {
  if (!raw || typeof raw !== "object") return null;
  const out = {};
  for (const [k, n] of Object.entries(raw).slice(0, 40)) {
    if (/^[a-z_]{1,40}$/.test(k) && Number.isInteger(n) && n > 0) out[k] = Math.min(n, 9999);
  }
  return JSON.stringify(out);
}

/** What the panel may say a turn was, cut down to what the table holds. */
export function turnMeta(raw) {
  const kind = raw?.kind === "genre" || raw?.kind === "deck" ? raw.kind : "ask";
  const genre = typeof raw?.genre === "string" && /^[a-z0-9][a-z0-9-]{0,63}$/.test(raw.genre) ? raw.genre : null;
  const seed = Number.isInteger(raw?.seed) && raw.seed >= 0 && raw.seed <= 0xffffffff ? raw.seed : null;
  return { kind: genre ? "genre" : kind, genre, seed: genre ? seed : null };
}

/**
 * Write a finished turn. Never throws to the caller's detriment: the job
 * catches, since a turn's song matters more than its record.
 * @param {import("./db.js").D1} db
 */
export async function recordTurn(db, t) {
  const s = t.stats || {};
  const meta = turnMeta(t.meta);
  const u = turnSpend(t.model, t.usage || null);
  await run(
    db,
    `insert into compose_turns
       (id, user_id, token_hash, kind, genre, seed, model, status, changed, message_len, ms,
        rounds, tool_calls, tool_errors, nudges, lint_first, lint_last, heard, hear_notes, polished, tracks, sections, critic, critic_notes,
        tokens_in, tokens_out, cache_read, cache_write, cost_usd, hear_why, tool_fails,
        effort, critic_model, critic_usd, listens, hear_left, balanced, hear_by,
        planned, planner_model, planner_usd, plan_checks)
     values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24,
             ?25, ?26, ?27, ?28, ?29, ?30, ?31, ?32, ?33, ?34, ?35, ?36, ?37, ?38, ?39, ?40, ?41, ?42)
     on conflict (id) do nothing`,
    t.id, t.userId ?? null, tokenHash(t.viewToken), meta.kind, meta.genre, meta.seed, t.model ?? null,
    t.status === "done" ? "done" : "error", t.changed ? 1 : 0, int(t.messageLen) ?? 0, int(t.ms),
    int(s.rounds), int(s.toolCalls), int(s.toolErrors), int(s.nudges), int(s.lintFirst), int(s.lintLast),
    flag(s.heard), int(s.hearNotes), int(s.polished), int(s.tracks), int(s.sections),
    flag(s.critic), int(s.criticNotes),
    u.in, u.out, u.cacheRead, u.cacheWrite, u.usd,
    hearWhy(s.hearWhy), toolFails(s.toolFails),
    word(s.effort, 12), modelId(s.criticModel), u.criticUsd, int(s.listens), int(s.hearLeft), int(s.balanced), word(s.heardAs, 12),
    flag(s.planned), modelId(s.plannerModel), u.plannerUsd, int(s.planChecks),
  );
}

/**
 * Say what became of a turn's changes. Only its starter may: the row's own
 * account, or the holder of the job's view token. The first answer stands,
 * except that `kept` and `discarded` (a decision) replace `superseded` and
 * `dropped` (the absence of one).
 * @param {import("./db.js").D1} db
 * @param {{ id: string, userId?: string | null, token?: string }} who
 * @param {{ outcome: string, auditioned?: boolean }} what
 * @returns {Promise<boolean>} whether a row was written
 */
export async function setTurnOutcome(db, { id, userId = null, token = "" }, { outcome, auditioned = false }) {
  if (!OUTCOMES.includes(outcome) || typeof id !== "string" || !id) return false;
  const decided = outcome === "kept" || outcome === "discarded";
  const n = await run(
    db,
    `update compose_turns
        set outcome = ?1, auditioned = max(auditioned, ?2), outcome_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      where id = ?3
        and ((?4 is not null and user_id = ?4) or (?5 <> '' and token_hash = ?6))
        and (outcome is null or (?7 = 1 and outcome in ('superseded', 'dropped')))`,
    outcome, auditioned ? 1 : 0, id, userId, token || "", tokenHash(token), decided ? 1 : 0,
  );
  return n > 0;
}

/**
 * The keep rate and the cost of a turn, grouped by `by`, over the last `days`.
 * For whoever runs the site; nothing serves this to a browser.
 * `planner` groups by composer and planner together (`haiku / fable`), to
 * compare a planned turn with an unplanned one on the same composer.
 * @param {"model" | "genre" | "kind" | "planner"} by
 */
export async function composeReport(db, { by = "model", days = 30 } = {}) {
  const col = by === "genre" ? "genre" : by === "kind" ? "kind" : by === "planner" ? "model || ' / ' || coalesce(planner_model, 'none')" : "model";
  return all(
    db,
    `select ${col} as grp,
            count(*) as turns,
            sum(status = 'error') as errors,
            sum(changed) as changed,
            sum(outcome = 'kept') as kept,
            sum(outcome = 'discarded') as discarded,
            sum(outcome is null and changed = 1) as unanswered,
            round(1.0 * sum(outcome = 'kept') / nullif(sum(outcome in ('kept', 'discarded')), 0), 3) as keep_rate,
            round(avg(ms) / 1000.0, 1) as avg_seconds,
            round(avg(rounds), 1) as avg_rounds,
            round(avg(lint_last), 2) as avg_lint_left,
            round(avg(hear_notes), 2) as avg_hear_notes,
            sum(critic = 1) as reviewed,
            round(avg(critic_notes), 2) as avg_critic_notes,
            sum(planned = 1) as planned,
            round(sum(planner_usd), 4) as planner_usd,
            round(sum(cost_usd), 4) as cost_usd,
            round(avg(cost_usd), 4) as avg_cost_usd
       from compose_turns
      where created_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?1)
      group by ${col}
      order by turns desc`,
    `-${Math.max(1, Math.round(days))} days`,
  );
}

/**
 * Why turns were and were not listened to, and which tools fail most, over
 * the last `days`. For whoever runs the site, like `composeReport`.
 * @returns {Promise<{ hearing: {model: string, why: string, turns: number}[], fails: {model: string, tool: string, fails: number, turns: number}[] }>}
 */
export async function composeDiagnostics(db, { days = 30 } = {}) {
  const since = `-${Math.max(1, Math.round(days))} days`;
  const hearing = await all(
    db,
    `select model, hear_why as why, count(*) as turns
       from compose_turns
      where hear_why is not null and created_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?1)
      group by model, hear_why
      order by model, turns desc`,
    since,
  );
  const fails = await all(
    db,
    `select t.model as model, j.key as tool, sum(j.value) as fails, count(*) as turns
       from compose_turns t, json_each(t.tool_fails) j
      where t.tool_fails is not null and t.created_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?1)
      group by t.model, j.key
      order by fails desc`,
    since,
  );
  return { hearing, fails };
}
