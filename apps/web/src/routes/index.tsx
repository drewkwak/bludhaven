import { createFileRoute } from "@tanstack/react-router";
import { getBoot } from "../lib/boot";
import { WorkspacePage } from "../lib/useWorkspaceRoute";
import { BootError } from "../lib/BootError";

export const Route = createFileRoute("/")({
  validateSearch: (s: Record<string, unknown>) => s,
  loader: () => getBoot(),
  staleTime: 60_000,
  component: Home,
});

function Home() {
  const res = Route.useLoaderData();
  const raw = Route.useSearch();
  if (!res.ok) return <BootError error={res.error} missing={res.missing} />;
  return <WorkspacePage boot={res.boot} raw={raw} />;
}
