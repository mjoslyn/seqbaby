export function isMobileDevice() {
  try {
    if (window.matchMedia?.("(pointer: coarse)").matches) return true;
  } catch {}
  return (navigator.maxTouchPoints || 0) > 0 || window.innerWidth <= 768;
}
// The phone LAYOUT, as distinct from a touch device (isMobileDevice): the
// breakpoint the stylesheet's mobile block is keyed on, so render.js's quick
// row, the fx button's phone behaviour and the stylesheet always agree about
// what a phone is. A touchscreen laptop at full width is not one.
// A phone on its side is still a phone: too short for the desktop's pinned
// bars, whatever its width. The stylesheet's mobile blocks use this query.
export const PHONE_QUERY = "(max-width: 768px), (max-height: 500px) and (pointer: coarse)";
export const PHONE_MQ = typeof window !== "undefined" && window.matchMedia
  ? window.matchMedia(PHONE_QUERY)
  : null;
export function isPhoneLayout() { return !!PHONE_MQ?.matches; }
export function setStatus(msg, isErr = false) {
  const el = document.getElementById("status");
  el.textContent = msg;
  el.classList.toggle("is-err", isErr);
}

