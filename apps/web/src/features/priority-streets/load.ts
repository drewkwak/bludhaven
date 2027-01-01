// The priority streets pages' server functions: the list of boards, and one board's streets. The
// traced data stays on the server, so a page carries only the board it shows.
import { createServerFn } from "@tanstack/react-start";
import { boardCounts, boardOf } from "./data.server";

export const getBoards = createServerFn({ method: "GET" }).handler(async () => boardCounts());

export const getBoard = createServerFn({ method: "GET" })
  .validator((key: string) => key)
  .handler(async ({ data: key }) => boardOf(key) ?? null);
