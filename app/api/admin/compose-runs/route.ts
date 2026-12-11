// GET /api/admin/compose-runs?days=7&limit=100 -> the compose runs kept for
// review (lib/data/composeRuns.js), newest first. Admins only; anyone else
// gets a 404, as /admin does.

import { currentUser } from "@/lib/auth/session";
import { cfEnv } from "@/lib/cf";
import { isAdminEmail } from "@/lib/plans.js";
import { listRuns, RETENTION_DAYS } from "@/lib/data/composeRuns.js";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await currentUser();
  const env = await cfEnv();
  if (!user || !isAdminEmail(user.email, env.ADMIN_EMAILS)) return new Response("not found", { status: 404 });
  const q = new URL(req.url).searchParams;
  const days = Math.min(RETENTION_DAYS, Math.max(0, Number(q.get("days")) || RETENTION_DAYS));
  const limit = Math.min(1000, Math.max(1, Number(q.get("limit")) || 200));
  const runs = await listRuns(env.BLOBS, { days, limit });
  return Response.json({ runs }, { headers: { "cache-control": "no-store" } });
}
