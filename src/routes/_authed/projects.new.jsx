import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2, Sparkles, Wand2 } from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createProject } from "@/lib/server-fns";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/projects/new")({
  head: () => ({ meta: [{ title: "New project — Samara Studio" }] }),
  component: NewProjectPage,
});

const ASPECTS = ["16:9", "9:16", "1:1", "4:5"];
const CONTENT_TYPES = ["social", "interview", "course", "event"];

function NewProjectPage() {
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const create = useServerFn(createProject);
  const [name, setName] = useState("");
  const [mode, setMode] = useState("ai");
  const [aspect, setAspect] = useState("16:9");
  const [contentType, setContentType] = useState("social");
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const project = await create({
        data: { name, mode, aspect_ratio: aspect, content_type: contentType, language: lang },
      });
      toast.success(t("toast.projectCreated"));
      navigate({ to: "/projects/$projectId", params: { projectId: project.id } });
    } catch (error) {
      toast.error(error?.message || t("project.new.failed"));
      setBusy(false);
    }
  };

  return (
    <AppShell active="/">
      <form onSubmit={submit} className="rise mx-auto max-w-2xl">
        <h1 className="text-[22px] font-semibold tracking-[-0.01em]">{t("project.new.title")}</h1>

        <div className="mt-6 space-y-2">
          <label className="text-[12px] font-medium text-muted-foreground">{t("project.new.name")}</label>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t("project.new.namePlaceholder")}
            className="h-10 bg-white/5 text-[14px]"
            autoFocus
          />
        </div>

        <div className="mt-6">
          <p className="text-[12px] font-medium text-muted-foreground">{t("project.new.mode")}</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {[
              { key: "ai", icon: Sparkles, title: t("project.new.mode.ai"), body: t("project.new.mode.aiBody") },
              { key: "manual", icon: Wand2, title: t("project.new.mode.manual"), body: t("project.new.mode.manualBody") },
            ].map((option) => {
              const Icon = option.icon;
              return (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => setMode(option.key)}
                  className={cn(
                    "rounded-lg border p-3 text-left transition-colors",
                    mode === option.key
                      ? "border-primary/70 bg-primary/[0.07]"
                      : "border-[hsl(var(--border))] bg-white/[0.02] hover:border-white/25",
                  )}
                >
                  <span className="flex items-center gap-1.5 text-[12.5px] font-medium">
                    <Icon className="h-3.5 w-3.5 text-primary" />
                    {option.title}
                  </span>
                  <span className="mt-1 block text-[11px] leading-relaxed text-muted-foreground">{option.body}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-6">
          <p className="text-[12px] font-medium text-muted-foreground">{t("project.new.contentType")}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {CONTENT_TYPES.map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setContentType(type)}
                className={cn(
                  "rounded-full border px-3 py-1 text-[11.5px] transition-colors",
                  contentType === type
                    ? "border-primary/70 bg-primary/10 text-foreground"
                    : "border-[hsl(var(--border))] text-muted-foreground hover:text-foreground",
                )}
              >
                {t(`project.new.contentType.${type}`)}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6">
          <p className="text-[12px] font-medium text-muted-foreground">{t("project.new.aspect")}</p>
          <div className="mt-2 flex gap-1.5">
            {ASPECTS.map((ratio) => (
              <button
                key={ratio}
                type="button"
                onClick={() => setAspect(ratio)}
                className={cn(
                  "rounded border px-3 py-1.5 text-[11.5px] mono-num transition-colors",
                  aspect === ratio
                    ? "border-primary/70 bg-primary/10 text-foreground"
                    : "border-[hsl(var(--border))] text-muted-foreground hover:text-foreground",
                )}
              >
                {ratio}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-8 flex items-center gap-2">
          <Button type="submit" disabled={busy} className="gap-1.5">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {busy ? t("project.new.creating") : t("project.new.create")}
          </Button>
          <Button type="button" variant="ghost" onClick={() => navigate({ to: "/" })}>
            {t("common.cancel")}
          </Button>
        </div>
      </form>
    </AppShell>
  );
}