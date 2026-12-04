// The page's own scripts start after its first paint. The server-rendered page is complete without
// them; when the bundle (about 300 KB compressed) was fetched and run first, it shared the network with
// the stylesheet and the map picture, and its evaluation held the first paint back. Now the browser
// paints, then fetches the bundle with every chunk the router named in parallel, as the preload
// links did, and hydrates. Applied to built pages in server.ts.

/** At most this long before the scripts start when no frame comes (a tab opened in the background). */
export const PAINT_FIRST_MAX_MS = 500;

/** At most this long after the scripts load that a form sent before the app took over is held. */
export const HOLD_MAX_MS = 10_000;

/**
 * The inline script that replaces `<script type="module" src>`: once the page's lead picture (the one
 * marked fetchpriority=high) is painted, or with no such picture once the page has painted content,
 * preload the chunks and import the entry. Never later than PAINT_FIRST_MAX_MS. Only hashed same-site paths are accepted, so nothing a page says can
 * reach it.
 */
export function paintFirstScript(entry: string, preloads: string[], nonce: string): string | undefined {
  const ok = (p: string) => /^\/assets\/[\w.-]+\.js$/.test(p);
  if (!ok(entry)) return undefined;
  const list = JSON.stringify([...new Set(preloads.filter(ok))]);
  return (
    `(()=>{let d=0;const go=()=>{if(d++)return;for(const h of ${list}){const l=document.createElement("link");` +
    `l.rel="modulepreload";l.href=h;l.nonce=${JSON.stringify(nonce)};document.head.append(l)}` +
    `import(${JSON.stringify(entry)}).then(()=>{t=Date.now()},()=>{t=1})};` +
    // A form sent before the app has taken over that form (Enter typed during the first second) is
    // held, then sent again once React has hydrated it (it carries React's props), so its own handler
    // answers it instead of a plain page load. After HOLD_MAX_MS from the scripts' arrival, or if
    // they fail to load, it is sent as a plain form.
    `let t=0,ti=0;const ok=new WeakSet(),held=[],hyd=f=>Object.keys(f).some(k=>k.startsWith("__reactProps$"));` +
    `const tick=()=>{ti=0;const late=t>0&&Date.now()-t>${HOLD_MAX_MS};for(const f of held.splice(0)){if(!f.isConnected)continue;` +
    `if(hyd(f)||late){if(!hyd(f))ok.add(f);requestAnimationFrame(()=>f.requestSubmit())}else held.push(f)}if(held.length)ti=setTimeout(tick,50)};` +
    `addEventListener("submit",e=>{const f=e.target;if(!(f instanceof HTMLFormElement)||ok.has(f)||hyd(f))return;` +
    `e.preventDefault();e.stopPropagation();held.includes(f)||held.push(f);ti||(ti=setTimeout(tick,50))},true);` +
    `const w=()=>requestAnimationFrame(()=>setTimeout(go,0));` +
    `const p=()=>{if(performance.getEntriesByName("first-contentful-paint").length)w();` +
    `else try{new PerformanceObserver((l,o)=>{if(l.getEntriesByName("first-contentful-paint").length){o.disconnect();w()}}).observe({type:"paint"})}catch{w()}};` +
    `const i=document.querySelector("img[fetchpriority=high]");` +
    // The picture counts once it is painted (its largest-contentful-paint entry), not when it arrives:
    // a large SVG takes a while to draw. Where that entry isn't reported, once it is decoded.
    `if(!i)p();else try{new PerformanceObserver((l,o)=>{if(l.getEntries().some(x=>x.element===i)){o.disconnect();w()}})` +
    `.observe({type:"largest-contentful-paint",buffered:true})}catch{i.decode().then(p,p)}` +
    `setTimeout(go,${PAINT_FIRST_MAX_MS})})()`
  );
}

/** Rewrites a built page so its scripts start after the first paint (see above). */
export function paintFirst(rw: HTMLRewriter, nonce: string): HTMLRewriter {
  const preloads: string[] = [];
  return rw
    .on('link[rel="modulepreload"]', {
      element(el) {
        const href = el.getAttribute("href");
        if (!href) return;
        preloads.push(href);
        el.remove();
      },
    })
    .on('script[type="module"][src]', {
      element(el) {
        const code = paintFirstScript(el.getAttribute("src") ?? "", preloads, nonce);
        if (!code) return;
        el.replace(`<script nonce="${nonce}">${code}</script>`, { html: true });
      },
    });
}
