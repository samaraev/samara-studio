import { AlignCenter, RotateCcw } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { getItem, TEXT_PRESET_IDS, transitionFor } from "@/lib/editor/model";
import { ColorField, NumberField, RangeField, Section, SelectField, TextField } from "./Fields";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export default function InspectorPanel({ timeline, fps, selectedId, operations }) {
  const { t, formatTimecode } = useI18n();
  const item = selectedId ? getItem(timeline, selectedId) : null;
  const canvas = timeline?.samara?.canvas ?? { width: 1920, height: 1080 };
  const tracks = [...(timeline?.tracks ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  if (!item) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-1 px-6 text-center">
        <p className="text-[12.5px] text-foreground/70">{t("editor.empty.selection")}</p>
        <p className="text-[11px] leading-relaxed text-muted-foreground">{t("editor.empty.selectionBody")}</p>
      </div>
    );
  }

  const span = item.textSpans?.[0] ?? {};
  const transition = transitionFor(timeline, item.id);
  const isText = item.type === "text";
  const isAudio = item.type === "audio" || item.type === "video";
  const unsupportedKeys = Object.keys(item.samaraUnknown ?? {});

  const patchText = (patch) =>
    operations.updateItem(item.id, {
      textSpans: [{ ...span, ...patch }],
      ...(patch.content !== undefined ? { text: patch.content } : {}),
    });

  return (
    <div className="h-full overflow-y-auto scroll-thin">
      <Section title={t("inspector.clip")}>
        <TextField
          label={t("inspector.label")}
          value={item.label}
          onChange={(value) => operations.updateItem(item.id, { label: value })}
        />
        <SelectField
          label={t("inspector.track")}
          value={item.trackId}
          onChange={(trackId) => operations.move(item.id, { trackId, from: item.from })}
          options={tracks.map((track) => ({ value: track.id, label: track.name }))}
        />
        <div className="flex items-center justify-between text-[11.5px] text-muted-foreground">
          <span>{t("inspector.start")}</span>
          <span className="mono-num text-foreground/80">{formatTimecode(item.from, fps)}</span>
        </div>
        <div className="flex items-center justify-between text-[11.5px] text-muted-foreground">
          <span>{t("inspector.end")}</span>
          <span className="mono-num text-foreground/80">
            {formatTimecode(item.from + item.durationInFrames, fps)}
          </span>
        </div>
        {!isText ? (
          <>
            <div className="flex items-center justify-between text-[11.5px] text-muted-foreground">
              <span>{t("inspector.sourceIn")}</span>
              <span className="mono-num text-foreground/80">{formatTimecode(item.sourceStart ?? 0, fps)}</span>
            </div>
            <div className="flex items-center justify-between text-[11.5px] text-muted-foreground">
              <span>{t("inspector.sourceOut")}</span>
              <span className="mono-num text-foreground/80">{formatTimecode(item.sourceEnd ?? 0, fps)}</span>
            </div>
            <NumberField
              label={t("inspector.speed")}
              value={item.speed ?? 1}
              step={0.05}
              min={0.25}
              max={4}
              suffix="x"
              onChange={(speed) => operations.updateItem(item.id, { speed })}
            />
          </>
        ) : null}
      </Section>

      {isText ? (
        <Section title={t("inspector.text")}>
          <Textarea
            value={item.text ?? ""}
            onChange={(event) => patchText({ content: event.target.value })}
            placeholder={t("text.contentPlaceholder")}
            className="min-h-[58px] bg-white/5 text-[12px]"
          />
          <SelectField
            label={t("text.preset")}
            value={item.textStylePresetId ?? "clean-title"}
            onChange={(presetId) => operations.updateItem(item.id, { textStylePresetId: presetId })}
            options={TEXT_PRESET_IDS.map((id) => ({ value: id, label: t(`text.preset.${id}`) }))}
          />
          <NumberField
            label={t("text.size")}
            value={span.fontSize ?? Math.round(canvas.width * 0.045)}
            step={1}
            min={8}
            max={canvas.width}
            onChange={(fontSize) => patchText({ fontSize })}
          />
          <ColorField label={t("text.color")} value={span.color ?? "#ffffff"} onChange={(color) => patchText({ color })} />
          <SelectField
            label={t("text.align")}
            value={item.textAlign ?? "center"}
            onChange={(textAlign) => operations.updateItem(item.id, { textAlign })}
            options={[
              { value: "left", label: "Left" },
              { value: "center", label: "Center" },
              { value: "right", label: "Right" },
            ]}
          />
          <SelectField
            label={t("text.position")}
            value={item.textVerticalAlign ?? "middle"}
            onChange={(textVerticalAlign) => operations.updateItem(item.id, { textVerticalAlign })}
            options={[
              { value: "top", label: "Top" },
              { value: "middle", label: "Middle" },
              { value: "bottom", label: "Bottom" },
            ]}
          />
          <SelectField
            label={t("text.weight")}
            value={span.fontWeight ?? "semibold"}
            onChange={(fontWeight) => patchText({ fontWeight })}
            options={[
              { value: "normal", label: "Normal" },
              { value: "medium", label: "Medium" },
              { value: "semibold", label: "Semibold" },
              { value: "bold", label: "Bold" },
            ]}
          />
        </Section>
      ) : null}

      {!isText ? (
        <Section
          title={t("inspector.transform")}
          right={
            <button
              type="button"
              onClick={() =>
                operations.updateItem(item.id, {
                  transform: { ...item.transform, x: 0, y: 0, width: canvas.width, height: canvas.height },
                })
              }
              className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground"
            >
              <AlignCenter className="h-3 w-3" /> {t("inspector.fit")}
            </button>
          }
        >
          <NumberField
            label={t("inspector.scale")}
            value={Math.round(((item.transform?.width ?? canvas.width) / canvas.width) * 100) / 100}
            step={0.01}
            min={0.1}
            max={4}
            onChange={(scale) =>
              operations.updateItem(item.id, {
                transform: {
                  ...item.transform,
                  width: Math.round(canvas.width * scale),
                  height: Math.round(canvas.height * scale),
                },
              })
            }
          />
          <NumberField
            label={t("inspector.positionX")}
            value={item.transform?.x ?? 0}
            onChange={(x) => operations.updateItem(item.id, { transform: { ...item.transform, x } })}
          />
          <NumberField
            label={t("inspector.positionY")}
            value={item.transform?.y ?? 0}
            onChange={(y) => operations.updateItem(item.id, { transform: { ...item.transform, y } })}
          />
          <NumberField
            label={t("inspector.rotation")}
            value={item.transform?.rotation ?? 0}
            step={1}
            suffix="°"
            onChange={(rotation) => operations.updateItem(item.id, { transform: { ...item.transform, rotation } })}
          />
          <RangeField
            label={t("inspector.opacity")}
            value={Math.round((item.transform?.opacity ?? 1) * 100)}
            min={0}
            max={100}
            suffix="%"
            onChange={(value) =>
              operations.updateItem(item.id, { transform: { ...item.transform, opacity: value / 100 } })
            }
          />
        </Section>
      ) : null}

      {!isText ? (
        <Section title={t("inspector.crop")}>
          {["top", "right", "bottom", "left"].map((side) => (
            <RangeField
              key={side}
              label={t(`inspector.crop${side.charAt(0).toUpperCase()}${side.slice(1)}`)}
              value={Math.round((item.crop?.[side] ?? 0) * 100)}
              min={0}
              max={45}
              suffix="%"
              onChange={(value) =>
                operations.updateItem(item.id, { crop: { ...(item.crop ?? {}), [side]: value / 100 } })
              }
            />
          ))}
        </Section>
      ) : null}

      {isAudio ? (
        <Section title={t("inspector.audio")}>
          <RangeField
            label={t("inspector.volume")}
            value={item.volume ?? 0}
            min={-60}
            max={12}
            step={0.5}
            suffix="dB"
            onChange={(volume) => operations.updateItem(item.id, { volume })}
          />
          <NumberField
            label={t("inspector.fadeIn")}
            value={item.audioFadeIn ?? item.fadeIn ?? 0}
            step={0.1}
            min={0}
            suffix="s"
            onChange={(value) => operations.updateItem(item.id, { audioFadeIn: value, fadeIn: value })}
          />
          <NumberField
            label={t("inspector.fadeOut")}
            value={item.audioFadeOut ?? item.fadeOut ?? 0}
            step={0.1}
            min={0}
            suffix="s"
            onChange={(value) => operations.updateItem(item.id, { audioFadeOut: value, fadeOut: value })}
          />
        </Section>
      ) : null}

      {!isText ? (
        <Section
          title={t("inspector.transition")}
          right={
            transition ? (
              <button
                type="button"
                onClick={() => operations.addTransition(item.id, 0)}
                className="text-[10px] text-muted-foreground hover:text-foreground"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            ) : null
          }
        >
          <SelectField
            label={t("inspector.transition")}
            value={transition ? "crossfade" : "none"}
            onChange={(value) => operations.addTransition(item.id, value === "none" ? 0 : Math.round(fps * 0.4))}
            options={[
              { value: "none", label: t("inspector.transitionNone") },
              { value: "crossfade", label: t("inspector.transitionCrossfade") },
            ]}
          />
          {transition ? (
            <NumberField
              label={t("inspector.transitionDuration")}
              value={Math.round((transition.durationInFrames / fps) * 10) / 10}
              step={0.1}
              min={0.1}
              suffix="s"
              onChange={(seconds) => operations.addTransition(item.id, Math.round(seconds * fps))}
            />
          ) : null}
        </Section>
      ) : null}

      {unsupportedKeys.length ? (
        <Section title={t("inspector.unsupported")}>
          <p className="text-[10.5px] leading-relaxed text-muted-foreground">{t("inspector.unsupportedBody")}</p>
          <p className="break-words text-[10.5px] text-foreground/70 mono-num">{unsupportedKeys.join(", ")}</p>
        </Section>
      ) : null}
    </div>
  );
}