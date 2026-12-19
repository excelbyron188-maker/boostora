import { cn } from "@/lib/utils";

export function PageHeader({ title, description, actions, className }: { title: string; description?: string; actions?: React.ReactNode; className?: string }) {
  return (
    <header className={cn("flex min-w-0 flex-col items-start gap-3 sm:flex-row sm:items-start sm:justify-between", className)}>
      <div className="min-w-0 max-w-full">
        <h1 className="text-page font-bold [overflow-wrap:anywhere]">{title}</h1>
        {description && <p className="mt-1 max-w-full text-body text-muted-foreground [overflow-wrap:anywhere]">{description}</p>}
      </div>
      {actions && <div className="flex w-full min-w-0 max-w-full flex-wrap gap-2 sm:w-auto sm:shrink-0 sm:justify-end">{actions}</div>}
    </header>
  );
}
