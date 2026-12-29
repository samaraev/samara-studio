import { createFileRoute } from "@tanstack/react-router";
import AppShell from "@/components/shell/AppShell";
import CreateFlow from "@/components/create/CreateFlow";

export const Route = createFileRoute("/_authed/create")({
  // A project id in the URL lets a reload resume the same video instead of starting a new one.
  validateSearch: (search) => ({ project: typeof search.project === "string" ? search.project : undefined }),
  head: () => ({ meta: [{ title: "Create a video — Samara Studio" }] }),
  component: CreatePage,
});

function CreatePage() {
  const { project } = Route.useSearch();
  return (
    <AppShell active="/create">
      <CreateFlow initialProjectId={project} />
    </AppShell>
  );
}