// A compose turn as a Durable Object, and the limits it is counted against.
//
// Writing a whole song is dozens of model rounds over minutes. A Worker
// request is not allowed to take that long, so the route (app/api/compose)
// starts a job here and answers at once, and the browser polls
// /api/compose/status, which asks this object for its progress. The turn runs
// in the object's ALARM, which may run for fifteen minutes with nobody
// waiting on it: the shape the Netlify background function used to have.
//
// One object per job (idFromName(jobId)). Its storage holds the progress the
// browser polls; the session going in and the song coming out are in R2
// (compose/<id>/...), because a session with samples in it is megabytes and a
// Durable Object value stops at 2MB. An hour after the turn ends, a second
// alarm deletes all of it.
//
// A brought key is held in MEMORY only (`apiKey` below), for the life of the
// turn. If the object is evicted between being started and its alarm firing,
// the key is gone and the turn says so rather than running on the site's key.

import { DurableObject } from "cloudflare:workers";
import puppeteer from "@cloudflare/puppeteer";
// @ts-ignore the skill file is imported as text (wrangler.jsonc `rules`)
import guide from "../.claude/skills/compose/SKILL.md";
import { DEFAULT_MODEL, runComposeTurn, setComposeGuide } from "../mcp/composeTurn.mjs";
import {
  clearSiteOutOfBudget,
  markSiteOutOfBudget,
  releaseSlot,
  takeSlot,
  jobTurnArgs,
  storedJobInput,
} from "../lib/composeJobs.js";
import { describeTurnFailure, isOutOfCredit } from "../lib/composeKey.js";
import { isOpenRouterError } from "../lib/openRouter.js";
import { dropDaily, dropWindow, takeDaily, takeWindow, windowLeft } from "../lib/freeCompose.js";
import { drawVariety, mergeMemory, rememberSong, MEMORY_MAX } from "../mcp/variety.mjs";
import { recentSongFacts } from "../lib/data/songs.js";
import { recordTurn } from "../lib/data/composeTurns.js";
import { recordingOn, saveRun } from "../lib/data/composeRuns.js";

setComposeGuide(guide);

export type ComposeJobInput = {
  id: string;
  userId: string | null;
  keyHash: string | null;
  bucket: string;
  viewToken: string;
  message: string;
  history: { role: string; text: string }[];
  session: unknown;
  /** A model the account picked (already checked by the route), else the deploy's. */
  model?: string | null;
  /** What plans a whole song first (lib/composeModels.js's plannerSetting,
   *  decided by the route): a model id, or "off". */
  planner?: string | null;
  /** The song has never been saved: the turn names it. */
  unnamed?: boolean;
  /** Add to the song that is open, never replace it (a saved prompt). */
  add?: boolean;
  /** The panel will play the song back when asked (see `listen`). */
  canHear?: boolean;
  /** Why it will not, when it will not: a short code for the turn's record. */
  hearOff?: string | null;
  /** What kind of turn it is, for its record (lib/data/composeTurns.js). */
  meta?: { kind?: string; genre?: string | null; seed?: number | null };
  /** The site the turn was asked on: where the job's own browser opens the
   *  studio to listen (see `listenServer`). */
  origin?: string | null;
};

export type ComposeProgress = {
  userId: string | null;
  keyHash: string | null;
  viewToken: string;
  bucket: string;
  brought: boolean;
  status: "running" | "done" | "error";
  events: unknown[];
  createdAt: string;
  updatedAt?: string;
  reply?: string;
  model?: string;
  changed?: boolean;
  warnings?: unknown;
  /** The name the turn gave the song, if any. */
  title?: string | null;
  /** The genre it said the song is, as a tag. */
  genre?: string | null;
  ms?: number;
  error?: string;
  /** The alarm has begun the turn: a retried alarm must not run it twice. */
  begun?: boolean;
  /** Set while the turn waits for the panel to play the song back: which
   *  listen it is. The song is at compose/<id>/hear.json meanwhile. */
  hear?: number | null;
  /** For the turn's record: never sent to the browser. */
  messageLen?: number;
  meta?: { kind?: string; genre?: string | null; seed?: number | null };
};

