import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

function Toggle({ label, checked, onChange }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-1">
      <span className="text-[11.5px] text-foreground/85">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative h-4 w-7 shrink-0 rounded-full transition-colors",
          checked ? "bg-primary/80" : "bg-white/15",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all",
            checked ? "left-3.5" : "left-0.5",
          )}
        />
      </button>
    </label>
  );
}

function Choice({ label, value, options, onChange }) {
  return (
    <div className="py-1">
      <p className="text-[11.5px] text-foreground/85">{label}</p>
      <div className="mt-1 flex flex-wrap gap-1">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => onChange(option)}
            className={cn(
              "rounded border px-2 py-0.5 text-[10.5px] capitalize transition-colors",
              value === option
                ? "border-primary/70 bg-primary/10 text-foreground"
                : "border-[hsl(var(--border))] text-muted-foreground hover:text-foreground",
            )}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}

function Range({ label, value, onChange, min = 0, max = 100 }) {
  return (
    <div className="py-1">
      <div className="flex items-center justify-between">
        <span className="text-[11.5px] text-foreground/85">{label}</span>
        <span className="text-[10.5px] text-muted-foreground mono-num">{value}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-1 w-full accent-[hsl(var(--primary))]"
      />
    </div>
  );
}

function Colour({ label, value, onChange }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <span className="text-[11.5px] text-foreground/85">{label}</span>
      <input
        type="color"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-5 w-9 cursor-pointer rounded border border-[hsl(var(--border))] bg-transparent"
      />
    </div>
  );
}

function Group({ title, children, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))]">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-1.5 px-3 py-2 text-left"
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{title}</span>
      </button>
      {open ? <div className="space-y-0.5 border-t hairline px-3 py-2">{children}</div> : null}
    </section>
  );
}

export default function EditSettings({ settings, onChange }) {
  const { t } = useI18n();
  const set = (group, key, value) => onChange({ ...settings, [group]: { ...settings[group], [key]: value } });

  return (
    <div className="space-y-2">
      <Group title={t("settings.captions")}>
        <Toggle
          label={t("settings.captionEnabled")}
          checked={settings.captions.enabled}
          onChange={(value) => set("captions", "enabled", value)}
        />
        {settings.captions.enabled ? (
          <>
            <Choice
              label={t("settings.style")}
              value={settings.captions.style}
              options={["bold-pop", "clean", "highlight", "cinematic"]}
              onChange={(value) => set("captions", "style", value)}
            />
            <Choice
              label={t("settings.position")}
              value={settings.captions.position}
              options={["bottom", "center", "top"]}
              onChange={(value) => set("captions", "position", value)}
            />
            <Range
              label={t("settings.size")}
              value={settings.captions.size}
              min={60}
              max={140}
              onChange={(value) => set("captions", "size", value)}
            />
            <Colour
              label={t("settings.color")}
              value={settings.captions.color}
              onChange={(value) => set("captions", "color", value)}
            />
            <Toggle
              label={t("settings.dynamic")}
              checked={settings.captions.dynamic}
              onChange={(value) => set("captions", "dynamic", value)}
            />
            <Toggle
              label={t("settings.highlight")}
              checked={settings.captions.highlight}
              onChange={(value) => set("captions", "highlight", value)}
            />
            <Toggle
              label={t("settings.emoji")}
              checked={settings.captions.emoji}
              onChange={(value) => set("captions", "emoji", value)}
            />
          </>
        ) : null}
      </Group>

      <Group title={t("settings.video")}>
        <Choice
          label={t("settings.cutting")}
          value={settings.video.cutting}
          options={["smart", "fast", "balanced", "storytelling"]}
          onChange={(value) => set("video", "cutting", value)}
        />
        <Choice
          label={t("settings.pacing")}
          value={settings.video.pacing}
          options={["slow", "normal", "energetic"]}
          onChange={(value) => set("video", "pacing", value)}
        />
        <Toggle label={t("settings.hook")} checked={settings.video.hook} onChange={(value) => set("video", "hook", value)} />
        <Choice
          label={t("settings.zoom")}
          value={settings.video.zoom}
          options={["none", "subtle", "slow", "punch"]}
          onChange={(value) => set("video", "zoom", value)}
        />
        <Choice
          label={t("settings.motion")}
          value={settings.video.motion}
          options={["none", "subtle", "auto", "cinematic"]}
          onChange={(value) => set("video", "motion", value)}
        />
        <Choice
          label={t("settings.aspect")}
          value={settings.video.aspect}
          options={["16:9", "9:16", "1:1", "4:5"]}
          onChange={(value) => set("video", "aspect", value)}
        />
        <Choice
          label={t("settings.resolution")}
          value={settings.video.resolution}
          options={["1080p", "4k"]}
          onChange={(value) => set("video", "resolution", value)}
        />
      </Group>

      <Group title={t("settings.audio")}>
        <Toggle
          label={t("settings.cleanup")}
          checked={settings.audio.cleanup}
          onChange={(value) => set("audio", "cleanup", value)}
        />
        <Toggle
          label={t("settings.enhance")}
          checked={settings.audio.enhance}
          onChange={(value) => set("audio", "enhance", value)}
        />
        <Choice
          label={t("settings.music")}
          value={settings.audio.music}
          options={["none", "upbeat", "ambient", "cinematic", "minimal"]}
          onChange={(value) => set("audio", "music", value)}
        />
        <Toggle label={t("settings.sfx")} checked={settings.audio.sfx} onChange={(value) => set("audio", "sfx", value)} />
        <Range
          label={t("settings.musicVolume")}
          value={settings.audio.musicVolume}
          onChange={(value) => set("audio", "musicVolume", value)}
        />
        <Range
          label={t("settings.voiceVolume")}
          value={settings.audio.voiceVolume}
          onChange={(value) => set("audio", "voiceVolume", value)}
        />
      </Group>

      <Group title={t("settings.visual")}>
        <Choice
          label={t("settings.transitions")}
          value={settings.visual.transitions}
          options={["cut", "crossfade", "smooth", "whip"]}
          onChange={(value) => set("visual", "transitions", value)}
        />
        <Toggle
          label={t("settings.mediaCards")}
          checked={settings.visual.mediaCards}
          onChange={(value) => set("visual", "mediaCards", value)}
        />
        <Toggle
          label={t("settings.images")}
          checked={settings.visual.images}
          onChange={(value) => set("visual", "images", value)}
        />
        <Toggle
          label={t("settings.callouts")}
          checked={settings.visual.callouts}
          onChange={(value) => set("visual", "callouts", value)}
        />
        <Toggle
          label={t("settings.titles")}
          checked={settings.visual.titles}
          onChange={(value) => set("visual", "titles", value)}
        />
        <Colour
          label={t("settings.brandColor")}
          value={settings.visual.brandColor}
          onChange={(value) => set("visual", "brandColor", value)}
        />
      </Group>
    </div>
  );
}