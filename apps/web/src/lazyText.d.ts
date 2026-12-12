// The per-language message tables lib/lazyText.vite.ts builds (ADR 0037).
declare module "virtual:bludhaven-text/*" {
  const table: (((inputs: unknown) => string) & { parts?: (inputs: unknown) => unknown[] })[];
  export default table;
}

// A per-language table module imported whole (lib/lazyText.ts).
declare module "*?full" {
  const tables: Record<string, unknown>;
  export = tables;
}
