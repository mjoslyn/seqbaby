"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { saveSong } from "@/app/songs/actions";
import { markSaved } from "@/app/songs/confirmDiscard";
import { trySave } from "@/app/songs/trySave";
import { generateSongName } from "@/app/songs/songName";
import { suggestNewSongName, suggestSongName, suggestSongTags } from "@/app/songs/suggestName";
import TagInput from "@/app/TagInput";
import {
  getOpenSong,
  setOpenSong,
  subscribeOpenSong,
} from "@/app/songs/openSong";
import styles from "@/app/ui.module.css";

// Top-bar "save". It never asks anything: it saves, and says how it went on the
// button itself.
//
// With a song of your own open it is that song's next version, branching off
// the version that is open. A session that has no song yet becomes one, under
// a name made from what is in it (or the one a compose turn gave it), private,
// with a kept turn's tags. The button says the name, and the songs menu is
// where it is renamed, tagged and published.
//
// A TEMPLATE counts as no song: the first save off one starts a new song with
// a name of its own, and carries the template's id as its origin.
//
// `save new` beside it is the one popup: the session saved as a separate song
// with a history of its own, which then becomes the song that is open.
export default function SaveButton() {
  const [ready, setReady] = useState(false);
  // The `save new` popup.
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  // The new song's tags: a genre, or anything typed.
  const [tags, setTags] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ text: string; err?: boolean }>({
    text: "",
  });
  // What the button says after a save ("saved v5"), for a moment. `name` is
  // what a song nobody named was called, for the FM-1's screen (fm1.js).
  const [flash, setFlash] = useState<{ text: string; err?: string; name?: string } | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const openSong = useSyncExternalStore(
    subscribeOpenSong,
    getOpenSong,
    getOpenSong,
  );

  // The tags were for the session that was here: a different song arriving
  // (opened, `new`, the one just saved) closes the box and empties it.
  useEffect(() => { setTags([]); setOpen(false); }, [openSong.id]);

  useEffect(() => {
    if (window.seqbaby) return setReady(true);
    const onReady = () => setReady(true);
    window.addEventListener("seqbaby:ready", onReady);
    return () => window.removeEventListener("seqbaby:ready", onReady);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => () => {
    if (flashTimer.current) clearTimeout(flashTimer.current);
  }, []);

  const showFlash = useCallback((next: { text: string; err?: string; name?: string }, ms: number) => {
    if (flashTimer.current) clearTimeout(flashTimer.current);
    setFlash(next);
    flashTimer.current = setTimeout(() => setFlash(null), ms);
  }, []);

  // No song yet: the session becomes one, named for what is in it. A name left
  // over from a song that was deleted under it is kept. It always goes through
  // the server's free-name check, so it never lands on another song.
  const saveFirst = useCallback(async () => {
    if (!window.seqbaby || saving) return;
    setSaving(true);
    if (flashTimer.current) clearTimeout(flashTimer.current);
    setFlash({ text: "saving…" });
    const data = window.seqbaby.serializeSet();
    const now = getOpenSong();
    const name = (!now.isTemplate && now.title.trim()) || suggestSongName() || generateSongName(data);
    const res = await trySave(data, () => saveSong({
      title: name,
      data,
      titleGenerated: true,
      fromTemplateId: now.isTemplate ? now.id : undefined,
      tags: suggestSongTags(),
    }));
    setSaving(false);
    if (res.error) return showFlash({ text: "not saved", err: res.error }, 4000);
    markSaved(data);
    const saved = res.title ?? name;
    setOpenSong({ id: res.id ?? null, title: saved, versionId: res.versionId ?? null, isTemplate: false });
    // Held longer than a version's: the name is news.
    showFlash({ text: `saved \u201c${saved}\u201d`, name: saved }, 5000);
  }, [saving, showFlash]);

  // `save new`: the session as a song of its own, its first version a root.
  // The name always goes through the server's free-name check (titleGenerated),
  // so leaving the open song's name gives "cold squelch 2" and never lands on
  // the song it was saved from. That song is left as it was, and the new one is
  // what the studio holds now, so the next save is its v2.
  const saveNew = useCallback(async () => {
    if (!window.seqbaby || saving) return;
    setSaving(true);
    setStatus({ text: "saving…" });
    const data = window.seqbaby.serializeSet();
    const now = getOpenSong();
    const t = title.trim() || now.title.trim() || generateSongName(data);
    const res = await trySave(data, () => saveSong({ title: t, data, titleGenerated: true, tags }));
    setSaving(false);
    if (res.error) return setStatus({ text: res.error, err: true });
    markSaved(data);
    const saved = res.title ?? t;
    setTitle(saved);
    setOpenSong({ id: res.id ?? null, title: saved, versionId: res.versionId ?? null, isTemplate: false });
    setOpen(false);
    setStatus({ text: "" });
    showFlash({ text: `saved \u201c${saved}\u201d` }, 4000);
  }, [saving, title, tags, showFlash]);

  // A song of your own is open: its next version, no questions. By id rather
  // than by title, so it lands on this song whatever the field last held.
  const canQuickSave = !!openSong.id && !openSong.isTemplate;
  const quickSave = useCallback(async () => {
    if (!window.seqbaby || saving) return;
    const now = getOpenSong();
    if (!now.id || now.isTemplate) return;
    setSaving(true);
    if (flashTimer.current) clearTimeout(flashTimer.current);
    setFlash({ text: "saving…" });
    const data = window.seqbaby.serializeSet();
    const res = await trySave(data, () => saveSong({
      id: now.id ?? undefined,
      title: now.title,
      data,
      // Undefined, never null: null is "this is a root", and a song whose open
      // version is unknown wants the tip it already has.
      parentVersionId: now.versionId ?? undefined,
    }));
    setSaving(false);
    if (res.error) return showFlash({ text: "not saved", err: res.error }, 4000);
    markSaved(data);
    // The next save hangs off the version just written.
    setOpenSong({ versionId: res.versionId ?? now.versionId });
    showFlash(
      { text: res.unchanged ? `no changes · v${res.versionSeq}` : `saved v${res.versionSeq}` },
      2000,
    );
  }, [saving, showFlash]);

  if (!ready) return null;

  return (
    <div className={styles.songsWrap} ref={wrapRef}>
      <button
        className={styles.accountBtn}
        // vim's :w and the FM-1's SAVE press this; the second is how it went
        data-sq-save={canQuickSave ? "version" : "first"}
        data-sq-said={flash?.err ? "not saved" : flash?.name ? `saved ${flash.name}` : flash?.text}
        onClick={canQuickSave ? quickSave : saveFirst}
        disabled={saving}
        aria-live="polite"
        style={flash?.err ? { color: "#f87171" } : undefined}
        title={
          flash?.err
            ? `not saved: ${flash.err}. Press to try again`
            : canQuickSave
              ? `save as the next version of \u201c${openSong.title}\u201d`
              : flash?.name
                ? "rename, tag or publish it in songs"
                : "save this as a song, named for what is in it"
        }
      >
        {flash?.text ?? "save"}
      </button>
      {canQuickSave && (
        <button
          className={styles.accountBtn}
          onClick={() => {
            const next = !open;
            setOpen(next);
            setStatus({ text: "" });
            // A name of its own, not the open song's: the same name in the
            // field reads as saving over it.
            setTitle(next ? suggestNewSongName(openSong.title) || openSong.title : openSong.title);
          }}
          disabled={saving}
          title={`save as a separate song, leaving \u201c${openSong.title}\u201d as it is`}
        >
          save new
        </button>
      )}
      {open && canQuickSave && (
        <div className={styles.panel}>
          <div className={styles.panelTitle}>save as a new song</div>
          <input
            className={styles.saveInput}
            style={{ width: "100%", marginBottom: 8 }}
            placeholder="song name"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            onKeyDown={(e) => {
              if (e.key === "Enter") saveNew();
              if (e.key === "Escape") { setOpen(false); }
            }}
          />
          <TagInput tags={tags} onChange={setTags} disabled={saving} />
          <div className={styles.treeHint}>
            a separate song with its own history. &ldquo;{openSong.title}&rdquo;
            stays as it is; a name already taken gets a number.
          </div>
          <button
            className={`${styles.smallBtn} ${styles.smallBtnPrimary}`}
            style={{ width: "100%" }}
            onClick={saveNew}
            disabled={saving}
          >
            {saving ? "saving…" : "save new"}
          </button>
          <div className={`${styles.status} ${status.err ? styles.statusErr : ""}`}>
            {status.text}
          </div>
        </div>
      )}
    </div>
  );
}
