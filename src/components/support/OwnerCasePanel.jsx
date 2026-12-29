import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { updateSupportCase } from "@/lib/support-fns";
import { CASE_PRIORITIES, CASE_STATUSES } from "@/lib/support/cases";

const field = "h-8 w-full rounded-md border border-input bg-transparent px-2 text-[12px] outline-none focus:ring-1 focus:ring-ring";

// Owner controls for one case. Internal notes are written to a separate owner-only entity, so a
// customer never receives them, and the note list here comes from the owner-gated read.
export default function OwnerCasePanel({ record, notes = [], onUpdated }) {
  const save = useServerFn(updateSupportCase);
  const [status, setStatus] = useState(record?.status ?? "open");
  const [priority, setPriority] = useState(record?.priority ?? "normal");
  const [reply, setReply] = useState("");
  const [note, setNote] = useState("");
  const [resolution, setResolution] = useState(record?.resolution ?? "");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    try {
      await save({
        data: {
          caseId: record.id,
          status,
          priority,
          reply: reply.trim() || undefined,
          internalNote: note.trim() || undefined,
          resolution,
        },
      });
      toast.success("Request updated");
      setReply("");
      setNote("");
      onUpdated?.();
    } catch (error) {
      toast.error(error?.message || "Could not update the request");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-lg border border-primary/25 bg-primary/[0.04] p-4">
      <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-primary">
        Owner controls
      </h2>

      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <label className="block">
          <span className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Status</span>
          <select value={status} onChange={(event) => setStatus(event.target.value)} className={`${field} mt-1`}>
            {CASE_STATUSES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Priority</span>
          <select
            value={priority}
            onChange={(event) => setPriority(event.target.value)}
            className={`${field} mt-1`}
          >
            {CASE_PRIORITIES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Resolution</span>
          <Input
            value={resolution}
            onChange={(event) => setResolution(event.target.value)}
            maxLength={2000}
            className="mt-1 h-8 text-[12px]"
          />
        </label>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            Customer-visible reply
          </span>
          <Textarea
            value={reply}
            onChange={(event) => setReply(event.target.value)}
            rows={3}
            maxLength={4000}
            className="mt-1 text-[12px]"
          />
        </label>
        <label className="block">
          <span className="flex items-center gap-1 text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            <Lock className="h-3 w-3" /> Internal note (never shown to the customer)
          </span>
          <Textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={3}
            maxLength={4000}
            className="mt-1 text-[12px]"
          />
        </label>
      </div>

      <Button type="button" size="sm" onClick={submit} disabled={busy} className="mt-3 gap-1.5">
        {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        Save changes
      </Button>

      {notes.length > 0 && (
        <div className="mt-4 border-t border-primary/20 pt-3">
          <p className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Internal notes</p>
          <ul className="mt-2 space-y-2">
            {notes.map((entry) => (
              <li key={entry.id} className="rounded-md border border-amber-500/25 bg-amber-500/[0.06] p-2">
                <p className="text-[10px] text-muted-foreground">
                  {entry.author_email} ·{" "}
                  {entry.created_date
                    ? new Date(entry.created_date).toLocaleString("en-GB", {
                        dateStyle: "short",
                        timeStyle: "short",
                        timeZone: "UTC",
                      })
                    : ""}
                </p>
                <p className="mt-1 whitespace-pre-wrap text-[12px] text-foreground">{entry.body}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}