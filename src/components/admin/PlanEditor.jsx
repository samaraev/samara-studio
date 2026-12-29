import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/commerce/pricing";
import { useI18n } from "@/lib/i18n";

const COPY = {
  en: {
    title: "Credit packages",
    empty: "No packages yet. Create one below.",
    code: "Code",
    nameEn: "Name (EN)",
    nameRu: "Name (RU)",
    credits: "Credits",
    price: "Price",
    promoPrice: "Promo price",
    promoEnds: "Promo ends",
    from: "Available from",
    until: "Available until",
    visibility: "Visibility",
    eligibility: "Eligibility",
    sort: "Order",
    create: "Save package",
    edit: "Edit",
    public: "Public",
    hidden: "Hidden",
    all: "Everyone",
    newCustomers: "New customers",
    existingCustomers: "Returning customers",
    hint: "Prices in currency units, stored as cents. Leave a date empty for no limit. No price is suggested here: enter your own.",
    reasons: {
      inactive: "inactive",
      not_started: "not started",
      ended: "ended",
      hidden: "hidden",
      new_customers_only: "new customers only",
      existing_customers_only: "returning only",
      ok: "on sale",
    },
  },
  ru: {
    title: "Пакеты кредитов",
    empty: "Пакетов пока нет. Создайте ниже.",
    code: "Код",
    nameEn: "Название (EN)",
    nameRu: "Название (RU)",
    credits: "Кредиты",
    price: "Цена",
    promoPrice: "Акционная цена",
    promoEnds: "Акция до",
    from: "Доступен с",
    until: "Доступен до",
    visibility: "Видимость",
    eligibility: "Для кого",
    sort: "Порядок",
    create: "Сохранить пакет",
    edit: "Изменить",
    public: "Публичный",
    hidden: "Скрытый",
    all: "Все",
    newCustomers: "Новые клиенты",
    existingCustomers: "Постоянные клиенты",
    hint: "Цены в единицах валюты, хранятся в центах. Пустая дата значит без ограничения. Здесь нет подсказок по цене: вводите свою.",
    reasons: {
      inactive: "не продаётся",
      not_started: "ещё не открыт",
      ended: "завершён",
      hidden: "скрыт",
      new_customers_only: "только новые",
      existing_customers_only: "только постоянные",
      ok: "в продаже",
    },
  },
};

const EMPTY = {
  code: "",
  name_en: "",
  name_ru: "",
  tokens: "",
  price: "",
  promo_price: "",
  promo_ends_at: "",
  available_from: "",
  available_until: "",
  visibility: "public",
  eligibility: "all",
  sort: "0",
  active: true,
};

function toIso(value) {
  if (!value) return "";
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) ? date.toISOString() : "";
}

function fromIso(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : "";
}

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

    const payload = {
      code: form.code.trim().toUpperCase(),
      name_en: form.name_en.trim() || form.code.trim().toUpperCase(),
      name_ru: form.name_ru.trim() || form.name_en.trim() || form.code.trim().toUpperCase(),
      tokens,
      price_cents: Math.round(price * 100),
      sort: Math.round(Number(form.sort) || 0),
      visibility: form.visibility,
      eligibility: form.eligibility,
      active: form.active,
    };

    const promoPrice = Number(form.promo_price);
    if (Number.isFinite(promoPrice) && promoPrice > 0) {
      payload.promo_price_cents = Math.round(promoPrice * 100);
    }
    if (form.promo_ends_at) payload.promo_ends_at = toIso(form.promo_ends_at);
    if (form.available_from) payload.available_from = toIso(form.available_from);
    if (form.available_until) payload.available_until = toIso(form.available_until);

    onSave(payload);
  };

  const field = "h-8 w-full rounded-md border border-input bg-white/[0.03] px-2 text-[12px]";

  return (
    <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {copy.title}
      </h2>

      {plans.length ? (
        <ul className="mt-2 space-y-1">
          {plans.map((plan) => {
            const reason = plan.availability?.reason ?? "ok";
            return (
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
                {Number(plan.promo_price_cents ?? 0) > 0 ? (
                  <span className="text-primary/80 mono-num">
                    {formatMoney(plan.promo_price_cents, plan.currency || "EUR", lang)}
                  </span>
                ) : null}
                <span className="text-[10px] text-muted-foreground">{copy.reasons[reason] ?? reason}</span>
                <button
                  type="button"
                  onClick={() =>
                    setForm({
                      code: plan.code,
                      name_en: plan.name_en ?? "",
                      name_ru: plan.name_ru ?? "",
                      tokens: String(plan.tokens ?? ""),
                      price: (Number(plan.price_cents ?? 0) / 100).toFixed(2),
                      promo_price: Number(plan.promo_price_cents ?? 0)
                        ? (Number(plan.promo_price_cents) / 100).toFixed(2)
                        : "",
                      promo_ends_at: fromIso(plan.promo_ends_at),
                      available_from: fromIso(plan.available_from),
                      available_until: fromIso(plan.available_until),
                      visibility: plan.visibility ?? "public",
                      eligibility: plan.eligibility ?? "all",
                      sort: String(plan.sort ?? 0),
                      active: plan.active !== false,
                    })
                  }
                  className="text-[10.5px] text-primary hover:underline"
                >
                  {copy.edit}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-2 text-[11.5px] text-muted-foreground">{copy.empty}</p>
      )}

      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <Input value={form.code} onChange={set("code")} placeholder={copy.code} className="h-8 bg-white/[0.03] text-[12px] uppercase" />
        <Input value={form.name_en} onChange={set("name_en")} placeholder={copy.nameEn} className="h-8 bg-white/[0.03] text-[12px]" />
        <Input value={form.name_ru} onChange={set("name_ru")} placeholder={copy.nameRu} className="h-8 bg-white/[0.03] text-[12px]" />
        <Input value={form.tokens} onChange={set("tokens")} placeholder={copy.credits} className="h-8 bg-white/[0.03] text-[12px] mono-num" />
        <Input value={form.price} onChange={set("price")} placeholder={copy.price} className="h-8 bg-white/[0.03] text-[12px] mono-num" />
        <Input value={form.promo_price} onChange={set("promo_price")} placeholder={copy.promoPrice} className="h-8 bg-white/[0.03] text-[12px] mono-num" />
        <Input type="date" value={form.promo_ends_at} onChange={set("promo_ends_at")} title={copy.promoEnds} className="h-8 bg-white/[0.03] text-[12px]" />
        <Input type="date" value={form.available_from} onChange={set("available_from")} title={copy.from} className="h-8 bg-white/[0.03] text-[12px]" />
        <Input type="date" value={form.available_until} onChange={set("available_until")} title={copy.until} className="h-8 bg-white/[0.03] text-[12px]" />
        <select value={form.visibility} onChange={set("visibility")} className={field}>
          <option value="public">{copy.public}</option>
          <option value="hidden">{copy.hidden}</option>
        </select>
        <select value={form.eligibility} onChange={set("eligibility")} className={field}>
          <option value="all">{copy.all}</option>
          <option value="new_customers">{copy.newCustomers}</option>
          <option value="existing_customers">{copy.existingCustomers}</option>
        </select>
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