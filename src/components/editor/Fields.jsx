import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function Section({ title, children, right }) {
  return (
    <section className="border-b hairline px-3 py-3">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {title}
        </h3>
        {right}
      </div>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

export function NumberField({ label, value, onChange, step = 1, min, max, suffix, className }) {
  return (
    <label className={cn("flex items-center justify-between gap-2", className)}>
      <span className="text-[11.5px] text-muted-foreground">{label}</span>
      <span className="flex items-center gap-1">
        <Input
          type="number"
          value={Number.isFinite(value) ? value : 0}
          step={step}
          min={min}
          max={max}
          onChange={(event) => onChange(Number(event.target.value))}
          className="h-7 w-[76px] bg-white/5 px-2 text-right text-[11.5px] mono-num"
        />
        {suffix ? <span className="w-6 text-[10px] text-muted-foreground">{suffix}</span> : null}
      </span>
    </label>
  );
}

export function TextField({ label, value, onChange, placeholder }) {
  return (
    <label className="block space-y-1">
      <span className="text-[11.5px] text-muted-foreground">{label}</span>
      <Input
        value={value ?? ""}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="h-7 bg-white/5 px-2 text-[11.5px]"
      />
    </label>
  );
}

export function SelectField({ label, value, onChange, options }) {
  return (
    <label className="flex items-center justify-between gap-2">
      <span className="text-[11.5px] text-muted-foreground">{label}</span>
      <select
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value)}
        className="h-7 max-w-[150px] rounded border hairline bg-white/5 px-1.5 text-[11.5px] text-foreground outline-none focus:border-primary/60"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value} className="bg-[hsl(var(--surface-2))]">
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ColorField({ label, value, onChange }) {
  return (
    <label className="flex items-center justify-between gap-2">
      <span className="text-[11.5px] text-muted-foreground">{label}</span>
      <span className="flex items-center gap-1.5">
        <span className="text-[10px] uppercase text-muted-foreground mono-num">{value}</span>
        <input
          type="color"
          value={value || "#ffffff"}
          onChange={(event) => onChange(event.target.value)}
          className="h-6 w-8 cursor-pointer rounded border hairline bg-transparent"
        />
      </span>
    </label>
  );
}

export function RangeField({ label, value, onChange, min, max, step = 1, suffix }) {
  return (
    <label className="block space-y-1">
      <span className="flex items-center justify-between text-[11.5px] text-muted-foreground">
        {label}
        <span className="mono-num text-foreground/80">
          {value}
          {suffix ? ` ${suffix}` : ""}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-1 w-full cursor-pointer appearance-none rounded bg-white/12 accent-[hsl(var(--primary))]"
      />
    </label>
  );
}