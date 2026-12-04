// The longest of a few placeholders that fits the input as drawn, so a narrow box (a phone, a small
// laptop) shows a whole short hint rather than a long one cut off mid-word. The first render uses the
// first choice, so the server's page and the first client render agree; the fit follows on mount and
// on every resize of the box.
import { useLayoutEffect, useState, type RefObject } from "react";

let ctx: CanvasRenderingContext2D | null | undefined;

export function useFitPlaceholder(ref: RefObject<HTMLInputElement | null>, choices: string[]): string {
  const [i, setI] = useState(0);
  const key = choices.join("\u0000");
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const fit = () => {
      ctx ??= document.createElement("canvas").getContext("2d");
      if (!ctx) return;
      const st = getComputedStyle(el);
      ctx.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
      const room = el.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight) - 2;
      const at = choices.findIndex((c) => ctx!.measureText(c).width <= room);
      setI(at < 0 ? choices.length - 1 : at);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, key]);
  return choices[Math.min(i, choices.length - 1)]!;
}
