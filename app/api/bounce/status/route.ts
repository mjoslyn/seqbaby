import { NextResponse } from "next/server";
import { cfEnv } from "@/lib/cf";
import { BOUNCE_ID_RE, bounceInputKey, sameBounceToken } from "@/lib/bounceJobs.js";
import type { BounceProgress } from "@/workers/bounceJob";

export const dynamic = "force-dynamic";

// GET /api/bounce/status?id=<job>&t=<token>
//
// What the studio polls while a server render runs: its state, and the link
// once there is a file. With `&input=1`, the song itself, which the job's own
// browser asks for once (it is megabytes, and this route is polled).
export async function GET(req: Request) {
  const url = new URL(req.url);
  const id = url.searchParams.get("id") ?? "";
  const token = url.searchParams.get("t") ?? "";
  if (!BOUNCE_ID_RE.test(id)) return NextResponse.json({ error: "no job" }, { status: 400 });
  const env = await cfEnv();
  let p: BounceProgress | null = null;
  try {
    p = (await env.BOUNCE_JOB.get(env.BOUNCE_JOB.idFromName(id)).progress()) as unknown as BounceProgress | null;
  } catch { /* no Durable Objects here */ }
  // the same answer for a job that is not yours as for one that is not there
  if (!p || !sameBounceToken(token, p.token)) return NextResponse.json({ error: "no such job" }, { status: 404 });
  if (url.searchParams.has("input")) {
    const obj = p.status === "running" ? await env.BLOBS.get(bounceInputKey(id)) : null;
    if (!obj) return NextResponse.json({ error: "nothing to render" }, { status: 404 });
    return new Response(obj.body, { headers: { "content-type": "application/json", "cache-control": "no-store" } });
  }
  return NextResponse.json({
    status: p.status,
    ...(p.status === "done" && p.file ? { url: `/api/bounce/file/${id}?t=${p.token}`, name: p.file.name, size: p.file.size, seconds: p.seconds ?? null, mailed: !!p.email } : {}),
    ...(p.status === "error" ? { error: p.error } : {}),
  });
}
