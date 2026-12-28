import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { History } from "lucide-react";
import { restoreVersion } from "@/lib/server-fns";
import { useI18n } from "@/lib/i18n";

const KIND_LABEL = {
  checkpoint: "checkpoint",
  ai_edit: "ai_edit",
  render: "render",
  restore: "restore",
};

export default function VersionList({ versions, onRestored }) {
  const { t, lang } = useI18n();
  const restore = useServerFn(restoreVersion);

  if (!versions?.length) {
    return <p className="text-[11px] leading-relaxed text-muted-foreground">{t("project.detail.versions.empty")}</p>;
  }

  const handleRestore = async (versionId) => {
    try {
      await restore({ data: { versionId } });
      toast.success(t("project.detail.versions.restored"));
      onRestored?.();
    } catch (error) {
      toast.error(error?.message || t("toast.saveFailed"));
    }
  };

  return (
    <ul className="space-y-1">
      {versions.map((version) => (
        <li key={version.id} className="flex items-center gap-2 rounded px-1 py-1 hover:bg-white/[0.03]">
          <History className="h-3 w-3 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[11px] text-foreground/85">{version.label}</span>
            <span className="block text-[10px] text-muted-foreground">
              {KIND_LABEL[version.kind] ?? version.kind} ·{" "}
              {new Date(version.created_date).toLocaleString(lang === "ru" ? "ru-RU" : "en-GB", {
                day: "2-digit",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          </span>
          <button
            type="button"
            onClick={() => handleRestore(version.id)}
            className="shrink-0 rounded px-1.5 py-0.5 text-[10px] text-muted-foreground hover:bg-white/5 hover:text-foreground"
          >
            {t("project.detail.versions.restore")}
          </button>
        </li>
      ))}
    </ul>
  );
}