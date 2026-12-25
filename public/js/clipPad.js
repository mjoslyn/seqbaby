/**
 * The clip launcher on a phone.
 *
 * The clip view (clipView.js) is a desktop picture: 32 columns, a strip of
 * controls a row, the selected track's card under a split. None of that fits
 * a phone, where the groove view was the only view and a clip could not be
 * launched at all. This is the launcher alone, the way a phone holds it:
 * tracks ACROSS, patterns DOWN, every cell a thumb wide, opened full screen
 * from the transport's `clips` button.
 *
 *   tap a cell         that clip on that track (now, or at the bar line, by
 *                      the now / finish switch in the header)
 *   tap a pattern no.  the scene: every track to that pattern; stopped, it
 *                      starts the transport there
 *   ■ under a name     stop that track's clip (▶ plays it again)
 *   m                  the track's own mute
 *
 * Only the patterns something is written in are listed (and the one the
 * scene is on). Nothing here is state of its own: a launch is clips.js's, a
 * scene is the pattern bar's, mute is the track's own button, so the groove
 * view under the sheet shows the same thing when it closes. Rebuilt whole
 * from engine state on the events the clip view listens to, while open.
 */

import { PATTERN_COUNT } from "./constants.js";
import { requestClipLaunch, stopClip } from "./clips.js";
import { clipShadeColor, clipShades } from "./clipView.js";
import { ICON_SESSION } from "./icons.js";
import { patternSvg, svgUrl } from "./patternPicture.js";
import { SWITCH_UI } from "./patternBar.js";
import { inSong, isPatternNonEmpty, requestPatternSwitch, state, trackSlot } from "./state.js";

let pad = null;          // { overlay, body, close }
let raf = 0;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rows = () => state.tracks.filter((t) => inSong(t) && t.engineKey !== "bus" && !t._staged && !t._leaving);
const trackById = (id) => state.tracks.find((t) => String(t.id) === String(id));

/** The patterns worth a row: the ones with notes, and the one the scene is on. */
function slots() {
  const out = [];
  for (let i = 0; i < PATTERN_COUNT; i++) if (i === state.activePattern || isPatternNonEmpty(i)) out.push(i);
  return out;
}

function render() {
  if (!pad) return;
  const tracks = rows();
  const list = slots();
  const finish = state.patternSwitchMode === "finish";
  const shades = new Map(tracks.map((t) => [t, clipShades(t)]));
  const head = tracks.map((t, k) => `
    <div class="sq-pad__track${t.muted ? " is-muted" : ""}" data-track-id="${t.id}" style="--track-hue:${HUES[k % HUES.length][0]};--track-color:${HUES[k % HUES.length][1]}">
      <span class="sq-pad__name">${esc(t.name)}</span>
      <span class="sq-pad__btns">
        <button type="button" data-act="mute" aria-pressed="${!!t.muted}"${t.soloed ? " disabled" : ""} aria-label="mute ${esc(t.name)}">m</button>
        <button type="button" data-act="stop" class="${t._clipOff ? "is-on" : ""}" aria-label="${t._clipOff ? "play" : "stop"} ${esc(t.name)}'s clip">${t._clipOff ? "▶" : "■"}</button>
      </span>
    </div>`).join("");
  const body = list.map((i) => {
    const cls = ["sq-pad__scene"];
    if (i === state.activePattern) cls.push("is-active");
    if (i === state.queuedPattern) cls.push("is-queued");
    const cells = tracks.map((t, k) => {
      const p = t.patterns?.[i];
      const sh = shades.get(t)[i];
      const svg = sh >= 0 ? patternSvg(p, t.isDrumKit ? 36 : 60, { fat: 2.2 }) : "";
      const c = ["sq-pad__clip"];
      if (sh >= 0) c.push("is-filled");
      if (i === trackSlot(t) && !t._clipOff) c.push("is-now");
      if (i === t._queuedSlot) c.push("is-queued");
      const vars = [`--track-color:${HUES[k % HUES.length][1]}`, sh >= 0 && clipShadeColor(sh) && `--clip-c:${clipShadeColor(sh)}`, svg && `--notes:${svgUrl(svg)}`].filter(Boolean).join(";");
      return `<button type="button" class="${c.join(" ")}" data-slot="${i}" data-track-id="${t.id}" style="${vars}" aria-label="${esc(t.name)}, pattern ${i + 1}${sh >= 0 ? "" : " (empty)"}">${svg ? '<i class="sq-pad__notes"></i>' : ""}</button>`;
    }).join("");
    return `<div class="sq-pad__row"><button type="button" class="${cls.join(" ")}" data-scene="${i}" aria-label="scene ${i + 1}: every track to pattern ${i + 1}">${i + 1}</button>${cells}</div>`;
  }).join("");
  const sw = SWITCH_UI[finish ? "finish" : "immediate"];
  const scroll = pad.body.querySelector(".sq-pad__scroll");
  const keep = scroll ? [scroll.scrollLeft, scroll.scrollTop] : [0, 0];
  pad.body.innerHTML = `
    <div class="sq-pad__bar">
      <button type="button" class="sq-pad__play${state.playing ? " is-playing" : ""}" data-act="play">${state.playing ? "stop" : "play"}</button>
      <button type="button" class="sq-pad__switch sq-btn--ghost" data-act="switch" aria-pressed="${finish}" aria-label="${esc(sw.title)}">${sw.icon}<span>${finish ? "at the bar" : "now"}</span></button>
      <button type="button" class="sq-pad__done sq-btn--ghost" data-act="close">done</button>
    </div>
    <div class="sq-pad__scroll" style="--pad-cols:${tracks.length}">
      <div class="sq-pad__row sq-pad__head"><span class="sq-pad__corner"></span>${head}</div>
      ${body}
    </div>
    ${tracks.length ? "" : '<div class="sq-pad__empty">no tracks to launch yet</div>'}`;
  const sc2 = pad.body.querySelector(".sq-pad__scroll");
  if (sc2) { sc2.scrollLeft = keep[0]; sc2.scrollTop = keep[1]; }
}

