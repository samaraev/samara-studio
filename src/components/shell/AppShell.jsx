import { Link, useNavigate } from "@tanstack/react-router";
import {
  LogOut,
  Clapperboard,
  ListChecks,
  FileText,
  Server,
  ClipboardCheck,
  Sparkles,
  HardDrive,
  Coins,
  Archive,
  BarChart3,
  CreditCard,
  Cpu,
  KeyRound,
  Settings,
  Users,
  LifeBuoy,
  Inbox,
} from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { useI18n } from "@/lib/i18n";
import { isOwner } from "@/lib/admin";
import { cn } from "@/lib/utils";

export default function AppShell({ children, active }) {
  const { t, lang, setLang } = useI18n();
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  // Administrative destinations are hidden from customers. Hiding is not the control: the admin
  // routes refuse a non-operator in beforeLoad and every admin server function refuses again.
  const nav = [
    { key: "nav.create", to: "/create", icon: Sparkles, primary: true },
    { key: "nav.videos", to: "/dashboard", icon: Clapperboard },
    { key: "nav.jobs", to: "/jobs", icon: ListChecks },
    { key: "nav.billing", to: "/billing", icon: Coins },
    { key: "nav.account", to: "/account", icon: Settings },
    ...(isOwner(user)
      ? [{ key: "nav.support", to: "/support-queue", icon: Inbox }]
      : [{ key: "nav.support", to: "/support", icon: LifeBuoy }]),
    ...(isOwner(user)
      ? [
          { key: "nav.customers", to: "/customers", icon: Users },
          { key: "nav.processing", to: "/processing", icon: Server },
          { key: "nav.engine", to: "/engine", icon: Cpu },
          { key: "nav.engineCredentials", to: "/engine-credentials", icon: KeyRound },
          { key: "nav.storage", to: "/storage", icon: HardDrive },
          { key: "nav.commerce", to: "/commerce", icon: CreditCard },
          { key: "nav.retention", to: "/retention", icon: Archive },
          { key: "nav.insights", to: "/insights", icon: BarChart3 },
          { key: "nav.audit", to: "/audit", icon: ClipboardCheck },
          { key: "nav.report", to: "/report", icon: FileText },
        ]
      : []),
  ];

  return (
    <div className="min-h-screen surface-0 text-foreground">
      {/* No fixed height and no nowrap: the bar grows and wraps instead of clipping its own items.
          Sticky keeps it above the page, and the z-index sits above every page surface. */}
      <header className="sticky top-0 z-40 border-b hairline bg-[hsl(var(--surface-0))]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2 sm:gap-x-5 sm:px-5">
          <Link to="/dashboard" className="group order-1 flex shrink-0 items-baseline gap-2 sm:order-none">
            <span className="text-[15px] font-semibold tracking-[0.22em] text-foreground">
              SAMARA
            </span>
            <span className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
              Studio
            </span>
          </Link>

          <nav className="order-3 flex w-full flex-wrap items-center gap-1 sm:order-none sm:w-auto sm:min-w-0 sm:flex-1">
            {nav.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={cn(
                    "flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1.5 text-[12.5px] text-muted-foreground transition-colors hover:bg-white/5 hover:text-foreground sm:px-2.5 sm:text-[13px]",
                    active === item.to && "bg-white/5 text-foreground",
                    item.primary &&
                      active !== item.to &&
                      "border border-primary/35 text-primary hover:border-primary/60 hover:bg-primary/10",
                    item.primary && active === item.to && "border border-primary/60 bg-primary/15 text-foreground",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span className="hidden lg:inline">{t(item.key)}</span>
                </Link>
              );
            })}
          </nav>

          <div className="order-2 ml-auto flex shrink-0 items-center gap-2 sm:order-none sm:gap-3">

            <div className="flex items-center rounded-md border hairline p-0.5">
              {["en", "ru"].map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  aria-pressed={lang === code}
                  className={cn(
                    "rounded px-2 py-1 text-[11px] font-medium uppercase tracking-wider transition-colors",
                    lang === code
                      ? "bg-white/10 text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {code}
                </button>
              ))}
            </div>
            <div className="hidden items-center gap-2 sm:flex">
              <div className="grid h-7 w-7 place-items-center rounded-full bg-white/8 text-[11px] font-semibold text-white/80">
                {(user?.full_name || user?.email || "?").slice(0, 1).toUpperCase()}
              </div>
              <span className="max-w-[150px] truncate text-[12px] text-muted-foreground">
                {user?.full_name || user?.email}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                logout();
                navigate({ to: "/" });
              }}
              title={t("nav.signout")}
              className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-white/5 hover:text-foreground"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1400px] px-4 pb-20 pt-6 sm:px-5 sm:pt-8">{children}</main>
    </div>
  );
}