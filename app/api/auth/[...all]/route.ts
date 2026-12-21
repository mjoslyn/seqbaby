import { getAuth } from "@/lib/auth";
import { cfEnv } from "@/lib/cf";
import { AUTH_LIMITED, authRouteKind, takeAuthAttempt } from "@/lib/authLimit";

// Better Auth's own endpoints: the links in its emails land here
// (/api/auth/verify-email, /api/auth/magic-link/verify,
// /api/auth/reset-password/<token>), as does the sign-out the client asks for.
// The forms themselves are server actions (app/auth/actions.ts).
//
// The sign-in and mail-sending endpoints are reachable here too, by anyone
// who posts to them, so they count against the same limits as the forms
// (lib/authLimit.ts): Better Auth's own limiter keeps its counts in one
// isolate's memory.
export const dynamic = "force-dynamic";

async function handle(req: Request) {
  return (await getAuth()).handler(req);
}

async function post(req: Request) {
  const kind = authRouteKind(new URL(req.url).pathname);
  if (kind) {
    let email: string | null = null;
    try {
      const body = (await req.clone().json()) as { email?: unknown; newEmail?: unknown };
      const e = body?.email ?? body?.newEmail;
      email = typeof e === "string" ? e : null;
    } catch {
      /* not JSON: Better Auth refuses it itself */
    }
    const ok = await takeAuthAttempt(await cfEnv(), kind, req.headers.get("cf-connecting-ip"), email);
    if (!ok) return Response.json({ code: "TOO_MANY_REQUESTS", message: AUTH_LIMITED }, { status: 429 });
  }
  return handle(req);
}

export { handle as GET, post as POST };
