// An account's saved playlists (db/migrations/0013_playlists.sql), for the
// mix view's automix (public/js/automix.js through app/PlaylistBay.tsx and
// app/api/playlists). Every read and write says owner_id = ?: there is no
// public read. A playlist is small (entries name where a song comes from,
// never its session), so it is a JSON column and never goes to R2.

import { all, json, nowIso, run, uuid } from "./db.js";

export const PLAYLIST_MAX_BYTES = 64 * 1024;
export const PLAYLIST_MAX_PER_ACCOUNT = 200;
export const PLAYLIST_MAX_ITEMS = 500;

const KINDS = new Set(["local", "account", "share"]);
/** A song's intro / outro: "auto" or bars (public/js/mixPlan.js's AUTOMIX_SPANS). */
const span = (v) => (Number.isInteger(v) && v >= 1 && v <= 64 ? v : "auto");

/** A playlist as stored: the fields the engine reads, checked and trimmed. */
export function cleanPlaylist(data) {
  if (!data || typeof data !== "object") return null;
  const items = (Array.isArray(data.items) ? data.items : [])
    .filter((x) => x && KINDS.has(x.kind) && typeof x.id === "string" && x.id)
    .slice(0, PLAYLIST_MAX_ITEMS)
    .map((x) => ({
      kind: x.kind,
      id: x.id.slice(0, 200),
      title: String(x.title ?? "untitled").slice(0, 200),
      bpm: Number(x.bpm) || null,
      key: typeof x.key === "string" ? x.key.slice(0, 40) : "",
      intro: span(x.intro),
      outro: span(x.outro),
    }));
  const out = { items, loop: !!data.loop, tempo: data.tempo === "hold" ? "hold" : "glide" };
  if (data.length === "song" || Number.isFinite(data.length)) out.length = data.length;
  if (data.fade === "intro" || data.fade === "outro" || Number.isFinite(data.fade)) out.fade = data.fade;
  return out;
}

/** The caller's playlists, by name. */
export async function listPlaylists(env, userId) {
  if (!userId) return null;
  const rows = await all(env.DB, "select name, data from playlists where owner_id = ?1 order by name", userId);
  const out = {};
  for (const r of rows) { const d = json(r.data); if (d) out[r.name] = d; }
  return out;
}

/** Save by name: replaces the caller's playlist of that name, else makes one. */
export async function putPlaylist(env, userId, name, data) {
  if (!userId) return { error: "sign in to save playlists" };
  name = String(name ?? "").trim().slice(0, 80);
  if (!name) return { error: "a playlist needs a name" };
  const clean = cleanPlaylist(data);
  if (!clean) return { error: "not a playlist" };
  const text = JSON.stringify(clean);
  if (text.length > PLAYLIST_MAX_BYTES) return { error: "that playlist is too long to save" };
  const changed = await run(
    env.DB,
    "update playlists set data = ?1, updated_at = ?2 where owner_id = ?3 and name = ?4",
    text, nowIso(), userId, name,
  );
  if (changed) return { ok: true };
  const [{ n }] = await all(env.DB, "select count(*) as n from playlists where owner_id = ?1", userId);
  if (n >= PLAYLIST_MAX_PER_ACCOUNT) return { error: `an account keeps at most ${PLAYLIST_MAX_PER_ACCOUNT} playlists` };
  await run(env.DB, "insert into playlists (id, owner_id, name, data) values (?1, ?2, ?3, ?4)", uuid(), userId, name, text);
  return { ok: true };
}

/** Forget one of the caller's playlists. */
export async function deletePlaylist(env, userId, name) {
  if (!userId) return { error: "not signed in" };
  await run(env.DB, "delete from playlists where owner_id = ?1 and name = ?2", userId, String(name ?? ""));
  return { ok: true };
}
