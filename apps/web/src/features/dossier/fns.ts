// Server functions for the place pages. The handlers run on the server only; the client bundle
// keeps a fetch stub.
import { createServerFn } from "@tanstack/react-start";
import { loadPlace } from "./data.server";
import { placeSeo } from "../seo/pages";
import { currentSite } from "../seo/site.server";
import type { PlaceKind } from "./types";

export const getPlace = createServerFn({ method: "GET" })
  .validator((d: { kind: PlaceKind; id: string }) => d)
  .handler(async ({ data }) => {
    try {
      const v = await loadPlace(data.kind, data.id);
      return {
        ok: true as const,
        v,
        ...("missing" in v ? {} : { seo: placeSeo(currentSite(), v) }),
      };
    } catch (e) {
      return { ok: false as const, error: String(e) };
    }
  });
