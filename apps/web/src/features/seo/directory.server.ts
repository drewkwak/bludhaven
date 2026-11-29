// Reads the place index for the /places directory: through the place pages' isolate cache, so a
// second visit reads nothing (the index is a hashed file; only the root manifest is re-read, once
// a minute).
import { places } from "../dossier/data.server";
import type { Places } from "../../lib/data";

export const loadPlacesIndex = (): Promise<Places | undefined> => places();
