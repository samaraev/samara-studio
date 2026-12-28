import { useRef } from "react";
import { Plus, Upload } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { captionItems, parseTimecode } from "@/lib/editor/model";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ColorField, SelectField } from "./Fields";
import { TEXT_PRESET_IDS } from "@/lib/editor/model";
import { toast } from "sonner";

export default function CaptionsPanel({ timeline, fps, operations, currentFrame, selectedId }) {
  const { t, formatTimecode } = useI18n();
  const fileRef = useRef(null);
  const captions = captionItems(timeline);

  const updateCaption = (item, patch) => operations.updateItem(item.id, patch);

  const handleImport = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const count = operations.importSrt(text);
    if (!count) toast.error(t("captions.importFailed"));
    event.target.value = "";
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-1 border-b hairline px-3 py-2">
        <Button
          size="sm"
          variant="ghost"
          className="h-7 gap-1 px-2 text-[11.5px]"
          onClick={() =>
            operations.addText({ text: "", role: "caption", atFrame: currentFrame, presetId: "clean-title" })
          }
        >
          <Plus className="h-3.5 w-3.5" /> {t("captions.add")}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 gap-1 px-2 text-[11.5px]"
          onClick={() => fileRef.current?.click()}
        >
          <Upload className="h-3.5 w-3.5" /> {t("captions.import")}
        </Button>
        <input ref={fileRef} type="file" accept=".srt" className="hidden" onChange={handleImport} />
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto scroll-thin p-3">
        {!captions.length ? (
          <div className="rounded-md border border-dashed hairline p-4 text-center">
            <p className="text-[12px] text-foreground/70">{t("captions.empty")}</p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{t("captions.emptyBody")}</p>
          </div>
        ) : null}

        {captions.map((item, index) => {
          const span = item.textSpans?.[0] ?? {};
          return (
            <div
              key={item.id}
              className={
                selectedId === item.id
                  ? "rounded-md border border-primary/60 bg-white/[0.03] p-2"
                  : "rounded-md border hairline bg-white/[0.02] p-2"
              }
              onClick={() => operations.select(item.id)}
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground mono-num">
                  #{index + 1}
                </span>
                <span className="text-[10px] text-muted-foreground mono-num">
                  {formatTimecode(item.from, fps)} → {formatTimecode(item.from + item.durationInFrames, fps)}
                </span>
              </div>
              <Textarea
                value={item.text ?? ""}
                placeholder={t("captions.placeholder")}
                onChange={(event) => updateCaption(item, { text: event.target.value })}
                className="mt-1.5 min-h-[44px] bg-white/5 text-[12px]"
              />
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-muted-foreground">{t("captions.start")}</span>
                  <input
                    defaultValue={formatTimecode(item.from, fps)}
                    onBlur={(event) => {
                      const frames = parseTimecode(event.target.value, fps);
                      updateCaption(item, { from: frames });
                    }}
                    className="h-6 w-full rounded border hairline bg-white/5 px-1.5 text-[10.5px] mono-num outline-none focus:border-primary/60"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-muted-foreground">{t("captions.end")}</span>
                  <input
                    defaultValue={formatTimecode(item.from + item.durationInFrames, fps)}
                    onBlur={(event) => {
                      const frames = parseTimecode(event.target.value, fps);
                      updateCaption(item, { durationInFrames: Math.max(1, frames - item.from) });
                    }}
                    className="h-6 w-full rounded border hairline bg-white/5 px-1.5 text-[10.5px] mono-num outline-none focus:border-primary/60"
                  />
                </label>
              </div>
              <div className="mt-1.5 space-y-1">
                <SelectField
                  label={t("text.preset")}
                  value={item.textStylePresetId ?? "clean-title"}
                  onChange={(presetId) => updateCaption(item, { textStylePresetId: presetId })}
                  options={TEXT_PRESET_IDS.map((id) => ({ value: id, label: t(`text.preset.${id}`) }))}
                />
                <label className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-muted-foreground">{t("text.size")}</span>
                  <input
                    type="number"
                    value={span.fontSize ?? 40}
                    onChange={(event) =>
                      updateCaption(item, {
                        textSpans: [{ ...span, fontSize: Number(event.target.value) }],
                      })
                    }
                    className="h-6 w-[68px] rounded border hairline bg-white/5 px-1.5 text-right text-[10.5px] mono-num outline-none focus:border-primary/60"
                  />
                </label>
                <ColorField
                  label={t("text.color")}
                  value={span.color ?? "#ffffff"}
                  onChange={(color) => updateCaption(item, { textSpans: [{ ...span, color }] })}
                />
                <SelectField
                  label={t("text.position")}
                  value={item.textVerticalAlign ?? "bottom"}
                  onChange={(textVerticalAlign) => updateCaption(item, { textVerticalAlign })}
                  options={[
                    { value: "top", label: "Top" },
                    { value: "middle", label: "Middle" },
                    { value: "bottom", label: "Bottom" },
                  ]}
                />
              </div>
            </div>
          );
        })}
      </div>
      <p className="border-t hairline px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">
        {t("captions.unsupported")}
      </p>
    </div>
  );
}