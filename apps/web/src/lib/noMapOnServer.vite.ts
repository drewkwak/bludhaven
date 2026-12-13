// The map engine on the server is a stub. MapLibre (about 1.2 MB) draws in the browser only:
// packages/map/RentMap reads `location` as it loads, and only a client effect imports it. Without
// this the server bundle carried it anyway, and a bigger Worker script is slower to start cold.
// Plain Node: vite.config imports it.
import type { Plugin } from "vite";

export const MAP_STUB = "\0maplibre-server-stub";

/** The stub's id for an import in the given build environment, or undefined to resolve it as usual. */
export const mapStubFor = (id: string, environment: string) =>
  id === "maplibre-gl" && environment === "ssr" ? MAP_STUB : undefined;
/** The stub's source, for its id. */
export const mapStubSource = (id: string) => (id === MAP_STUB ? "export default {};" : undefined);

export function noMapOnServer(): Plugin {
  return {
    name: "bludhaven:no-map-on-server",
    enforce: "pre",
    resolveId(id) {
      return mapStubFor(id, this.environment.name);
    },
    load: mapStubSource,
  };
}
