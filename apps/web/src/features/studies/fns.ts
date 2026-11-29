// Server function for a study page; the study data stays out of the client bundle.
import { createServerFn } from "@tanstack/react-start";
import { studyOf } from "./data.server";

export const getStudy = createServerFn({ method: "GET" })
  .validator((d: { slug: string }) => d)
  .handler(async ({ data }) => ({ st: studyOf(data.slug) }));
