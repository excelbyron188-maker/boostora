import { cn } from "@/lib/utils";

export const PERIODS = [7, 30, 90] as const;
export type Period = (typeof PERIODS)[number];

/** 7 / 30 / 90 day choice for a chart. Plain buttons with aria-pressed, 36px tall for touch. */
export function PeriodPicker({ value, onChange, label = "Period" }: { value: Period; onChange: (p: Period) => void; label?: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex gap-1.5">
      {PERIODS.map(p => (
        <button key={p} type="button" aria-pressed={value === p} onClick={() => onChange(p)}
          className={cn("h-9 rounded-full border px-3 text-small font-medium transition-colors", value === p ? "border-brand-deep bg-brand-deep text-white" : "border-border bg-card text-foreground/80 hover:bg-subtle")}>
          {p} days
        </button>
      ))}
    </div>
  );
}
