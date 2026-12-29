import { Link } from "@tanstack/react-router";
import { ArrowRight, Sparkles, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { returnToSearch } from "@/lib/authReturnTo";
import { useAuth } from "@/lib/AuthContext";
import { track } from "@/lib/marketing/analytics";
import Section from "./Section";

// Each step shows a small piece of the real interface rather than an abstract icon: an upload bar, a
// transcript with selected moments, and a finished render row.
function UploadVisual() {
  return (
    <div className="rounded-lg border border-ink-line bg-paper-card p-3">
      <div className="flex items-center gap-2 text-[11px] text-ink-muted">
        <Upload className="h-3.5 w-3.5" />
        <span className="truncate">interview_take_04.mp4</span>
        <span className="ml-auto mono-num">412 MB</span>
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-ink-line">
        <div className="h-full w-[72%] rounded-full bg-ink" />
      </div>
      <div className="mt-1.5 flex justify-between text-[10px] text-ink-muted mono-num">
        <span>72%</span>
        <span>resumes on reconnect</span>
      </div>
    </div>
  );
}

function TranscriptVisual() {
  const rows = [
    ["00:12", "So the whole idea started", true],
    ["00:19", "when we shipped the first", true],
    ["00:26", "…um…", false],
    ["00:31", "and nobody expected it", true],
  ];
  return (
    <div className="space-y-1 rounded-lg border border-ink-line bg-paper-card p-3">
      {rows.map(([time, text, keep]) => (
        <div
          key={time}
          className={`flex items-baseline gap-2 rounded px-1.5 py-1 text-[11px] ${
            keep ? "text-ink" : "text-ink-muted/60 line-through"
          }`}
        >
          <span className="mono-num text-[9.5px] text-ink-muted">{time}</span>
          <span className="truncate">{text}</span>
          {keep ? <span className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-primary" /> : null}
        </div>
      ))}
    </div>
  );
}

function ResultVisual() {
  return (
    <div className="rounded-lg border border-ink-line bg-paper-card p-3">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-medium">final_cut_9x16.mp4</span>
        <span className="rounded bg-ink px-1.5 py-0.5 text-[9px] uppercase tracking-[0.12em] text-paper">
          1080p
        </span>
      </div>
      <div className="mt-2 flex gap-1">
        {[22, 18, 26, 12, 22].map((width, index) => (
          <span
            key={index}
            style={{ width: `${width}%` }}
            className="h-8 rounded-sm bg-[linear-gradient(160deg,hsl(28_38%_72%),hsl(240_10%_72%))]"
          />
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between text-[10px] text-ink-muted mono-num">
        <span>01:38</span>
        <span>ready to publish</span>
      </div>
    </div>
  );
}

export default function HowItWorks() {
  const { t } = useI18n();
  const { user } = useAuth();
  const steps = [
    { key: "step1", visual: <UploadVisual /> },
    { key: "step2", visual: <TranscriptVisual /> },
    { key: "step3", visual: <ResultVisual /> },
  ];

  return (
    <Section id="how" eyebrow={t("mk.how.eyebrow")} title={t("mk.how.title")} lead={t("mk.how.lead")}>
      <div className="mt-10 grid gap-4 md:grid-cols-3">
        {steps.map((step, index) => (
          <div key={step.key} className="rounded-xl border border-ink-line bg-paper-card p-5">
            <div className="flex items-center gap-2">
              <span className="grid h-6 w-6 place-items-center rounded-full bg-ink text-[11px] font-semibold text-paper mono-num">
                {index + 1}
              </span>
              <h3 className="text-[15px] font-medium">{t(`mk.how.${step.key}.title`)}</h3>
            </div>
            <p className="mt-2 text-[13px] leading-relaxed text-ink-muted">{t(`mk.how.${step.key}.body`)}</p>
            <div className="mt-4">{step.visual}</div>
          </div>
        ))}
      </div>

      <div className="mt-8">
        <Button asChild className="h-10 gap-2 bg-ink px-5 text-paper hover:bg-ink/90">
          <Link
            to={user ? "/create" : "/register"}
            search={user ? undefined : returnToSearch("/create")}
            onClick={() => track("marketing_cta_click", { cta: "how_it_works", location: "how" })}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {t("mk.how.cta")}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Button>
      </div>
    </Section>
  );
}