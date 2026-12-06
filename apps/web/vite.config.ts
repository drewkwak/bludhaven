import { cloudflare } from "@cloudflare/vite-plugin";
import stylex from "@stylexjs/unplugin";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { paraglideVitePlugin } from "@inlang/paraglide-js";
import viteReact from "@vitejs/plugin-react";
import { appendFile, open, readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { defineConfig, type Plugin, type ViteDevServer } from "vite";
import { tileResponse } from "../tiles/src/handler";
import { makeApp } from "../api/src/app";
import { nodeDb } from "../api/src/node-db";
import { viewCode } from "./src/features/dossier/viewcode";
import { askCode } from "./src/ask/askcode";
import { trafficResponse } from "./src/features/traffic/live.server";
import { subwayResponse } from "./src/features/subway/live.server";

const E2E = process.env.E2E === "1";
const DATA = resolve(__dirname, "../..", process.env.DATA_DIR ?? ".data", "bucket");

/**
 * Development and `vite preview`: serve the local bucket's pub/ folder at /pub, the way the
 * production Worker serves R2, so a production build can be measured on real data locally.
 * Tiles go through the same handler the tile Worker uses.
 */
function localPub(): Plugin {
  const MIME: Record<string, string> = { json: "application/json", bin: "application/octet-stream", xml: "application/atom+xml", svg: "image/svg+xml" };
  return {
    name: "bludhaven-local-pub",
    configureServer(server) {
      mount(server.middlewares);
    },
    configurePreviewServer(server) {
      mount(server.middlewares);
    },
  };
  function mount(middlewares: { use: ViteDevServer["middlewares"]["use"] }) {
    // An async handler whose failure goes to the next error handler instead of going unhandled.
    const use = (fn: (req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void) => Promise<unknown>) =>
      middlewares.use((req, res, next) => void fn(req, res, next).catch(next));
    // The API (C5) over the local address index, the same Hono app the API Worker runs on D1.
    let api: ReturnType<typeof makeApp> | undefined;
    // NYC DOT's live traffic cameras, through the same handler the Worker runs.
    use(async (req, res, next) => {
      const path = (req.url ?? "").split("?")[0]!;
      if (path !== "/live/trafficcams" && !path.startsWith("/live/trafficcams/")) return next();
      // Tests never reach DOT: a test that wants cameras answers these routes itself.
      if (E2E) {
        res.statusCode = 503;
        return res.end();
      }
      const r = await trafficResponse(path.slice("/live/trafficcams".length));
      res.statusCode = r.status;
      r.headers.forEach((v, k) => res.setHeader(k, v));
      res.end(Buffer.from(await r.arrayBuffer()));
    });
    // The MTA's live subway arrivals, through the same handler the Worker runs.
    use(async (req, res, next) => {
      const [path, query] = (req.url ?? "").split("?") as [string, string?];
      if (!path.startsWith("/live/subway/")) return next();
      if (E2E) {
        res.statusCode = 503;
        return res.end();
      }
      const r = await subwayResponse(path.slice("/live/subway".length), new URLSearchParams(query ?? ""));
      res.statusCode = r.status;
      r.headers.forEach((v, k) => res.setHeader(k, v));
      res.end(Buffer.from(await r.arrayBuffer()));
    });
    use(async (req, res, next) => {
      // Ask, the sponsor line and donations run in the web Worker itself (bindings, vars, the ledger).
      const u = req.url ?? "";
      if (!u.startsWith("/api/v1/") || /^\/api\/v1\/(ask|sponsor|donate|suggest)\b/.test(u)) return next();
      try {
        api ??= makeApp(() => nodeDb(resolve(DATA, "../work/addresses.sqlite")));
        const r = await api.fetch(new Request(`http://localhost${req.url}`));
        res.statusCode = r.status;
        r.headers.forEach((v, k) => res.setHeader(k, v));
        res.end(Buffer.from(await r.arrayBuffer()));
      } catch (e) {
        res.statusCode = 503;
        res.end(JSON.stringify({ type: "about:blank", title: "Address index not built", status: 503, detail: String(e) }));
      }
    });
    use(async (req, res, next) => {
      const url = req.url ?? "";
      if (!url.startsWith("/pub/")) return next();
      const path = decodeURIComponent(url.slice(5).split("?")[0]!);
      if (path.includes("..")) return next();
      // The end-to-end fixture is cut from the files a test run asks for (e2e/fixture/build.ts).
      if (process.env.E2E_RECORD) await appendFile(process.env.E2E_RECORD, `${path}\n`);
      try {
        const tile = await tileResponse(
          async (key, offset, length) => {
            const fh = await open(`${DATA}/${key}`).catch(() => undefined);
            if (!fh) return undefined;
            try {
              const buf = Buffer.alloc(length);
              const { bytesRead } = await fh.read(buf, 0, length, offset);
              return buf.buffer.slice(buf.byteOffset, buf.byteOffset + bytesRead) as ArrayBuffer;
            } finally {
              await fh.close();
            }
          },
          "pub/",
          path,
        );
        if (tile) {
          res.statusCode = tile.status;
          tile.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await tile.arrayBuffer()));
          return;
        }
        const file = `${DATA}/pub/${path}`;
        if (!(await stat(file).then((s) => s.isFile()).catch(() => false))) {
          res.statusCode = 404;
          return res.end("not found");
        }
        const ext = path.split(".").pop() ?? "";
        const hashed = /\.[0-9a-f]{8}\.[a-z]+$/.test(path) || path.startsWith("manifests/") || path.startsWith("profiles/") || path.startsWith("buildings/");
        res.setHeader("content-type", MIME[ext] ?? "application/octet-stream");
        res.setHeader("cache-control", hashed ? "public, max-age=31536000, immutable" : "public, max-age=60");
        res.end(await readFile(file));
      } catch (e) {
        res.statusCode = 500;
        res.end(String(e));
      }
    });
  }
}

