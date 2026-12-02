// Paraglide compiler options, shared by the Vite plugin and the `i18n` script (ADR 0037).
// The locale comes from the URL alone: English at the bare path, every other language under its
// own prefix (/es/…). No cookie and no browser-language redirect, so a link always opens in the
// language it names and each language is its own indexable page.
export default {
  outputStructure: "message-modules",
  strategy: ["url", "baseLocale"],
  emitTsDeclarations: true,
  emitReadme: false,
};
