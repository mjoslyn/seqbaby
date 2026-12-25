import { Suspense } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { STUDIO_BODY } from "@/app/studioMarkup";
import Preloader from "@/app/Preloader";
import StudioBody from "@/app/StudioBody";
import ScriptLoader from "@/app/ScriptLoader";
import EnginePreload from "@/app/EnginePreload";
import EngineScripts from "@/app/EngineScripts";
import OpenSongOnLoad from "@/app/OpenSongOnLoad";
import SharedPlaylistOnLoad from "@/app/SharedPlaylistOnLoad";
import DefaultTemplate from "@/app/DefaultTemplate";
import StaleDeploy from "@/app/StaleDeploy";
import SetRecordPanel from "@/app/SetRecordPanel";
import StudioBreadcrumb from "@/app/StudioBreadcrumb";
import { AccountBar } from "@/app/AccountBar";
import { siteOutOfBudget } from "@/lib/composeJobs.js";
import styles from "@/app/ui.module.css";
import { cfEnv } from "@/lib/cf";
import { currentUser } from "@/lib/auth/session";
import { first } from "@/lib/data/db.js";
import { SITE_DESCRIPTION, SITE_URL, shareCard } from "@/app/shareCard";
import { linkedSong, linkedSongCard, jamHostName } from "@/app/songs/linkedSongTitle";
import { songShareTitle, jamShareTitle } from "@/app/shareCopy";
import { DEFAULT_COMPOSE_MODEL, PLANNER_MODEL, allowedModels, canPickModel } from "@/lib/composeModels.js";
import { openRouterModels } from "@/lib/openRouter.js";
import { UNLOCK_COOKIE, readUnlock } from "@/lib/unlock.js";
import { FREE_COOKIE, freeBuckets, freeConfig, readFree } from "@/lib/freeCompose.js";
import { PLAN_WINDOW_MS, effectivePlan, isAdminEmail } from "@/lib/plans.js";
import { planRow } from "@/lib/data/admin.js";
import { cookies } from "next/headers";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function one(v: string | string[] | undefined): string | null {
  const s = Array.isArray(v) ? v[0] : v;
  return typeof s === "string" && s ? s : null;
}

// A share link points at the studio with the song in the query, so the link
// preview was the studio's own card however specific the thing being shared —
// twelve people posting twelve songs all got "seqbaby". A URL that names a
// song now gets a card that says who shared what: `mike has shared "cold
// squelch" with you`. A jam invite (`?jam=`) gets the same shape — `mike has
// shared a jam with you` — with the host's handle read off the link and
// checked against the profiles before it is put on a card (see jamHostName).
//
// The lookup only happens when the URL carries one. Metadata is resolved
// before the document flushes, so a database round trip on every visit would
// hold back the engine's preload hints for everyone (the same reason the
// account bar sits behind <Suspense> below); a plain `/` does no work here and
// inherits the layout's card, while a `?s=` visit is already waiting on a
// fetch of the session itself.
// The card's picture: the song's steps, or a jam's, drawn by app/api/og for
// exactly the params this URL carries. Absolute, as og:image has to be, and
// on the host that served this page, so a deploy preview's card shows that
// deploy's image rather than production's.
async function cardImage(params: Record<string, string | null>): Promise<string> {
  let origin = SITE_URL.replace(/\/$/, "");
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host");
    if (host) origin = `${h.get("x-forwarded-proto") ?? "https"}://${host}`;
  } catch {
    /* no request (a static render): the site's own address will do */
  }
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  return `${origin}/api/og?${q}`;
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: SearchParams;
}): Promise<Metadata> {
  const sp = await searchParams;
  const slug = one(sp.s);
  const openId = one(sp.open);
  const jam = one(sp.jam);

  if (slug || openId) {
    const song = await linkedSong(slug, openId);
    if (song) {
      return {
        // The tab still says what the song is called; the sentence is for
        // the preview, where the reader has not opened anything yet.
        title: `${song.title} · seqbaby`,
        // A published song (`?s=`) is its own page to a search engine; a
        // private `?open=` link is somebody's draft and stays out of the index.
        ...(slug
          ? { alternates: { canonical: `/studio?s=${encodeURIComponent(slug)}` } }
          : { robots: { index: false, follow: true } }),
        ...shareCard(
          songShareTitle(song.owner, song.title),
          `A song made in seqbaby. Open it to hear it or remix it. ${SITE_DESCRIPTION}`,
          await cardImage({ s: slug, open: slug ? null : openId }),
        ),
      };
    }
  }

  if (jam) {
    const host = await jamHostName(one(sp.by));
    return {
      title: "jam · seqbaby",
      robots: { index: false, follow: true },
      ...shareCard(
        jamShareTitle(host),
        `Open the link to join and edit the song together, live. No account needed. ${SITE_DESCRIPTION}`,
        await cardImage({ jam, by: one(sp.by) }),
      ),
    };
  }

  // Anything else (a bare /studio, an unreadable link) is the studio itself.
  return {
    title: "studio · seqbaby",
    description:
      "The seqbaby studio: a step sequencer in a browser tab with analog and FM models, 808 and 909 kits, samples and MIDI. No install, no account needed.",
    alternates: { canonical: "/studio" },
  };
}

