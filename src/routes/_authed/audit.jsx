import { createFileRoute } from "@tanstack/react-router";
import { requireOwnerRoute } from "@/lib/adminGuard";
import { isOwner } from "@/lib/admin";
import { AlertTriangle, CheckCircle2, ClipboardCheck, Download, Info, ShieldCheck } from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import WorkerContract from "@/components/audit/WorkerContract";
import { Button } from "@/components/ui/button";
import { AUDIT } from "@/content/preInstallAudit";
import { WORKER_CONTRACT } from "@/content/workerContract";
import { useAuth } from "@/lib/AuthContext";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/audit")({
  beforeLoad: requireOwnerRoute,
  head: () => ({ meta: [{ title: "Pre-installation audit — Samara Studio" }] }),
  component: AuditPage,
});

const KIND = {
  ok: { icon: ShieldCheck, tone: "text-emerald-300", ring: "ring-emerald-400/20" },
  check: { icon: ClipboardCheck, tone: "text-sky-300", ring: "ring-sky-400/20" },
  info: { icon: Info, tone: "text-muted-foreground", ring: "ring-white/12" },
};

function AuditPage() {
  const { t, lang } = useI18n();
  const { user, isLoadingAuth } = useAuth();
  const content = AUDIT[lang] ?? AUDIT.en;

  if (isLoadingAuth) {
    return (
      <AppShell active="/audit">
        <p className="text-[12px] text-muted-foreground">{t("common.loading")}</p>
      </AppShell>
    );
  }

  if (!isOwner(user)) {
    return (
      <AppShell active="/audit">
        <p className="max-w-lg text-[12.5px] leading-relaxed text-muted-foreground">
          {t("audit.operatorOnly")}
        </p>
      </AppShell>
    );
  }

  return (
    <AppShell active="/audit">
      <div className="rise max-w-3xl">
        <h1 className="text-[22px] font-semibold tracking-[-0.01em]">{t("audit.title")}</h1>
        <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">{t("audit.subtitle")}</p>

        <Button asChild variant="outline" size="sm" className="mt-4">
          <a href="/api/public-routes/worker-audit" download>
            <Download className="h-3.5 w-3.5" strokeWidth={1.8} />
            {t("audit.download")}
          </a>
        </Button>

        <section className="mt-6 rounded-lg border border-amber-400/25 bg-amber-400/[0.06] p-4">
          <p className="flex items-center gap-2 text-[13px] font-semibold text-amber-100">
            <AlertTriangle className="h-4 w-4" strokeWidth={1.8} />
            {content.verdict.title}
          </p>
          <p className="mt-1.5 text-[12px] leading-relaxed text-amber-100/80">{content.verdict.text}</p>
          <ol className="mt-3 space-y-1.5">
            {content.blockers.map((item, index) => (
              <li key={index} className="flex gap-2 text-[11.5px] leading-relaxed text-amber-50/85">
                <span className="mono-num shrink-0 text-amber-200/60">{index + 1}</span>
                <span>{item}</span>
              </li>
            ))}
          </ol>
        </section>

        <div className="mt-7 space-y-6">
          {content.sections.map((section) => {
            const kind = KIND[section.kind] ?? KIND.info;
            const Icon = kind.icon;
            return (
              <section key={section.title}>
                <h2 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  <Icon className={cn("h-3.5 w-3.5", kind.tone)} strokeWidth={1.8} />
                  {section.title}
                </h2>
                <ul className="mt-2 space-y-1.5 border-l hairline pl-3">
                  {section.items.map((item, index) => (
                    <li key={index} className="flex gap-2 text-[12px] leading-relaxed text-foreground/80">
                      {section.kind === "check" ? (
                        <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-white/25" strokeWidth={1.8} />
                      ) : null}
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>

        <WorkerContract contract={WORKER_CONTRACT} lang={lang} />
      </div>
    </AppShell>
  );
}