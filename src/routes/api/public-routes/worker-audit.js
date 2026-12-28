// The worker API audit document as a downloadable Markdown file.
// It contains no secrets, only secret names, so it is safe on a public route.
import { createFileRoute } from "@tanstack/react-router";
import document from "@/content/worker-api-audit.md?raw";

export const Route = createFileRoute("/api/public-routes/worker-audit")({
  server: {
    handlers: {
      GET: async () =>
        new Response(document, {
          headers: {
            "content-type": "text/markdown; charset=utf-8",
            "content-disposition": 'attachment; filename="samara-worker-api-audit.md"',
            "cache-control": "no-store",
          },
        }),
    },
  },
});