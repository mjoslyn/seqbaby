// Coalescing for a whole-session load. No imports.
//
// A song arrives a track at a time, and each track's arrival used to run the
// refreshes that walk EVERY track (re-point all outputs, rebuild every
// sidechain and send dropdown, the noise beds) plus its own indicator and
// badge walks several times over: measured on an eight-track song, 17 passes
// over all the outputs and nine badge refreshes a track, a load that grew
// with the square of the track count. Inside `batch(fn)` those refreshes are
// taken (`deferred` answers true) and each runs once when the batch ends, on
// the finished session, which is all the last of the calls it replaces did.
// Outside a batch `deferred` answers false and the caller runs as it always
// did.

let depth = 0;
/** @type {Map<string, Map<any, () => void>>} */
const jobs = new Map();

function flush() {
  // A job may ask for another refresh; depth is 0 by now, so that runs at once.
  while (jobs.size) {
    const run = [];
    for (const m of jobs.values()) for (const fn of m.values()) run.push(fn);
    jobs.clear();
    for (const fn of run) { try { fn(); } catch (e) { console.warn("deferred refresh failed", e); } }
  }
}

/**
 * Run `fn` with the session's refreshes held, then run each once.
 * @template T @param {() => T} fn @returns {T}
 */
export function batch(fn) {
  depth++;
  try { return fn(); }
  finally { if (--depth === 0) flush(); }
}

/**
 * Inside a batch: keep `fn` for its end (one per name and subject, the last
 * asked for) and answer true. Outside one: answer false, and the caller goes on.
 * @param {string} name @param {any} subject  what the refresh is of (a track), or null @param {() => void} fn
 */
export function deferred(name, subject, fn) {
  if (!depth) return false;
  let m = jobs.get(name);
  if (!m) jobs.set(name, m = new Map());
  m.set(subject, fn);
  return true;
}
