// The scheduler (staging): Cron Triggers that start refresh.yml and, at RELEASE_CRON, the daily
// production release. See wrangler.jsonc.
// A failure throws, so it shows as a failed invocation in the Worker's Cron Events and logs.
import { refresh, release, type RefreshEnv } from "./dispatch";

export default {
  async scheduled(event: ScheduledController, env: RefreshEnv & { RELEASE_CRON?: string }) {
    const run = event.cron === env.RELEASE_CRON ? release : refresh;
    const out = await run(env, new Date(event.scheduledTime));
    console.log(JSON.stringify({ cron: event.cron, ...out }));
  },
  fetch: () => new Response("not found", { status: 404 }),
};
