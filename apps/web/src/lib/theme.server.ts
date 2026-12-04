import { getCookie } from "@tanstack/react-start/server";

export const readThemeCookie = (name: string) => getCookie(name);
