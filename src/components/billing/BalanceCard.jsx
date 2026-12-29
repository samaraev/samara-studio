import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, Coins, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";

const COPY = {
  en: {
    title: "Token balance",
    each: "1 finished video = {cost}",
    lifetime: "Bought {bought} · used {spent}",
    topup: "Buy tokens",
    referral: "Your referral code",
    copied: "Copied",
    copy: "Copy",
  },
  ru: {
    title: "Баланс токенов",
    each: "1 готовое видео = {cost}",
    lifetime: "Куплено {bought} · израсходовано {spent}",
    topup: "Купить токены",
    referral: "Ваш реферальный код",
    copied: "Скопировано",
    copy: "Копировать",
  },
};

export default function BalanceCard({ account, tokensPerVideo = 1 }) {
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
      <p className="mt-1.5 text-[30px] font-semibold leading-none mono-num">{account?.balance ?? 0}</p>
      <p className="mt-1.5 text-[11px] text-muted-foreground">{copy.each.replace("{cost}", tokensPerVideo)}</p>
      <p className="mt-0.5 text-[10.5px] text-muted-foreground/80 mono-num">
        {copy.lifetime
          .replace("{bought}", account?.lifetime_purchased ?? 0)
          .replace("{spent}", account?.lifetime_spent ?? 0)}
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