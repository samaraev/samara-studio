import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const TONES = {
  active: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  pending: "border-amber-500/40 bg-amber-500/10 text-amber-300",
  rotation_pending: "border-sky-500/40 bg-sky-500/10 text-sky-300",
  revocation_pending: "border-red-500/40 bg-red-500/10 text-red-300",
  revoked: "border-white/15 bg-white/5 text-muted-foreground",
  configuration_mismatch: "border-red-500/40 bg-red-500/10 text-red-300",
  not_configured: "border-amber-500/40 bg-amber-500/10 text-amber-300",
};

// One line of guidance per state, so the screen never leaves the administrator guessing.
const HINTS = {
  not_configured: { key: "engineCred.warnMissing", tone: "amber" },
  pending: { key: "engineCred.warnPending", tone: "amber" },
  rotation_pending: { key: "engineCred.warnPending", tone: "sky" },
  revocation_pending: { key: "engineCred.warnRevoked", tone: "red" },
  revoked: { key: "engineCred.warnRevokedClear", tone: "neutral" },
  configuration_mismatch: { key: "engineCred.warnUnmanaged", tone: "red" },
};

const HINT_TONES = {
  amber: "border-amber-500/30 bg-amber-500/10 text-amber-200/90",
  sky: "border-sky-500/30 bg-sky-500/10 text-sky-200/90",
  red: "border-red-500/30 bg-red-500/10 text-red-200/90",
  neutral: "border-white/10 bg-white/5 text-muted-foreground",
};

function stamp(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" });
}

function Stat({ label, value, detail }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{label}</p>
      <p className="mt-0.5 truncate text-[12px] text-foreground/90">{value}</p>
      {detail ? <p className="truncate text-[10.5px] text-muted-foreground">{detail}</p> : null}
    </div>
  );
}

export default function CredentialStatusCard({ summary }) {
  const { t } = useI18n();
  const state = summary?.state ?? "not_configured";
  const active = summary?.active ?? null;
  const hint = HINTS[state] ?? null;

  return (
    <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {t("engineCred.statusTitle")}
        </h2>
        <span
          className={cn(
            "rounded-full border px-2 py-0.5 text-[10.5px] font-medium",
            TONES[state] ?? TONES.revoked,
          )}
        >
          {t(`engineCred.state.${state}`)}
        </span>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label={t("engineCred.configured")}
          value={summary?.configured ? t("engineCred.configuredYes") : t("engineCred.configuredNo")}
          detail="ENGINE_TOKEN"
        />
        <Stat
          label={t("engineCred.pinned")}
          value={summary?.pinned ? t("engineCred.pinnedYes") : t("engineCred.pinnedNo")}
          detail={summary?.pinned ? "ENGINE_ID" : null}
        />
        <Stat
          label={t("engineCred.machine")}
          value={summary?.engineId || t("engineCred.none")}
          detail={summary?.pinned ? "ENGINE_ID" : t("engineCred.optional")}
        />
        <Stat
          label={t("engineCred.activeCredential")}
          value={active?.hint || t("engineCred.none")}
          detail={active?.activated_at ? `${t("engineCred.activated")} ${stamp(active.activated_at)}` : null}
        />
      </div>

      {active || summary?.lastActivatedAt ? (
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[10.5px] text-muted-foreground">
          {active?.created_at ? <span>{t("engineCred.created")}: {stamp(active.created_at)}</span> : null}
          {summary?.lastActivatedAt ? <span>{t("engineCred.rotated")}: {stamp(summary.lastActivatedAt)}</span> : null}
          {summary?.rotations ? <span>{t("engineCred.rotations")}: {summary.rotations}</span> : null}
        </div>
      ) : null}

      {hint ? (
        <p className={cn("mt-3 rounded-md border p-2 text-[11px] leading-relaxed", HINT_TONES[hint.tone])}>
          {t(hint.key, { hint: summary?.pending?.hint ?? "" })}
        </p>
      ) : null}
    </section>
  );
}