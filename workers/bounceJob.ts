// A bounce rendered on the server: the song as a WAV behind a link.
//
// The studio renders a bounce itself, offline, in a hidden frame
// (public/js/offline.js). This is the same render run in the Worker's own
// browser (Browser Run, the BROWSER binding the compose listen uses), for
// when the file is wanted as a LINK: to send to someone, or from a phone
// that should not hold a minute of PCM in memory.
//
//   POST /api/bounce ─▶ BounceJob.start ─▶ alarm: a browser opens
//   <origin>/studio?embed, loads the song, calls window.seqbaby.bounce and
//   PUTs the file to /api/bounce/upload/<id> (worker.ts, streamed into R2)
//   ─▶ the studio's poll of /api/bounce/status sees the link
//   ─▶ a day later a second alarm deletes the file and the job.
//
// One object per job. An object named `u:<account>` is that account's
// allowance instead (`take`).

import { DurableObject } from "cloudflare:workers";
import puppeteer from "@cloudflare/puppeteer";
import { BOUNCE_KEEP_MS, BOUNCE_MAX_SECONDS, bounceFileKey, bounceInputKey, sameBounceToken, takeBounceSlot } from "../lib/bounceJobs.js";
import { linkMail, sendMail } from "../lib/auth/mail";

export type BounceProgress = {
  id: string;
  userId: string;
  /** Proves a poll or a download is the starter's. In the link. */
  token: string;
  /** Proves an upload is the job's own browser. Never leaves the server. */
  uploadToken: string;
  origin: string;
  mode: "pattern" | "song";
  pattern: number;
  stems: boolean;
  tail: boolean;
  name: string;
  email: string | null;
  status: "running" | "done" | "error";
  error?: string;
  /** Set by the upload: the file's size, type and name. */
  file?: { size: number; type: string; name: string };
  seconds?: number;
  createdAt: number;
  begun?: boolean;
};

const LOAD_MS = 60 * 1000;
const RENDER_MS = 10 * 60 * 1000;
const LOCAL_RE = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/;
const within = <T,>(p: Promise<T>, ms: number, what: string): Promise<T> =>
  Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error(`${what} took over ${ms / 1000}s`)), ms))]);

export class BounceJob extends DurableObject<CloudflareEnv> {
  /** An account's allowance: is there room for one more render this hour? */
  async take(): Promise<boolean> {
    const r = takeBounceSlot((await this.ctx.storage.get<number[]>("times")) ?? []);
    await this.ctx.storage.put("times", r.times);
    return r.ok;
  }

  async start(job: Omit<BounceProgress, "status" | "createdAt">): Promise<void> {
    await this.ctx.storage.put("job", { ...job, status: "running", createdAt: Date.now() } satisfies BounceProgress);
    await this.ctx.storage.setAlarm(Date.now());
  }

  async progress(): Promise<BounceProgress | null> {
    return (await this.ctx.storage.get<BounceProgress>("job")) ?? null;
  }

  /** The job's browser has put the file in R2 (worker.ts checked the token). */
  async uploaded(token: string, file: { size: number; type: string }): Promise<boolean> {
    const job = await this.progress();
    if (!job || job.status !== "running" || !sameBounceToken(token, job.uploadToken)) return false;
    const zip = /zip/.test(file.type);
    job.file = { size: file.size, type: zip ? "application/zip" : "audio/wav", name: `${job.name}.${zip ? "zip" : "wav"}` };
    await this.ctx.storage.put("job", job);
    return true;
  }

  /** May this upload go ahead? Asked before the body is read. */
  async mayUpload(token: string): Promise<boolean> {
    const job = await this.progress();
    return !!job && job.status === "running" && !job.file && sameBounceToken(token, job.uploadToken);
  }

  async alarm(): Promise<void> {
    const job = await this.progress();
    if (!job) return;
    if (job.status !== "running") return this.clear(job);
    if (job.begun) {
      // an alarm retried after the render began: do not hold a second browser
      await this.finish(job, { error: "the render was interrupted" });
      return;
    }
    job.begun = true;
    await this.ctx.storage.put("job", job);
    try {
      const seconds = await this.render(job);
      const now = (await this.progress()) ?? job;
      if (!now.file) throw new Error("the render made no file");
      await this.finish(now, { seconds });
    } catch (e) {
      console.error("[bounce job] failed", e);
      await this.finish((await this.progress()) ?? job, { error: String((e as Error)?.message || e) });
    }
  }

