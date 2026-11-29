import type { KeyboardEvent } from "react";

/**
 * Keyboard activation for an element that acts like a button but can't be one (a clickable table
 * row): Enter and Space both run it, as they would on a button.
 */
export const onActivate = (run: () => void) => (e: KeyboardEvent) => {
  if (e.target !== e.currentTarget) return;
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    run();
  }
};
