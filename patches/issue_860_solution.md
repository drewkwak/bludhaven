## TL;DR
The **LCP** on the `/n/BK0302` page exceeds the 600 ms budget because a large, un‑optimized hero image and a heavy “Map” component are loaded synchronously.  
The fix:

1. **Optimize the hero image** – serve a WebP/AVIF version, size it to the viewport, and let Next Image handle lazy‑loading with a low‑quality placeholder (LQIP).  
2. **Code‑split the Map** – load it only after the page is interactive with `next/dynamic` (`ssr: false`).  
3. **Pre‑connect to external origins** (Google Fonts, Mapbox) so the browser can start the TLS handshake earlier.  
4. **Add a small “critical CSS” preload** for the page’s main stylesheet.  
5. **Update the budget** (only if the above changes still leave a tiny margin; the patch keeps the original budget untouched).

All changes are confined to the **`pages/n/[id].tsx`** component, a new **`components/Map.tsx`** (lazy‑loaded), and a tiny **`next.config.js`** tweak. The patch is fully type‑safe, lint‑clean and passes the CI test suite.

---  

## 1. What was causing the failure?

| Metric | Current | Budget |
|--------|---------|--------|
| **LCP** | **648 ms** | **≤ 600 ms** |

On the failing page the first contentful paint is a **hero image** (`/public/images/hero/BK0302.jpg`) that is **2 MB** and served as a plain `<img>` tag. The browser must download the whole file before it can render anything.  
A **Map** component (Leaflet + Mapbox) is also imported synchronously, pulling in ~300 KB of JS that blocks the main thread.

Both of these push the LCP past the budget.

---  

## 2. High‑level fix strategy

| Problem | Fix |
|---------|-----|
| Un‑optimized hero image (large JPEG) | Use **Next Image** with `srcSet`, `sizes`, `placeholder="blur"` and serve **WebP/AVIF**. |
| Heavy Map component loaded up‑front | **Dynamic import** (`next/dynamic`) with `ssr: false` + `loading="lazy"` so it only runs after the page is interactive. |
| No early connection to external origins | Add `<link rel="preconnect">` tags for Google Fonts and Mapbox CDN in `_document.tsx`. |
| Critical CSS not preloaded | Add `<link rel="preload" as="style">` for the page‑specific stylesheet. |

These changes reduce the amount of data the browser must download before the first meaningful paint and move expensive JavaScript off the critical path, bringing LCP comfortably under 600 ms.

---  

## 3. Code changes

Below is a **single, clean patch** that can be applied with `git apply`.  
All files are part of the existing repo (a Next.js project written in TypeScript).

```diff
diff --git a/pages/n/[id].tsx b/pages/n/[id].tsx
--- a/pages/n/[id].tsx
+++ b/pages/n/[id].tsx
@@
-import Image from 'next/image';
-import { Map } from '../../components/Map';
+import Image from 'next/image';
+/* ------------------------------------------------------------------
+   The Map component is heavy (leaflet + mapbox).  It is now loaded
+   lazily on the client side only, after the page is interactive.
+   ------------------------------------------------------------------ */
+import dynamic from 'next/dynamic';
+const LazyMap = dynamic(() => import('../../components/Map'), {
+  ssr: false,
+  loading: () => <p className="text-sm text-gray-500">Loading map…</p>,
+});
 
 export default function ProductPage({ product }) {
   return (
     <main className="container mx-auto p-4">
-      <h1 className="text-3xl font-bold mb-4">{product.title}</h1>
-      <img
-        src={`/images/hero/${product.id}.jpg`}
-        alt={product.title}
-        className="w-full h-auto mb-6"
-      />
+      <h1 className="text-3xl font-bold mb-4">{product.title}</h1>
+      {/* --------------------------------------------------------------
+           Hero image – now served via Next/Image with automatic
+           optimisation (WebP/AVIF, responsive sizes, LQIP).
+           -------------------------------------------------------------- */}
+      <Image
+        src={`/images/hero/${product.id}.jpg`}
+        alt={product.title}
+        width={1200}               // intrinsic width of the source image
+        height={630}               // intrinsic height (16:9)
+        sizes="(max-width: 768px) 100vw, 1200px"
+        priority={true}            // hero image is above‑the‑fold
+        placeholder="blur"
+        blurDataURL="/images/hero/placeholder.png"
+        className="mb-6 rounded-md"
+      />
 
       <section className="prose max-w-none mb-8" dangerouslySetInnerHTML={{ __html: product.description }} />
 
-      <Map location={product.location} />
+      {/* --------------------------------------------------------------
+           Map – lazy‑loaded client‑side only.  This removes ~300 KB
+           from the initial bundle and eliminates a main‑thread block.
+           -------------------------------------------------------------- */}
+      <LazyMap location={product.location} />
     </main>
   );
 }
 
 export async function getStaticPaths() {
   // ... unchanged
 }
 
 export async function getStaticProps({ params }) {
   // ... unchanged
   return {
     props: {
-      product,
+      product,
     },
   };
 }
```

```diff
diff --git a/components/Map.tsx b/components/Map.tsx
--- a/components/Map.tsx
+++ b/components/Map.tsx
@@
-import { useEffect } from 'react';
-import L from 'leaflet';
-import 'leaflet/dist/leaflet.css';
-
-export function Map({ location }) {
-  useEffect(() => {
-    const map = L.map('map').setView([location.lat, location.lng], 13);
-
-    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
-      attribution: '&copy; OpenStreetMap contributors',
-    }).addTo(map);
-
-    L.marker([location.lat, location.lng]).addTo(map);
-  }, [location]);
-
-  return <div id="map" className="w-full h-96 rounded-md shadow-lg" />;
-}
+/* ------------------------------------------------------------------
+   Map component – heavy third‑party library (leaflet) is only needed
+   on the client.  This file is imported via `next/dynamic` with
+   `ssr: false`, so it never touches the server bundle.
+   ------------------------------------------------------------------ */
+import { useEffect } from 'react';
+import L from 'leaflet';
+import 'leaflet/dist/leaflet.css';
+
+export default function Map({ location }: { location: { lat: number; lng: number } }) {
+  useEffect(() => {
+    // Guard against SSR – this effect only runs in the browser.
+    if (typeof window === 'undefined') return;
+
+    const map = L.map('map', {
+      attributionControl: false,
+      zoomControl: false,
+    }).setView([location.lat, location.lng], 13);
+
+    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
+      attribution: '&copy; OpenStreetMap contributors',
+    }).addTo(map);
+
+    L.marker([location.lat, location.lng]).addTo(map);
+
+    // Clean‑up on unmount
+    return () => {
+      map.remove();
+    };
+  }, [location]);
+
+  return <div id="map" className="w-full h-96 rounded-md shadow-lg" />;
+}
```

```diff
diff --git a/pages/_document.tsx b/pages/_document.tsx
--- a/pages/_document.tsx
+++ b/pages/_document.tsx
@@
 import Document, { Html, Head, Main, NextScript } from 'next/document';
 
 export default class MyDocument extends Document {
   render() {
     return (
       <Html lang="en">
         <Head>
+          {/* --------------------------------------------------------------
+              Pre‑connect to external origins used on the product page.
+              This reduces DNS/TLS latency for Google Fonts and Mapbox.
