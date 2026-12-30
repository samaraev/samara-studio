import { useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import MarketingNav from "@/components/marketing/MarketingNav";
import Hero from "@/components/marketing/Hero";
import HowItWorks from "@/components/marketing/HowItWorks";
import FeatureShowcase from "@/components/marketing/FeatureShowcase";
import PricingSection from "@/components/marketing/PricingSection";
import FaqSection from "@/components/marketing/FaqSection";
import MarketingFooter from "@/components/marketing/MarketingFooter";
import { getPublicPlans } from "@/lib/marketing-fns";
import { track } from "@/lib/marketing/analytics";
import { useI18n } from "@/lib/i18n";

const APP_URL = "https://samara-edit-flow.base44.app";
const OG_IMAGE =
  "https://media.base44.com/images/public/6b3297f97c95b405cef5084a/e3730d04f187a77bfc075a580601aad9_logo.png";
const TITLE = "Samara Studio — AI-Assisted Video Editing";
const DESCRIPTION =
  "Turn raw footage into polished videos with Samara Studio. Upload your footage, choose your editing preferences, review your edit and download the result.";

// The public homepage. Server-rendered, no authentication required: the price list comes from the
// PricingPlan records through a public read, and the visitor can browse everything before signing up.
export const Route = createFileRoute("/")({
  loader: () => getPublicPlans(),
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Samara Studio" },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:url", content: `${APP_URL}/` },
      { property: "og:image", content: OG_IMAGE },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESCRIPTION },
      { name: "twitter:image", content: OG_IMAGE },
    ],
    links: [
      { rel: "canonical", href: `${APP_URL}/` },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&display=swap",
      },
    ],
  }),
  component: HomePage,
});

function HomePage() {
  const { plans, creditsPerVideo } = Route.useLoaderData();
  const { lang, t } = useI18n();

  useEffect(() => {
    track("marketing_home_view", {});
  }, []);

  useEffect(() => {
    const title = t("mk.meta.title");
    const description = t("mk.meta.description");
    document.documentElement.lang = lang;
    document.title = title;

    for (const [selector, content] of [
      ['meta[name="description"]', description],
      ['meta[property="og:title"]', title],
      ['meta[property="og:description"]', description],
      ['meta[name="twitter:title"]', title],
      ['meta[name="twitter:description"]', description],
    ]) {
      document.querySelectorAll(selector).forEach((element) => {
        element.setAttribute("content", content);
      });
    }
  }, [lang, t]);

  return (
    <div className="min-h-screen bg-background">
      <MarketingNav />
      <main>
        <Hero />
        <FeatureShowcase />
        <HowItWorks />
        <PricingSection plans={plans} creditsPerVideo={creditsPerVideo} />
        <FaqSection />
      </main>
      <MarketingFooter />
    </div>
  );
}