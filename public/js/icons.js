import { state } from "./state.js";

export const ICON_REPEAT = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10a4 4 0 0 1 4-4h4"/><polyline points="10 4 12 6 10 8"/><path d="M12 6a4 4 0 0 1-4 4H4"/><polyline points="6 12 4 10 6 8"/></svg>`;
export const ICON_CHAIN  = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 8h10"/><polyline points="9 4 13 8 9 12"/></svg>`;
export const ICON_ARRANGE = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><rect x="1.5" y="2.5" width="6" height="3" rx="0.8" fill="currentColor"/><rect x="8.5" y="2.5" width="6" height="3" rx="0.8"/><rect x="4" y="6.5" width="8" height="3" rx="0.8"/><rect x="1.5" y="10.5" width="4" height="3" rx="0.8"/><rect x="9" y="10.5" width="5.5" height="3" rx="0.8" fill="currentColor"/></svg>`;
export const ICON_NOW    = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M9 1.5 3.5 9h3.5l-1 5.5L13.5 7H10l1-5.5z"/></svg>`;
export const ICON_FINISH = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="2" width="8" height="2" rx="0.5"/><rect x="4" y="12" width="8" height="2" rx="0.5"/><path d="M5 4c0 2.5 3 3.2 3 4s-3 1.5-3 4"/><path d="M11 4c0 2.5-3 3.2-3 4s3 1.5 3 4"/></svg>`;
export const ICON_SAVE     = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 2h8l3 3v9a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z"/><path d="M5 2v4h6V2"/><rect x="5" y="9" width="6" height="5"/></svg>`;
export const ICON_LOAD     = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 4a1 1 0 0 1 1-1h3l2 2h5a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V4z"/></svg>`;
export const ICON_WAV      = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><line x1="3" y1="6" x2="3" y2="10"/><line x1="5.5" y1="3.5" x2="5.5" y2="12.5"/><line x1="8" y1="5.5" x2="8" y2="10.5"/><line x1="10.5" y1="2.5" x2="10.5" y2="13.5"/><line x1="13" y1="6.5" x2="13" y2="9.5"/></svg>`;
export const ICON_REC      = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><circle cx="8" cy="8" r="5" /></svg>`;
export const ICON_CAPTURE  = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.2 8a5.2 5.2 0 1 1-1.7-3.85"/><polyline points="12.9 2 12.9 4.9 10 4.9"/><circle cx="8" cy="8" r="1.6" fill="currentColor" stroke="none"/></svg>`;
// Piano keys — marks the keyboard-performance row (scale / octave / chord / arp).
export const ICON_KEYBOARD = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1.5" y="3.5" width="13" height="9" rx="1"/><line x1="5.8" y1="3.5" x2="5.8" y2="12.5"/><line x1="10.2" y1="3.5" x2="10.2" y2="12.5"/><rect x="4.3" y="3.5" width="3" height="5" rx="0.6" fill="currentColor" stroke="none"/><rect x="8.7" y="3.5" width="3" height="5" rx="0.6" fill="currentColor" stroke="none"/></svg>`;
// Classic metronome — trapezoidal body + pendulum swung slightly right.
export const ICON_METRONOME = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 14h6l-1-11H6z"/><line x1="10.6" y1="3.2" x2="5.4" y2="13.5"/><circle cx="7" cy="10" r="0.9" fill="currentColor" stroke="none"/></svg>`;
// Question mark in a circle — opens the help/tips dialog.
export const ICON_HELP = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="6.4"/><path d="M6.1 6.2c0-1.1 0.9-2 1.9-2s1.9 0.9 1.9 2c0 1.2-1.9 1.5-1.9 2.8"/><circle cx="8" cy="11.6" r="0.55" fill="currentColor" stroke="none"/></svg>`;

export const HELP_TIPS = [
  "long-press a step to change its pitch, chord or velocity",
  "long-press a sample step to open the sample editor",
  "tap filter / env / fx / eq / comp / mod on a track to open it",
  "32 pattern slots per session: loop one, chain them, or arrange them",
  "swap engines mid-session from the track header dropdown",
  "save patches and reload them from any track",
  "share a session: tap share to copy a link",
];
// Undo / redo — an arrow curving back on itself, mirrored for redo. The two
// read as a pair at 14px, which is the whole job: nobody looks at these icons,
// they look for the direction.
export const ICON_UNDO = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3.2 4 3.2 7.6 6.8 7.6"/><path d="M3.9 7.1a5 5 0 1 1 .6 4.6"/></svg>`;
export const ICON_REDO = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="12.8 4 12.8 7.6 9.2 7.6"/><path d="M12.1 7.1a5 5 0 1 0-.6 4.6"/></svg>`;

// Painter's palette with four colored dots — paints when "on", greys when "off"
// (CSS handles the desaturation via aria-pressed).
export const ICON_PALETTE = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 1.5c-3.6 0-6.5 2.7-6.5 6S4.4 13.5 8 13.5c.9 0 1.5-.5 1.5-1.2 0-.5-.3-.9-.3-1.4 0-.7.6-1.2 1.3-1.2h1c2 0 3.5-1.4 3.5-3.3 0-2.7-3-4.9-7-4.9z" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="5" cy="5.2" r="1.05" fill="hsl(0 72% 56%)"/><circle cx="9.5" cy="3.8" r="1.05" fill="hsl(60 72% 56%)"/><circle cx="11.9" cy="6.6" r="1.05" fill="hsl(180 72% 56%)"/><circle cx="4.6" cy="9.2" r="1.05" fill="hsl(270 72% 56%)"/></svg>`;
// Download — arrow into a tray.
export const ICON_DOWNLOAD = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2v8"/><polyline points="5 7 8 10 11 7"/><path d="M2.5 13h11"/></svg>`;
// compact = one track open, the rest folded to rows (trackBar.js)
export const ICON_COMPACT = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2" width="12" height="5.5" rx="1"/><path d="M2 10.7h12M2 14h12"/></svg>`;
// bounce = render to audio; a compact waveform reads as "audio output"
export const ICON_BOUNCE = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M1.5 8h1.6M4.6 5.4v5.2M7 3v10M9.4 5.4v5.2M11.8 6.6v2.8M14.4 8h.1"/></svg>`;
// eight nodes round a ring with E(3,8) filled — the euclidean generator,
// drawn as the picture the algorithm is actually about
export const ICON_EUCLID = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.1" aria-hidden="true"><circle cx="8" cy="8" r="5.3" opacity="0.5"/><circle cx="8.00" cy="2.70" r="1.6" fill="currentColor" stroke="none"/><circle cx="11.75" cy="4.25" r="0.85" fill="currentColor" stroke="none" opacity="0.5"/><circle cx="13.30" cy="8.00" r="0.85" fill="currentColor" stroke="none" opacity="0.5"/><circle cx="11.75" cy="11.75" r="1.6" fill="currentColor" stroke="none"/><circle cx="8.00" cy="13.30" r="0.85" fill="currentColor" stroke="none" opacity="0.5"/><circle cx="4.25" cy="11.75" r="0.85" fill="currentColor" stroke="none" opacity="0.5"/><circle cx="2.70" cy="8.00" r="1.6" fill="currentColor" stroke="none"/><circle cx="4.25" cy="4.25" r="0.85" fill="currentColor" stroke="none" opacity="0.5"/></svg>`;

