import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Search } from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import CustomerTable from "@/components/admin/CustomerTable";
import { Input } from "@/components/ui/input";
import { requireOwnerRoute } from "@/lib/adminGuard";
import { listCustomers } from "@/lib/admin-customers-fns";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authed/customers")({
  beforeLoad: requireOwnerRoute,
  head: () => ({ meta: [{ title: "Customers — Samara Studio" }] }),
  component: CustomersPage,
});

const COPY = {
  en: {
    title: "Customers",
    subtitle: "Every registered account. Search and paging run on the server; no footage is listed here.",
    search: "Search email, name or id",
    empty: "No customers yet.",
    capped: "Built from the newest 500 accounts.",
    showing: "Showing",
    page: "Page",
    of: "of",
  },
  ru: {
    title: "Клиенты",
    subtitle: "Все зарегистрированные аккаунты. Поиск и страницы считаются на сервере; видео здесь не показывается.",
    search: "Поиск по почте, имени или id",
    empty: "Клиентов пока нет.",
    capped: "Данные по последним 500 аккаунтам.",
    showing: "Показано",
    page: "Страница",
    of: "из",
  },
};

function CustomersPage() {
  const { lang } = useI18n();
  const copy = COPY[lang] ?? COPY.en;
  const load = useServerFn(listCustomers);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(() => {
    setLoading(true);
    load({ data: { query, page } })
      .then((result) => setData(result))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [load, query, page]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <AppShell active="/customers">
      <div className="rise">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-[26px] font-semibold tracking-[-0.01em]">{copy.title}</h1>
            <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-muted-foreground">{copy.subtitle}</p>
          </div>
          <div className="relative w-full max-w-[260px]">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
              placeholder={copy.search}
              className="h-8 pl-7 text-[12px]"
            />
          </div>
        </div>

        <div className="mt-4">
          {loading && !data ? (
            <div className="grid place-items-center py-20">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : !data?.rows?.length ? (
            <div className="rounded-lg border border-dashed hairline py-12 text-center">
              <p className="text-[12.5px] text-muted-foreground">{copy.empty}</p>
            </div>
          ) : (
            <CustomerTable rows={data.rows} />
          )}
        </div>

        <div className="mt-4 flex items-center justify-between text-[11px] text-muted-foreground">
          <span>
            {data?.capped ? copy.capped : ""}
            {data?.total !== undefined ? ` · ${copy.showing} ${data.rows?.length ?? 0} / ${data.total}` : ""}
          </span>
          <span className="flex items-center gap-2">
            <button
              type="button"
              disabled={!data || data.page <= 1}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
              className="rounded border hairline px-2 py-1 disabled:opacity-40"
            >
              ‹
            </button>
            <span className="mono-num">
              {copy.page} {data?.page ?? 1} {copy.of} {data?.pages ?? 1}
            </span>
            <button
              type="button"
              disabled={!data || data.page >= data.pages}
              onClick={() => setPage((value) => value + 1)}
              className="rounded border hairline px-2 py-1 disabled:opacity-40"
            >
              ›
            </button>
          </span>
        </div>
      </div>
    </AppShell>
  );
}