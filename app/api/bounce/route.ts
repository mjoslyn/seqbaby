import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth/session";
import { cfEnv } from "@/lib/cf";
import { newJobId, newSecret } from "@/lib/composeJobs.js";
import { BOUNCE_MAX_SESSION_BYTES, bounceInputKey, bounceRequest } from "@/lib/bounceJobs.js";

export const dynamic = "force-dynamic";

// POST /api/bounce  { session, mode, pattern, stems, tail, name }
//
// Starts a render of a song on the server (workers/bounceJob.ts) and answers
// at once with the job to poll. Signed in only: a render holds a browser for
// as long as it takes, and the finished file sits in R2 for a day.
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "sign in to render on the server" }, { status: 401 });
  const len = Number(req.headers.get("content-length") || 0);
  if (len > BOUNCE_MAX_SESSION_BYTES) return NextResponse.json({ error: "that song is too big to send" }, { status: 413 });
  let ask;
  try {
    const text = await req.text();
    if (text.length > BOUNCE_MAX_SESSION_BYTES) return NextResponse.json({ error: "that song is too big to send" }, { status: 413 });
    ask = bounceRequest(JSON.parse(text));
  } catch (e) {
    return NextResponse.json({ error: String((e as Error)?.message || "bad request") }, { status: 400 });
  }
  const env = (await cfEnv()) as CloudflareEnv & { BOUNCE_JOB?: CloudflareEnv["BOUNCE_JOB"] };
  if (!env.BOUNCE_JOB || !env.BROWSER) return NextResponse.json({ error: "this deploy cannot render on the server" }, { status: 503 });
  try {
    if (!(await env.BOUNCE_JOB.get(env.BOUNCE_JOB.idFromName(`u:${user.id}`)).take())) {
      return NextResponse.json({ error: "that is a lot of renders for one hour: try again later, or download the file instead" }, { status: 429 });
    }
    const id = newJobId();
    const token = newSecret();
    await env.BLOBS.put(bounceInputKey(id), JSON.stringify({ session: ask.session }), { httpMetadata: { contentType: "application/json" } });
    await env.BOUNCE_JOB.get(env.BOUNCE_JOB.idFromName(id)).start({
      id, userId: user.id, token, uploadToken: newSecret(), origin: new URL(req.url).origin,
      mode: ask.mode as "pattern" | "song", pattern: ask.pattern, stems: ask.stems, tail: ask.tail, name: ask.name,
      email: user.emailVerified ? user.email : null,
    });
    return NextResponse.json({ id, token });
  } catch (e) {
    console.error("[bounce] could not start", e);
    // `next dev` has no Durable Objects (worker.ts is not loaded there)
    return NextResponse.json({ error: "this deploy cannot render on the server" }, { status: 503 });
  }
}
