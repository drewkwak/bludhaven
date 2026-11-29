// The refresh scheduler (staging): a Cron Trigger that starts refresh.yml. See wrangler.jsonc.
// A failure throws, so it shows as a failed invocation in the Worker's Cron Events and logs.
import { refresh, type RefreshEnv } from "./dispatch";

export default {
  async scheduled(event: ScheduledController, env: RefreshEnv) {
    const out = await refresh(env, new Date(event.scheduledTime));
    console.log(JSON.stringify({ cron: event.cron, ...out }));
  },
  fetch: () => new Response("not found", { status: 404 }),
};
