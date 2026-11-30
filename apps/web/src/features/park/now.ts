// New York's wall clock for the street cleaning answers, re-read every half minute.
import { useEffect, useState } from "react";
import { nyTime, type NyTime } from "../../lib/asp";

const TICK_MS = 30_000;
/** New York's wall clock, re-read every half minute (null until mounted, so the server render has none). */
export function useNyNow(on = true): NyTime | null {
  const [now, setNow] = useState<NyTime | null>(null);
  useEffect(() => {
    if (!on) return;
    const read = () => setNow(nyTime(new Date()));
    read();
    const id = setInterval(read, TICK_MS);
    // A phone woken after an hour shows the hour it is now, not the one it slept at.
    const back = () => !document.hidden && read();
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", back);
    };
  }, [on]);
  return now;
}
