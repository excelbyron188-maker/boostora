import { AlertCircle, CheckCircle2, Info, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

const TONES = {
  error: { cls: "border-error/25 bg-error/5", icon: AlertCircle, color: "text-error" },
  warning: { cls: "border-warning/40 bg-warning/10", icon: TriangleAlert, color: "text-warning-foreground" },
  success: { cls: "border-success/25 bg-success/5", icon: CheckCircle2, color: "text-success" },
  info: { cls: "border-info/20 bg-brand-pale", icon: Info, color: "text-info" },
} as const;

export function Alert({ tone = "info", title, children, className }: { tone?: keyof typeof TONES; title?: string; children?: React.ReactNode; className?: string }) {
  const t = TONES[tone]; const Icon = t.icon;
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cn("flex gap-3 rounded-2xl border p-3.5", t.cls, className)}>
      <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", t.color)} aria-hidden />
      <div className="min-w-0 text-body">{title && <p className="font-semibold">{title}</p>}{children && <div className={cn("text-small text-foreground/80", title && "mt-0.5")}>{children}</div>}</div>
    </div>
  );
}
