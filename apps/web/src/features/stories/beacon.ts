// A story's page view, apart from story.server.ts so it can be tested without the pages.
import type { StoryPath } from "./paths";

/**
 * The story's own page view and where the visit came from, sent once the page loads, since a story
 * runs outside the app and its beacon (features/analytics). The same rules as from.ts: the
 * referring host only, "direct" with no referrer, nothing for a page reached from this site. The
 * server drops it for internal visits like any other beacon. Both carry the tab's visit id, the
 * same one the app keeps (analytics/track.ts): new when this load starts a visit.
 */
export const storyBeacon = (path: StoryPath) =>
  `<script>(()=>{try{var r=document.referrer,f,h;` +
  `if(/[?&]from=ig(?:&|$)/.test(location.search))f="ig";else if(!r)f="direct";` +
  `else{h=new URL(r).hostname.toLowerCase().replace(/^www\\./,"").replace(/^(?:l|lm|m)\\.(instagram|facebook)\\.com$/,"$1.com");` +
  `if(/^[a-z0-9.-]{1,43}$/.test(h)&&h!==location.hostname.toLowerCase().replace(/^www\\./,""))f="site:"+h}` +
  `var v;try{v=sessionStorage.getItem("bh_v")}catch(_){}` +
  `if(f||!v||!/^[a-f0-9]{16}$/.test(v)){v=Array.from(crypto.getRandomValues(new Uint8Array(8)),function(b){return b.toString(16).padStart(2,"0")}).join("");try{sessionStorage.setItem("bh_v",v)}catch(_){}}` +
  `var e=[{k:"view",x:${JSON.stringify(path)},qid:v}];if(f)e.push({k:"from",x:f,qid:v});` +
  `navigator.sendBeacon("/api/v1/events",JSON.stringify({p:"/s/:id",d:matchMedia("(max-width: 899.98px)").matches?"phone":"desktop",e:e}))` +
  `}catch(_){}})()</script>`;
