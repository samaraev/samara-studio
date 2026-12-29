import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import AccountProfile from "@/components/account/AccountProfile";
import AccountCredits from "@/components/account/AccountCredits";
import AccountDataRights from "@/components/account/AccountDataRights";
import { getAccountOverview } from "@/lib/account-fns";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authed/account")({
  head: () => ({ meta: [{ title: "Account — Samara Studio" }] }),
  component: AccountPage,
});

function AccountPage() {
  const { t, lang, setLang, languages } = useI18n();
  const load = useServerFn(getAccountOverview);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    load()
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || "");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [load]);

  return (
    <AppShell active="/account">
      <div className="rise mx-auto w-full max-w-3xl">
        <h1 className="text-[26px] font-semibold tracking-[-0.01em]">{t("account.title")}</h1>
        <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-muted-foreground">
          {t("account.subtitle")}
        </p>

        {loading && !data ? (
          <div className="grid place-items-center py-20">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : error && !data ? (
          <p className="mt-6 text-[12px] text-destructive">{error}</p>
        ) : (
          <div className="mt-6 space-y-4">
            {data?.profile?.account_closed && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/[0.06] p-4">
                <p className="text-[12.5px] font-medium">{t("account.closed")}</p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
                  {t("account.closedHint")}
                </p>
              </div>
            )}

            {data?.profile?.suspended && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/[0.06] p-4">
                <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                  {t("account.suspendedNotice")}
                </p>
              </div>
            )}

            <AccountProfile
              profile={data?.profile}
              owner={data?.owner}
              languages={languages}
              lang={lang}
              onLanguage={setLang}
              t={t}
            />
            <AccountCredits wallet={data?.wallet} counts={data?.counts} t={t} />
            <AccountDataRights t={t} accountClosed={data?.profile?.account_closed === true} />
          </div>
        )}
      </div>
    </AppShell>
  );
}