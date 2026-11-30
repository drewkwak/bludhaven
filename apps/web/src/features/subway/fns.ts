// Server functions for the subway panel. The handlers run on the server only; the client bundle keeps
// a fetch stub.
import { createServerFn } from "@tanstack/react-start";
import { whereIs, type Where } from "./where.server";

export const getWhere = createServerFn({ method: "GET" })
  .validator((d: { q: string; near?: [number, number] }) => ({
    q: String(d.q ?? "").slice(0, 100),
    near:
      Array.isArray(d.near) && d.near.length === 2 && d.near.every(Number.isFinite)
        ? (d.near as [number, number])
        : undefined,
  }))
  .handler(async ({ data }): Promise<Where> => whereIs(data.q, data.near).catch(() => ({ none: true }) as const));
