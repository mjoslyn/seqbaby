import { hashIp, hmac } from "./freeCompose.js";

// Limits on the account forms: password guessing, and the mail a form sends
// (sign-up confirmation, magic links, reset links) to any address typed in.
//
// Better Auth has a limiter of its own, but it runs only in its HTTP router
// (/api/auth/*), so the server actions in app/auth/actions.ts, which call
// auth.api.* directly, never meet it; and its default storage is memory, one
// count per Worker isolate. These are counted in ComposeLimits objects (one
// per address and one per email, a rolling window each), so every isolate
// shares them, and both the actions and the HTTP route take from the same.

export type AuthLimitKind = "signin" | "mail";

/** [limit, window] per kind, per connection and per email address. */
export const AUTH_LIMITS: Record<AuthLimitKind, { ip: [number, number]; email: [number, number] }> = {
  // Wrong passwords: enough for a person who forgot which one, nowhere near a guessing run.
  signin: { ip: [30, 15 * 60_000], email: [10, 15 * 60_000] },
  // Mail to an address: a few an hour to one inbox, more from one connection (a shared office).
  mail: { ip: [10, 60 * 60_000], email: [3, 60 * 60_000] },
};

export const AUTH_LIMITED = "too many tries: wait a few minutes and try again.";

function secretOf(env: CloudflareEnv): string {
  return String(env.BETTER_AUTH_SECRET || env.COMPOSE_FREE_SECRET || "seqbaby-auth");
}

async function takeOne(env: CloudflareEnv, name: string, [limit, windowMs]: [number, number]): Promise<boolean> {
  const stub = env.COMPOSE_LIMITS.get(env.COMPOSE_LIMITS.idFromName(name));
  const took = await stub.takeFree(crypto.randomUUID(), limit, windowMs);
  return !took.error;
}

/**
 * Count one attempt of `kind` from `ip` for `email`. True when it may go ahead.
 * Without the binding or an address (local dev) nothing is counted; a limits
 * object that cannot be reached lets the attempt through rather than locking
 * everyone out of their accounts.
 */
export async function takeAuthAttempt(
  env: CloudflareEnv,
  kind: AuthLimitKind,
  ip: string | null | undefined,
  email: string | null | undefined,
): Promise<boolean> {
  if (!env.COMPOSE_LIMITS) return true;
  const rules = AUTH_LIMITS[kind];
  const secret = secretOf(env);
  try {
    if (ip && !(await takeOne(env, `auth/${kind}/ip/${await hashIp(ip, secret)}`, rules.ip))) return false;
    const mail = String(email || "").trim().toLowerCase();
    if (mail) {
      const key = (await hmac(secret, `seqbaby-auth-email:${mail}`)).slice(0, 24);
      if (!(await takeOne(env, `auth/${kind}/email/${key}`, rules.email))) return false;
    }
    return true;
  } catch (e) {
    console.error("[auth] could not count the attempt", e);
    return true;
  }
}

/** Which limit a POST to Better Auth's own router counts against, by path. */
export function authRouteKind(pathname: string): AuthLimitKind | null {
  const p = pathname.replace(/^\/api\/auth/, "").replace(/\/+$/, "");
  if (p === "/sign-in/email") return "signin";
  if (["/sign-up/email", "/sign-in/magic-link", "/request-password-reset", "/forget-password", "/send-verification-email", "/change-email"].includes(p))
    return "mail";
  return null;
}
