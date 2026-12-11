// GET /api/admin/compose-runs/<turn id> -> one compose run, whole: the
// request, the plan, the checks, every tool call, the song before and after.
// Add ?song=0 to leave the two songs out. Admins only.

import { currentUser } from "@/lib/auth/session";
import { cfEnv } from "@/lib/cf";
import { isAdminEmail } from "@/lib/plans.js";
import { getRun } from "@/lib/data/composeRuns.js";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  const env = await cfEnv();
  if (!user || !isAdminEmail(user.email, env.ADMIN_EMAILS)) return new Response("not found", { status: 404 });
  const { id } = await params;
  const run = (await getRun(env.BLOBS, id)) as Record<string, unknown> | null;
  if (!run) return new Response("not found", { status: 404 });
  if (new URL(req.url).searchParams.get("song") === "0") { delete run.before; delete run.after; }
  return Response.json(run, { headers: { "cache-control": "no-store" } });
}
