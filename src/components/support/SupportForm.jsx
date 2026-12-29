import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CASE_CATEGORIES } from "@/lib/support/cases";
import { useI18n } from "@/lib/i18n";

const fieldClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-2.5 text-[12.5px] text-foreground outline-none focus:ring-1 focus:ring-ring";

export default function SupportForm({ projects = [], onSubmit, busy }) {
  const { t } = useI18n();
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("processing");
  const [projectId, setProjectId] = useState("");
  const [message, setMessage] = useState("");

  function submit(event) {
    event.preventDefault();
    onSubmit({ subject, category, projectId, message }).then((ok) => {
      if (!ok) return;
      setSubject("");
      setMessage("");
      setProjectId("");
      setCategory("processing");
    });
  }

  const ready = subject.trim().length >= 3 && message.trim().length >= 10 && !busy;

  return (
    <form onSubmit={submit} className="rounded-lg border hairline bg-card p-4">
      <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {t("support.new")}
      </h2>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">
            {t("support.subject")}
          </span>
          <Input
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            placeholder={t("support.subjectPlaceholder")}
            maxLength={160}
            className="mt-1 h-9 text-[12.5px]"
          />
        </label>

        <label className="block">
          <span className="text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">
            {t("support.category")}
          </span>
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            className={`${fieldClass} mt-1`}
          >
            {CASE_CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {t(`support.cat.${value}`)}
              </option>
            ))}
          </select>
        </label>

        <label className="block sm:col-span-2">
          <span className="text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">
            {t("support.project")}
          </span>
          <select
            value={projectId}
            onChange={(event) => setProjectId(event.target.value)}
            className={`${fieldClass} mt-1`}
          >
            <option value="">{t("support.projectNone")}</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </label>

        <label className="block sm:col-span-2">
          <span className="text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">
            {t("support.message")}
          </span>
          <Textarea
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder={t("support.messagePlaceholder")}
            rows={4}
            maxLength={4000}
            className="mt-1 text-[12.5px]"
          />
        </label>
      </div>

      <div className="mt-3 flex items-center gap-3">
        <Button type="submit" size="sm" disabled={!ready} className="gap-1.5">
          {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {busy ? t("support.submitting") : t("support.submit")}
        </Button>
        <span className="text-[10.5px] text-muted-foreground">{t("support.limitHint")}</span>
      </div>
    </form>
  );
}