// The browser entry: TanStack Start's default, except that a page in a language whose text is
// downloaded separately (lib/lazyText.ts, Chinese) loads that text before it hydrates, so the first
// render in the browser matches the server's.
import { StartClient } from "@tanstack/react-start/client";
import { StrictMode, startTransition } from "react";
import { hydrateRoot } from "react-dom/client";
import { loadLazyText } from "./lib/lazyText";
import { getLocale } from "./paraglide/runtime.js";

loadLazyText(getLocale()).then(
  () =>
    startTransition(() => {
      hydrateRoot(
        document,
        <StrictMode>
          <StartClient />
        </StrictMode>,
      );
    }),
  // Without its text the page would render nothing but errors; the server's page stays as it is,
  // and its links still work as plain page loads.
  (e: unknown) => console.error("text for this language did not load", e),
);
