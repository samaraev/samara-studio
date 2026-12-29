import { createFileRoute } from "@tanstack/react-router";
import LegalPage from "@/components/marketing/LegalPage";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Service — Samara Studio" },
      {
        name: "description",
        content:
          "How the Samara Studio service works, what you keep ownership of, and how credits and orders are handled.",
      },
    ],
    links: [
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&display=swap",
      },
    ],
  }),
  component: () => <LegalPage prefix="terms" />,
});