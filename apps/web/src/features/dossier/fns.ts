// Server functions for the place pages. The handlers run on the server only; the client bundle
// keeps a fetch stub.
import { createServerFn } from "@tanstack/react-start";
import { loadPlace } from "./data.server";
import type { PlaceKind } from "./types";

export const getPlace = createServerFn({ method: "GET" })
  .validator((d: { kind: PlaceKind; id: string }) => d)
  .handler(async ({ data }) => {
    try {
      return { ok: true as const, v: await loadPlace(data.kind, data.id) };
    } catch (e) {
      return { ok: false as const, error: String(e) };
    }
  });
