import { Ban } from "lucide-react";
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
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const TONES = {
  active: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  pending: "border-amber-500/40 bg-amber-500/10 text-amber-300",
  superseded: "border-white/15 bg-white/5 text-muted-foreground",
  revoked: "border-red-500/40 bg-red-500/10 text-red-300",
};

function stamp(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" });
}

export default function CredentialHistory({ credentials, secretConfigured, busy, onRevoke }) {
  const { t } = useI18n();
  const rows = credentials ?? [];

  return (
    <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
      <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {t("engineCred.history")}
      </h2>

      {rows.length === 0 ? (
        <p className="mt-2 text-[11px] text-muted-foreground">{t("engineCred.empty")}</p>
      ) : (
        <ul className="mt-2 divide-y divide-white/5">
          {rows.map((record) => (
            <li key={record.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2">
              <span className="font-mono text-[11px] text-foreground/90">{record.hint || "—"}</span>
              <span
                className={cn(
                  "rounded-full border px-1.5 py-0.5 text-[10px] font-medium",
                  TONES[record.status] ?? TONES.superseded,
                )}
              >
                {record.status === "revoked" && secretConfigured
                  ? t("engineCred.status.revokedPending")
                  : t(`engineCred.status.${record.status}`)}
              </span>
              {record.engine_id ? (
                <span className="font-mono text-[10.5px] text-muted-foreground">{record.engine_id}</span>
              ) : null}
              <span className="text-[10.5px] text-muted-foreground">
                {t("engineCred.created")} {stamp(record.created_at) ?? "—"}
              </span>
              {record.activated_at ? (
                <span className="text-[10.5px] text-muted-foreground">
                  {t("engineCred.activated")} {stamp(record.activated_at)}
                </span>
              ) : null}
              {record.revoked_at ? (
                <span className="text-[10.5px] text-muted-foreground">
                  {t("engineCred.revokedAt")} {stamp(record.revoked_at)}
                </span>
              ) : null}
              {record.note ? (
                <span className="min-w-0 truncate text-[10.5px] text-muted-foreground">{record.note}</span>
              ) : null}

              {record.status === "active" || record.status === "pending" ? (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button size="sm" variant="ghost" className="ml-auto h-6 gap-1 px-2 text-[10.5px]" disabled={busy}>
                      <Ban className="h-3 w-3" /> {t("engineCred.revoke")}
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>{t("engineCred.revokeConfirm")}</AlertDialogTitle>
                      <AlertDialogDescription>{t("engineCred.revokeBody")}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                      <AlertDialogAction onClick={() => onRevoke(record.id)}>
                        {t("engineCred.revoke")}
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}