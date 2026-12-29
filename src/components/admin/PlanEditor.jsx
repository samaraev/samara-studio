import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/commerce/pricing";
import { useI18n } from "@/lib/i18n";

const COPY = {
  en: {
    title: "Token bundles",
    empty: "No bundles yet. Create one below.",
    code: "Code",
    nameEn: "Name (EN)",
    nameRu: "Name (RU)",
    tokens: "Tokens",
    price: "Price",
    sort: "Order",
    create: "Save bundle",
    edit: "Edit",
    active: "Active",
    hint: "Prices are entered in currency units and stored as cents.",
  },
  ru: {
    title: "Наборы токенов",
    empty: "Наборов пока нет. Создайте ниже.",
    code: "Код",
    nameEn: "Название (EN)",
    nameRu: "Название (RU)",
    tokens: "Токены",
    price: "Цена",
    sort: "Порядок",
    create: "Сохранить набор",
    edit: "Изменить",
    active: "Активен",
    hint: "Цены вводятся в единицах валюты и хранятся в центах.",
  },
};

const EMPTY = { code: "", name_en: "", name_ru: "", tokens: "5", price: "", sort: "0" };

export default function PlanEditor({ plans = [], busy = false, onSave }) {
  const { lang } = useI18n();
  const copy = COPY[lang] ?? COPY.en;
  const [form, setForm] = useState(EMPTY);

  useEffect(() => {
    setForm(EMPTY);
  }, [plans.length]);

  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  const submit = () => {
    const tokens = Math.round(Number(form.tokens));
    const price = Number(form.price);
    if (!form.code.trim() || !Number.isFinite(tokens) || tokens <= 0 || !Number.isFinite(price)) return;
    onSave({
      code: form.code.trim().toUpperCase(),
      name_en: form.name_en.trim() || form.code.trim().toUpperCase(),
      name_ru: form.name_ru.trim() || form.name_en.trim() || form.code.trim().toUpperCase(),
      tokens,
      price_cents: Math.round(price * 100),
      sort: Math.round(Number(form.sort) || 0),
      active: true,
    });
  };

  return (
    <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {copy.title}
      </h2>

      {plans.length ? (
        <ul className="mt-2 space-y-1">
          {plans.map((plan) => (
            <li
              key={plan.id}
              className="flex flex-wrap items-center gap-2 rounded border hairline bg-white/[0.02] px-2 py-1.5 text-[11px]"
            >
              <span className="min-w-0 flex-1 truncate">
                {plan.code} · {(lang === "ru" ? plan.name_ru : plan.name_en) || plan.name_en}
              </span>
              <span className="text-muted-foreground mono-num">{plan.tokens}</span>
              <span className="text-muted-foreground mono-num">
                {formatMoney(plan.price_cents, plan.currency || "EUR", lang)}
              </span>
              {plan.active === false ? (
                <span className="text-[10px] text-muted-foreground">{copy.active}: —</span>
              ) : null}
              <button
                type="button"
                onClick={() =>
                  setForm({
                    code: plan.code,
                    name_en: plan.name_en ?? "",
                    name_ru: plan.name_ru ?? "",
                    tokens: String(plan.tokens ?? ""),
                    price: (Number(plan.price_cents ?? 0) / 100).toFixed(2),
                    sort: String(plan.sort ?? 0),
                  })
                }
                className="text-[10.5px] text-primary hover:underline"
              >
                {copy.edit}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[11.5px] text-muted-foreground">{copy.empty}</p>
      )}

      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <Input value={form.code} onChange={set("code")} placeholder={copy.code} className="h-8 bg-white/[0.03] text-[12px] uppercase" />
        <Input value={form.name_en} onChange={set("name_en")} placeholder={copy.nameEn} className="h-8 bg-white/[0.03] text-[12px]" />
        <Input value={form.name_ru} onChange={set("name_ru")} placeholder={copy.nameRu} className="h-8 bg-white/[0.03] text-[12px]" />
        <Input value={form.tokens} onChange={set("tokens")} placeholder={copy.tokens} className="h-8 bg-white/[0.03] text-[12px] mono-num" />
        <Input value={form.price} onChange={set("price")} placeholder={copy.price} className="h-8 bg-white/[0.03] text-[12px] mono-num" />
        <Input value={form.sort} onChange={set("sort")} placeholder={copy.sort} className="h-8 bg-white/[0.03] text-[12px] mono-num" />
      </div>
      <p className="mt-1.5 text-[10px] text-muted-foreground/80">{copy.hint}</p>

      <Button size="sm" className="mt-2 gap-1.5" onClick={submit} disabled={busy}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
        {copy.create}
      </Button>
    </section>
  );
}