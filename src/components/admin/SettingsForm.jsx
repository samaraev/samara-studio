import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/lib/i18n";

const COPY = {
  en: {
    title: "Commercial settings",
    creditsPerVideo: "Credits per video",
    enforce: "Charge credits",
    enforceHint:
      "Off: processing runs without a charge. On: credits are held when a job starts and taken only when it completes.",
    refundFailed: "Refund a failed job",
    refundCancelled: "Refund a cancelled job",
    costMode: "Cost model",
    flat: "Flat price per video",
    usage: "From reported usage",
    usageHint:
      "Usage pricing needs the engine to report durations and GPU time. Until it does, every figure is labelled an estimate.",
    flatCredits: "Flat credits",
    perSource: "Credits per source minute",
    perGpu: "Credits per GPU minute",
    perOutput: "Credits per output minute",
    minimum: "Minimum credits",
    referralReward: "Referral reward (credits)",
    referralQualify: "Referral qualifies from (credits purchased)",
    undownloaded: "Undownloaded delivery expiry (days)",
    afterDownload: "After verified download (hours)",
    currency: "Currency",
    save: "Save settings",
    saved: "Settings saved.",
  },
  ru: {
    title: "Коммерческие настройки",
    creditsPerVideo: "Кредитов за видео",
    enforce: "Списывать кредиты",
    enforceHint:
      "Выкл.: обработка идёт без списания. Вкл.: кредиты резервируются при старте задачи и списываются только при завершении.",
    refundFailed: "Возврат за неудачную задачу",
    refundCancelled: "Возврат за отменённую задачу",
    costMode: "Модель стоимости",
    flat: "Фиксированная цена за видео",
    usage: "По отчётной нагрузке",
    usageHint:
      "Для расчёта по нагрузке движок должен сообщать длительности и время GPU. Пока не сообщает, любая цифра помечается как оценка.",
    flatCredits: "Фиксированные кредиты",
    perSource: "Кредитов за минуту исходника",
    perGpu: "Кредитов за минуту GPU",
    perOutput: "Кредитов за минуту результата",
    minimum: "Минимум кредитов",
    referralReward: "Награда за реферала (кредиты)",
    referralQualify: "Реферал засчитывается от (куплено кредитов)",
    undownloaded: "Срок невостребованной доставки (дней)",
    afterDownload: "После подтверждённого скачивания (часов)",
    currency: "Валюта",
    save: "Сохранить настройки",
    saved: "Настройки сохранены.",
  },
};

const FIELDS = [
  ["tokens_per_video", "creditsPerVideo"],
  ["referral_reward_tokens", "referralReward"],
  ["referral_qualifying_tokens", "referralQualify"],
  ["undownloaded_days", "undownloaded"],
  ["after_download_hours", "afterDownload"],
];

const COST_FIELDS = [
  ["flat_credits", "flatCredits"],
  ["per_source_minute", "perSource"],
  ["per_gpu_minute", "perGpu"],
  ["per_output_minute", "perOutput"],
  ["minimum_credits", "minimum"],
];

export default function SettingsForm({ settings, busy = false, onSave }) {
  const { lang } = useI18n();
  const copy = COPY[lang] ?? COPY.en;
  const [form, setForm] = useState({});
  const [cost, setCost] = useState({});
  const [enforce, setEnforce] = useState(false);
  const [refundFailed, setRefundFailed] = useState(true);
  const [refundCancelled, setRefundCancelled] = useState(true);
  const [costMode, setCostMode] = useState("flat");

  useEffect(() => {
    if (!settings) return;
    const next = { currency: settings.currency ?? "EUR" };
    for (const [key] of FIELDS) next[key] = String(settings[key] ?? "");
    setForm(next);

    const model = settings.cost_model ?? {};
    const costNext = {};
    for (const [key] of COST_FIELDS) costNext[key] = String(model[key] ?? "");
    setCost(costNext);
    setCostMode(model.mode === "usage" ? "usage" : "flat");

    setEnforce(settings.enforce_token_balance === true);
    setRefundFailed(settings.refund_failed_jobs !== false);
    setRefundCancelled(settings.refund_cancelled_jobs !== false);
  }, [settings]);

  const submit = () => {
    const payload = {
      enforce_token_balance: enforce,
      refund_failed_jobs: refundFailed,
      refund_cancelled_jobs: refundCancelled,
      currency: form.currency || "EUR",
    };
    for (const [key] of FIELDS) {
      const parsed = Number(form[key]);
      if (Number.isFinite(parsed)) payload[key] = Math.round(parsed);
    }

    const costModel = { ...(settings?.cost_model ?? {}), mode: costMode };
    for (const [key] of COST_FIELDS) {
      const parsed = Number(cost[key]);
      if (Number.isFinite(parsed)) costModel[key] = parsed;
    }
    payload.cost_model = costModel;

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

      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <div className="flex items-center justify-between gap-3 rounded border hairline bg-white/[0.02] px-3 py-1.5">
          <p className="text-[11.5px]">{copy.refundFailed}</p>
          <Switch checked={refundFailed} onCheckedChange={setRefundFailed} />
        </div>
        <div className="flex items-center justify-between gap-3 rounded border hairline bg-white/[0.02] px-3 py-1.5">
          <p className="text-[11.5px]">{copy.refundCancelled}</p>
          <Switch checked={refundCancelled} onCheckedChange={setRefundCancelled} />
        </div>
      </div>

      <div className="mt-4 border-t hairline pt-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">{copy.costMode}</p>
          <select
            value={costMode}
            onChange={(event) => setCostMode(event.target.value)}
            className="h-7 rounded-md border border-input bg-white/[0.03] px-2 text-[11.5px]"
          >
            <option value="flat">{copy.flat}</option>
            <option value="usage">{copy.usage}</option>
          </select>
        </div>

        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {COST_FIELDS.map(([key, labelKey]) => (
            <div key={key}>
              <label htmlFor={key} className="mb-1 block text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                {copy[labelKey]}
              </label>
              <Input
                id={key}
                value={cost[key] ?? ""}
                onChange={(event) => setCost((current) => ({ ...current, [key]: event.target.value }))}
                className="h-8 bg-white/[0.03] text-[12px] mono-num"
              />
            </div>
          ))}
        </div>
        <p className="mt-1.5 text-[10px] leading-relaxed text-muted-foreground/80">{copy.usageHint}</p>
      </div>

      <Button size="sm" className="mt-3 gap-1.5" onClick={submit} disabled={busy}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
        {copy.save}
      </Button>
    </section>
  );
}