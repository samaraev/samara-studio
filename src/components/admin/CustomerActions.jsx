import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2, ShieldOff, ShieldCheck, Coins } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { grantTokens } from "@/lib/admin-fns";
import { setCustomerSuspension } from "@/lib/admin-customers-fns";

// Two owner actions on one customer, each audited on the server: suspension, and a credit grant that
// goes through the existing ledger with a reason and an idempotency key. There is no balance editor.
export default function CustomerActions({ customer, onChanged }) {
  const suspend = useServerFn(setCustomerSuspension);
  const grant = useServerFn(grantTokens);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [tokens, setTokens] = useState("");
  const [note, setNote] = useState("");
  const [granting, setGranting] = useState(false);
  // One key per attempt: a double click cannot post the same grant twice.
  const [grantKey, setGrantKey] = useState(() => `admin:${Date.now()}`);

  const suspended = customer?.status === "suspended";

  async function toggle() {
    setBusy(true);
    try {
      await suspend({
        data: { userId: customer.id, suspended: !suspended, reason: reason.trim() },
      });
      toast.success(suspended ? "Account restored" : "Account suspended");
      setReason("");
      onChanged?.();
    } catch (error) {
      toast.error(error?.message || "Could not change the account state");
    } finally {
      setBusy(false);
    }
  }

  async function addCredits() {
    const amount = Number.parseInt(tokens, 10);
    if (!Number.isFinite(amount) || amount === 0) {
      toast.error("Enter a non-zero credit amount");
      return;
    }
    if (note.trim().length < 3) {
      toast.error("Give a reason for the credit adjustment");
      return;
    }
    setGranting(true);
    try {
      const result = await grant({
        data: { userId: customer.id, tokens: amount, note: note.trim(), idempotencyKey: grantKey },
      });
      if (result?.ok === false) {
        toast.error(result.reason || "The ledger refused the adjustment");
      } else {
        toast.success(result?.duplicate ? "Already applied" : "Credits adjusted");
        setTokens("");
        setNote("");
        setGrantKey(`admin:${Date.now()}`);
        onChanged?.();
      }
    } catch (error) {
      toast.error(error?.message || "Could not adjust credits");
    } finally {
      setGranting(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-lg border hairline bg-card p-4">
        <h2 className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {suspended ? <ShieldOff className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}
          {suspended ? "Suspended" : "Active"}
        </h2>
        <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">
          A suspended account keeps its data and can still reach support, but uploads, new videos and
          purchases are refused by the server until it is restored.
        </p>
        {!suspended && (
          <Textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Reason (stored with the audit event)"
            rows={2}
            maxLength={400}
            className="mt-2 text-[12px]"
          />
        )}
        <Button
          type="button"
          size="sm"
          variant={suspended ? "outline" : "destructive"}
          disabled={busy || (!suspended && reason.trim().length < 3)}
          onClick={toggle}
          className="mt-2 gap-1.5"
        >
          {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {suspended ? "Restore account" : "Suspend account"}
        </Button>
      </section>

      <section className="rounded-lg border hairline bg-card p-4">
        <h2 className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          <Coins className="h-3.5 w-3.5" />
          Credit adjustment
        </h2>
        <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">
          Written to the ledger as a posted transaction with your email as the actor. Historical
          transactions are never rewritten.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Input
            value={tokens}
            onChange={(event) => setTokens(event.target.value)}
            inputMode="numeric"
            placeholder="+10 / -5"
            className="h-8 w-28 text-[12px]"
          />
          <Input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Reason"
            maxLength={240}
            className="h-8 flex-1 min-w-[160px] text-[12px]"
          />
        </div>
        <Button
          type="button"
          size="sm"
          disabled={granting || !tokens.trim() || note.trim().length < 3}
          onClick={addCredits}
          className="mt-2 gap-1.5"
        >
          {granting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Apply to ledger
        </Button>
      </section>
    </div>
  );
}