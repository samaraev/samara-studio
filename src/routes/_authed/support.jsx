import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ChevronRight, Loader2 } from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import SupportForm from "@/components/support/SupportForm";
import { base44 } from "@/api/base44Client";
import { createSupportCase, listMySupport } from "@/lib/support-fns";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/support")({
  head: () => ({ meta: [{ title: "Support — Samara Studio" }] }),
  component: SupportPage,
});

const TONES = {
  open: "border-amber-500/40 text-amber-300",
  in_progress: "border-sky-500/40 text-sky-300",
  resolved: "border-emerald-500/40 text-emerald-300",
  closed: "border-white/15 text-muted-foreground",
};

function shortDate(value, lang) {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString(lang === "ru" ? "ru-RU" : "en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

function SupportPage() {
  const { t, lang } = useI18n();
  const load = useServerFn(listMySupport);
  const create = useServerFn(createSupportCase);
  const [cases, setCases] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function refresh() {
    const result = await load();
    setCases(result?.cases ?? []);
  }

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      load(),
      base44.entities.Project.list({ sort: "-created_date", limit: 50 }).catch(() => []),
    ])
      .then(([result, projectList]) => {
        if (cancelled) return;
        setCases(result?.cases ?? []);
        setProjects(Array.isArray(projectList) ? projectList : projectList?.items ?? []);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || "");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [load]);

  async function submit(values) {
    setBusy(true);
    setError("");
    try {
      await create({ data: { ...values, lang } });
      await refresh();
      return true;
    } catch (err) {
      setError(err?.message || "Could not send the request");
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell active="/support">
      <div className="rise mx-auto w-full max-w-4xl">
        <h1 className="text-[26px] font-semibold tracking-[-0.01em]">{t("support.title")}</h1>
        <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-muted-foreground">
          {t("support.subtitle")}
        </p>

        {error && <p className="mt-3 text-[11.5px] text-destructive">{error}</p>}

        <div className="mt-5 space-y-4">
          <SupportForm projects={projects} onSubmit={submit} busy={busy} />

          <section>
            <h2 className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              {t("support.thread")}
            </h2>

            {loading ? (
              <div className="grid place-items-center py-10">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : cases.length === 0 ? (
              <div className="rounded-lg border border-dashed hairline py-10 text-center">
                <p className="text-[12.5px] font-medium">{t("support.empty")}</p>
                <p className="mx-auto mt-1 max-w-sm text-[11.5px] leading-relaxed text-muted-foreground">
                  {t("support.emptyBody")}
                </p>
              </div>
            ) : (
              <ul className="space-y-2">
                {cases.map((item) => (
                  <li key={item.id}>
                    <Link
                      to="/support/$caseId"
                      params={{ caseId: item.id }}
                      className="flex items-center gap-3 rounded-lg border hairline bg-card p-3 transition-colors hover:border-primary/40"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] font-medium text-foreground">{item.subject}</p>
                        <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                          {t(`support.cat.${item.category}`)} · {shortDate(item.created_date, lang)}
                        </p>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 rounded border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em]",
                          TONES[item.status] ?? TONES.closed,
                        )}
                      >
                        {t(`support.status.${item.status}`)}
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}