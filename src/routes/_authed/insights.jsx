import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { requireOperatorRoute } from "@/lib/adminGuard";
import { Loader2, ShieldAlert } from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import InsightGrid from "@/components/admin/InsightGrid";
import { getInsights } from "@/lib/admin-fns";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authed/insights")({
  beforeLoad: requireOperatorRoute,
  head: () => ({ meta: [{ title: "Business — Samara Studio" }] }),
  component: InsightsPage,
});

const COPY = {
  en: {
    title: "Business overview",
    subtitle: "Every number comes from the database. Nothing here is estimated or invented.",
    denied: "Only the workspace operator can open the business overview.",
  },
  ru: {
    title: "Обзор бизнеса",
    subtitle: "Каждая цифра берётся из базы данных. Ничего не оценивается и не выдумывается.",
    denied: "Обзор бизнеса доступен только оператору рабочего пространства.",
  },
};

function InsightsPage() {
  const { lang } = useI18n();
  const copy = COPY[lang] ?? COPY.en;
  const load = useServerFn(getInsights);
  const [insights, setInsights] = useState(null);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);

  const reload = useCallback(() => {
    setLoading(true);
    load()
      .then((result) => {
        setInsights(result);
        setDenied(false);
      })
      .catch(() => setDenied(true))
      .finally(() => setLoading(false));
  }, [load]);

  useEffect(() => {
    reload();
  }, [reload]);

  if (denied) {
    return (
      <AppShell active="/insights">
        <div className="py-20 text-center">
          <ShieldAlert className="mx-auto h-5 w-5 text-muted-foreground" />
          <p className="mt-2 text-[13px] font-medium">{copy.denied}</p>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell active="/insights">
      <div className="rise">
        <h1 className="text-[26px] font-semibold tracking-[-0.01em]">{copy.title}</h1>
        <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-muted-foreground">{copy.subtitle}</p>

        {loading && !insights ? (
          <div className="grid place-items-center py-20">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="mt-6">
            <InsightGrid insights={insights} />
          </div>
        )}
      </div>
    </AppShell>
  );
}