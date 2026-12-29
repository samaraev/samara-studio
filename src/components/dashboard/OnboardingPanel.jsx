import { Link } from "@tanstack/react-router";
import { ArrowRight, Download, ScanSearch, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";

// First-run guidance. Shown instead of an empty project grid, so a new customer sees the journey and
// what a video costs before creating anything.
export default function OnboardingPanel({ wallet }) {
  const { t } = useI18n();
  const credits = wallet?.creditsPerVideo ?? 1;
  const steps = [
    { icon: Upload, title: t("onboarding.step.upload"), body: t("onboarding.step.uploadBody") },
    { icon: ScanSearch, title: t("onboarding.step.review"), body: t("onboarding.step.reviewBody") },
    { icon: Download, title: t("onboarding.step.deliver"), body: t("onboarding.step.deliverBody") },
  ];

  return (
    <div className="rounded-lg border hairline bg-card p-5">
      <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-primary">
        {t("onboarding.title")}
      </p>
      <p className="mt-1 text-[13px] text-foreground">{t("onboarding.lead")}</p>

      <ol className="mt-4 grid gap-4 sm:grid-cols-3">
        {steps.map((step, index) => {
          const Icon = step.icon;
          return (
            <li key={step.title} className="rounded-md border hairline bg-[hsl(var(--surface-1))] p-3">
              <div className="flex items-center gap-2">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/15 text-[11px] font-semibold text-primary mono-num">
                  {index + 1}
                </span>
                <Icon className="h-3.5 w-3.5 text-muted-foreground" strokeWidth={1.75} />
              </div>
              <p className="mt-2 text-[12px] font-medium text-foreground">{step.title}</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">{step.body}</p>
            </li>
          );
        })}
      </ol>

      <div className="mt-4 rounded-md border border-primary/25 bg-primary/[0.06] p-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-primary/90">
          {t("onboarding.credits")}
        </p>
        <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
          {t("onboarding.creditsBody", { credits })}
        </p>
      </div>

      <Button asChild size="sm" className="mt-4 gap-1.5">
        <Link to="/projects/new">
          {t("onboarding.start")}
          <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
        </Link>
      </Button>
    </div>
  );
}