export type { AreaState, MapOptions, StackLayer, TileLayer } from "./RentMap";
/** MapLibre stays out of the first view: callers import this on idle. */
export const loadRentMap = () => import("./RentMap").then((m) => m.RentMap);
