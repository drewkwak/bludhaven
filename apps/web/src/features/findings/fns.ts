// Server functions for the findings pages; the client bundle keeps a fetch stub.
import { createServerFn } from "@tanstack/react-start";
import { isFindingId } from "@bludhaven/schema/finding";
import { loadFindingPage, loadFindings } from "./data.server";

export const getFindings = createServerFn({ method: "GET" }).handler(
  async () => {
    try {
      return { ok: true as const, v: await loadFindings() };
    } catch (e) {
      return { ok: false as const, error: String(e) };
    }
  },
);

export const getFinding = createServerFn({ method: "GET" })
  .validator((d: { id: string }) => d)
  .handler(async ({ data }) => {
    if (!isFindingId(data.id)) return { ok: true as const, v: null };
    try {
      return { ok: true as const, v: await loadFindingPage(data.id) };
    } catch (e) {
      return { ok: false as const, error: String(e) };
    }
  });
