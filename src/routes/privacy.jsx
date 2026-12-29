import { createFileRoute } from "@tanstack/react-router";
import LegalPage from "@/components/marketing/LegalPage";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — Samara Studio" },
      {
        name: "description",
        content:
          "How Samara Studio stores your footage, what it processes and where, and how to delete a project or request your account records.",
      },
    ],
    links: [
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&display=swap",
      },
    ],
  }),
  component: () => <LegalPage prefix="privacy" />,
});