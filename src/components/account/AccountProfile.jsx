import { Link } from "@tanstack/react-router";
import { Settings2 } from "lucide-react";
import { cn } from "@/lib/utils";

function formatDate(value, lang) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(lang === "ru" ? "ru-RU" : "en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export default function AccountProfile({ profile, owner, languages = [], lang, onLanguage, t }) {
  const rows = [
    { label: t("account.email"), value: profile?.email || "—" },
    { label: t("account.name"), value: profile?.full_name || "—" },
    { label: t("account.memberSince"), value: formatDate(profile?.member_since, lang) },
    { label: t("account.role"), value: owner ? t("account.role.owner") : t("account.role.customer") },
  ];

  return (
    <section className="rounded-lg border hairline bg-card p-4">
      <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {t("account.profile")}
      </h2>

      <dl className="mt-3 grid gap-2 sm:grid-cols-2">
        {rows.map((row) => (
          <div key={row.label} className="min-w-0">
            <dt className="text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">{row.label}</dt>
            <dd className="truncate text-[13px] text-foreground" title={row.value}>
              {row.value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-4 border-t hairline pt-3">
        <p className="text-[11px] font-medium text-foreground">{t("account.language")}</p>
        <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
          {t("account.languageHint")}
        </p>
        <div className="mt-2 inline-flex items-center rounded-md border hairline p-0.5">
          {languages.map((item) => (
            <button
              key={item.code}
              type="button"
              onClick={() => onLanguage(item.code)}
              aria-pressed={lang === item.code}
              className={cn(
                "rounded px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider transition-colors",
                lang === item.code
                  ? "bg-white/10 text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {item.short}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 border-t hairline pt-3">
        <p className="text-[11px] font-medium text-foreground">{t("account.preferences")}</p>
        <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
          {t("account.preferencesHint")}
        </p>
        <Link
          to="/preferences"
          className="mt-1.5 inline-flex items-center gap-1.5 text-[12px] text-primary hover:underline"
        >
          <Settings2 className="h-3.5 w-3.5" strokeWidth={1.75} />
          {t("account.openPreferences")}
        </Link>
      </div>
    </section>
  );
}