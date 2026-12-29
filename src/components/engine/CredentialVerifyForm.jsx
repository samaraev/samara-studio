import { useState } from "react";
import { CheckCircle2, Loader2, ShieldCheck, TriangleAlert, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";

export default function CredentialVerifyForm({ pending, configured, busy, result, onCheck, onActivate }) {
  const { t } = useI18n();
  const [value, setValue] = useState("");

  const matched = result?.matches === true;
  const mismatch = result && result.configured === true && result.matches === false;
  const missing = result && result.configured === false;

  return (
    <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
      <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {t("engineCred.verify")}
      </h2>
      <p className="mt-1 max-w-[620px] text-[11px] leading-relaxed text-muted-foreground">
        {t("engineCred.verifyNote")}
      </p>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <Label htmlFor="engine-token-check" className="text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">
            {t("engineCred.tokenToCheck")}
          </Label>
          <Input
            id="engine-token-check"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder="smr_eng_…"
            autoComplete="off"
            spellCheck={false}
            className="mt-1 h-8 font-mono text-[11.5px]"
          />
        </div>
        <Button
          size="sm"
          variant="secondary"
          className="gap-1.5"
          disabled={busy || value.trim().length < 20}
          onClick={() => onCheck(value.trim())}
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
          {t("engineCred.check")}
        </Button>
        {pending && matched ? (
          <Button size="sm" className="gap-1.5" disabled={busy} onClick={() => onActivate(value.trim())}>
            {t("engineCred.activate")}
          </Button>
        ) : null}
      </div>

      {missing ? (
        <p className="mt-3 flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] leading-relaxed text-amber-200/90">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
          {t("engineCred.resultNotConfigured")}
        </p>
      ) : null}

      {mismatch ? (
        <p className="mt-3 flex items-start gap-2 rounded-md border border-red-500/30 bg-red-500/10 p-2 text-[11px] leading-relaxed text-red-200/90">
          <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
          {t("engineCred.resultMismatch")}
        </p>
      ) : null}

      {matched ? (
        <p className="mt-3 flex items-start gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 p-2 text-[11px] leading-relaxed text-emerald-200/90">
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
          {result?.activated
            ? t("engineCred.resultActivated")
            : pending
              ? t("engineCred.resultMatchPending")
              : t("engineCred.resultMatch")}
        </p>
      ) : null}

      {!configured ? (
        <p className="mt-2 text-[10.5px] leading-relaxed text-muted-foreground">{t("engineCred.configureFirst")}</p>
      ) : null}
    </section>
  );
}