// A story's page view, apart from story.server.ts so it can be tested without the pages.
import type { StoryPath } from "./paths";

/**
 * The story's own page view and where the visit came from, sent once the page loads, since a story
 * runs outside the app and its beacon (features/analytics). The same rules as from.ts: the
 * referring host only, "direct" with no referrer, nothing for a page reached from this site. The
 * server drops it for internal visits like any other beacon.
 */
export const storyBeacon = (path: StoryPath) =>
  `<script>(()=>{try{var r=document.referrer,f,h;` +
  `if(/[?&]from=ig(?:&|$)/.test(location.search))f="ig";else if(!r)f="direct";` +
  `else{h=new URL(r).hostname.toLowerCase().replace(/^www\\./,"").replace(/^(?:l|lm|m)\\.(instagram|facebook)\\.com$/,"$1.com");` +
  `if(/^[a-z0-9.-]{1,43}$/.test(h)&&h!==location.hostname.toLowerCase().replace(/^www\\./,""))f="site:"+h}` +
  `var e=[{k:"view",x:${JSON.stringify(path)}}];if(f)e.push({k:"from",x:f});` +
  `navigator.sendBeacon("/api/v1/events",JSON.stringify({p:"/s/:id",d:matchMedia("(max-width: 899.98px)").matches?"phone":"desktop",e:e}))` +
  `}catch(_){}})()</script>`;
