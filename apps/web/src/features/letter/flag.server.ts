import { env } from "cloudflare:workers";
import { mailOn } from "../mail/send.server";

export const mailIsOn = (): boolean => mailOn(env);
