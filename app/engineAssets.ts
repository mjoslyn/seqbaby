// Cache-busting prefix for the engine's static assets, set from the deploy's
// commit SHA (scripts/cf-build.mjs sets it from the build's commit).
// scripts/stamp-engine-assets.mjs publishes copies of the assets under
// public/e/<sha>/, so these URLs are real static files — identical bytes, fresh
// addresses per deploy. That's what lets them be served `immutable`.
//
// The version goes in the PATH, not a ?query, and that distinction is the whole
// design. Relative specifiers inside the engine ("./voices.js") resolve against
// the importing module's URL, which keeps the path but drops the query — so a
// path prefix propagates through all 50 modules for free, while ?v= would reach
// only main.js and leave its imports unversioned. It also means zero changes to
// public/js: no rewritten specifiers, no bundler.
//
// Empty when NEXT_PUBLIC_ENGINE_VERSION is unset (dev, plain `next build`), so
// assets stay at their bare paths and the edit-and-reload loop is untouched.
const ENGINE_VERSION = process.env.NEXT_PUBLIC_ENGINE_VERSION || "";
const ENGINE_PREFIX = ENGINE_VERSION ? `/e/${ENGINE_VERSION}` : "";

/** Address a public/ asset at this deploy's versioned path. */
export const engineAsset = (path: string) => `${ENGINE_PREFIX}${path}`;

// The engine's three boot scripts, in the order they must execute.
// `Tone` and `window.woscillators` are ambient globals that main.js's module
// graph reads at eval time, so ordering is load-bearing (see ScriptLoader).
//
// Tone is VENDORED (public/tone.js, tone@15.0.4's build/Tone.js verbatim, with
// its license beside it) rather than fetched from jsdelivr, which is the same
// arrangement woscillators.js has always had. A CDN is a third party that can
// be slow, blocked or simply gone, and when it is, the engine does not boot at
// all -- Tone is not an enhancement here, main.js's whole module graph reads it
// at eval time. Served from public/ it rides the same per-deploy versioned path
// as everything else, so it is immutable-cacheable too, and the studio works on
// a restricted network and offline after one visit.
//
// Upgrading it is deliberate work, as it should be: put the new build/Tone.js
// and its LICENSE.txt in public/ and change nothing here.
export const TONE_SRC = engineAsset("/tone.js");
export const WOSC_SRC = engineAsset("/woscillators.js");
export const MAIN_SRC = engineAsset("/js/main.js");
export const STYLE_SRC = engineAsset("/style.css");

// Every module reachable from main.js. The graph is 8 levels deep, and the
// browser can only discover level N+1 after parsing level N — that's up to
// eight sequential round trips before the engine has all its code. Listing
// them here as <link rel="modulepreload"> collapses that to one parallel
// fetch that starts while the HTML is still streaming.
//
// Keep in sync when adding/removing a module in public/js/. A stale entry only
// costs a wasted 404; a missing one just falls back to discovery.
// Regenerate with:
//   node -e 'const fs=require("fs"),s=new Set();(function w(f){if(s.has(f))return;s.add(f);for(const m of fs.readFileSync(f,"utf8").matchAll(/from\s+"\.\/(\w+\.js)"/g))w(m[1])})("main.js");console.log([...s].sort().join("\n"))'
// from public/js/. (types.js is JSDoc-only and intentionally absent.)
export const ENGINE_MODULES = [
  "appApi.js",
  "arrangeView.js",
  "arrangement.js",
  "automix.js",
  "automation.js",
  "bass.js",
  "batch.js",
  "beat.js",
  "bounce.js",
  "aurora.js",
  "breath.js",
  "buffers.js",
  "catalog.js",
  "chance.js",
  "chanceGen.js",
  "clipView.js",
  "clipPad.js",
  "clips.js",
  "codePanel.js",
  "conductor.js",
  "conductorUI.js",
  "constants.js",
  "contagion.js",
  "crusher.js",
  "curves.js",
  "dialogs.js",
  "dom.js",
  "drone.js",
  "engineData.js",
  "enginePicker.js",
  "eqDraw.js",
  "euclid.js",
  "filterModels.js",
  "fm1.js",
  "fm1Proto.js",
  "fxRack.js",
  "generate.js",
  "guitar.js",
  "halo.js",
  "hexop.js",
  "history.js",
  "historyStore.js",
  "icons.js",
  "jam.js",
  "jamActivity.js",
  "jamSync.js",
  "keyTail.js",
  "keyboard.js",
  "knob.js",
  "knobNav.js",
  "knobRecord.js",
  "ladder.js",
  "lancet.js",
  "lfo.js",
  "lfoTrig.js",
  "liveSet.js",
  "lookahead.js",
  "macro.js",
  "main.js",
  "master.js",
  "cue.js",
  "trackSwitch.js",
  "trackBar.js",
  "measure.js",
  "melodyGen.js",
  "meter.js",
  "meters.js",
  "mix.js",
  "mixPlan.js",
  "mixView.js",
  "modMotion.js",
  "nam.js",
  "offline.js",
  "namAmps.js",
  "namBassAmps.js",
  "namRig.js",
  "namKernel.js",
  "oracle.js",
  "hellsine.js",
  "cartridge.js",
  "gloss.js",
  "creature.js",
  "manifold.js",
  "leviathan.js",
  "trellis.js",
  "voiceFilter.js",
  "paramHold.js",
  "paramMenu.js",
  "paramTargets.js",
  "params.js",
  "patternBar.js",
  "patternPicture.js",
  "patternSound.js",
  "perform.js",
  "pianoEditor.js",
  "pianoRoll.js",
  "pianoView.js",
  "prism.js",
  "render.js",
  "repeat.js",
  "fuzzgun.js",
  "fxStageSpecs.js",
  "stageSources.js",
  "weave.js",
  "weaveUI.js",
  "workletStages.js",
  "vocoder.js",
  "reverb.js",
  "rollNotes.js",
  "scaleUI.js",
  "session.js",
  "sessionFormat.js",
  "setFormat.js",
  "setRecorder.js",
  "siege.js",
  "squall.js",
  "foundry.js",
  "signal.js",
  "silverbox.js",
  "songThumb.js",
  "soundDefaults.js",
  "state.js",
  "stepEditor.js",
  "stepGrid.js",
  "stepSource.js",
  "subbass.js",
  "theory.js",
  "theoryData.js",
  "throws.js",
  "track.js",
  "trackDetail.js",
  "trackSleep.js",
  "transport.js",
  "trigCond.js",
  "viewSplit.js",
  "views.js",
  "vim.js",
  "voices.js",
  "vox.js",
  "voxPhonetic.js",
  "wavetableEditor.js",
];
