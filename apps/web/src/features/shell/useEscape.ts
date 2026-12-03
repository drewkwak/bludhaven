// Escape closes what was opened last, and only that: a station card over the parking key closes the
// card, the next Escape the key's answer. Each open layer (a map card, a sheet pulled up, a popover)
// registers here while it is open; one listener, in the capture phase, hands the key to the newest
// and marks it handled, so the command line behind doesn't also clear the question.
import { useEffect, useRef } from "react";

const stack: { current: () => void }[] = [];

function onKey(e: KeyboardEvent) {
  if (e.key !== "Escape" || e.defaultPrevented || !stack.length) return;
  // An open modal dialog (a camera's big view) closes itself first; the layer behind it waits.
  if (document.querySelector("dialog[open]")) return;
  e.preventDefault();
  stack[stack.length - 1]!.current();
}

/** While `open`, Escape calls `close`, unless something opened after it is still open. */
export function useEscape(open: boolean, close: () => void) {
  const ref = useRef(close);
  ref.current = close;
  useEffect(() => {
    if (!open) return;
    const entry = { current: () => ref.current() };
    if (!stack.length) addEventListener("keydown", onKey, true);
    stack.push(entry);
    return () => {
      stack.splice(stack.indexOf(entry), 1);
      if (!stack.length) removeEventListener("keydown", onKey, true);
    };
  }, [open]);
}
