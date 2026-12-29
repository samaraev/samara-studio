import { cn } from "@/lib/utils";

// One shell for every marketing section: the same container, the same rhythm, the same type scale.
// `tone` switches between the dark brand surface and the light editorial one.
export default function Section({ id, tone = "light", eyebrow, title, lead, children, className, innerClassName }) {
  const dark = tone === "dark";
  return (
    <section
      id={id}
      className={cn("scroll-mt-20", dark ? "bg-background text-foreground" : "bg-paper text-ink", className)}
    >
      <div className={cn("mx-auto w-full max-w-6xl px-5 py-16 sm:px-8 sm:py-24", innerClassName)}>
        {eyebrow || title || lead ? (
          <div className="max-w-3xl">
            {eyebrow ? (
              <p
                className={cn(
                  "text-[11px] font-semibold uppercase tracking-[0.22em]",
                  dark ? "text-primary" : "text-ink-muted",
                )}
              >
                {eyebrow}
              </p>
            ) : null}
            {title ? (
              <h2 className="mt-3 font-editorial text-[30px] leading-[1.08] tracking-[-0.015em] sm:text-[42px]">
                {title}
              </h2>
            ) : null}
            {lead ? (
              <p
                className={cn(
                  "mt-4 max-w-2xl text-[15px] leading-relaxed",
                  dark ? "text-muted-foreground" : "text-ink-muted",
                )}
              >
                {lead}
              </p>
            ) : null}
          </div>
        ) : null}
        {children}
      </div>
    </section>
  );
}