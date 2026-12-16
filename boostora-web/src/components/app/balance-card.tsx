import { cn } from "@/lib/utils";
import { formatNaira } from "@/lib/money";

/** The deep-green financial surface. Amounts are integer kobo from the API. */
export function BalanceCard({ label, balanceKobo, secondary, actions, className }: {
  label: string; balanceKobo: number; secondary?: { label: string; kobo: number }[]; actions?: React.ReactNode; className?: string;
}) {
  return (
    <section className={cn("relative overflow-hidden rounded-[24px] bg-brand-deep p-5 text-white shadow-card", className)} aria-label={label}>
      <span aria-hidden className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-brand-lime/15" />
      <span aria-hidden className="pointer-events-none absolute -bottom-16 right-10 h-32 w-32 rounded-full bg-brand-green/40" />
      <p className="relative text-small text-white/70">{label}</p>
      <p className="relative mt-1 text-amount font-bold tabular-nums">{formatNaira(balanceKobo)}</p>
      {secondary && (
        <dl className="relative mt-4 grid grid-cols-2 gap-3">
          {secondary.map(s => (
            <div key={s.label} className="rounded-2xl bg-white/10 px-3 py-2.5">
              <dt className="text-meta text-white/70">{s.label}</dt>
              <dd className="text-title font-semibold tabular-nums">{formatNaira(s.kobo)}</dd>
            </div>
          ))}
        </dl>
      )}
      {actions && <div className="relative mt-4 flex gap-2">{actions}</div>}
    </section>
  );
}
