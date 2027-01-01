"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  listSongs,
  saveSong,
  loadSong,
  deleteSong,
  publishSong,
  unpublishSong,
  remixSong,
  setSongTemplate,
  setDefaultTemplate,
  setSongTags,
  type SongListItem,
} from "@/app/songs/actions";
import {
  getOpenSong,
  setOpenSong,
  subscribeOpenSong,
  syncSongUrl,
} from "@/app/songs/openSong";
import { nameSession, suggestSongName } from "@/app/songs/suggestName";
import VersionTree from "@/app/VersionTree";
import TagInput from "@/app/TagInput";
import { adoptRemix } from "@/app/songs/adoptRemix";
import { trySave } from "@/app/songs/trySave";
import { confirmOpen, markSaved } from "@/app/songs/confirmDiscard";
import {
  IconDefault,
  IconTemplate,
  IconHistory,
  IconRemix,
  IconLink,
  IconTrash,
  IconEye,
} from "@/app/menuIcons";
import SongPreview from "@/app/SongPreview";
import styles from "@/app/ui.module.css";

// Client island that bridges the React shell to the vanilla engine via
// window.seqbaby (serializeSet / applySet), backing Save/Load with the account's
// cloud songs.
//
// Saving an existing song appends to its version tree rather than overwriting
// it: the save hangs off whichever version is currently open, so saving from an
// older version branches instead of burying it. Which version that is lives in
// the shared open-song store, because the top-bar save has to agree.
//
// A TEMPLATE is the one song saving does not append to. Opening one leaves the
// studio holding it as a starting point, and the first save makes a song of its
// own -- which is what the `tmpl` toggle on each row buys. `dflt` names the one
// a new session starts from.
export default function SongsMenu() {
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [songs, setSongs] = useState<SongListItem[]>([]);
  // Whether the list has come back at least once, so an empty panel reads as
  // "loading" rather than "no saved songs yet" while it is in flight.
  const [loaded, setLoaded] = useState(false);
  const [treeFor, setTreeFor] = useState<string | null>(null);
  // The song whose tags are being edited, under its row.
  const [tagsFor, setTagsFor] = useState<string | null>(null);
  const [status, setStatus] = useState<{ text: string; err?: boolean }>({
    text: "",
  });
  // What the button says for a moment after an action that closes the panel
  // (save, open, remix): a status written inside a closed panel is never seen.
  const [flash, setFlash] = useState("");
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // A public link the clipboard refused, shown in the panel to copy by hand.
  const [linkUrl, setLinkUrl] = useState("");
  const openSong = useSyncExternalStore(
    subscribeOpenSong,
    getOpenSong,
    getOpenSong,
  );
  const currentId = openSong.id;
  const baseVersionId = openSong.versionId;
  const [title, setTitle] = useState(openSong.title);
  const wrapRef = useRef<HTMLDivElement>(null);
  // The name this panel offered, so save can tell an offer left alone from a
  // name the user typed -- only the first is the app's to disambiguate.
  const suggestedRef = useRef("");
  const offeredRef = useRef(false);

  // Follow the shared store when something else opens a song, but leave what
  // the user is typing alone otherwise. A template is the exception: its name
  // belongs to the template, not to the song about to be made from it, so the
  // field goes blank and the offer below fills it.
  useEffect(() => {
    setTitle(openSong.isTemplate ? "" : openSong.title);
  }, [openSong.title, openSong.isTemplate]);

  // A session that has never been saved gets a name offered in the field when
  // the panel opens -- visible and editable before you press save rather than
  // sprung on you after. Once per opening, tracked by a ref rather than by
  // depending on `title`: re-offering the moment the field goes empty would
  // make it unclearable.
  useEffect(() => {
    if (!open) {
      offeredRef.current = false;
      return;
    }
    // A template counts as nothing open here: the save is a new song, and it
    // needs a name of its own.
    if (offeredRef.current || title || (openSong.title && !openSong.isTemplate))
      return;
    offeredRef.current = true;
    const name = suggestSongName();
    suggestedRef.current = name;
    if (name) setTitle(name);
  }, [open, title, openSong.title, openSong.isTemplate]);

  // Wait for the engine to install window.seqbaby.
  useEffect(() => {
    if (window.seqbaby) {
      setReady(true);
      return;
    }
    const onReady = () => setReady(true);
    window.addEventListener("seqbaby:ready", onReady);
    return () => window.removeEventListener("seqbaby:ready", onReady);
  }, []);

  // The list for a caller outside React (the FM-1's menu, below), which reads
  // it the moment a refresh resolves: before the render that sets `songs`.
  const songsRef = useRef(songs);
  const refresh = useCallback(async (): Promise<{ error?: string }> => {
    const res = await listSongs();
    if (res.error) setStatus({ text: res.error, err: true });
    else {
      songsRef.current = res.songs;
      setSongs(res.songs);
    }
    setLoaded(true);
    return { error: res.error };
  }, []);

  useEffect(() => () => {
    if (flashTimer.current) clearTimeout(flashTimer.current);
  }, []);

  // Close the panel and say how it went on the button instead.
  const closeWith = useCallback((text: string, ms = 2500) => {
    setOpen(false);
    setStatus({ text: "" });
    setLinkUrl("");
    if (flashTimer.current) clearTimeout(flashTimer.current);
    setFlash(text);
    flashTimer.current = setTimeout(() => setFlash(""), ms);
  }, []);

  // Fetch the list as soon as the engine is up rather than on the first open,
  // so the panel opens on the songs instead of an empty list that fills in a
  // round trip later. Opening still refreshes it, behind what is shown.
  useEffect(() => {
    if (ready) refresh();
  }, [ready, refresh]);

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    // What the last opening said is not news on this one.
    setStatus({ text: "" });
    setLinkUrl("");
    refresh();
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, refresh]);

  const doSave = useCallback(
    async (asNew: boolean) => {
      if (!window.seqbaby) return;
      const data = window.seqbaby.serializeSet();
      // An unnamed song names itself from what is in it rather than joining a
      // list of rows all called "untitled". A song already open keeps its name
      // even if the field was cleared: clearing it is not a rename.
      const typed = title.trim();
      // A template's name is never carried either: like `new`, this save is a
      // song of its own, and it should not be called what the template is.
      const carried = asNew || openSong.isTemplate ? "" : openSong.title.trim();
      // Generated covers both ways of not naming it: the offered name accepted
      // as it stood, and an empty field. A name typed over the offer is the
      // user's own.
      const generated = !carried && (!typed || typed === suggestedRef.current);
      const t = typed || carried || nameSession(data);
      setStatus({ text: "saving…" });
      const fromTemplate = openSong.isTemplate;
      const res = await trySave(data, () => saveSong({
        id: asNew || fromTemplate ? undefined : (currentId ?? undefined),
        title: t,
        data,
        // undefined means "off the tip"; a version id means "branch from here".
        parentVersionId:
          asNew || fromTemplate ? undefined : (baseVersionId ?? undefined),
        titleGenerated: generated,
        // Detaches the save AND records where the song came from. Not sent for
        // `new`, which is a copy of a song, not a use of a template.
        fromTemplateId: fromTemplate && !asNew ? currentId : undefined,
      }));
      if (res.error) return setStatus({ text: res.error, err: true });
      markSaved(data);
      // A generated name is disambiguated server-side against the account's
      // songs, so what came back is what the song is actually called.
      const saved = res.title ?? t;
      setTitle(saved);
      // The studio now holds the song that was just written, not the template
      // it came from: only the FIRST save off a template detaches.
      setOpenSong({
        id: res.id ?? null,
        title: saved,
        versionId: res.versionId ?? null,
        isTemplate: false,
      });
      // A name the app picked is said in full, and held longer: it is the one
      // thing about this save the user has not seen yet.
      closeWith(
        res.unchanged
          ? `no changes · v${res.versionSeq}`
          : generated
            ? `saved \u201c${saved}\u201d v${res.versionSeq}`
            : `saved v${res.versionSeq}`,
        generated ? 5000 : 2500,
      );
      refresh();
    },
    [
      title,
      currentId,
      baseVersionId,
      openSong.title,
      openSong.isTemplate,
      refresh,
      closeWith,
    ],
  );

  // Put a saved song in the studio. Whoever calls it has already asked about
  // what it replaces.
  const openSaved = useCallback(async (song: SongListItem): Promise<{ error?: string; isTemplate?: boolean }> => {
    let res: Awaited<ReturnType<typeof loadSong>>;
    try {
      res = await loadSong(song.id);
    } catch {
      // The call never ran. Most often this page is older than the deploy:
      // a build names its server actions afresh, so a page loaded before one
      // (an installed app stays loaded for days) asks for an action the
      // server no longer has, and gets a 409. The song's own URL is a fresh
      // page on the new build, which opens it (OpenSongOnLoad). Leaving was
      // already agreed to above.
      location.assign(`/studio?open=${encodeURIComponent(song.id)}`);
      return new Promise(() => {}); // the page is going
    }
    if (res.error) return { error: res.error };
    try {
      window.seqbaby?.applySet(res.data);
      setOpenSong({
        id: song.id,
        title: song.title,
        versionId: res.versionId ?? null,
        isTemplate: !!res.isTemplate,
      });
      syncSongUrl(song.id);
      return { isTemplate: !!res.isTemplate };
    } catch (e) {
      return { error: `could not open it: ${(e as Error).message}` };
    }
  }, []);

  const doLoad = useCallback(async (song: SongListItem) => {
    if (!(await confirmOpen(`"${song.title}"`))) return;
    // The menu closes on the tap, not when the song has arrived: on a phone
    // it is a sheet over the studio, and a song's round trip plus its load is
    // seconds of a list that looks like it ignored the tap. A failure puts
    // the panel back with its reason.
    closeWith("opening\u2026", 20000);
    const res = await openSaved(song);
    if (res.error) {
      setFlash("");
      setOpen(true);
      setStatus({ text: res.error, err: true });
      return;
    }
    closeWith(res.isTemplate ? "from template: saving makes a new song" : "opened", 3000);
  }, [closeWith, openSaved]);

  // The FM-1's LOAD SONG menu (public/js/fm1.js) is this list and this way of
  // opening one. It asks about unsaved work on its own screen.
  useEffect(() => {
    if (!ready) return;
    window.seqbaby?.fm1?.songs?.({
      list: () => songsRef.current.map((s) => ({ id: s.id, title: s.title, open: s.id === getOpenSong().id })),
      refresh,
      open: async (id) => {
        const song = songsRef.current.find((s) => s.id === id);
        return song ? openSaved(song) : { error: "no such song" };
      },
    });
    return () => window.seqbaby?.fm1?.songs?.(null);
  }, [ready, refresh, openSaved]);

  const doDelete = useCallback(
    async (song: SongListItem) => {
      // Deleting a song takes every version of it with it, and nothing brings
      // it back: undo does not reach the server.
      if (!window.confirm(`Delete \u201c${song.title}\u201d and its whole version history? This can't be undone.`)) return;
      const res = await deleteSong(song.id);
      if (res.error) return setStatus({ text: res.error, err: true });
      if (currentId === song.id) {
        setOpenSong({ id: null, versionId: null, isTemplate: false });
        syncSongUrl(null);
      }
      if (treeFor === song.id) setTreeFor(null);
      setStatus({ text: `deleted \u201c${song.title}\u201d` });
      refresh();
    },
    [currentId, treeFor, refresh],
  );

  // A tag added or removed is written at once: the row shows it first, and
  // the list is read again only if the write did not take.
  const doSetTags = useCallback(
    async (song: SongListItem, tags: string[]) => {
      setSongs((list) => list.map((s) => (s.id === song.id ? { ...s, tags } : s)));
      const res = await setSongTags(song.id, tags);
      if (res.error) {
        setStatus({ text: res.error, err: true });
        void refresh();
      } else if (res.tags) {
        const saved = res.tags;
        setSongs((list) => list.map((s) => (s.id === song.id ? { ...s, tags: saved } : s)));
      }
    },
    [refresh],
  );

  const doRemix = useCallback(
    async (song: SongListItem) => {
      // A remix of another song is loaded over this one (adoptRemix), so ask
      // before the remix is made rather than leave one made and not opened.
      if (currentId !== song.id && !(await confirmOpen(`a remix of "${song.title}"`))) return;
      setStatus({ text: "remixing…" });
      const res = await remixSong(song.id);
      if (res.error || !res.id)
        return setStatus({ text: res.error ?? "remix failed", err: true });
      try {
        await adoptRemix(
          { id: res.id, title: res.title ?? song.title, versionId: res.versionId },
          currentId === song.id,
        );
      } catch (e) {
        return setStatus({ text: `remixed, but could not open it: ${(e as Error).message}`, err: true });
      }
      closeWith("remixed: it is open", 3000);
      refresh();
    },
    [currentId, refresh, closeWith],
  );

  const doToggleTemplate = useCallback(
    async (song: SongListItem) => {
      const res = await setSongTemplate(song.id, !song.is_template);
      if (res.error) return setStatus({ text: res.error, err: true });
      // What the studio is holding changes with the flag: marking the open song
      // a template must make the next save detach, and unmarking it must stop.
      if (currentId === song.id)
        setOpenSong({ isTemplate: !song.is_template });
      setStatus({
        text: song.is_template
          ? `\u201c${song.title}\u201d is a song again`
          : `\u201c${song.title}\u201d is a template`,
      });
      refresh();
    },
    [currentId, refresh],
  );

  const doToggleDefault = useCallback(
    async (song: SongListItem) => {
      const res = await setDefaultTemplate(
        song.is_default_template ? null : song.id,
      );
      if (res.error) return setStatus({ text: res.error, err: true });
      setStatus({
        text: song.is_default_template
          ? "new songs start blank again"
          : `new songs start from \u201c${song.title}\u201d`,
      });
      refresh();
    },
    [refresh],
  );

  const doPublish = useCallback(
    async (song: SongListItem) => {
      const res = await publishSong(song.id);
      if (res.error || !res.slug)
        return setStatus({ text: res.error ?? "publish failed", err: true });
      const url = `${location.origin}/studio?s=${res.slug}`;
      try {
        await navigator.clipboard.writeText(url);
        setLinkUrl("");
        setStatus({ text: `public link to \u201c${song.title}\u201d copied` });
      } catch {
        setStatus({ text: "the clipboard said no; copy the link from here" });
        setLinkUrl(url);
      }
      refresh();
    },
    [refresh],
  );

  // The eye: public means the song is on your profile page, in the homepage
  // feed and reachable by its share link; private takes it off all three.
  // Unlike the link button, it copies nothing -- it only says and sets which.
  const doToggleVisibility = useCallback(
    async (song: SongListItem) => {
      const res = song.is_public ? await unpublishSong(song.id) : await publishSong(song.id);
      if (res.error) return setStatus({ text: res.error, err: true });
      setStatus({
        text: song.is_public
          ? `\u201c${song.title}\u201d is private`
          : `\u201c${song.title}\u201d is public: on your page and the homepage`,
      });
      refresh();
    },
    [refresh],
  );

  if (!ready) return null;

  const currentSong = songs.find((s) => s.id === currentId);
  // Sitting on something other than the tip: the next save is a branch, and
  // saying so beforehand is the difference between that being a feature and
  // being a surprise. Never while holding a template -- that save is not going
  // into this song's tree at all.
  const branching =
    !openSong.isTemplate &&
    !!currentSong &&
    !!baseVersionId &&
    currentSong.current_version_id !== baseVersionId;

  const templates = songs.filter((s) => s.is_template);
  const plain = songs.filter((s) => !s.is_template);

  // One row, drawn in both lists. A template's row differs only by the two
  // extra states it can be in, which is the honest shape of the feature: a
  // template is an ordinary song with a flag, and everything else you can do to
  // a song you can still do to one.
  const renderRow = (song: SongListItem) => (
    <div key={song.id}>
      <div className={styles.songRow}>
        <button
          className={`${styles.songRowTitle} ${
            currentId === song.id ? styles.songRowActive : ""
          }`}
          onClick={() => doLoad(song)}
          title={
            song.is_template
              ? "start a new song from this template"
              : "load the current version into the studio"
          }
        >
          {song.title}
        </button>
        <button
          className={`${styles.iconBtn} ${song.is_public ? styles.iconBtnOn : ""}`}
          onClick={() => doToggleVisibility(song)}
          aria-pressed={song.is_public}
          title={
            song.is_public
              ? "public: on your page and the homepage. click to make private"
              : "private: only you can see it. click to make public"
          }
          aria-label={song.is_public ? "public" : "private"}
        >
          <IconEye on={song.is_public} />
        </button>
        {song.is_template && (
          <button
            className={`${styles.iconBtn} ${
              song.is_default_template ? styles.iconBtnOn : ""
            }`}
            onClick={() => doToggleDefault(song)}
            aria-pressed={song.is_default_template}
            title={
              song.is_default_template
                ? "new songs start from this. click to stop"
                : "make this what a new song starts from"
            }
            aria-label="default template"
          >
            <IconDefault on={song.is_default_template} />
          </button>
        )}
        <button
          className={`${styles.iconBtn} ${
            song.is_template ? styles.iconBtnOn : ""
          }`}
          onClick={() => doToggleTemplate(song)}
          aria-pressed={song.is_template}
          title={
            song.is_template
              ? "stop being a template"
              : "make a template: saving from it makes a new song"
          }
          aria-label="template"
        >
          <IconTemplate on={song.is_template} />
        </button>
        <button
          className={`${styles.iconBtn} ${
            treeFor === song.id ? styles.iconBtnOn : ""
          }`}
          onClick={() => setTreeFor((id) => (id === song.id ? null : song.id))}
          title="version history"
          aria-expanded={treeFor === song.id}
          aria-label="version history"
        >
          <IconHistory />
        </button>
        <button
          className={`${styles.iconBtn} ${tagsFor === song.id ? styles.iconBtnOn : ""}`}
          onClick={() => setTagsFor((id) => (id === song.id ? null : song.id))}
          title={song.tags?.length ? `tags: ${song.tags.join(", ")}. click to edit` : "tag it: a genre, or anything"}
          aria-expanded={tagsFor === song.id}
          aria-label="tags"
        >
          <span aria-hidden style={{ fontWeight: 700 }}>#</span>
        </button>
        <button
          className={styles.iconBtn}
          onClick={() => doRemix(song)}
          title="remix into a new song"
          aria-label="remix"
        >
          <IconRemix />
        </button>
        <button
          className={styles.iconBtn}
          onClick={() => doPublish(song)}
          title={
            song.is_public ? "copy public link" : "publish + copy public link"
          }
          aria-label="public link"
        >
          <IconLink />
        </button>
        <button
          className={styles.iconBtn}
          onClick={() => doDelete(song)}
          title="delete"
          aria-label="delete"
        >
          <IconTrash />
        </button>
      </div>
      {tagsFor === song.id ? (
        <div className={styles.songRowTagsEdit}>
          <TagInput tags={song.tags ?? []} onChange={(next) => doSetTags(song, next)} autoFocus />
        </div>
      ) : song.tags?.length ? (
        <div className={styles.songRowTags}>
          {song.tags.map((t) => (
            <span key={t} className={styles.tagChip}>{t}</span>
          ))}
        </div>
      ) : null}
      {song.preview ? (
        <button
          type="button"
          className={styles.songRowPreview}
          onClick={() => doLoad(song)}
          tabIndex={-1}
          aria-hidden
        >
          <SongPreview preview={song.preview} height="100%" />
        </button>
      ) : null}
      {treeFor === song.id && (
        <VersionTree
          songId={song.id}
          baseVersionId={currentId === song.id ? baseVersionId : null}
          onOpen={(versionId, loadedTitle) => {
            setOpenSong({
              id: song.id,
              title: loadedTitle ?? song.title,
              versionId,
              // Every version of a template is a template: opening an older one
              // is still starting from it.
              isTemplate: song.is_template,
            });
            syncSongUrl(song.id);
            closeWith("opened", 3000);
          }}
          onChanged={refresh}
          setStatus={setStatus}
        />
      )}
    </div>
  );

  return (
    <div className={styles.songsWrap} ref={wrapRef}>
      <button
        className={styles.accountBtn}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-live="polite"
      >
        {flash || "songs"}
      </button>
      {open && (
        <div className={styles.panel}>
          <div className={styles.panelTitle}>save current</div>
          <div className={styles.saveRow}>
            <input
              className={styles.saveInput}
              placeholder="song title (or leave blank)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <button
              className={`${styles.smallBtn} ${styles.smallBtnPrimary}`}
              onClick={() => doSave(false)}
              title={
                openSong.isTemplate
                  ? "save as a new song, started from this template"
                  : currentId
                    ? branching
                      ? "save as a new version branching off the one you opened"
                      : "save as a new version of this song"
                    : "save a new song"
              }
            >
              save
            </button>
            {currentId && !openSong.isTemplate && (
              <button
                className={styles.smallBtn}
                onClick={() => doSave(true)}
                title="save as a separate song, with its own history"
              >
                new
              </button>
            )}
          </div>
          {openSong.isTemplate && (
            <div className={styles.treeHint}>
              started from template &ldquo;{openSong.title}&rdquo;: saving makes
              a new song
            </div>
          )}
          {branching && (
            <div className={styles.treeHint}>
              saving branches off the version you opened
            </div>
          )}

          {templates.length > 0 && (
            <>
              <div className={styles.divider} />
              <div className={styles.panelTitle}>templates</div>
              {templates.map(renderRow)}
            </>
          )}

          <div className={styles.divider} />
          <div className={styles.panelTitle}>my songs</div>
          {plain.length === 0 ? (
            <div className={styles.empty}>
              {!loaded
                ? "loading…"
                : songs.length
                ? "every song here is a template"
                : "no saved songs yet"}
            </div>
          ) : (
            plain.map(renderRow)
          )}

          <div
            className={`${styles.status} ${status.err ? styles.statusErr : ""}`}
          >
            {status.text}
          </div>
          {linkUrl && (
            <input
              className={styles.saveInput}
              style={{ width: "100%", marginTop: 6 }}
              readOnly
              value={linkUrl}
              aria-label="public link"
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
            />
          )}
        </div>
      )}
    </div>
  );
}