/** A song as compose remembers it (mcp/variety.mjs). */
type BuiltSong = { title: string; genre: string; bpm: number | null; key: string | null; engines: string[]; ref?: string };

/** How long a finished job's progress and song stay readable. */
const KEEP_MS = 60 * 60 * 1000;
const inputKey = (id: string) => `compose/${id}/input.json`;
const resultKey = (id: string) => `compose/${id}/result.json`;
const hearKey = (id: string) => `compose/${id}/hear.json`;
/** How long a turn waits for the panel to listen: the hidden engine has to
 *  load, then play up to six sections. Past it the turn finishes unheard. */
const HEAR_WAIT_MS = 75 * 1000;
/** The job's own browser: how long the studio may take to load in it, and a
 *  listen to run (six sections of up to five seconds, and the song's load). */
const SERVER_LOAD_MS = 45 * 1000;
const SERVER_HEAR_MS = 80 * 1000;
const LOCAL_RE = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/;
const within = <T,>(p: Promise<T>, ms: number, what: string): Promise<T> =>
  Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error(`${what} took over ${ms / 1000}s`)), ms))]);

export class ComposeJob extends DurableObject<CloudflareEnv> {
  /** The visitor's own key, never written to storage. */
  private apiKey: string | null = null;
  /** The listen the running turn is waiting on, in memory like the turn. */
  private hearing: { seq: number; done: (report: unknown) => void } | null = null;
  private hearSeq = 0;
  /** Why the last listen brought nothing back, for the turn's record. */
  private hearFail: string | null = null;
  /** The job's own browser with the studio open in it, kept for the turn's
   *  second listen and closed when the turn ends. */
  private studio: { browser: { close(): Promise<void> }; page: any } | null = null;
  /** Why the job's own browser could not listen, when it could not. */
  private serverFail: string | null = null;

  /** Stake the job out and set the alarm that runs it. */
  async start(input: ComposeJobInput, apiKey?: string): Promise<void> {
    const brought = !!apiKey;
    this.apiKey = apiKey || null;
    await this.env.BLOBS.put(inputKey(input.id), JSON.stringify(storedJobInput(input)));
    const progress: ComposeProgress = {
      userId: input.userId,
      keyHash: input.keyHash,
      viewToken: input.viewToken,
      bucket: input.bucket,
      brought,
      status: "running",
      events: [],
      createdAt: new Date().toISOString(),
      messageLen: input.message.length,
      meta: input.meta,
    };
    await this.ctx.storage.put({ id: input.id, progress });
    await this.ctx.storage.setAlarm(Date.now());
  }

  /** What the browser polls, the song included once there is one. */
  async progress(): Promise<(ComposeProgress & { session?: unknown }) | null> {
    const p = await this.ctx.storage.get<ComposeProgress>("progress");
    if (!p) return null;
    if (p.status !== "done") return p;
    const id = await this.ctx.storage.get<string>("id");
    const obj = id ? await this.env.BLOBS.get(resultKey(id)) : null;
    return { ...p, session: obj ? await obj.json() : undefined };
  }

  /** The song a pending listen is of, for the panel to play. */
  async hearSession(seq: number): Promise<unknown | null> {
    const p = await this.ctx.storage.get<ComposeProgress>("progress");
    const id = await this.ctx.storage.get<string>("id");
    if (!p || !id || p.status !== "running" || p.hear !== seq) return null;
    const obj = await this.env.BLOBS.get(hearKey(id));
    return obj ? await obj.json() : null;
  }

  /** The panel's report on a listen (or null: it could not). */
  async heard(seq: number, report: unknown, why?: string | null): Promise<boolean> {
    if (!this.hearing || this.hearing.seq !== seq) return false;
    if (report == null) this.hearFail = why || "error";
    this.hearing.done(report);
    return true;
  }

