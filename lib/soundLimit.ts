import { hashIp } from "@/lib/freeCompose.js";

/** Requests to /api/sounds (searches and loads together) one connection may
 *  make a day. */
export const SOUNDS_PER_DAY = 200;

/** Requests the whole site may make a day. Freesound's quota is about 2000
 *  requests a day for the deploy's key, so the per-connection count alone let
 *  ten addresses spend all of it; this keeps headroom under the quota. */
export const SOUNDS_SITE_PER_DAY = Number(process.env.SOUNDS_SITE_PER_DAY || 1500);

/**
 * Count one sound request against the caller's connection (an IPv4 address,
 * or an IPv6 /64) and against the site, each in a ComposeLimits object of its
 * own. True when it may go ahead. A refusal by the site gives the
 * connection's count back. A request with no cf-connecting-ip (local dev) is
 * not counted.
 */
export async function takeSoundRequest(env: CloudflareEnv, req: Request): Promise<boolean> {
  const ip = req.headers.get("cf-connecting-ip");
  if (!ip || !env.COMPOSE_LIMITS) return true;
  const secret = String(env.BETTER_AUTH_SECRET || env.COMPOSE_FREE_SECRET || "seqbaby-sounds");
  const limits = env.COMPOSE_LIMITS;
  try {
    const conn = limits.get(limits.idFromName(`sounds/${await hashIp(ip, secret)}`));
    const took = await conn.takeDay(SOUNDS_PER_DAY);
    if (took.error) return false;
    const site = await limits.get(limits.idFromName("sounds-site")).takeDay(SOUNDS_SITE_PER_DAY);
    if (site.error) {
      if (took.day) await conn.dropDay(took.day).catch(() => {});
      return false;
    }
    return true;
  } catch (e) {
    // A limits object that cannot be reached must not take the picker down.
    console.error("[sounds] could not count the request", e);
    return true;
  }
}