// Resolving the account bar costs a session check and then a profile read.
// Awaiting them in the page itself would hold back the entire document, so
// signed-in visitors would wait on the database before a single byte of the
// studio -- or of the engine's preload hints -- reached the browser. Isolating
// it behind <Suspense> lets the shell stream immediately and the bar fill in
// when it resolves.
async function AccountBarSlot({ searchParams }: { searchParams: SearchParams }) {
  const env = await cfEnv();
  const sp = await searchParams;
  const slug = one(sp.s);
  const openId = one(sp.open);
  // Side by side: the byline's lookup does not need the user, only the
  // decision whether to show it does.
  const [user, linked, budgetOut] = await Promise.all([
    currentUser(),
    linkedSongCard(slug, openId),
    // Whether the site's key has run dry, so compose can say so before anyone
    // types a word. Only worth asking when there is a site key at all.
    env.ANTHROPIC_API_KEY ? siteOutOfBudget(env.DB) : false,
  ]);
  // Your own song needs no byline: the songs menu and the save button already
  // say what it is.
  const viewing = linked && linked.ownerId !== user?.id ? linked : null;

  let name: string | null = null;
  let username: string | null = null;
  let avatarGrid: string | null = null;
  // A paid plan (lib/plans.js) adds its models to the menu.
  let paidModels: string[] = [];
  // A plan with a monthly allowance (free: 50), as the compose panel shows it.
  let accountPlan: { turns: number; left: number | null } | null = null;
  if (user) {
    const profile = await first(
      env.DB,
      "select display_name, username, avatar_grid from profiles where id = ?1",
      user.id,
    ).catch(() => null);
    avatarGrid = profile?.avatar_grid ?? null;
    const plan = effectivePlan(await planRow(env, user.id));
    paidModels = plan.models;
    const exempt = canPickModel(user.email, env.COMPOSE_MODEL_PICKERS) || isAdminEmail(user.email, env.ADMIN_EMAILS);
    if (plan.turns && !exempt) {
      let left: number | null = null;
      try {
        const limits = env.COMPOSE_LIMITS.get(env.COMPOSE_LIMITS.idFromName(`users/${user.id}`));
        left = await limits.freeLeft(plan.turns, PLAN_WINDOW_MS);
      } catch {
        left = null;
      }
      accountPlan = { turns: plan.turns, left };
    }
    name = profile?.username || profile?.display_name || user.email || null;
    username = profile?.username ?? null;
  }

  // The unlock code's cookie (lib/unlock.js): compose without an account, and
  // sonnet and opus on the menu.
  const unlocked = !!(await readUnlock((await cookies()).get(UNLOCK_COOKIE)?.value, env.COMPOSE_UNLOCK_CODE));
  const defaultModel = env.ANTHROPIC_MODEL || DEFAULT_COMPOSE_MODEL;
  const picker = canPickModel(user?.email, env.COMPOSE_MODEL_PICKERS) || isAdminEmail(user?.email, env.ADMIN_EMAILS);
  const models = allowedModels({
    picker, unlocked, extra: paidModels, defaultModel,
    openRouter: env.OPENROUTER_API_KEY ? openRouterModels(env.COMPOSE_OPENROUTER_MODELS) : [],
  });
  // With a menu, the pick plans a whole song too, so it starts on opus.
  const menuDefault = models.length > 1 && models.some((m) => m.id === PLANNER_MODEL) ? PLANNER_MODEL : defaultModel;

  // Free compose (lib/freeCompose.js): a few turns on Haiku with no account.
  // How many are left is asked of the visitor's limits object only when they
  // already have the cookie; never throws, it is on the render path.
  let free: { turns: number; left: number | null; check: boolean } | null = null;
  if (!user && !unlocked) {
    const cfg = freeConfig(env as unknown as Record<string, string | undefined>);
    if (cfg.on) {
      const freeId = await readFree((await cookies()).get(FREE_COOKIE)?.value, cfg.secret).catch(() => null);
      let left: number | null = null;
      if (freeId) {
        try {
          const limits = env.COMPOSE_LIMITS.get(env.COMPOSE_LIMITS.idFromName(freeBuckets.visitor(freeId)));
          left = await limits.freeLeft(cfg.turns, cfg.windowMs);
        } catch {
          left = null;
        }
      }
      free = { turns: cfg.turns, left, check: !freeId && !!env.TURNSTILE_SECRET_KEY };
    }
  }

  // Whether the deploy has a key of its own decides what the compose panel
  // offers: read here, in a server component, because the browser must not be
  // told anything about it beyond whether it exists.
  return (
    <AccountBar
      userId={user?.id ?? null}
      name={name}
      username={username}
      avatarGrid={avatarGrid}
      serverKey={!!(env.ANTHROPIC_API_KEY || env.OPENROUTER_API_KEY)}
      budgetOut={budgetOut}
      models={models}
      unlocked={unlocked}
      free={free}
      accountPlan={accountPlan}
      defaultModel={menuDefault}
      viewing={viewing}
    />
  );
}