  /**
   * Ask the panel to play `session` back, and wait for what it heard. The
   * turn's alarm is awaiting this, and a Durable Object takes other calls
   * while one awaits, so `heard` above is what ends the wait; a closed tab
   * ends it by the clock.
   */
  private async listenPanel(id: string, session: unknown): Promise<unknown | null> {
    const seq = ++this.hearSeq;
    await this.env.BLOBS.put(hearKey(id), JSON.stringify(session));
    const mark = async (hear: number | null) => {
      const cur = await this.ctx.storage.get<ComposeProgress>("progress");
      if (cur) await this.ctx.storage.put("progress", { ...cur, hear, updatedAt: new Date().toISOString() });
    };
    await mark(seq);
    let timer: ReturnType<typeof setTimeout> | undefined;
    this.hearFail = null;
    const report = await new Promise<unknown>((resolve) => {
      this.hearing = { seq, done: resolve };
      timer = setTimeout(() => {
        this.hearFail = "timeout";
        resolve(null);
      }, HEAR_WAIT_MS);
    });
    clearTimeout(timer);
    this.hearing = null;
    await mark(null);
    await this.env.BLOBS.delete(hearKey(id)).catch(() => {});
    return report;
  }

  /**
   * Play `session` in the job's own headless browser (Browser Run) and read
   * the meters: the real studio at /studio?embed, driven through
   * window.seqbaby as the panel's hidden frame is. Null when it cannot (no
   * binding, a local origin the browser cannot reach, the studio not
   * loading), with `serverFail` saying which.
   */
  private async listenServer(origin: string | null | undefined, session: unknown): Promise<unknown | null> {
    const binding = (this.env as { BROWSER?: unknown }).BROWSER;
    if (!binding || !origin) { this.serverFail = "nobrowser"; return null; }
    if (LOCAL_RE.test(origin)) { this.serverFail = "local"; return null; }
    try {
      if (!this.studio) {
        const browser = await within(puppeteer.launch(binding as never), SERVER_LOAD_MS, "the browser");
        const page = await browser.newPage();
        this.studio = { browser, page };
        await page.goto(`${origin}/studio?embed`, { waitUntil: "load", timeout: SERVER_LOAD_MS });
        await page.waitForFunction("!!(window.seqbaby && window.seqbaby.measure && window.seqbaby.state && window.seqbaby.state.tracks)", { timeout: SERVER_LOAD_MS });
        // A click is the gesture the page's AudioContext waits for.
        await page.mouse.click(200, 200);
      }
      const report = await within(
        this.studio.page.evaluate(async (s: unknown) => {
          const api = (window as unknown as { seqbaby: { unlock?: () => void; measure: (s: unknown) => Promise<unknown> } }).seqbaby;
          try { api.unlock?.(); } catch { /* the click already did */ }
          return await api.measure(s);
        }, session as never) as Promise<unknown>,
        SERVER_HEAR_MS, "the listen");
      if (!report) { this.serverFail = "empty"; return null; }
      this.serverFail = null;
      return report;
    } catch (e) {
      console.error("[compose job] the server listen failed", e);
      this.serverFail = "error";
      await this.closeStudio();
      return null;
    }
  }

  private async closeStudio() {
    const s = this.studio;
    this.studio = null;
    if (s) await s.browser.close().catch(() => {});
  }

  /**
   * A listen, however it can be had: the job's own browser first (always
   * there, and there for the second listen whatever tab the visitor is on),
   * else the visitor's panel. The report says which (`by`).
   */
  private async listen(id: string, job: { origin?: string | null; canHear?: boolean }, session: unknown): Promise<unknown | null> {
    const server = await this.listenServer(job.origin, session);
    if (server && typeof server === "object") return { ...(server as object), by: "server" };
    if (!job.canHear) return null;
    const panel = await this.listenPanel(id, session);
    return panel && typeof panel === "object" ? { ...(panel as object), by: "panel" } : panel;
  }

