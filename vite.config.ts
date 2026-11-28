import { cloudflare } from "@cloudflare/vite-plugin";
import stylex from "@stylexjs/unplugin";
import { redact } from "@tanstack/redact/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// One app, two runtimes. RUNTIME=redact swaps react/react-dom for TanStack Redact.
const useRedact = process.env.RUNTIME === "redact";

export default defineConfig({
  plugins: [
    useRedact &&
      redact({
        preset: process.env.REDACT_PRESET === "nano" ? "nano" : "full",
      }),
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    stylex.vite({
      runtimeInjection: false,
      useCSSLayers: true,
      devMode: "full",
    }),
    tanstackStart({
      prerender: { enabled: true, failOnError: true },
    }),
    viteReact(),
  ],
});
