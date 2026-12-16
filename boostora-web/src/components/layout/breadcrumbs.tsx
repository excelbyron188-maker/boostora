import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { Crumb } from "@/lib/nav-helpers";

/** Small trail above deep admin screens. Renders nothing when there is no trail. */
export function Breadcrumbs({ items }: { items: Crumb[] }) {
  if (items.length < 2) return null;
  return (
    <nav aria-label="Breadcrumb" className="mb-4">
      <ol className="flex flex-wrap items-center gap-1 text-small text-muted-foreground">
        {items.map((c, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${c.label}-${i}`} className="flex items-center gap-1">
              {c.href && !last
                ? <Link href={c.href} className="rounded px-1 py-0.5 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-link/40">{c.label}</Link>
                : <span aria-current={last ? "page" : undefined} className={last ? "px-1 py-0.5 font-semibold text-foreground" : "px-1 py-0.5"}>{c.label}</span>}
              {!last && <ChevronRight className="h-3.5 w-3.5" aria-hidden />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
