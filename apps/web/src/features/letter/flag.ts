// Whether this deployment sends mail (features/mail), for pages that offer the weekly letter's
// signup: off on staging, previews and development, where the form would only fail.
import { createServerFn } from "@tanstack/react-start";
import { mailIsOn } from "./flag.server";

export const getMailOn = createServerFn({ method: "GET" }).handler(async (): Promise<boolean> => mailIsOn());
