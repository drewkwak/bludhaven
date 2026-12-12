// Light and dark (Dec 2026). The page follows the device's setting until the reader picks one with
// the theme switch; the pick is a first-party cookie, so the server writes it on <html> and the first
// paint is already right. CSS does the rest: every color token is a light-dark() pair resolved by
// <html>'s color-scheme ("light dark" when following the device). Canvas and the map take plain
// colors, so they read the scheme here and redraw when it changes.
import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { createServerFn } from "@tanstack/react-start";
import { readThemeCookie } from "./theme.server";
import { PALETTES, type Palette, type Scheme } from "@bludhaven/ui/tokens/ink";
import { fade } from "./viewTransition";

export type { Scheme };
/** What the reader picked; null follows the device. */
export type ThemePick = Scheme | null;

export const THEME_COOKIE = "theme";
const LIGHT_QUERY = "(prefers-color-scheme: light)";
export const asPick = (v: unknown): ThemePick => (v === "light" || v === "dark" ? v : null);

/** The reader's pick, read from the request's cookie on the server. */
export const getThemePick = createServerFn({ method: "GET" }).handler(async () =>
  asPick(readThemeCookie(THEME_COOKIE)),
);

const deviceScheme = (): Scheme =>
  typeof matchMedia !== "undefined" && matchMedia(LIGHT_QUERY).matches ? "light" : "dark";

/** The scheme on screen, outside React (canvas and map code called from effects). Dark on the server. */
export function currentScheme(): Scheme {
  if (typeof document === "undefined") return "dark";
  return asPick(document.documentElement.dataset.theme) ?? deviceScheme();
}

function subscribeDevice(cb: () => void) {
  if (typeof matchMedia === "undefined") return () => {};
  const q = matchMedia(LIGHT_QUERY);
  q.addEventListener("change", cb);
  return () => q.removeEventListener("change", cb);
}

type Ctx = { pick: ThemePick; setPick: (p: ThemePick) => void };
const ThemeContext = createContext<Ctx>({ pick: null, setPick: () => {} });

/** Holds the pick for the page; <html> reads it for its data-theme (routes/__root.tsx). */
export function ThemeProvider({ initial, children }: { initial: ThemePick; children: (pick: ThemePick) => ReactNode }) {
  const [pick, set] = useState<ThemePick>(initial);
  const setPick = useCallback((p: ThemePick) => {
    // A year; a pick that matches the device clears the cookie, so the page follows the device again.
    document.cookie = p
      ? `${THEME_COOKIE}=${p}; path=/; max-age=31536000; samesite=lax`
      : `${THEME_COOKIE}=; path=/; max-age=0; samesite=lax`;
    // Set at once, before React's next render, so canvas code that reads currentScheme() agrees.
    if (p) document.documentElement.dataset.theme = p;
    else delete document.documentElement.dataset.theme;
    set(p);
  }, []);
  const value = useMemo(() => ({ pick, setPick }), [pick, setPick]);
  return createElement(ThemeContext.Provider, { value }, children(pick));
}

/** The reader's own pick, or null while the page follows the device. */
export const useThemePick = (): ThemePick => useContext(ThemeContext).pick;

/** The scheme on screen. While a page hydrates it is the server's guess (the pick, or dark). */
export function useScheme(): Scheme {
  const { pick } = useContext(ThemeContext);
  const device = useSyncExternalStore(subscribeDevice, deviceScheme, () => "dark" as Scheme);
  return pick ?? device;
}

/** The plain colors for the scheme on screen, for canvas and the map. */
export const usePalette = (): Palette => PALETTES[useScheme()];

/** The switch: flips the scheme on screen; landing on the device's own setting follows the device again. */
export function useThemeSwitch(): { scheme: Scheme; flip: () => void } {
  const { setPick } = useContext(ThemeContext);
  const scheme = useScheme();
  const flip = useCallback(() => {
    const next: Scheme = scheme === "light" ? "dark" : "light";
    // The whole screen crossfades to the other theme (lib/viewTransition): the new colors are drawn
    // inside the transition, so the change is in the DOM before the browser takes the new picture.
    void fade("theme", () => flushSync(() => setPick(next === deviceScheme() ? null : next)));
  }, [scheme, setPick]);
  return { scheme, flip };
}

/** A server-drawn picture's markup (tokens/ink svgPaint with no pick) pinned to the reader's pick. */
export const themedSvg = (svg: string, pick: ThemePick): string =>
  pick ? svg.replace("svg{color-scheme:light dark}", `svg{color-scheme:${pick}}`) : svg;

/** A server-drawn picture's URL for the reader's pick (`th=`); with no pick the picture follows the device itself. */
export const themedSrc = (src: string, pick: ThemePick): string =>
  pick ? `${src}${src.includes("?") ? "&" : "?"}th=${pick}` : src;
