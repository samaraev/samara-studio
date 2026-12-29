import { Link } from "@tanstack/react-router";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NoProposal({ projectId, t }) {
  return (
    <div className="grid place-items-center rounded-lg border border-dashed hairline py-16 text-center">
      <div className="max-w-sm px-4">
        <Sparkles className="mx-auto h-5 w-5 text-primary" />
        <p className="mt-2 text-[13px] font-medium">{t("review.empty.title")}</p>
        <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">{t("review.empty.body")}</p>
        <Button asChild size="sm" variant="outline" className="mt-4">
          <Link to="/projects/$projectId" params={{ projectId }}>
            {t("review.empty.cta")}
          </Link>
        </Button>
      </div>
    </div>
  );
}