  private async finish(job: BounceProgress, r: { seconds?: number; error?: string }) {
    job.status = r.error ? "error" : "done";
    if (r.error) job.error = r.error;
    if (r.seconds) job.seconds = r.seconds;
    await this.ctx.storage.put("job", job);
    await this.env.BLOBS.delete(bounceInputKey(job.id)).catch(() => {});
    await this.ctx.storage.setAlarm(Date.now() + (r.error ? 10 * 60 * 1000 : BOUNCE_KEEP_MS));
    if (!r.error && job.email) {
      const url = `${job.origin}/api/bounce/file/${job.id}?t=${job.token}`;
      await sendMail(this.env, linkMail(job.email, `your seqbaby render: ${job.file?.name ?? job.name}`, `"${job.name}" is rendered. The link works for a day.`, "download it", url)).catch(() => {});
    }
  }

  private async clear(job: BounceProgress) {
    await this.env.BLOBS.delete([bounceFileKey(job.id), bounceInputKey(job.id)]).catch(() => {});
    await this.ctx.storage.deleteAll();
  }

  /** The render itself, in a browser of the job's own. Returns the seconds of audio. */
  private async render(job: BounceProgress): Promise<number> {
    const binding = (this.env as { BROWSER?: unknown }).BROWSER;
    if (!binding) throw new Error("this deploy has no browser to render in");
    if (LOCAL_RE.test(job.origin)) throw new Error("a local site cannot be reached by the render's browser");
    const browser = await within(puppeteer.launch(binding as never), LOAD_MS, "the browser");
    try {
      const page = await browser.newPage();
      await page.goto(`${job.origin}/studio?embed`, { waitUntil: "load", timeout: LOAD_MS });
      await page.waitForFunction("!!(window.seqbaby && window.seqbaby.bounce && window.seqbaby.state && window.seqbaby.state.tracks)", { timeout: LOAD_MS });
      const out = await within(
        page.evaluate(async (a: { id: string; token: string; upload: string; mode: string; pattern: number; stems: boolean; tail: boolean; name: string; max: number }) => {
          const api = (window as unknown as { seqbaby: { applySet: (s: unknown) => void; zip: (f: unknown[]) => Blob; bounce: (m: string, o: unknown) => Promise<{ files: { name: string; data: Uint8Array }[]; seconds: number }>; planBounce: (m: string, p: number) => { seconds: number } } }).seqbaby;
          const res = await fetch(`/api/bounce/status?id=${a.id}&t=${a.token}&input=1`);
          if (!res.ok) return { error: `the song could not be read (${res.status})` };
          api.applySet(((await res.json()) as { session: unknown }).session);
          if (api.planBounce(a.mode, a.pattern).seconds > a.max) return { error: `the song is longer than ${Math.round(a.max / 60)} minutes` };
          const r = await api.bounce(a.mode, { pattern: a.pattern, stems: a.stems, tail: a.tail, stem: a.name });
          const body = r.files.length === 1 ? new Blob([r.files[0].data as BlobPart], { type: "audio/wav" }) : api.zip(r.files);
          const put = await fetch(`/api/bounce/upload/${a.id}?t=${a.upload}`, { method: "PUT", body, headers: { "content-type": body.type } });
          if (!put.ok) return { error: `the file could not be stored (${put.status})` };
          return { seconds: r.seconds };
        }, { id: job.id, token: job.token, upload: job.uploadToken, mode: job.mode, pattern: job.pattern, stems: job.stems, tail: job.tail, name: job.name, max: BOUNCE_MAX_SECONDS }) as Promise<{ error?: string; seconds?: number }>,
        RENDER_MS, "the render");
      if (out?.error) throw new Error(out.error);
      return Number(out?.seconds) || 0;
    } finally {
      await browser.close().catch(() => {});
    }
  }
}
