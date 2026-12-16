import { AlertTriangle, Inbox, Loader2, type LucideIcon } from "lucide-react";
import { Button } from "./button";
import { cn } from "@/lib/utils";

export const Spinner = ({ className }: { className?: string }) => <Loader2 role="status" aria-label="Loading" className={cn("h-5 w-5 animate-spin text-brand-link", className)} />;

export function EmptyState({ icon: Icon = Inbox, title, message, action, className }: { icon?: LucideIcon; title: string; message?: string; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center rounded-card border border-dashed border-border bg-subtle px-6 py-10 text-center", className)}>
      <span className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-brand-pale text-brand-link"><Icon className="h-6 w-6" aria-hidden /></span>
      <p className="text-title font-semibold">{title}</p>
      {message && <p className="mt-1 max-w-xs text-small text-muted-foreground">{message}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ title = "Something went wrong", message = "Please try again.", onRetry, className }: { title?: string; message?: string; onRetry?: () => void; className?: string }) {
  return (
    <div role="alert" className={cn("flex flex-col items-center rounded-card border border-error/20 bg-error/5 px-6 py-10 text-center", className)}>
      <span className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-error/10 text-error"><AlertTriangle className="h-6 w-6" aria-hidden /></span>
      <p className="text-title font-semibold">{title}</p>
      <p className="mt-1 max-w-xs text-small text-muted-foreground">{message}</p>
      {onRetry && <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>Try again</Button>}
    </div>
  );
}
