import { CheckCircle2, Download, Loader2, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ApprovalPanel({ proposal, approval, previewUrl, busy, hasActiveJob, t, onApprove, onRender, onDownload }) {
  const approved = proposal?.status === "approved";
  const obsolete = approval?.reason === "obsolete";
  const canApprove = approval?.ok === true && !approval?.already && !approved;

  return (
    <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-3">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {t("review.approve.title")}
      </h2>
      <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">
        {t("review.approve.body", { n: proposal?.version ?? 1 })}
      </p>

      {obsolete ? (
        <div className="mt-2 flex items-start gap-1.5 rounded border border-amber-400/25 bg-amber-400/[0.07] px-2 py-1.5">
          <ShieldAlert className="mt-0.5 h-3 w-3 shrink-0 text-amber-300" />
          <p className="text-[10.5px] leading-relaxed text-amber-200/90">{t("review.approve.obsolete")}</p>
        </div>
      ) : null}

      {approved || approval?.already ? (
        <div className="mt-2 flex items-center gap-1.5 text-[11px] text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5" /> {t("review.approve.already")}
        </div>
      ) : (
        <Button
          size="sm"
          className="mt-2 w-full gap-1.5"
          disabled={!canApprove || busy === "approve"}
          onClick={onApprove}
        >
          {busy === "approve" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
          {t("review.approve.cta")}
        </Button>
      )}

      <div className="mt-3 border-t hairline pt-2">
        <p className="text-[10.5px] leading-relaxed text-muted-foreground">
          {approved ? t("review.approve.renderNote") : t("review.render.pending")}
        </p>
        <Button
          size="sm"
          variant="outline"
          className="mt-2 w-full gap-1.5"
          disabled={!approved || hasActiveJob || busy === "render"}
          onClick={onRender}
        >
          {busy === "render" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
          {t("review.render.cta")}
        </Button>
      </div>

      {previewUrl ? (
        <a
          href={previewUrl}
          download
          onClick={onDownload}
          className="mt-2 flex items-center justify-center gap-1.5 rounded-md border border-primary/30 px-2 py-1.5 text-[11px] text-primary hover:bg-primary/10"
        >
          <Download className="h-3 w-3" /> {t("review.delivery.download")}
        </a>
      ) : (
        <p className="mt-2 text-[10px] text-muted-foreground">{t("review.delivery.pending")}</p>
      )}
    </section>
  );
}