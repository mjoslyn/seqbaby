"use client";

import { useState } from "react";
import { keepPrompt } from "./savedPrompts";
import { hasPrompt, togglePrompt } from "./promptText.js";
import styles from "@/app/ui.module.css";

// The account's saved prompts over a compose box: a chip puts its words in the
// box, and takes them out again. The last button saves what the box says, or
// forgets it when that is a saved one.
export default function PromptChips({
  saved,
  value,
  onChange,
  disabled = false,
  sep = "\n",
}: {
  saved: string[];
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  /** What stands between two in this box: a line, or ", " where there is only one. */
  sep?: string;
}) {
  const [error, setError] = useState("");
  const text = value.trim();
  // As it reads in this box: a one-line box has no line breaks to show.
  const shown = (p: string) => p.replace(/\s*\n\s*/g, sep);
  const known = saved.find((p) => p === text || shown(p) === text);
  if (!saved.length && !text) return null;
  return (
    <div className={`${styles.grooveChips} ${styles.promptChips}`} role="group" aria-label="saved prompts">
      {saved.length > 0 && <span className={styles.grooveRecentLabel}>saved</span>}
      {saved.map((p) => {
        const on = hasPrompt(value, shown(p), sep);
        return (
          <button
            key={p}
            type="button"
            className={`${styles.grooveChip} ${styles.promptChip} ${on ? styles.grooveChipOn : ""}`}
            title={p}
            aria-pressed={on}
            disabled={disabled}
            onClick={() => onChange(togglePrompt(value, shown(p), sep))}
          >
            {p}
          </button>
        );
      })}
      {text && (
        <button
          type="button"
          className={`${styles.grooveChip} ${styles.promptSave}`}
          disabled={disabled}
          title={known ? "take this off your saved prompts" : "keep these words to use again, here and on the FM-1"}
          onClick={async () => setError(await keepPrompt(known ?? text, !known))}
        >
          {known ? "forget prompt" : "+ save prompt"}
        </button>
      )}
      {error && <span className={styles.grooveRecentLabel} role="alert">{error}</span>}
    </div>
  );
}
