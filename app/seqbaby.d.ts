// The engine's integration API, installed on window by public/js/appApi.js.
export {};

declare global {
  /** One saved patch in the list the engine is handed (app/patches/bay.ts). */
  type PatchListEntry = { name: string; engineKey: string | null; kind: string | null; config?: unknown };
  /** How the engine reaches the account's patch bay. */
  type PatchBackend = {
    fetch: (name: string) => Promise<unknown>;
    save: (name: string, config: unknown) => Promise<void>;
    remove: (name: string) => Promise<void>;
  };

  /** Where a set's replay is (public/js/setRecorder.js). */
  type SetReplayState = { playing: boolean; step: number; steps: number; seconds: number; total: number; ended: boolean };

  /** One of the compose panel's buttons as the FM-1 offers it. Texts are 14 letters at most, `said` 20. */
  type Fm1ComposeAction = { id: string; text: string; said?: string; run: () => void };
  type Fm1ComposeState = {
    phase: "idle" | "busy" | "review";
    /** Why nothing can be built right now, 20 letters at most, or "". */
    why: string;
    startedAt: number;
    /** The last turn ended in an error. */
    failed: boolean;
    /** What keeping did about saving, as the panel says it. */
    note: string;
    /** The open song has changes not saved, and a build waits on what to do with them. */
    ask: Fm1ComposeAction[] | null;
    actions: Fm1ComposeAction[];
    /** The account's saved prompts, newest first. */
    prompts: string[];
  };

  interface Window {
    seqbaby?: {
      version: number;
      /** Recorded live sets (public/js/setRecorder.js). */
      sets?: {
        /** Arm the recorder (it starts with play, or now while playing), or stop it. */
        toggle: (opts?: { forkedFrom?: string | null; forkStep?: number | null }) => void;
        state: () => { phase: "off" | "armed" | "recording"; steps?: number; seconds?: number; events?: number; forkedFrom?: string | null };
        capture: () => unknown;
        /** Put the studio at a recording's start, transport stopped. */
        load: (rec: unknown, opts?: { onProgress?: (msg: string) => void; onStep?: (step: number) => void; onEnd?: () => void; followView?: boolean }) => Promise<SetReplayState | null>;
        play: () => Promise<SetReplayState | null>;
        /** Stop the transport and keep the place: play goes on from it. */
        pause: () => Promise<SetReplayState | null>;
        seek: (step: number) => Promise<SetReplayState | null>;
        close: () => Promise<void>;
        replay: () => SetReplayState | null;
        /** Where a paused replay is, as a starting point to record a new set from. */
        forkPoint: () => { start: unknown; step: number; rest?: unknown };
        /** Open the studio on a fork point, armed to record. */
        openFork: (point: { start: unknown; step: number; rest?: unknown }, opts?: { setId?: string | null }) => Promise<void>;
      };
      /** The FM-1 controller (public/js/fm1.js); only what the shell calls is typed. */
      fm1?: {
        /** The compose panel's genres and its buttons, for the FM-1's GENRE SONG menu. null takes them away. */
        composer?: (
          c: {
            families: Array<{ id: string; name: string }>;
            genres: Array<{ id: string; name: string; family: string }>;
            state: () => Fm1ComposeState | null;
            build: (id: string) => void;
            /** Ask compose for this, of the open song. */
            send: (text: string) => void;
          } | null,
        ) => void;
        /** The account's songs, for the FM-1's LOAD SONG menu. `open` asks nothing: the panel has asked. */
        songs?: (
          c: {
            list: () => Array<{ id: string; title: string; open: boolean }>;
            refresh: () => Promise<{ error?: string }>;
            open: (id: string) => Promise<{ error?: string }>;
          } | null,
        ) => void;
      };
      serializeSet: () => unknown;
      /** Start / stop the transport (idempotent, unlike the play button). */
      play: () => Promise<void>;
      stop: () => Promise<void>;
      /** Prime a suspended AudioContext; call inside a user gesture. */
      unlock: () => void;
      /** Play a session silently and read the meters per section
       *  (measure.js). Replaces the engine's session: the hidden frame only. */
      measure?: (session: unknown, opts?: { maxSections?: number; maxSeconds?: number; budgetMs?: number; onLoaded?: () => void }) => Promise<unknown>;
      /** A longer scheduling lookahead while heavy work shares the main thread. */
      stretchLookAhead?: () => void;
      restoreLookAhead?: () => void;
      /** Launch pattern `slot` on track `i` alone, now (clips.js). */
      /** The performance cluster without its buttons (perform.js): for a caller driving the engine from a hidden frame. */
      perform?: {
        fill: (on: boolean) => void;
        muteScene: (i: number) => void;
        pattern: (i: number) => void;
        tick: () => number;
      };
      launchClip: (i: number, slot: number) => boolean;
      /** Stop track `i`'s clip: it plays nothing until one is launched. */
      stopClip: (i: number) => void;
      /** The open song's name as the top bar shows it, for the bounce
       *  dialog's file name. null: no song is open. */
      setSongName: (name: string | null) => void;
      applySet: (data: unknown) => {
        version: number;
        warnings: string[];
      } | void;
      /**
       * The same session, written onto the engine WITHOUT stopping it
       * (public/js/liveSet.js): tracks that changed change, tracks that
       * appeared join on the step everyone else is on, and everything already
       * playing goes on playing. `applySet` is how a song ARRIVES, and it
       * tears the session down to do it — right for opening one, fatal for
       * auditioning a change to the one you are listening to.
       *
       * Deliberately does not take `activePattern` from the blob: which
       * pattern you are looking at is the view, not the song.
       */
      mergeSet: (data: unknown) => {
        version: number;
        warnings: string[];
        added: number;
        removed: number;
        rebuilt: number;
      } | null;
      /** Format version of the blob serializeSet() writes (not `version`). */
      setVersion: number;
      validateSet: (data: unknown) => {
        ok: boolean;
        version: number;
        errors: string[];
        warnings: string[];
      };
      /** Blank the session (starter tracks, nothing written). No prompt. */
      newSet: () => void;
      /** The flow around newSet: asks first when there is work to lose. */
      onNewSet: () => Promise<void>;
      onSaveSet: () => void;
      onLoadSet: () => void;
      /** `title`: the currently open song's name, when there is one -- so the
       *  share doesn't get a freshly generated title instead of its own. */
      onShareSet: (title?: string) => void;
      onExportSet: () => void;
      onImportSet: () => void;
      /** Step the session's undo history (public/js/history.js). Both return
       *  whether there was anything to step to. */
      undo: () => boolean;
      redo: () => boolean;
      canUndo: () => boolean;
      canRedo: () => boolean;
      /** Has the song changed since it was last saved, shared, exported or
       *  opened? (history.js; an edit undone back counts as none.) */
      hasUnsavedChanges: () => boolean;
      /** The same, and there are notes in it: what the prompts ask about. */
      hasUnsavedWork: () => boolean;
      /** The session is saved somewhere now. Pass the blob that was written
       *  (what serializeSet returned when the save began), so an edit made
       *  while the save was in flight still counts as unsaved. */
      markSaved: (data?: unknown) => void;
      /** Ask before replacing the session, when there is unsaved work in it.
       *  Resolves true when it may go ahead. */
      confirmDiscard: (opts?: { title?: string; body?: string; confirmLabel?: string }) => Promise<boolean>;
      /** Go to `href`, asking first when there is unsaved work. */
      leaveStudio?: (href: string) => Promise<void>;
      /** Saved patches live in the account (catalog.js); the shell hands the
       *  engine its way there and the list (app/PatchBay.tsx). */
      setPatchBackend: (backend: PatchBackend, list: PatchListEntry[]) => void;
      setPatchList: (list: PatchListEntry[]) => void;
      /**
       * The mix (public/js/mix.js): other songs on decks beside the open
       * one, as many as are loaded (ids "b", "c" ...). A call that names no
       * deck means the tempo's deck. The shell hands the engine its way to the account's songs
       * (app/MixSongs.tsx); null takes it away again.
       */
      setMixSource?: (
        backend: {
          list: () => Promise<Array<{ id: string; title: string; note?: string }>>;
          load: (id: string) => Promise<{ session: unknown; title?: string; versionId?: string | null; owned?: boolean }>;
        } | null,
      ) => void;
      /** The playlist and automix (public/js/automix.js); only what the shell calls is typed. */
      playlist?: {
        setBackend?: (
          backend: { save(name: string, data: unknown): Promise<void>; remove(name: string): Promise<void>; share?(name: string): Promise<string> } | null,
          saved?: Record<string, unknown>,
        ) => Promise<void>;
        /** A playlist that arrived by a link: the modal offering to play it automixed. */
        offerShared?: (shared: { name?: string; by?: string | null; data: unknown }) => Promise<"play" | "open" | null>;
        /** The session open is a template, which a playlist opened over it may replace. */
        markStarter?: () => void;
      };
      mix?: {
        /** Loads onto a NEW deck (`replace`: a deck id to take off first). */
        load: (session: unknown, info?: { title?: string; source?: unknown; replace?: string }) => Promise<boolean>;
        eject: (opts?: { quiet?: boolean; id?: string }) => boolean;
        /** Eject deck A: deck B becomes the song and every other deck moves back a letter. */
        ejectA?: () => Promise<boolean>;
        playA?: (on: boolean, opts?: { when?: "now" | "pattern" }) => void;
        ejectClipSong?: () => Promise<boolean>;
        land: (id?: string) => Promise<boolean>;
        keepBoth: () => boolean;
        play: (on: boolean, id?: string) => void;
        scene: (slot: number, id?: string) => void;
        xfade: (x: number) => void;
        xfadeOn?: (on: boolean) => void;
        fadeTo: (deck: string, bars: number, opts?: { now?: boolean; at?: number | "playing" | "bar" | "pattern" | null; bar?: number; ref?: string }) => void;
        loadA?: (session: unknown, info?: { title?: string; source?: unknown }) => Promise<boolean>;
        tempo: (x: number) => void;
        /** Set a deck's tempo to the one playing. */
        matchTempo?: (id?: string) => boolean;
        /** Take one track (by its index in state.tracks) off its deck. */
        ejectTrack?: (index: number) => boolean;
        /** Put a deck on the crossfader, or take it off. */
        deckXfade?: (side: boolean | "l" | "r" | null, id?: string) => void;
        /** Which deck's tempo the tempo slider runs to. */
        tempoDeck?: (id: string) => void;
        /** Whether another song is loaded on a deck (and finished loading). */
        loaded?: () => boolean;
        decks?: () => Array<{ id: string; title: string; bpm: number; on: boolean; scene: number; loading: boolean }>;
        /** A deck's song in the session format, or null with none loaded. */
        serialize?: (id?: string) => unknown;
        /** A session written onto a deck in place; no other deck is touched. */
        merge?: (session: unknown, id?: string) => unknown;
      };
      serializeTrackPatch: (track: unknown) => unknown;
      applyTrackPatch: (track: unknown, patch: unknown) => void;
      /**
       * A jam: several studios holding one song (public/js/jam.js). The shell
       * runs the room and hands the engine `send`; the engine watches for
       * edits, diffs them against what the room last agreed on, and lays a
       * peer's patch over this copy without stopping the transport.
       */
      jam: {
        /** Start telling `send` about edits; the session as it is now is the
         *  base. `leave`, if given, is called instead of a broadcast when a
         *  different song arrives locally (opened from the menu, `new`). */
        start: (room: {
          send: (msg: { type: "patch"; patch: unknown } | { type: "playhead"; originMs: number; bpm: number }) => void;
          leave?: () => void;
        }) => void;
        stop: () => void;
        active: () => boolean;
        /** Send whatever is waiting to settle, now. */
        flush: () => void;
        /** The whole session, for a newcomer. */
        state: () => unknown;
        /** A peer's patch. `ok: false` means this copy is not the one it was
         *  written against: ask the sender for the whole session. */
        receivePatch: (patch: unknown, who?: { name?: string; id?: string }) => { ok: boolean; reason?: string };
        /** The room's whole session, on joining or after a refused patch. */
        receiveState: (session: unknown, who?: { name?: string; id?: string }) => { ok: boolean; reason?: string };
        /**
         * The play button's own action while in a jam: play/stop stay this
         * screen's own decision, but a start lands on the step the room's
         * beat is on rather than always on step 0.
         */
        togglePlay: () => void;
        /** A peer pressed play and is saying where the beat is. */
        receivePhase: (originMs: number, bpm: number) => void;
      };
      state: unknown;
    };
    // Set by EngineScripts' inline marker, which only executes when the studio
    // HTML is parsed from the document (i.e. not on a client-side navigation).
    // ScriptLoader reads it to decide whether to run its fallback boot.
    __seqbabyServerBoot?: number;
    // How many whole sessions applySet has loaded since boot (session.js).
    // SongByline reads it to tell the linked song from whatever came after.
    __seqbabySetsApplied?: number;
  }
}
