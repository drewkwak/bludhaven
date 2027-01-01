/** Socrata view metadata and the retry wrapper the pipeline's downloads share. */
import { config } from "../../config";
import { log } from "../../log";
import { within } from "../../publish/store";

/**
 * A request and its body read, tried again with backoff. The timeout covers the body too, so a
 * server that sends headers and then stalls, or drops the connection, retries instead of ending
 * the run (lotfacts publishes, Nov 30: a FEMA timeout at 5:00 and an ECONNRESET on cmjf-yawu).
 */
export async function patiently<T>(
  what: string,
  timeoutMs: number,
  fn: (signal: AbortSignal) => Promise<T>,
  { attempts = 5, wait = 3000 } = {},
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      // Our own timer as well, a little later: on Dec 31 a pull sat here for two hours and the signal never ended it.
      return await within(timeoutMs * 1.1, () => fn(AbortSignal.timeout(timeoutMs)));
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      if (attempt >= attempts - 1) throw new Error(`${what}: ${why}`);
      log(`${what}: ${why}; trying again`);
      await Bun.sleep(wait * 2 ** attempt);
    }
  }
}

/** The response, or an error that patiently() retries. */
export const ok = (res: Response) => {
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
};

/**
 * A Socrata view's metadata (`/api/views/<id>.json`), retried. A bare fetch here ended the asp
 * publish on an ECONNRESET after 16 minutes (Nov 30), so every set reads metadata through this.
 */
export function viewMeta<T = { rowsUpdatedAt: number }>(
  id: string,
  domain: string = config.socrata.domain,
): Promise<T> {
  const headers: Record<string, string> = config.socrata.appToken ? { "X-App-Token": config.socrata.appToken } : {};
  return patiently(
    `${id} metadata`,
    60_000,
    async (signal) => (await ok(await fetch(`${domain}/api/views/${id}.json`, { headers, signal })).json()) as T,
  );
}
