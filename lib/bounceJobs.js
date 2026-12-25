// A bounce rendered on the server (workers/bounceJob.ts): the limits, and
// the checks on what a browser asks for. Plain JS with no imports, so the
// Durable Object, the routes and `node --test` share it.

/** How long a finished render's file and link last. */
export const BOUNCE_KEEP_MS = 24 * 60 * 60 * 1000;
/** A session bigger than this is refused (it is megabytes with samples in it). */
export const BOUNCE_MAX_SESSION_BYTES = 48 * 1024 * 1024;
/** The longest song a server render takes on, in seconds of audio. */
export const BOUNCE_MAX_SECONDS = 8 * 60;
/** The biggest file the render may hand back. */
export const BOUNCE_MAX_FILE_BYTES = 200 * 1024 * 1024;
/** Renders an account may start in an hour. A render holds a browser. */
export const BOUNCE_PER_HOUR = 10;

export const BOUNCE_ID_RE = /^[A-Za-z0-9_-]{8,40}$/;
export const bounceInputKey = (id) => `bounces/${id}/input.json`;
export const bounceFileKey = (id) => `bounces/${id}/file`;

/** A file name a download can carry: no path, no quotes, not empty. */
export function bounceFileName(name, ext = "wav") {
  const base = String(name ?? "").replace(/\.(wav|zip)$/i, "").replace(/[\\/:*?"<>|\x00-\x1f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return `${base || "seqbaby"}.${ext === "zip" ? "zip" : "wav"}`;
}

/** What a browser may ask for, cut down to it. Throws with the reason. */
export function bounceRequest(body) {
  const b = body && typeof body === "object" ? body : {};
  if (!b.session || typeof b.session !== "object" || !Array.isArray(b.session.tracks)) throw new Error("no song to render");
  const pattern = Number.isInteger(b.pattern) && b.pattern >= 0 && b.pattern < 32 ? b.pattern : 0;
  return {
    session: b.session,
    mode: b.mode === "song" ? "song" : "pattern",
    pattern,
    stems: !!b.stems,
    tail: !!b.tail,
    name: bounceFileName(b.name, b.stems ? "zip" : "wav").replace(/\.(wav|zip)$/, ""),
  };
}

/** A slot in the hour's allowance: the times kept, and whether this one fits. */
export function takeBounceSlot(times, now = Date.now(), max = BOUNCE_PER_HOUR) {
  const recent = (Array.isArray(times) ? times : []).filter((t) => now - t < 60 * 60 * 1000);
  if (recent.length >= max) return { ok: false, times: recent };
  return { ok: true, times: [...recent, now] };
}

/** Constant-time-ish comparison of two tokens. */
export function sameBounceToken(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length || !a.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
