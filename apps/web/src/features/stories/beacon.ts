// A story's page view, apart from story.server.ts so it can be tested without the pages.
import type { EventLang } from "@bludhaven/schema";
import type { StoryPath } from "./paths";

/**
 * The story's own page view and where the visit came from, sent once the page loads, since a story
 * runs outside the app and its beacon (features/analytics). The same rules as from.ts: the
 * referring host only, "direct" with no referrer, nothing for a page reached from this site. The
 * server drops it for internal visits like any other beacon. Both carry the tab's visit id, the
 * same one the app keeps (analytics/track.ts): new when this load starts a visit. Then, once, how
 * the story was read (C12 "read": path, seconds in view, depth in steps of 10). `lang`: the page's
 * own language, for a translated story served at /<lang>/s/<slug> (its view still names the English path).
 */
export const storyBeacon = (path: StoryPath, lang: EventLang = "en") =>
  `<script>(()=>{try{var r=document.referrer,f,h;` +
  `if(/[?&]from=ig(?:&|$)/.test(location.search))f="ig";else if(!r)f="direct";` +
  `else{h=new URL(r).hostname.toLowerCase().replace(/^www\\./,"").replace(/^(?:l|lm|m)\\.(instagram|facebook)\\.com$/,"$1.com");` +
  `if(/^[a-z0-9.-]{1,43}$/.test(h)&&h!==location.hostname.toLowerCase().replace(/^www\\./,""))f="site:"+h}` +
  `var v;try{v=sessionStorage.getItem("bh_v")}catch(_){}` +
  `if(f||!v||!/^[a-f0-9]{16}$/.test(v)){v=Array.from(crypto.getRandomValues(new Uint8Array(8)),function(b){return b.toString(16).padStart(2,"0")}).join("");try{sessionStorage.setItem("bh_v",v)}catch(_){}}` +
  `var e=[{k:"view",x:${JSON.stringify(path)},qid:v}];if(f)e.push({k:"from",x:f,qid:v});` +
  `var dv=matchMedia("(max-width: 899.98px)").matches?"phone":"desktop",B=function(e){navigator.sendBeacon("/api/v1/events",JSON.stringify({p:"/s/:id",d:dv,l:${JSON.stringify(lang)},e:e}))};B(e);` +
  // How it was read: whole seconds in view and the farthest point seen, in tenths of the page, sent
  // once, the first time the page is hidden (the reader leaves, switches apps or closes the tab).
  `var ms=0,at=document.visibilityState==="visible"?Date.now():0,m=0,done=0,` +
  `D=function(){var H=document.documentElement.scrollHeight;m=Math.max(m,H>0?Math.min(100,Math.floor((scrollY+innerHeight+4)/H*10)*10):100)},` +
  `L=function(){if(done)return;done=1;if(at)ms+=Date.now()-at;D();` +
  `B([{k:"read",x:${JSON.stringify(path)}+":"+Math.min(1800,Math.round(ms/1000))+":"+m,qid:v}])};` +
  `addEventListener("scroll",D,{passive:true});addEventListener("load",D);D();addEventListener("pagehide",L);` +
  `document.addEventListener("visibilitychange",function(){if(document.visibilityState==="hidden")L()})` +
  `}catch(_){}})()</script>`;
