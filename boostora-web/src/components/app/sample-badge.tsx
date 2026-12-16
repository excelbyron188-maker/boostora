/** Marks any screen section that shows made-up design-preview values instead of real API data. Remove when the section is connected (Stages 18-20, 22). */
export function SampleBadge({ className = "" }: { className?: string }) {
  return <span className={`inline-flex items-center rounded-full bg-warning/15 px-2 py-0.5 text-meta font-semibold text-warning-foreground ${className}`}>Sample data</span>;
}
