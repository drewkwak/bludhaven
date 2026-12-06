import { useNavigate, useRouter } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { parseSearch, serializeSearch, type ViewSearch } from "@bludhaven/schema";
import type { Boot } from "./boot";
import { nextSearch } from "./viewState";
import { Workspace } from "../features/shell/Workspace";
import { BootContext } from "../features/timeline/events";
import { VIA } from "./handoff";
import { withoutRetired } from "./overlays";

/** Dragging and panning replace history; committing a selection, query, lens or layout pushes. */
export function WorkspacePage({ boot, raw }: { boot: Boot; raw: Record<string, unknown> }) {
  const navigate = useNavigate();
  const router = useRouter();
  const search = useMemo(() => withoutRetired(parseSearch(raw)), [raw]);
  const nav = useCallback(
    (patch: Partial<ViewSearch>, opts?: { push?: boolean; fresh?: boolean }) => {
      // Once a page has been opened from here (a building's section, a study), the workspace is
      // leaving: a late view change (the camera settling, a card closing) would rewrite that page's
      // link with the workspace's fields, dropping its own (the building's ?a=, the address asked).
      if (router.latestLocation.pathname !== "/") return;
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
    [navigate, router],
  );
  return (
    <BootContext.Provider value={boot}>
      <Workspace boot={boot} search={search} nav={nav} handoff={raw[VIA] === "page"} />
    </BootContext.Provider>
  );
}
