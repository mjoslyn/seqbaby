// A compose turn kept whole for review: what was asked, the plan, what each
// check said, every tool call, and the song before and after. compose_turns
// keeps a turn's numbers; this keeps what a person reviewing it needs to see
// why a song came out as it did.
//
// In R2 at compose-runs/<YYYY-MM-DD>/<turn id>.json, kept RETENTION_DAYS and
// pruned by day as new runs are written. Read only by the admin routes
// (app/api/admin/compose-runs). Off with COMPOSE_RECORD=off.

export const RUNS_PREFIX = "compose-runs/";
export const RETENTION_DAYS = 30;
// How far past the retention a prune looks for days nobody wrote on.
const PRUNE_SPAN = 15;

const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);

export function runKey(id, at = Date.now()) {
  return `${RUNS_PREFIX}${dayOf(at)}/${id}.json`;
}

export function recordingOn(env) {
  return !/^(off|0|false|no)$/i.test(String(env?.COMPOSE_RECORD || ""));
}

/** Writes one run, then drops the days past the retention. */
export async function saveRun(blobs, id, run, now = Date.now()) {
  await blobs.put(runKey(id, now), JSON.stringify(run), {
    httpMetadata: { contentType: "application/json" },
    customMetadata: {
      model: String(run.model || ""),
      status: String(run.status || ""),
      genre: String(run.genre || run.meta?.genre || ""),
      title: String(run.title || "").slice(0, 80),
    },
  });
  await pruneRuns(blobs, now);
}

/** Deletes every run on a day older than the retention. */
export async function pruneRuns(blobs, now = Date.now()) {
  for (let d = RETENTION_DAYS + 1; d <= RETENTION_DAYS + PRUNE_SPAN; d++) {
    const prefix = `${RUNS_PREFIX}${dayOf(now - d * 86400000)}/`;
    let cursor;
    do {
      const page = await blobs.list({ prefix, cursor, limit: 1000 });
      const keys = page.objects.map((o) => o.key);
      if (keys.length) await blobs.delete(keys);
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
  }
}

/** The runs, newest first: id, day, when, size and the few fields kept as
 *  metadata. `days` back from today, at most `limit`. */
export async function listRuns(blobs, { days = RETENTION_DAYS, limit = 200, now = Date.now() } = {}) {
  const out = [];
  for (let d = 0; d <= days && out.length < limit; d++) {
    const day = dayOf(now - d * 86400000);
    let cursor;
    const found = [];
    do {
      const page = await blobs.list({ prefix: `${RUNS_PREFIX}${day}/`, cursor, limit: 1000, include: ["customMetadata"] });
      for (const o of page.objects) {
        found.push({
          id: o.key.slice(o.key.lastIndexOf("/") + 1).replace(/\.json$/, ""),
          day,
          at: o.uploaded instanceof Date ? o.uploaded.toISOString() : o.uploaded ?? null,
          size: o.size,
          ...(o.customMetadata || {}),
        });
      }
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    found.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    out.push(...found);
  }
  return out.slice(0, limit);
}

/** One run by id, or null. Looks through the retention's days. */
export async function getRun(blobs, id, { now = Date.now() } = {}) {
  if (!/^[A-Za-z0-9_-]{6,80}$/.test(String(id))) return null;
  for (let d = 0; d <= RETENTION_DAYS + 1; d++) {
    const obj = await blobs.get(runKey(id, now - d * 86400000));
    if (obj) return await obj.json();
  }
  return null;
}
