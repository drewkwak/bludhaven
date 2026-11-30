// On a phone the map is short (about 190 to 240 px at 390 wide), too short to hold a card opened
// from it (QA-256, QA-269, QA-270). Such a card leaves the map's box for the page's and sits as a
// sheet over the bottom of the screen, with the thing tapped still in view above it.
import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

const PHONE = "(max-width: 899.98px)";
const phoneNow = () => matchMedia(PHONE).matches;
const onPhoneChange = (f: () => void) => {
  const q = matchMedia(PHONE);
  q.addEventListener("change", f);
  return () => q.removeEventListener("change", f);
};

/** True on a phone-width window. False on the server and in the first render after it. */
export const usePhone = () => useSyncExternalStore(onPhoneChange, phoneNow, () => false);

/** The card's children, moved to the page's body on a phone. */
export function PhoneSheet({ children }: { children: ReactNode }) {
  const phone = usePhone();
  return phone ? createPortal(children, document.body) : <>{children}</>;
}
