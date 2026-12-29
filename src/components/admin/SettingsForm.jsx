import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/lib/i18n";

const COPY = {
  en: {
    title: "Commercial settings",
    tokensPerVideo: "Tokens per video",
    enforce: "Enforce token balance",
    enforceHint: "Off: edits run without a charge, exactly as today. On: a customer must hold the tokens first.",
    referralReward: "Referral reward (tokens)",
    referralQualify: "Referral qualifies from (tokens purchased)",
    undownloaded: "Undownloaded delivery expiry (days)",
    afterDownload: "After verified download (hours)",
    currency: "Currency",
    save: "Save settings",
    saved: "Settings saved.",
  },
  ru: {
    title: "Коммерческие настройки",
    tokensPerVideo: "Токенов за видео",
    enforce: "Списывать токены",
    enforceHint: "Выкл.: монтаж идёт без списания, как сейчас. Вкл.: у клиента сначала должны быть токены.",
    referralReward: "Награда за реферала (токены)",
    referralQualify: "Реферал засчитывается от (куплено токенов)",
    undownloaded: "Срок невостребованной доставки (дней)",
    afterDownload: "После подтверждённого скачивания (часов)",
    currency: "Валюта",
    save: "Сохранить настройки",
    saved: "Настройки сохранены.",
  },
};

const FIELDS = [
  ["tokens_per_video", "tokensPerVideo"],
  ["referral_reward_tokens", "referralReward"],
  ["referral_qualifying_tokens", "referralQualify"],
  ["undownloaded_days", "undownloaded"],
  ["after_download_hours", "afterDownload"],
];

export default function SettingsForm({ settings, busy = false, onSave }) {
  const { lang } = useI18n();
  const copy = COPY[lang] ?? COPY.en;
  const [form, setForm] = useState({});
  const [enforce, setEnforce] = useState(false);

  useEffect(() => {
    if (!settings) return;
    const next = { currency: settings.currency ?? "EUR" };
    for (const [key] of FIELDS) next[key] = String(settings[key] ?? "");
    setForm(next);
    setEnforce(settings.enforce_token_balance === true);
  }, [settings]);

  const submit = () => {
    const payload = { enforce_token_balance: enforce, currency: form.currency || "EUR" };
    for (const [key] of FIELDS) {
      const parsed = Number(form[key]);
      if (Number.isFinite(parsed)) payload[key] = Math.round(parsed);
    }
    onSave(payload);
  };

  return (
    <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {copy.title}
      </h2>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {FIELDS.map(([key, labelKey]) => (
          <div key={key}>
            <label htmlFor={key} className="mb-1 block text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">
              {copy[labelKey]}
            </label>
            <Input
              id={key}
              value={form[key] ?? ""}
              onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))}
              className="h-8 bg-white/[0.03] text-[12px] mono-num"
            />
          </div>
        ))}
        <div>
          <label
            htmlFor="currency"
            className="mb-1 block text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground"
          >
            {copy.currency}
          </label>
          <Input
            id="currency"
            value={form.currency ?? ""}
            onChange={(event) =>
              setForm((current) => ({ ...current, currency: event.target.value.toUpperCase().slice(0, 3) }))
            }
            className="h-8 bg-white/[0.03] text-[12px] uppercase"
          />
        </div>
      </div>

      <div className="mt-3 flex items-start justify-between gap-4 rounded border hairline bg-white/[0.02] px-3 py-2">
        <div>
          <p className="text-[12px]">{copy.enforce}</p>
          <p className="mt-0.5 text-[10.5px] leading-relaxed text-muted-foreground">{copy.enforceHint}</p>
        </div>
        <Switch checked={enforce} onCheckedChange={setEnforce} />
      </div>

      <Button size="sm" className="mt-3 gap-1.5" onClick={submit} disabled={busy}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
        {copy.save}
      </Button>
    </section>
  );
}