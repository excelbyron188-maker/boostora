import { Card, CardContent } from "@/components/ui/card";
import type { Expenditure } from "@/lib/advertiser-api";
import { formatNaira } from "@/lib/money";

/** Keeps the different kinds of money apart so they are never mistaken for one another. All figures come from the API. */
export function FundsBreakdown({ availableKobo, e }: { availableKobo: number; e: Expenditure }) {
  const rows = [
    { label: "Available in wallet", hint: "Free to use on new campaigns.", kobo: availableKobo },
    { label: "Held for campaigns", hint: "Paid in, not yet spent or returned.", kobo: e.heldKobo },
    { label: "Spent", hint: "Paid out for delivered engagements.", kobo: e.netSpendKobo },
    { label: "Returned", hint: "Refunded or released back to your wallet.", kobo: e.returnedKobo },
  ];
  return (
    <Card><CardContent>
      <h2 className="text-title font-semibold">Where your money is</h2>
      <dl className="mt-2 divide-y divide-border">
        {rows.map(r => (
          <div key={r.label} className="flex items-center justify-between gap-3 py-2.5">
            <div className="min-w-0"><dt className="text-body font-semibold">{r.label}</dt><dd className="text-meta text-muted-foreground">{r.hint}</dd></div>
            <dd className="text-title font-bold tabular-nums">{formatNaira(r.kobo, { hideKobo: true })}</dd>
          </div>
        ))}
      </dl>
    </CardContent></Card>
  );
}
