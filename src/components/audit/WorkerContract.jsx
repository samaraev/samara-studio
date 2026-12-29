import { cn } from "@/lib/utils";

const TITLE = { en: "Worker API contract v5", ru: "Контракт Worker API v5" };
const NOTE = {
  en: "Read from the deployed implementation on 29 December 2026. The reference below is in English, like the downloadable document, which carries the full JSON schemas.",
  ru: "Сверено с развёрнутой реализацией 29 декабря 2026. Справочник ниже на английском, как и скачиваемый документ с полными JSON-схемами.",
};

function Block({ block }) {
  if (block.kind === "h3") {
    return <h3 className="mt-5 text-[12px] font-semibold text-foreground">{block.text}</h3>;
  }

  if (block.kind === "p") {
    return <p className="mt-2 text-[11.5px] leading-relaxed text-foreground/75">{block.text}</p>;
  }

  if (block.kind === "list") {
    return (
      <ul className="mt-2 space-y-1.5 border-l hairline pl-3">
        {block.items.map((item, index) => (
          <li key={index} className="text-[11.5px] leading-relaxed text-foreground/75">
            {item}
          </li>
        ))}
      </ul>
    );
  }

  if (block.kind === "code") {
    return (
      <pre className="scroll-thin mt-2 overflow-x-auto rounded-md border hairline surface-2 p-3 text-[10px] leading-relaxed text-foreground/75">
        {block.text}
      </pre>
    );
  }

  if (block.kind === "table") {
    return (
      <div className="scroll-thin mt-2 overflow-x-auto rounded-md border hairline">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="surface-2">
              {block.columns.map((column) => (
                <th
                  key={column}
                  className="whitespace-nowrap px-2.5 py-1.5 text-[9.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground"
                >
                  {column || "\u00a0"}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="border-t hairline">
                {row.map((cell, cellIndex) => (
                  <td
                    key={cellIndex}
                    className={cn(
                      "px-2.5 py-1.5 align-top text-[11px] leading-relaxed",
                      cellIndex === 0
                        ? "whitespace-nowrap font-medium text-foreground/90"
                        : "text-foreground/70",
                    )}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return null;
}

export default function WorkerContract({ contract, lang }) {
  return (
    <section className="mt-9 border-t hairline pt-6">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {TITLE[lang] ?? TITLE.en}
      </h2>
      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
        {contract.updated}. {NOTE[lang] ?? NOTE.en}
      </p>
      <div className="mt-3">
        {contract.blocks.map((block, index) => (
          <Block key={index} block={block} />
        ))}
      </div>
    </section>
  );
}