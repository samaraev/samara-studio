import { useState } from "react";
import { Check, Copy, KeyRound, TriangleAlert } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";

const STEPS = ["engineCred.step1", "engineCred.step2", "engineCred.step3", "engineCred.step4"];

// The dedicated one-time setup screen. The token lives in this component's props only: it is never
// written to storage, never placed in the URL, and it disappears when the administrator finishes.
export default function OneTimeTokenPanel({ token, hint, saved, onSavedChange, onDone }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(token);
      setCopied(true);
      setCopyFailed(false);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopyFailed(true);
    }
  };

  return (
    <section className="rise rounded-lg border border-primary/35 bg-[hsl(var(--surface-1))] p-4 sm:p-5">
      <div className="flex items-center gap-2">
        <KeyRound className="h-4 w-4 text-primary" strokeWidth={1.75} />
        <h1 className="text-[15px] font-semibold tracking-[-0.01em]">{t("engineCred.oneTimeTitle")}</h1>
      </div>
      <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">{t("engineCred.oneTimeIntro")}</p>

      <div className="mt-4 rounded-md border border-primary/30 bg-[hsl(var(--surface-0))] p-3">
        <code className="block break-all font-mono text-[12px] leading-relaxed text-foreground select-all">
          {token}
        </code>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={copy}>
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? t("engineCred.copied") : t("engineCred.copy")}
          </Button>
          {hint ? <span className="text-[10.5px] text-muted-foreground mono-num">{hint}</span> : null}
        </div>
        {copyFailed ? (
          <p className="mt-2 text-[10.5px] leading-relaxed text-amber-300/90">{t("engineCred.copyFailed")}</p>
        ) : null}
      </div>

      <div className="mt-3 flex gap-2 rounded-md border border-amber-500/35 bg-amber-500/10 p-2.5">
        <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" strokeWidth={1.75} />
        <p className="text-[11px] leading-relaxed text-amber-200/90">{t("engineCred.oneTimeWarning")}</p>
      </div>

      <ol className="mt-4 space-y-1.5">
        {STEPS.map((key, index) => (
          <li key={key} className="flex gap-2 text-[11.5px] leading-relaxed text-muted-foreground">
            <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border hairline text-[9.5px] mono-num">
              {index + 1}
            </span>
            <span>{t(key)}</span>
          </li>
        ))}
      </ol>

      <p className="mt-3 rounded-md border hairline bg-[hsl(var(--surface-2))] p-2 text-[10.5px] leading-relaxed text-muted-foreground">
        {t("engineCred.lossRecovery")}
      </p>

      <div className="mt-4 flex items-start gap-2.5 rounded-md border hairline bg-[hsl(var(--surface-2))] p-3">
        <Checkbox id="saved-token" checked={saved} onCheckedChange={(value) => onSavedChange(value === true)} />
        <Label htmlFor="saved-token" className="cursor-pointer text-[11.5px] leading-relaxed">
          {t("engineCred.saved")}
        </Label>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button size="sm" disabled={!saved} className="gap-1.5">
              <Check className="h-3.5 w-3.5" /> {t("engineCred.done")}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("engineCred.doneConfirm")}</AlertDialogTitle>
              <AlertDialogDescription>{t("engineCred.doneConfirmBody")}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("engineCred.stay")}</AlertDialogCancel>
              <AlertDialogAction onClick={onDone}>{t("engineCred.leave")}</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <span className="text-[10.5px] text-muted-foreground">{t("engineCred.doneHint")}</span>
      </div>
    </section>
  );
}