import type { LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function StatCard({ label, value, hint, icon: Icon, className }: { label: string; value: string; hint?: string; icon?: LucideIcon; className?: string }) {
  return (
    <Card className={cn("p-3.5", className)}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-small text-muted-foreground">{label}</p>
        {Icon && <span className="grid h-8 w-8 place-items-center rounded-full bg-brand-pale text-brand-link"><Icon className="h-4 w-4" aria-hidden /></span>}
      </div>
      <p className="mt-1 text-[22px] font-bold leading-7 tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-meta text-muted-foreground">{hint}</p>}
    </Card>
  );
}