// A die showing five pips, two of them raised into notes — the chance generator:
// the throw, and what it decides. Five and not six so the middle pip can carry
// the stem without the face reading as a crowd.
export const ICON_CHANCE = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.1" aria-hidden="true"><rect x="2.2" y="2.2" width="11.6" height="11.6" rx="2.6" opacity="0.6"/><circle cx="5.3" cy="5.3" r="1.05" fill="currentColor" stroke="none"/><circle cx="10.7" cy="10.7" r="1.05" fill="currentColor" stroke="none"/><circle cx="5.3" cy="10.7" r="1.05" fill="currentColor" stroke="none" opacity="0.45"/><circle cx="10.7" cy="5.3" r="1.05" fill="currentColor" stroke="none" opacity="0.45"/><circle cx="8" cy="9.5" r="1.35" fill="currentColor" stroke="none"/><path d="M9.35 9.5V5.6" stroke-width="1.2"/></svg>`;

// two threads crossing over and under: weave
export const ICON_WEAVE = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><path d="M2 4.5c4 0 4 7 8 7 1.8 0 3-1 4-2"/><path d="M2 11.5c1.6 0 2.6-1.1 3.4-2.4M7.2 6C8 5.100 8.800 4.500 10 4.500c1.800 0 3 1 4 2" opacity="0.55"/></svg>`;

export const ICON_DICE = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="11" rx="2"/><circle cx="5.5" cy="5.5" r="0.9" fill="currentColor" stroke="none"/><circle cx="10.5" cy="5.5" r="0.9" fill="currentColor" stroke="none"/><circle cx="8"   cy="8"   r="0.9" fill="currentColor" stroke="none"/><circle cx="5.5" cy="10.5" r="0.9" fill="currentColor" stroke="none"/><circle cx="10.5" cy="10.5" r="0.9" fill="currentColor" stroke="none"/></svg>`;

