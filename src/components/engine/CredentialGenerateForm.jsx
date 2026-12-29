import { useState } from "react";
import { KeyRound, Loader2 } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";

export default function CredentialGenerateForm({ defaultEngineId, busy, onGenerate }) {
  const { t } = useI18n();
  const [engineId, setEngineId] = useState(defaultEngineId ?? "");
  const [note, setNote] = useState("");

  return (
    <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
      <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {t("engineCred.generate")}
      </h2>
      <p className="mt-1 max-w-[620px] text-[11px] leading-relaxed text-muted-foreground">
        {t("engineCred.generateNote")}
      </p>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="engine-id" className="text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">
            {t("engineCred.engineId")}
          </Label>
          <Input
            id="engine-id"
            value={engineId}
            onChange={(event) => setEngineId(event.target.value)}
            placeholder="samara-win-01"
            autoComplete="off"
            spellCheck={false}
            className="mt-1 h-8 font-mono text-[11.5px]"
          />
          <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">{t("engineCred.engineIdHint")}</p>
        </div>
        <div>
          <Label htmlFor="engine-note" className="text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">
            {t("engineCred.note")}
          </Label>
          <Input
            id="engine-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={t("engineCred.notePlaceholder")}
            autoComplete="off"
            maxLength={300}
            className="mt-1 h-8 text-[11.5px]"
          />
        </div>
      </div>

      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button size="sm" className="mt-3 gap-1.5" disabled={busy}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
            {t("engineCred.generateAction")}
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("engineCred.generateConfirm")}</AlertDialogTitle>
            <AlertDialogDescription>{t("engineCred.generateConfirmBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => onGenerate({ engineId: engineId.trim(), note: note.trim() })}>
              {t("engineCred.generateAction")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}