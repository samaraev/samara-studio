import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AlertTriangle, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/AuthContext";
import { closeMyAccount, exportMyData } from "@/lib/account-fns";
import { CLOSURE_CONFIRMATION, confirmsClosure } from "@/lib/account/closure";

// Downloading the customer's own data and closing the account. Both actions run on the server; this
// component never decides what is erased or which rows belong to the caller.
export default function AccountDataRights({ t, accountClosed }) {
  const { logout } = useAuth();
  const runExport = useServerFn(exportMyData);
  const close = useServerFn(closeMyAccount);
  const [exporting, setExporting] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState("");

  async function download() {
    setExporting(true);
    setError("");
    try {
      const payload = await runExport();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `samara-account-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success(t("account.exportReady"));
    } catch (err) {
      setError(err?.message || t("account.exportFailed"));
    } finally {
      setExporting(false);
    }
  }

  async function closeAccount() {
    if (!confirmsClosure(confirmText)) return;
    setClosing(true);
    setError("");
    try {
      await close({ data: { confirmation: confirmText } });
      toast.success(t("account.closed"));
      logout();
    } catch (err) {
      setError(err?.message || t("account.closeBlocked"));
      setClosing(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="rounded-lg border hairline bg-card p-4">
        <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {t("account.data")}
        </h2>
        <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">{t("account.dataHint")}</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={download}
          disabled={exporting}
          className="mt-3 gap-1.5"
        >
          {exporting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
          )}
          {exporting ? t("account.exporting") : t("account.export")}
        </Button>
      </div>

      {!accountClosed && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/[0.06] p-4">
          <h2 className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-destructive">
            <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.75} />
            {t("account.close")}
          </h2>
          <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">{t("account.closeHint")}</p>

          <label className="mt-3 block text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">
            {t("account.closeConfirmLabel")}
          </label>
          <Input
            value={confirmText}
            onChange={(event) => setConfirmText(event.target.value)}
            placeholder={CLOSURE_CONFIRMATION}
            autoComplete="off"
            className="mt-1 h-8 max-w-[220px] text-[12px]"
          />

          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={closeAccount}
            disabled={closing || !confirmsClosure(confirmText)}
            className="mt-3 gap-1.5"
          >
            {closing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {closing ? t("account.closing") : t("account.closeButton")}
          </Button>
        </div>
      )}

      {error && <p className="text-[11.5px] text-destructive">{error}</p>}
    </section>
  );
}