// an XY pad with its crosshair and the finger on it — the macro pads button
export const ICON_MACRO = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><rect x="2" y="2" width="12" height="12" rx="2"/><line x1="10" y1="2.8" x2="10" y2="13.2" stroke-width="1" opacity="0.5"/><line x1="2.8" y1="6" x2="13.2" y2="6" stroke-width="1" opacity="0.5"/><circle cx="10" cy="6" r="1.8" fill="currentColor" stroke="none"/></svg>`;

// a 2x2 bank of pattern slots, one lit — the mobile session menu (pattern
// mode, switch, meter, repeats, dup, bounce)
export const ICON_SESSION = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2" width="5" height="5" rx="1" fill="currentColor"/><rect x="9" y="2" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/></svg>`;

// three horizontal fader tracks with staggered knobs — the mobile track menu
// (hosts the sound-shaping panels: filter/env/fx/eq/comp/mod/aut)
export const ICON_SLIDERS = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><line x1="2" y1="3.5" x2="14" y2="3.5"/><line x1="2" y1="8" x2="14" y2="8"/><line x1="2" y1="12.5" x2="14" y2="12.5"/><circle cx="10.5" cy="3.5" r="1.8" fill="currentColor" stroke="none"/><circle cx="5" cy="8" r="1.8" fill="currentColor" stroke="none"/><circle cx="11.5" cy="12.5" r="1.8" fill="currentColor" stroke="none"/></svg>`;

// staggered note bars — piano roll
export const ICON_ROLL = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true"><rect x="2" y="2.5" width="6" height="2.6" rx="1.3"/><rect x="7" y="6.7" width="7" height="2.6" rx="1.3"/><rect x="3.5" y="10.9" width="5" height="2.6" rx="1.3"/></svg>`;

// eraser — clear all steps on the track
export const ICON_CLEAR = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.6 2.9 2.9 8.6a1.3 1.3 0 0 0 0 1.8l2.7 2.7a1.3 1.3 0 0 0 1.8 0l5.7-5.7a1.3 1.3 0 0 0 0-1.8l-2.7-2.7a1.3 1.3 0 0 0-1.8 0z"/><line x1="5.7" y1="5.8" x2="10.2" y2="10.3"/><path d="M9.5 13.6h4"/></svg>`;

// Three stacked modules with an LED each — the fx rack, pedal-by-pedal, not
// generic sliders (that's ICON_SLIDERS, already the mobile "more" toggle).
export const ICON_FX = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2.3" width="12" height="3" rx="1"/><rect x="2" y="6.5" width="12" height="3" rx="1"/><rect x="2" y="10.7" width="12" height="3" rx="1"/><circle cx="5" cy="3.8" r="0.6" fill="currentColor" stroke="none"/><circle cx="5" cy="8" r="0.6" fill="currentColor" stroke="none"/><circle cx="5" cy="12.2" r="0.6" fill="currentColor" stroke="none"/></svg>`;

// A lowpass response: flat, then rolling off — the filter's own curve, not an
// abstract funnel.
export const ICON_FILTER = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 4h4c3 0 2 8 5 8h4"/></svg>`;

// A bar plus a duplicate mark — track-len-plus1 adds a bar by repeating what
// is there.
export const ICON_LEN_PLUS1 = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1.8" y="3" width="4" height="10" rx="0.6"/><path d="M11 5v6M8 8h6"/></svg>`;

// Two bars, the second one dashed away — track-len-half keeps the first half
// and drops the rest.
export const ICON_LEN_HALF = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1.5" y="4" width="6" height="8" rx="0.6" fill="currentColor" fill-opacity="0.3"/><rect x="8.5" y="4" width="6" height="8" rx="0.6" stroke-dasharray="2 1.6"/></svg>`;

