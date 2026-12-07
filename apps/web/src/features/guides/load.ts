// The guide pages' server function: the citywide building lists, read once an hour.
import { createServerFn } from "@tanstack/react-start";
import { guideData } from "./data.server";

export const getGuide = createServerFn({ method: "GET" }).handler(async () => {
  try {
    return await guideData();
  } catch {
    return null;
  }
});
