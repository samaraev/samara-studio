import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Search } from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import { Input } from "@/components/ui/input";
import { requireOwnerRoute } from "@/lib/adminGuard";
import { listSupportQueue } from "@/lib/support-fns";
import { CASE_PRIORITIES, CASE_STATUSES } from "@/lib/support/cases";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/support-queue")({
  beforeLoad: requireOwnerRoute,
  head: () => ({ meta: [{ title: "Support queue — Samara Studio" }] }),
  component: QueuePage,
});

const COPY = {
  en: {
    title: "Support queue",
    subtitle: "Every request, newest first. Filters and paging run on the server.",
    search: "Search subject, email or id",
    all: "All",
    priority: "Priority",
    subject: "Request",
    status: "Status",
    created: "Opened",
    reply: "Last reply",
    empty: "No requests match these filters.",
    capped: "Reading the newest 300 requests.",
    page: "Page",
    of: "of",
  },
  ru: {
    title: "Очередь обращений",
    subtitle: "Все обращения, новые сверху. Фильтры и страницы считаются на сервере.",
    search: "Поиск по теме, почте или id",
    all: "Все",
    priority: "Приоритет",
    subject: "Обращение",
    status: "Статус",
    created: "Открыто",
    reply: "Последний ответ",
    empty: "По этим фильтрам обращений нет.",
    capped: "Показаны последние 300 обращений.",
    page: "Страница",
    of: "из",
  },
};

const TONES = {
  open: "border-amber-500/40 text-amber-300",
  in_progress: "border-sky-500/40 text-sky-300",
  resolved: "border-emerald-500/40 text-emerald-300",
  closed: "border-white/15 text-muted-foreground",
};

const PRIORITY_TONES = {
  low: "border-white/15 text-muted-foreground",
  normal: "border-white/20 text-foreground/80",
  high: "border-amber-500/40 text-amber-300",
  urgent: "border-red-500/50 text-red-300",
};

function when(value, lang) {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleString(lang === "ru" ? "ru-RU" : "en-GB", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "UTC",
  });
}

function QueuePage() {
  const { lang } = useI18n();
  const copy = COPY[lang] ?? COPY.en;
  const load = useServerFn(listSupportQueue);
  const [status, setStatus] = useState("all");
  const [priority, setPriority] = useState("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(() => {
    setLoading(true);
    load({ data: { status, priority, query, page } })
      .then((result) => setData(result))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [load, status, priority, query, page]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <AppShell active="/support-queue">
      <div className="rise">
        <h1 className="text-[26px] font-semibold tracking-[-0.01em]">{copy.title}</h1>
        <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-muted-foreground">{copy.subtitle}</p>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1">
            {["all", ...CASE_STATUSES].map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setStatus(value);
                  setPage(1);
                }}
                className={cn(
                  "rounded-md border px-2 py-1 text-[11px] capitalize transition-colors",
                  status === value
                    ? "border-primary/50 bg-primary/10 text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {value === "all" ? copy.all : value.replace("_", " ")}
                {data?.counts?.[value] !== undefined ? ` ${data.counts[value]}` : ""}
              </button>
            ))}
          </div>

          <select
            value={priority}
            onChange={(event) => {
              setPriority(event.target.value);
              setPage(1);
            }}
            className="h-8 rounded-md border border-input bg-transparent px-2 text-[11.5px] text-foreground"
          >
            <option value="all">{copy.all}</option>
            {CASE_PRIORITIES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>

          <div className="relative ml-auto w-full max-w-[260px]">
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
          ) : !data?.items?.length ? (
            <div className="rounded-lg border border-dashed hairline py-12 text-center">
              <p className="text-[12.5px] text-muted-foreground">{copy.empty}</p>
            </div>
          ) : (
            <ul className="space-y-2">
              {data.items.map((item) => (
                <li key={item.id}>
                  <Link
                    to="/support/$caseId"
                    params={{ caseId: item.id }}
                    className="flex flex-wrap items-center gap-3 rounded-lg border hairline bg-card p-3 transition-colors hover:border-primary/40"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-medium text-foreground">{item.subject}</p>
                      <p className="mt-0.5 truncate text-[10.5px] text-muted-foreground">
                        {item.email || item.user_id} · {item.category}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "rounded border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em]",
                        PRIORITY_TONES[item.priority] ?? PRIORITY_TONES.normal,
                      )}
                    >
                      {item.priority}
                    </span>
                    <span
                      className={cn(
                        "rounded border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em]",
                        TONES[item.status] ?? TONES.closed,
                      )}
                    >
                      {item.status.replace("_", " ")}
                    </span>
                    <span className="hidden shrink-0 text-[10.5px] text-muted-foreground sm:block">
                      {when(item.last_reply_at ?? item.created_date, lang)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between text-[11px] text-muted-foreground">
          <span>{data?.capped ? copy.capped : ""}</span>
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