import { useNavigate } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { parseSearch, serializeSearch, type ViewSearch } from "@bludhaven/schema";
import type { Boot } from "./boot";
import { nextSearch } from "./viewState";
import { Workspace } from "../features/shell/Workspace";
import { BootContext } from "../features/timeline/events";
import { VIA } from "./handoff";

/** Dragging and panning replace history; committing a selection, query, lens or layout pushes. */
export function WorkspacePage({ boot, raw }: { boot: Boot; raw: Record<string, unknown> }) {
  const navigate = useNavigate();
  const search = useMemo(() => parseSearch(raw), [raw]);
  const nav = useCallback(
    (patch: Partial<ViewSearch>, opts?: { push?: boolean; fresh?: boolean }) => {
      void navigate({
        to: ".",
        // A new question (fresh) replaces the view; anything else refines it (lib/viewState).
        search: (prev: Record<string, unknown>) => serializeSearch(nextSearch(parseSearch(prev), patch, opts?.fresh)),
        replace: !opts?.push,
        // The hash carries what a shared link shows beside the view (#hk= help kinds, #hn= the named
        // place): panning or picking keeps it, read from the address bar because it is also set there
        // directly. A new question starts without it.
        ...(opts?.fresh ? {} : { hash: () => location.hash.replace(/^#/, "") }),
        resetScroll: false,
      } as never);
    },
    [navigate],
  );
  return (
    <BootContext.Provider value={boot}>
      <Workspace boot={boot} search={search} nav={nav} handoff={raw[VIA] === "page"} />
    </BootContext.Provider>
  );
}
