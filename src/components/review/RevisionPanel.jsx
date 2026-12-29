import { useEffect, useState } from "react";
import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import StatusBadge from "@/components/StatusBadge";

const KINDS = ["free_text", "hook", "restore", "captions"];

export default function RevisionPanel({ proposal, revisions, prefill, onClearPrefill, onSubmit, busy, t }) {
  const [kind, setKind] = useState("free_text");
  const [text, setText] = useState("");
  const [targetId, setTargetId] = useState("");

  // A click in the hook / structure / caption panels pre-fills the form instead of submitting.
  useEffect(() => {
    if (!prefill) return;
    setKind(prefill.kind);
    setTargetId(prefill.targetId ?? "");
    setText(prefill.text ?? "");
    if (onClearPrefill) onClearPrefill();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill?.key]);

  const submit = async () => {
    const ok = await onSubmit({ kind, text, targetId });
    if (ok) {
      setText("");
      setTargetId("");
      setKind("free_text");
    }
  };

  const disabled = !proposal || busy === "revision" || (!text.trim() && kind !== "hook" && kind !== "restore");

  return (
    <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-3">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {t("review.revisions.title")}
      </h2>
      <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">{t("review.revisions.subtitle")}</p>

      <div className="mt-2 space-y-2">
        <label className="block">
          <span className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            {t("review.revisions.kind")}
          </span>
          <select
            value={kind}
            onChange={(event) => setKind(event.target.value)}
            className="mt-1 h-8 w-full rounded-md border border-input bg-transparent px-2 text-[12px] text-foreground"
          >
            {KINDS.map((option) => (
              <option key={option} value={option} className="bg-[hsl(var(--surface-2))]">
                {t(`review.revisions.kind.${option}`)}
              </option>
            ))}
          </select>
        </label>
        <Textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={t("review.revisions.placeholder")}
          className="min-h-[70px] bg-white/[0.03] text-[12px]"
          disabled={!proposal}
        />
        <Button size="sm" className="w-full gap-1.5" onClick={submit} disabled={disabled}>
          {busy === "revision" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          {t("review.revisions.submit")}
        </Button>
      </div>

      <div className="mt-3 border-t hairline pt-2">
        {revisions.length ? (
          <ul className="space-y-1.5">
            {revisions.map((revision) => (
              <li key={revision.id} className="rounded border hairline bg-white/[0.02] px-2 py-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] text-muted-foreground">
                    {t(`review.revisions.kind.${revision.kind}`)} ·{" "}
                    {t("review.revisions.for", { n: revision.proposal_version })}
                  </span>
                  <StatusBadge
                    status={revision.status}
                    label={t(`review.revisions.status.${revision.status}`)}
                  />
                </div>
                {revision.text ? (
                  <p className="mt-0.5 text-[11px] leading-relaxed text-foreground/80">{revision.text}</p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[10.5px] text-muted-foreground">{t("review.revisions.empty")}</p>
        )}
      </div>
    </section>
  );
}