// An account's saved prompts (db/migrations/0015_prompts.sql), for the compose
// panel and the FM-1 (app/prompts/savedPrompts.ts). Every read and write says
// owner_id = ?. A prompt is named by its own words, so saving one twice is
// saving it once.

import { all, isUnique, run, uuid } from "./db.js";

export const PROMPT_MAX_CHARS = 2000;
export const PROMPT_MAX_PER_ACCOUNT = 100;

/** The caller's prompts, newest first. */
export async function listPrompts(env, userId) {
  if (!userId) return [];
  const rows = await all(env.DB, "select text from prompts where owner_id = ?1 order by created_at desc, rowid desc", userId);
  return rows.map((r) => r.text);
}

export async function addPrompt(env, userId, text) {
  if (!userId) return { error: "sign in to save prompts" };
  text = typeof text === "string" ? text.trim() : "";
  if (!text) return { error: "nothing to save" };
  if (text.length > PROMPT_MAX_CHARS) return { error: `a saved prompt is at most ${PROMPT_MAX_CHARS} letters` };
  const [{ n }] = await all(env.DB, "select count(*) as n from prompts where owner_id = ?1 and text <> ?2", userId, text);
  if (n >= PROMPT_MAX_PER_ACCOUNT) return { error: `an account keeps at most ${PROMPT_MAX_PER_ACCOUNT} prompts` };
  try {
    await run(env.DB, "insert into prompts (id, owner_id, text) values (?1, ?2, ?3)", uuid(), userId, text);
  } catch (e) {
    if (!isUnique(e)) throw e;                  // it is there already
  }
  return { ok: true };
}

export async function removePrompt(env, userId, text) {
  if (!userId) return { error: "not signed in" };
  await run(env.DB, "delete from prompts where owner_id = ?1 and text = ?2", userId, String(text ?? ""));
  return { ok: true };
}
