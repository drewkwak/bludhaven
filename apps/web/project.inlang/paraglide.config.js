// Paraglide compiler options, shared by the Vite plugin and the `i18n` script (ADR 0037).
// The locale comes from the URL alone: English at the bare path, every other language under its
// own prefix (/es/…). No cookie and no browser-language redirect, so a link always opens in the
// language it names and each language is its own indexable page.
export default {
  outputStructure: "message-modules",
  // custom-referer (server.ts): a server function call (/_serverFn/…) has no language in its own
  // URL, so it takes the language of the page that made it.
  strategy: ["custom-referer", "url", "baseLocale"],
  emitTsDeclarations: true,
  emitReadme: false,
};