  async alarm(): Promise<void> {
    const id = await this.ctx.storage.get<string>("id");
    const p = await this.ctx.storage.get<ComposeProgress>("progress");
    if (!id || !p) return;
    if (p.status !== "running") return this.cleanUp(id);
    // An alarm that throws is retried; a turn that has begun is not re-run on
    // a retry, because it may already have spent the tokens.
    if (p.begun) return this.finish(id, { status: "error", error: "that turn was interrupted — send it again." });
    await this.ctx.storage.put("progress", { ...p, begun: true });

    const brought = p.brought;
    const apiKey = brought ? this.apiKey : this.env.ANTHROPIC_API_KEY;
    this.apiKey = null;
    // The deploy's OpenRouter key: models with a vendor in their id run there
    // (lib/openRouter.js), and it is enough by itself to run a turn.
    const openRouterKey = brought ? null : this.env.OPENROUTER_API_KEY || null;
    if (!apiKey && !openRouterKey) {
      return this.finish(id, {
        status: "error",
        error: brought
          ? "the server restarted before your turn began — send it again."
          : "no Anthropic key to run that on.",
      });
    }

    // Shared with the turn so a turn that fails partway still records what it spent.
    const usage = { in: 0, out: 0, cacheRead: 0, cacheWrite: 0 };
    let model: string | null = null;
    let runInput: { message?: string; history?: unknown; session?: unknown; model?: string | null; planner?: string | null } | null = null;
    try {
      const obj = await this.env.BLOBS.get(inputKey(id));
      if (!obj) throw new Error("that job's details were no longer on the server.");
      const job = (await obj.json()) as { message: string; history: never[]; session: unknown; model?: string | null; planner?: string | null; unnamed?: boolean; add?: boolean; canHear?: boolean; hearOff?: string | null; origin?: string | null };
      // Something can listen: the job's own browser, or the visitor's panel.
      // The listen is off unless the deploy asks for it (COMPOSE_LISTEN=on):
      // songs came back well mixed from the loudness table alone, and each
      // listen cost most of a minute and often a revision round.
      const listenOn = /^(on|1|true|yes)$/i.test(this.env.COMPOSE_LISTEN || "");
      const serverEars = listenOn && !!(this.env as { BROWSER?: unknown }).BROWSER && !!job.origin && !LOCAL_RE.test(job.origin);
      const panelEars = listenOn && !!job.canHear;
      runInput = job;
      model = job.model || DEFAULT_MODEL;
      const recent = await this.recentSongs();
      const variety = drawVariety({ message: job.message, recent });
      const out = await runComposeTurn({
        apiKey,
        openRouterKey,
        usage,
        ...jobTurnArgs(job, { deployPlanner: this.env.COMPOSE_PLANNER }),
        variety,
        soundsKey: this.env.FREESOUND_API_KEY || null,
        ...(panelEars || serverEars ? { listen: (session: unknown) => this.listen(id, job, session) } : {}),
        // Persisted as it happens: the point of a job that runs for minutes is
        // being able to watch it.
        onEvent: async (e: { type: string }) => {
          if (e.type !== "tool") return;
          const cur = await this.ctx.storage.get<ComposeProgress>("progress");
          if (!cur) return;
          cur.events = [...(cur.events ?? []), e].slice(-200);
          cur.updatedAt = new Date().toISOString();
          await this.ctx.storage.put("progress", cur);
        },
      });
      if (!brought) await clearSiteOutOfBudget(this.env.DB).catch(() => {});
      await this.env.BLOBS.put(resultKey(id), JSON.stringify(out.session));
      if (out.fresh && out.changed) await this.remember(out, variety.reference?.name);
      await this.finish(id, {
        status: "done",
        reply: out.reply,
        model: out.model,
        changed: out.changed,
        warnings: out.warnings,
        title: out.title ?? null,
        genre: out.genre ?? null,
        ms: out.ms,
      });
      // Why the listen went as it did: the turn knows whether it asked, this
      // object why nothing came back, the browser why it would not.
      // With the job's own browser tried first, a listen that came to nothing
      // names both: "server:error+timeout".
      const none = [this.serverFail && serverEars ? `server:${this.serverFail}` : null, panelEars ? this.hearFail || "timeout" : job.hearOff || "off"].filter(Boolean).join("+");
      const why = !listenOn ? "off" : !panelEars && !serverEars ? job.hearOff || "off" : out.stats.hearWhy === "none" ? none : out.stats.hearWhy;
      await this.record(id, { status: "done", model: out.model, changed: out.changed, ms: out.ms, stats: { ...out.stats, hearWhy: why }, usage });
      await this.keepRun(id, job, { status: "done", model: out.model, reply: out.reply, title: out.title ?? null, genre: out.genre ?? null, changed: out.changed, ms: out.ms, warnings: out.warnings, stats: { ...out.stats, hearWhy: why }, usage, ...out.review, after: out.session });
      await this.closeStudio();
    } catch (e) {
      console.error("[compose job]", e);
      await this.closeStudio();
      // The site's key running dry switches compose off for everyone on it,
      // rather than letting each of them find out a minute into a turn.
      // Only the Anthropic key's: an OpenRouter model failing for credit says
      // nothing about the models everybody else is on.
      if (!brought && isOutOfCredit(e) && !isOpenRouterError(e)) await markSiteOutOfBudget(this.env.DB).catch(() => {});
      await this.finish(id, { status: "error", error: describeTurnFailure(e, brought) });
      await this.record(id, { status: "error", model: model ?? undefined, usage });
      await this.keepRun(id, runInput, { status: "error", model, error: String((e as Error)?.message ?? e).slice(0, 2000), usage });
    }
  }

