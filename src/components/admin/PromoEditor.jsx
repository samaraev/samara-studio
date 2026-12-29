import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useI18n } from "@/lib/i18n";

const COPY = {
  en: {
    title: "Promo codes",
    empty: "No promo codes yet.",
    code: "Code",
    kind: "Type",
    value: "Value",
    uses: "Uses",
    limit: "Per customer",
    first: "First order only",
    create: "Save code",
    kinds: { percent: "Percent", fixed: "Fixed amount", tokens: "Bonus tokens" },
  },
  ru: {
    title: "Промокоды",
    empty: "Промокодов пока нет.",
    code: "Код",
    kind: "Тип",
    value: "Значение",
    uses: "Использований",
    limit: "На клиента",
    first: "Только первый заказ",
    create: "Сохранить код",
    kinds: { percent: "Процент", fixed: "Фиксированная сумма", tokens: "Бонусные токены" },
  },
};

export default function PromoEditor({ promos = [], busy = false, onSave }) {
  const { lang } = useI18n();
  const copy = COPY[lang] ?? COPY.en;
  const [form, setForm] = useState({
    code: "",
    kind: "percent",
    value: "10",
    max_uses: "0",
    per_customer_limit: "1",
    first_order_only: false,
  });

  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  const submit = () => {
    const value = Number(form.value);
    if (!form.code.trim() || !Number.isFinite(value)) return;
    onSave({
      code: form.code.trim().toUpperCase(),
      kind: form.kind,
      value,
      max_uses: Math.round(Number(form.max_uses) || 0),
      per_customer_limit: Math.round(Number(form.per_customer_limit) || 0),
      first_order_only: form.first_order_only,
      active: true,
    });
  };

  return (
    <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {copy.title}
      </h2>

      {promos.length ? (
        <ul className="mt-2 space-y-1">
          {promos.map((promo) => (
            <li
              key={promo.id}
              className="flex flex-wrap items-center gap-2 rounded border hairline bg-white/[0.02] px-2 py-1.5 text-[11px]"
            >
              <span className="min-w-0 flex-1 truncate mono-num">{promo.code}</span>
              <span className="text-muted-foreground">
                {copy.kinds[promo.kind] ?? promo.kind} {promo.value}
              </span>
              <span className="text-muted-foreground mono-num">
                {promo.uses ?? 0}
                {promo.max_uses ? `/${promo.max_uses}` : ""}
              </span>
              {promo.active === false ? <span className="text-[10px] text-muted-foreground">off</span> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[11.5px] text-muted-foreground">{copy.empty}</p>
      )}

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <Input value={form.code} onChange={set("code")} placeholder={copy.code} className="h-8 bg-white/[0.03] text-[12px] uppercase" />
        <Select value={form.kind} onValueChange={(value) => setForm((current) => ({ ...current, kind: value }))}>
          <SelectTrigger className="h-8 bg-white/[0.03] text-[12px]">
            <SelectValue placeholder={copy.kind} />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(copy.kinds).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input value={form.value} onChange={set("value")} placeholder={copy.value} className="h-8 bg-white/[0.03] text-[12px] mono-num" />
        <Input value={form.max_uses} onChange={set("max_uses")} placeholder={copy.uses} className="h-8 bg-white/[0.03] text-[12px] mono-num" />
        <Input
          value={form.per_customer_limit}
          onChange={set("per_customer_limit")}
          placeholder={copy.limit}
          className="h-8 bg-white/[0.03] text-[12px] mono-num"
        />
        <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <input
            type="checkbox"
            checked={form.first_order_only}
            onChange={(event) => setForm((current) => ({ ...current, first_order_only: event.target.checked }))}
            className="h-3.5 w-3.5 accent-[hsl(var(--primary))]"
          />
          {copy.first}
        </label>
      </div>

      <Button size="sm" className="mt-2 gap-1.5" onClick={submit} disabled={busy}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
        {copy.create}
      </Button>
    </section>
  );
}