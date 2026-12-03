// A search sent from a box, from the keypress until its answer is on screen. Enter must show at
// once that it was taken: the box draws its working line on the same frame, and the "Searching…"
// cover (features/shell/Searching) builds over the page while the search decides where to go and
// Ask reads the question. The cover holds back for its first beat, so a search answered at once
// never flashes it, and fades out rather than vanishing when the answer arrives.
import { useEffect, useRef, useState } from "react";
import { MOTION_MS } from "@bludhaven/ui/tokens/motion.stylex";
import { isLeaving } from "./pageLoad";

export interface Cover {
  /** The search as typed, echoed on the cover. */
  q: string;
  /** The step the search is on, as it reports it ("Finding the address…"). */
  step?: string;
  /** The answer is on screen and the cover is fading off it. */
  leaving?: boolean;
}

export interface Pending {
  /** The search on its way, while it has one. */
  cover: Cover | null;
  /** True from Enter until the answer is on screen: the box shows its working line. */
  busy: boolean;
  /** Enter was pressed on this text. */
  start: (q: string) => void;
  /** The step the search reports. */
  step: (text: string | null) => void;
  /** The search went to Ask: it is done when Ask's answer (or its error) is on screen, not before. */
  toAsk: () => void;
  /** The search opens another page in place: the cover stays until that page replaces this one. */
  hold: () => void;
  /** The search has decided. Unless Ask took it, its answer is on screen. */
  settle: () => void;
  /** The answer is on screen. */
  end: () => void;
}

/** Longest a cover stays up with no answer in sight; the panel under it carries on from there. */
const CAP_MS = 15_000;

export function usePending(): Pending {
  const [cover, setCover] = useState<Cover | null>(null);
  const at = useRef(0);
  const live = useRef(false);
  const asking = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const clear = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  const api = useRef<Omit<Pending, "cover" | "busy">>(null!);
  if (!api.current) {
    const end = () => {
      if (!live.current) return;
      // A full page load is on its way: the cover stays until that page draws.
      if (isLeaving()) return;
      live.current = false;
      asking.current = false;
      clear();
      // Never seen (it waits out its first beat before it shows): it goes at once.
      if (performance.now() - at.current < MOTION_MS.fade) return setCover(null);
      setCover((c) => (c ? { ...c, leaving: true } : c));
      timers.current.push(setTimeout(() => setCover(null), MOTION_MS.fade));
    };
    api.current = {
      start: (q) => {
        clear();
        at.current = performance.now();
        live.current = true;
        asking.current = false;
        setCover({ q });
        timers.current.push(setTimeout(end, CAP_MS));
      },
      step: (text) => setCover((c) => (c && !c.leaving ? { q: c.q, ...(text ? { step: text } : {}) } : c)),
      toAsk: () => {
        if (live.current) asking.current = true;
      },
      hold: () => {
        if (live.current) asking.current = true;
      },
      settle: () => {
        if (!asking.current) end();
      },
      end,
    };
  }
  // Back to this page from the history cache: the search it was leaving for is long done.
  useEffect(() => {
    const show = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      live.current = false;
      clear();
      setCover(null);
    };
    addEventListener("pageshow", show);
    return () => {
      removeEventListener("pageshow", show);
      clear();
    };
  }, []);
  return { cover, busy: !!cover && !cover.leaving, ...api.current };
}