// the track list's eight hues (style.css's :nth-child rules), by row
const HUES = [[35, "hsl(35 85% 58%)"], [232, "hsl(232 70% 68%)"], [297, "hsl(297 55% 68%)"], [120, "hsl(120 45% 52%)"],
  [253, "hsl(253 70% 72%)"], [318, "hsl(318 65% 68%)"], [155, "hsl(155 45% 50%)"], [275, "hsl(275 55% 70%)"]];

function schedule() {
  if (!pad || raf) return;
  raf = requestAnimationFrame(() => { raf = 0; render(); });
}

function onClick(e) {
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (act === "close") return pad?.close();
  if (act === "play") { document.getElementById("play")?.click(); return schedule(); }
  // the pattern bar's own button, so a queued switch commits there too
  if (act === "switch") { document.getElementById("pattern-switch")?.click(); return schedule(); }
  const t = trackById(e.target.closest("[data-track-id]")?.dataset.trackId);
  if (act === "mute" && t) { t.el?.querySelector(".sq-track__mute")?.click(); return schedule(); }
  if (act === "stop" && t) {
    if (t._clipOff) requestClipLaunch(t, trackSlot(t)); else stopClip(t);
    return schedule();
  }
  const scene = e.target.closest("[data-scene]");
  if (scene) {
    const i = Number(scene.dataset.scene);
    if (!state.playing) { requestPatternSwitch(i); document.getElementById("play")?.click(); }
    else requestPatternSwitch(i);
    return schedule();
  }
  const cell = e.target.closest("[data-slot]");
  if (cell && t) { requestClipLaunch(t, Number(cell.dataset.slot)); schedule(); }
}

export function openClipPad() {
  if (pad) return;
  const overlay = document.createElement("div");
  overlay.className = "sq-modal-overlay sq-pad__overlay";
  const body = document.createElement("div");
  body.className = "sq-pad";
  body.setAttribute("role", "dialog");
  body.setAttribute("aria-modal", "true");
  body.setAttribute("aria-label", "clip launcher");
  overlay.appendChild(body);
  const esc = (e) => { if (e.key === "Escape") close(); };
  const close = () => {
    if (!pad) return;
    pad = null;
    overlay.remove();
    document.removeEventListener("keydown", esc);
    for (const ev of EVENTS) window.removeEventListener(ev, schedule);
    document.getElementById("clip-pad-btn")?.setAttribute("aria-pressed", "false");
  };
  pad = { overlay, body, close };
  body.addEventListener("click", onClick);
  document.addEventListener("keydown", esc);
  for (const ev of EVENTS) window.addEventListener(ev, schedule);
  document.body.appendChild(overlay);
  document.getElementById("clip-pad-btn")?.setAttribute("aria-pressed", "true");
  render();
}

const EVENTS = ["seqbaby:clips", "seqbaby:songedited", "seqbaby:setapplied", "seqbaby:newset", "seqbaby:transport"];

export function installClipPad() {
  const btn = document.getElementById("clip-pad-btn");
  if (!btn) return;
  if (!btn.firstElementChild) btn.innerHTML = ICON_SESSION.replace('fill="currentColor"/>', 'fill="currentColor"/><rect x="9" y="9" width="5" height="5" rx="1" fill="currentColor" stroke="none"/>');
  btn.addEventListener("click", openClipPad);
}