  /** The bucket the turn is counted in, which also remembers its songs. */
  private async limits() {
    const p = await this.ctx.storage.get<ComposeProgress>("progress");
    return p ? { p, limits: this.env.COMPOSE_LIMITS.get(this.env.COMPOSE_LIMITS.idFromName(p.bucket)) } : null;
  }

  /** What this person's last songs were made of (mcp/variety.mjs): what turns
   *  built for them, kept or not, then what they saved. Failing costs only it. */
  private async recentSongs(): Promise<any[]> {
    try {
      const l = await this.limits();
      if (!l) return [];
      const [built, saved] = await Promise.all([
        l.limits.builtSongs().catch(() => []),
        recentSongFacts(this.env, l.p.userId, MEMORY_MAX).catch(() => []),
      ]);
      return mergeMemory(built, saved);
    } catch (e) {
      console.error("[compose job] could not read the last songs", e);
      return [];
    }
  }

  private async remember(out: { session: unknown; title?: string | null; genre?: string | null }, ref?: string) {
    try {
      const l = await this.limits();
      await l?.limits.songBuilt(rememberSong(out.session, { title: out.title, genre: out.genre, ref }));
    } catch (e) {
      console.error("[compose job] could not remember the song", e);
    }
  }

  /** The turn kept whole for review (lib/data/composeRuns.js). Its failing
   *  costs the record only. */
  private async keepRun(id: string, job: { message?: string; history?: unknown; session?: unknown; model?: string | null; planner?: string | null } | null, run: Record<string, unknown>) {
    if (!recordingOn(this.env)) return;
    try {
      const p = await this.ctx.storage.get<ComposeProgress>("progress");
      await saveRun(this.env.BLOBS, id, {
        id,
        at: new Date().toISOString(),
        startedAt: p?.createdAt ?? null,
        userId: p?.userId ?? null,
        bucket: p?.bucket ?? null,
        meta: p?.meta ?? null,
        message: job?.message ?? null,
        history: job?.history ?? null,
        asked: { model: job?.model ?? null, planner: job?.planner ?? null },
        events: p?.events ?? [],
        before: job?.session ?? null,
        ...run,
      });
    } catch (e) {
      console.error("[compose job] could not keep the run", e);
    }
  }

