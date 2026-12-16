import { Check, Circle } from "lucide-react";
import { passwordChecks } from "@/lib/validation";
import { cn } from "@/lib/utils";

export function PasswordChecklist({ password }: { password: string }) {
  return (
    <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1" aria-label="Password requirements">
      {passwordChecks(password).map(c => (
        <li key={c.id} className={cn("flex items-center gap-1.5 text-meta", c.ok ? "text-success" : "text-muted-foreground")}>
          {c.ok ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Circle className="h-3 w-3" aria-hidden />}{c.label}<span className="sr-only">{c.ok ? " (met)" : " (not met)"}</span>
        </li>
      ))}
    </ul>
  );
}
