import { hashIp } from "@/lib/freeCompose.js";

/** Requests to /api/sounds (searches and loads together) one connection may
 *  make a day. Freesound's quota is about 2000 requests a day for the whole
 *  site, so without this one visitor could spend all of it. */
export const SOUNDS_PER_DAY = 200;

/**
 * Count one sound request against the caller's connection (an IPv4 address,
 * or an IPv6 /64), in a ComposeLimits object of its own. True when it may go
 * ahead. A request with no cf-connecting-ip (local dev) is not counted.
 */
export async function takeSoundRequest(env: CloudflareEnv, req: Request): Promise<boolean> {
  const ip = req.headers.get("cf-connecting-ip");
  if (!ip || !env.COMPOSE_LIMITS) return true;
  const secret = String(env.BETTER_AUTH_SECRET || env.COMPOSE_FREE_SECRET || "seqbaby-sounds");
  try {
    const name = `sounds/${await hashIp(ip, secret)}`;
    const took = await env.COMPOSE_LIMITS.get(env.COMPOSE_LIMITS.idFromName(name)).takeDay(SOUNDS_PER_DAY);
    return !took.error;
  } catch (e) {
    // A limits object that cannot be reached must not take the picker down.
    console.error("[sounds] could not count the request", e);
    return true;
  }
}