/**
 * Every bare dependency the app or its workspace packages import, pre-bundled up front. If Vite
 * discovers one mid-session it re-optimizes and reloads, and tabs that loaded the old chunks can end
 * up with two copies of React ("Cannot read properties of null (reading 'useRef')"). The test in
 * test/optimize-deps.test.ts fails when an import is missing from this list.
 */
export const OPTIMIZE = [
  "react", "react-dom", "react-dom/client", "react/jsx-runtime", "react/jsx-dev-runtime",
  "@tanstack/react-router", "@tanstack/react-virtual", "@stylexjs/stylex",
  "maplibre-gl", "pmtiles", "d3-scale", "d3-shape", "effect", "web-vitals",
];

export default defineConfig(({ command }) => ({
  server: { port: Number(process.env.PORT ?? 5180), strictPort: true },
  resolve: { dedupe: ["react", "react-dom", "@tanstack/react-router"] },
  optimizeDeps: { include: OPTIMIZE },
  // The place-view code hash (features/dossier/viewcode.ts): precomputed place pages are served only
  // when they were built by this code.
  // Ask's code hash (ask/askcode.ts): cached answers made by other code are not served.
  define: { __PLACE_VIEW_CODE__: JSON.stringify(viewCode(__dirname)), __ASK_CODE__: JSON.stringify(askCode(__dirname)) },
  environments: { ssr: { optimizeDeps: { include: OPTIMIZE.filter((d) => d !== "maplibre-gl" && d !== "react-dom/client" && d !== "web-vitals") } } },
  plugins: [
    localPub(),
    // A deploy builds against the config `bun run setup` wrote (WRANGLER_CONFIG=wrangler.local.jsonc);
    // development keeps the public one, so `bun run dev` needs no account.
    // The end-to-end tests (E2E=1) use e2e/wrangler.jsonc, which binds a fake model service as AI,
    // and keep no Durable Object state between runs (the Ask answer cache would leak across them).
    cloudflare(
      E2E
        ? { viteEnvironment: { name: "ssr" }, configPath: "e2e/wrangler.jsonc", auxiliaryWorkers: [{ configPath: "e2e/fake-ai/wrangler.jsonc" }], persistState: false }
        : { viteEnvironment: { name: "ssr" }, configPath: process.env.WRANGLER_CONFIG },
    ),
    // Messages compile to one typed function per string (ADR 0037); each page ships only the ones it
    // calls. Options live in project.inlang/paraglide.config.js, shared with the `i18n` script.
    // The dev server uses one module per language instead: the local Worker runtime loads every
    // module it is handed, and thousands of per-message files push it past several GB and crash it.
    // Production builds keep per-message files so pages still ship only the strings they use.
    paraglideVitePlugin({
      project: resolve(__dirname, "project.inlang"),
      outdir: resolve(__dirname, "src/paraglide"),
      outputStructure: command === "serve" ? "locale-modules" : "message-modules",
    }),
    stylex.vite({ runtimeInjection: false, useCSSLayers: true, devMode: "full" }),
    tanstackStart(),
    viteReact(),
  ],
}));
