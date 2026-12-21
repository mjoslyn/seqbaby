import { hashIp } from "@/lib/freeCompose.js";

/** The biggest session a quick share keeps, as JSON. A session is ~400KB;
 *  this leaves room for a few uploaded samples, which ride along as base64. */
export const SHARE_MAX_BYTES = 16 * 1024 * 1024;

/** Quick shares one connection may make a day. The share button needs no
 *  account, so without this anyone could fill the bucket. */
export const SHARES_PER_DAY = 60;

/**
 * Count one quick share against the caller's connection (an IPv4 address, or
 * an IPv6 /64), in a ComposeLimits object of its own. True when it may go
 * ahead. A request with no cf-connecting-ip (local dev) is not counted.
 */
export async function takeShare(env: CloudflareEnv, req: Request): Promise<boolean> {
  const ip = req.headers.get("cf-connecting-ip");
  if (!ip || !env.COMPOSE_LIMITS) return true;
  const secret = String(env.BETTER_AUTH_SECRET || env.COMPOSE_FREE_SECRET || "seqbaby-shares");
  try {
    const name = `shares/${await hashIp(ip, secret)}`;
    const took = await env.COMPOSE_LIMITS.get(env.COMPOSE_LIMITS.idFromName(name)).takeDay(SHARES_PER_DAY);
    return !took.error;
  } catch (e) {
    console.error("[share] could not count the share", e);
    return true;
  }
}
