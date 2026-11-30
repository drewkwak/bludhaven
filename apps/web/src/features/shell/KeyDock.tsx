// One place on the map for every overlay's key (subway, traffic cameras, street cleaning): its
// bottom-right corner, stacked one above the other. Each key used to pin itself to that same corner,
// so with two overlays on the second covered the first. The map (Stage) renders the dock; a key
// wrapped in <Docked> lands in it, in the order the overlays turned on.
import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

export const KeyDockContext = createContext<HTMLElement | null>(null);

/** Puts a key in the map's key dock; renders nothing until the dock is on the page. */
export function Docked({ children }: { children: ReactNode }) {
  const dock = useContext(KeyDockContext);
  return dock ? createPortal(children, dock) : null;
}