// Holds the bar's exact height while it streams, so the studio below never
// shifts. Deliberately empty rather than a signed-out bar — a "sign in" link
// that flips to your account a moment later reads as a glitch.
function AccountBarFallback() {
  return (
    <div className={styles.topBar} aria-hidden>
      <span className={styles.accountBtn} style={{ visibility: "hidden" }}>
        sign in
      </span>
    </div>
  );
}

// The studio route. The engine's static DOM skeleton (header, pattern bar, panels,
// #tracks, both <template>s, #ios-audio-unlock) is server-rendered as raw HTML so
// it exists in the document before the engine scripts run. `display: contents` on
// the wrapper removes its box so the sticky header/layout behave exactly as they
// did when this markup lived directly in <body>. EngineScripts then boots the
// engine straight from the document, in the required order.
//
// `?embed` is the studio as a player: the homepage's song cards load it in a
// hidden frame (app/enginePlayer.ts) and drive `window.seqbaby` from
// outside. No account bar (two database reads nobody sees), and no deep
// link or default template, which would race the song the page hands it.
export default async function StudioPage({ searchParams }: { searchParams: SearchParams }) {
  const embed = (await searchParams).embed !== undefined;
  return (
    <>
      {/* First in the document: it covers the un-booted skeleton below, and it
          can only do that if the parser reaches it before everything else. */}
      <Preloader />
      <EnginePreload />
      {!embed && (
        <Suspense fallback={<AccountBarFallback />}>
          <AccountBarSlot searchParams={searchParams} />
        </Suspense>
      )}
      {/* The engine's DOM. A client component so it can keep React from ever
          rewriting it on a re-render (StudioBody says why). */}
      <StudioBody html={STUDIO_BODY} />
      <EngineScripts />
      <ScriptLoader />
      {!embed && <StaleDeploy />}
      {!embed && <OpenSongOnLoad />}
      {!embed && <SharedPlaylistOnLoad />}
      {!embed && <DefaultTemplate />}
      {!embed && <StudioBreadcrumb />}
      {!embed && <SetRecordPanel />}
    </>
  );
}
