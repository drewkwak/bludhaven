// Server function for the guide pages' citywide building lists.
import { createServerFn } from "@tanstack/react-start";
import { BOROUGH, json, manifest } from "../dossier/data.server";
import type { TopLots } from "../../lib/topLots";
import { guideOf } from "./rows";

export const getGuide = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const m = await manifest("buildings");
    const top = m?.files?.top ? await json<TopLots>(m.files.top) : undefined;
    return m && top ? guideOf(top, m.headline, BOROUGH) : null;
  } catch {
    return null;
  }
});
