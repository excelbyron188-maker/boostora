"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

/** Title row for screens opened from another screen: a back button, a title and an optional action. */
export function ScreenHeader({ title, backHref, action, description }: { title: string; backHref?: string; action?: React.ReactNode; description?: string }) {
  const router = useRouter();
  const back = "grid h-10 w-10 shrink-0 place-items-center rounded-full border border-border bg-card text-foreground hover:bg-subtle";
  return (
    <header className="space-y-1">
      <div className="flex items-center gap-3">
        {backHref
          ? <Link href={backHref} aria-label="Back" className={back}><ArrowLeft className="h-5 w-5" aria-hidden /></Link>
          : <button type="button" aria-label="Back" onClick={() => router.back()} className={back}><ArrowLeft className="h-5 w-5" aria-hidden /></button>}
        <h1 className="min-w-0 flex-1 truncate text-[22px] font-bold leading-7">{title}</h1>
        {action}
      </div>
      {description && <p className="pl-[52px] text-small text-muted-foreground">{description}</p>}
    </header>
  );
}
