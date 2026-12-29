import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowLeft, Loader2 } from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import CaseThread from "@/components/support/CaseThread";
import OwnerCasePanel from "@/components/support/OwnerCasePanel";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { getSupportCase, replyToSupportCase } from "@/lib/support-fns";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/support_/$caseId")({
  head: () => ({ meta: [{ title: "Support request — Samara Studio" }] }),
  component: CasePage,
});

const TONES = {
  open: "border-amber-500/40 text-amber-300",
  in_progress: "border-sky-500/40 text-sky-300",
  resolved: "border-emerald-500/40 text-emerald-300",
  closed: "border-white/15 text-muted-foreground",
};

function CasePage() {
  const { caseId } = Route.useParams();
  const { t } = useI18n();
  const load = useServerFn(getSupportCase);
  const reply = useServerFn(replyToSupportCase);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  const refresh = useCallback(() => {
    setLoading(true);
    load({ data: { caseId } })
      .then((result) => setData(result))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [caseId, load]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function send() {
    if (message.trim().length < 2) return;
    setSending(true);
    try {
      await reply({ data: { caseId, message: message.trim() } });
      setMessage("");
      refresh();
    } catch (error) {
      toast.error(error?.message || "Could not send the reply");
    } finally {
      setSending(false);
    }
  }

  const record = data?.case;

  return (
    <AppShell active={data?.owner ? "/support-queue" : "/support"}>
      <div className="rise mx-auto w-full max-w-3xl">
        <Link
          to={data?.owner ? "/support-queue" : "/support"}
          className="inline-flex items-center gap-1.5 text-[11.5px] text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t("support.back")}
        </Link>

        {loading ? (
          <div className="grid place-items-center py-20">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : !record ? (
          <div className="mt-6 rounded-lg border border-dashed hairline py-12 text-center">
            <p className="text-[13px] font-medium">{t("support.missing")}</p>
            <p className="mx-auto mt-1 max-w-sm text-[11.5px] leading-relaxed text-muted-foreground">
              {t("support.missingBody")}
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="rounded-lg border hairline bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h1 className="text-[17px] font-semibold leading-snug">{record.subject}</h1>
                  <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                    {t(`support.cat.${record.category}`)} · {t(`support.priority.${record.priority}`)}
                    {data?.customer?.email ? ` · ${data.customer.email}` : ""}
                  </p>
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em]",
                    TONES[record.status] ?? TONES.closed,
                  )}
                >
                  {t(`support.status.${record.status}`)}
                </span>
              </div>
              {record.resolution && (
                <p className="mt-2 rounded-md border border-emerald-500/25 bg-emerald-500/[0.06] p-2 text-[11.5px] text-muted-foreground">
                  {t("support.resolution")}: {record.resolution}
                </p>
              )}
            </div>

            <CaseThread record={record} />

            {!data?.owner && (
              <div className="rounded-lg border hairline bg-card p-4">
                <label className="block text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">
                  {t("support.reply")}
                </label>
                <Textarea
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  placeholder={t("support.replyPlaceholder")}
                  rows={3}
                  maxLength={4000}
                  className="mt-1 text-[12.5px]"
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={send}
                  disabled={sending || message.trim().length < 2}
                  className="mt-2 gap-1.5"
                >
                  {sending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {sending ? t("support.sending") : t("support.send")}
                </Button>
              </div>
            )}

            {data?.owner && (
              <OwnerCasePanel record={record} notes={data.notes ?? []} onUpdated={refresh} />
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}