// ---- state --------------------------------------------------------------

// The phone's quick row (render.js's applyQuickRow): the instrument's own
// controls, the mod matrix and the automation lanes, each opened as a modal.
// A dial for the instrument, a wave for the LFOs, a step lane for the lanes.
export const ICON_INSTRUMENT = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8.5" r="5.2"/><line x1="8" y1="8.5" x2="10.8" y2="5.2"/><line x1="2.2" y1="13.2" x2="3.6" y2="12.1" opacity="0.5"/><line x1="13.8" y1="13.2" x2="12.4" y2="12.1" opacity="0.5"/></svg>`;
export const ICON_MOD = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 8c1.6-5 3.2-5 4.8 0s3.2 5 4.8 0 3.2-5 4.4 0"/></svg>`;
export const ICON_AUT = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1.5" y="9" width="2.6" height="5" rx="0.5" fill="currentColor" stroke="none"/><rect x="5.3" y="5" width="2.6" height="9" rx="0.5" fill="currentColor" stroke="none"/><rect x="9.1" y="7" width="2.6" height="7" rx="0.5" fill="currentColor" stroke="none"/><rect x="12.9" y="2.5" width="2.6" height="11.5" rx="0.5" fill="currentColor" stroke="none"/></svg>`;
// The quick row's second line: a semitone down / up (a half-step arrow with
// its bar) and the pattern shifted a step earlier / later (a step grid with
// the arrow it moves in).
export const ICON_SEMI_DOWN = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="8" y1="2.5" x2="8" y2="12"/><polyline points="4.5 8.5 8 12 11.5 8.5"/><line x1="3" y1="14" x2="13" y2="14" opacity="0.5"/></svg>`;
export const ICON_SEMI_UP = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="8" y1="13.5" x2="8" y2="4"/><polyline points="4.5 7.5 8 4 11.5 7.5"/><line x1="3" y1="2" x2="13" y2="2" opacity="0.5"/></svg>`;
export const ICON_SHIFT_LEFT = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6.5" y="10" width="2.6" height="4" rx="0.5" fill="currentColor" stroke="none" opacity="0.5"/><rect x="10.3" y="10" width="2.6" height="4" rx="0.5" fill="currentColor" stroke="none" opacity="0.5"/><rect x="2.7" y="10" width="2.6" height="4" rx="0.5" fill="currentColor" stroke="none"/><line x1="12.5" y1="5.5" x2="3.5" y2="5.5"/><polyline points="6.5 2.5 3.5 5.5 6.5 8.5"/></svg>`;
export const ICON_SHIFT_RIGHT = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.7" y="10" width="2.6" height="4" rx="0.5" fill="currentColor" stroke="none" opacity="0.5"/><rect x="6.5" y="10" width="2.6" height="4" rx="0.5" fill="currentColor" stroke="none" opacity="0.5"/><rect x="10.3" y="10" width="2.6" height="4" rx="0.5" fill="currentColor" stroke="none"/><line x1="3.5" y1="5.5" x2="12.5" y2="5.5"/><polyline points="9.5 2.5 12.5 5.5 9.5 8.5"/></svg>`;
// The quick row's eq: five bands as sliders at their own heights.
export const ICON_EQ = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" aria-hidden="true"><line x1="3" y1="2.5" x2="3" y2="13.5" opacity="0.5"/><line x1="8" y1="2.5" x2="8" y2="13.5" opacity="0.5"/><line x1="13" y1="2.5" x2="13" y2="13.5" opacity="0.5"/><rect x="1.5" y="8.5" width="3" height="2.4" rx="0.6" fill="currentColor" stroke="none"/><rect x="6.5" y="4.5" width="3" height="2.4" rx="0.6" fill="currentColor" stroke="none"/><rect x="11.5" y="7" width="3" height="2.4" rx="0.6" fill="currentColor" stroke="none"/></svg>`;

// a bolt: the mobile live menu (master, cue, track, fill, mute scenes)
export const ICON_LIVE = `<svg class="sq-btn-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M9 1.8 3.6 9h3.9L6.8 14.2 12.4 7H8.5z"/></svg>`;
