// A saved prompt put into what is being typed, and taken out again. No
// imports: test/promptText.test.js.

/** Where `text` stands in `box` as a piece of its own, between separators, or -1. */
function find(box, text, sep) {
  for (let at = box.indexOf(text); text && at >= 0; at = box.indexOf(text, at + 1)) {
    const end = at + text.length;
    if ((at === 0 || box.slice(0, at).endsWith(sep)) && (end === box.length || box.startsWith(sep, end))) return at;
  }
  return -1;
}

export const hasPrompt = (box, text, sep = "\n") => find(String(box).trim(), text, sep) >= 0;

/** `box` with `text` added to the end, or taken out when it is there. */
export function togglePrompt(box, text, sep = "\n") {
  const now = String(box).trim(), at = find(now, text, sep);
  if (at < 0) return now ? `${now}${sep}${text}` : text;
  const before = now.slice(0, at), after = now.slice(at + text.length);
  return after ? before + after.slice(sep.length) : before.slice(0, Math.max(0, before.length - sep.length));
}
