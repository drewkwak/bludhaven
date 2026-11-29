import { useNavigate } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import {
  parseSearch,
  serializeSearch,
  type ViewSearch,
} from "@bludhaven/schema";
import type { Boot } from "./boot";
import { Workspace } from "../features/shell/Workspace";
import { BootContext } from "../features/timeline/events";

/** Dragging and panning replace history; committing a selection, query, lens or layout pushes. */
export function WorkspacePage({
  boot,
  raw,
}: {
  boot: Boot;
  raw: Record<string, unknown>;
}) {
  const navigate = useNavigate();
  const search = useMemo(() => parseSearch(raw), [raw]);
  const nav = useCallback(
    (patch: Partial<ViewSearch>, opts?: { push?: boolean }) => {
      void navigate({
        to: ".",
        search: (prev: Record<string, unknown>) =>
          serializeSearch({ ...parseSearch(prev), ...patch }),
        replace: !opts?.push,
        resetScroll: false,
      } as never);
    },
    [navigate],
  );
  return (
    <BootContext.Provider value={boot}>
      <Workspace boot={boot} search={search} nav={nav} />
    </BootContext.Provider>
  );
}
