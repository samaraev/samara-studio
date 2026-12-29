import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, Coins, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";

const COPY = {
  en: {
    title: "Credits",
    available: "Available",
    reserved: "Reserved {count}",
    lifetime: "Bought {bought} · spent {spent} · refunded {refunded}",
    each: "1 finished video = {cost}",
    topup: "Buy credits",
    referral: "Your referral code",
    copied: "Copied",
    copy: "Copy",
  },
  ru: {
    title: "Кредиты",
    available: "Доступно",
    reserved: "Зарезервировано {count}",
    lifetime: "Куплено {bought} · израсходовано {spent} · возвращено {refunded}",
    each: "1 готовое видео = {cost}",
    topup: "Купить кредиты",
    referral: "Ваш реферальный код",
    copied: "Скопировано",
    copy: "Копировать",
  },
};

export default function BalanceCard({ account, creditsPerVideo = 1 }) {
  const { lang } = useI18n();
  const copy = COPY[lang] ?? COPY.en;
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!account?.referralCode) return;
    try {
      await navigator.clipboard.writeText(account.referralCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="rounded-lg border border-primary/25 bg-primary/[0.06] p-4">
      <div className="flex items-center justify-between">
        <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-primary/90">{copy.title}</p>
        <Coins className="h-3.5 w-3.5 text-primary" />
      </div>
      <p className="mt-1.5 text-[30px] font-semibold leading-none mono-num">{account?.available ?? 0}</p>
      <p className="mt-1 text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{copy.available}</p>
      <p className="mt-1 text-[10.5px] text-muted-foreground mono-num">
        {copy.reserved.replace("{count}", account?.reserved ?? 0)}
      </p>
      <p className="mt-0.5 text-[11px] text-muted-foreground">{copy.each.replace("{cost}", creditsPerVideo)}</p>
      <p className="mt-0.5 text-[10.5px] text-muted-foreground/80 mono-num">
        {copy.lifetime
          .replace("{bought}", account?.lifetime_purchased ?? 0)
          .replace("{spent}", account?.spent ?? 0)
          .replace("{refunded}", account?.refunded ?? 0)}
      </p>

      <Button asChild size="sm" className="mt-3 w-full gap-1.5">
        <Link to="/billing">{copy.topup}</Link>
      </Button>

      {account?.referralCode ? (
        <div className="mt-3 rounded border hairline bg-black/20 px-2 py-1.5">
          <p className="text-[9.5px] uppercase tracking-[0.16em] text-muted-foreground">{copy.referral}</p>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="truncate text-[11.5px] mono-num">{account.referralCode}</span>
            <button
              type="button"
              onClick={handleCopy}
              title={copied ? copy.copied : copy.copy}
              className="shrink-0 rounded p-1 text-muted-foreground hover:bg-white/5 hover:text-foreground"
            >
              {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}