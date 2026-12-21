// When a set was last built. Every scheduled refresh is started the same way as one started by hand
// (workflow_dispatch), so "weekly" is decided by the set's own age, never by the day or the trigger.
import { PUB, readControl } from "./publish";
import type { Store } from "./store";

/** Days since the dataset's live version was built; undefined when it has never been published. */
export async function builtDaysAgo(store: Store, dataset: string, now = Date.now()): Promise<number | undefined> {
  const ctl = await readControl(store, dataset);
  const b = ctl ? await store.get(`${PUB}manifests/${dataset}/${ctl.current}.json`) : undefined;
  const at = b
    ? Date.parse((JSON.parse(new TextDecoder().decode(b)) as { refreshed_at?: string }).refreshed_at ?? "")
    : Number.NaN;
  return Number.isFinite(at) ? (now - at) / 86_400_000 : undefined;
}

/** Whether a set that is rebuilt every `days` days is due. Half a day of slack keeps it on the same weekday. */
export async function isDue(store: Store, dataset: string, days: number, now = Date.now()) {
  const age = await builtDaysAgo(store, dataset, now);
  return age === undefined || age > days - 0.5;
}