  /** The turn's row in compose_turns. Its failing costs the record only. */
  private async record(id: string, t: { status: string; model?: string; changed?: boolean; ms?: number; stats?: unknown; usage?: unknown }) {
    try {
      const p = await this.ctx.storage.get<ComposeProgress>("progress");
      if (!p) return;
      await recordTurn(this.env.DB, { id, userId: p.userId, viewToken: p.viewToken, meta: p.meta, messageLen: p.messageLen, ...t });
    } catch (e) {
      console.error("[compose job] could not record the turn", e);
    }
  }

  private async finish(id: string, patch: Partial<ComposeProgress>) {
    const p = await this.ctx.storage.get<ComposeProgress>("progress");
    if (!p) return;
    await this.ctx.storage.put("progress", { ...p, ...patch, updatedAt: new Date().toISOString() });
    // The input is a whole session and nothing reads it after the turn.
    await this.env.BLOBS.delete(inputKey(id)).catch(() => {});
    const limits = this.env.COMPOSE_LIMITS.get(this.env.COMPOSE_LIMITS.idFromName(p.bucket));
    await limits.release(id).catch(() => {});
    await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
  }

  private async cleanUp(id: string) {
    await this.env.BLOBS.delete([inputKey(id), resultKey(id), hearKey(id)]).catch(() => {});
    await this.ctx.storage.deleteAll();
  }
}

/**
 * One usage bucket (an account, or a brought key / address): what it has
 * running and what it has started in the last hour. A Durable Object is
 * single-threaded, so ten requests sent together are ten turns of this
 * object, one after another, and only as many as the limit get a slot.
 */
export class ComposeLimits extends DurableObject<CloudflareEnv> {
  async take(id: string): Promise<{ ok?: true; error?: string }> {
    const next = takeSlot(await this.ctx.storage.get("rec"), id);
    if ("error" in next && next.error) return { error: next.error };
    await this.ctx.storage.put("rec", next);
    return { ok: true };
  }

  async release(id: string): Promise<void> {
    await this.ctx.storage.put("rec", releaseSlot(await this.ctx.storage.get("rec"), id));
  }

  // The songs turns built for this bucket, newest first (mcp/variety.mjs).
  async builtSongs(): Promise<BuiltSong[]> {
    return (await this.ctx.storage.get<BuiltSong[]>("built")) ?? [];
  }

  async songBuilt(song: BuiltSong): Promise<void> {
    await this.ctx.storage.put("built", [song, ...(await this.builtSongs())].slice(0, MEMORY_MAX));
  }

  // Free compose (lib/freeCompose.js). A visitor's turns in a rolling window,
  // kept beside the in-flight record above in the visitor's own object.
  async takeFree(id: string, limit: number, windowMs: number): Promise<{ left?: number; error?: string }> {
    const next = takeWindow(await this.ctx.storage.get("free"), id, limit, windowMs);
    if ("error" in next) return { error: next.error, left: 0 };
    await this.ctx.storage.put("free", next.rec);
    return { left: next.left };
  }

  async dropFree(id: string): Promise<void> {
    await this.ctx.storage.put("free", dropWindow(await this.ctx.storage.get("free"), id));
  }

  async freeLeft(limit: number, windowMs: number): Promise<number> {
    return windowLeft(await this.ctx.storage.get("free"), limit, windowMs);
  }

  // A count per UTC day: an address's free turns, or the whole site's.
  async takeDay(limit: number): Promise<{ day?: string; error?: string }> {
    const next = takeDaily(await this.ctx.storage.get("day"), limit);
    if ("error" in next) return { error: next.error };
    await this.ctx.storage.put("day", next.rec);
    return { day: next.day };
  }

  /** Give back a turn charged to `day`. */
  async dropDay(day: string): Promise<void> {
    await this.ctx.storage.put("day", dropDaily(await this.ctx.storage.get("day"), day));
  }
}
