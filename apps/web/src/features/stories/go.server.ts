// /go on the server: the BIN index gives the tax lot (features/stories/go.ts).
import { bblOfBin } from "../compare/data.server";
import { goTarget } from "./go";

export { GO_PATH } from "./go";

export async function goResponse(url: URL): Promise<Response> {
  const to = await goTarget(url.searchParams, bblOfBin);
  return new Response(null, {
    status: 302,
    headers: { location: to, "cache-control": "no-store", "x-robots-tag": "noindex" },
  });
}
