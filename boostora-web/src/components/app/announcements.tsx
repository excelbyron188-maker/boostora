import { Megaphone } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { SectionHeading } from "@/components/app/section-heading";
import type { Announcement } from "@/lib/earner-api";

/** Newest announcement as a notice, then up to three earlier ones as a short list. Renders nothing when there are none. */
export function Announcements({ items }: { items: Announcement[] | null | undefined }) {
  if (!items || items.length === 0) return null;
  const [latest, ...rest] = items;
  return (
    <>
      <Alert tone="info" title={latest.title}><span className="line-clamp-2">{latest.body}</span></Alert>
      {rest.length > 0 && (
        <section>
          <SectionHeading title="Announcements" />
          <ul className="space-y-2">
            {rest.slice(0, 3).map(a => (
              <li key={a.id} className="flex gap-3 rounded-card border border-border p-3.5">
                <Megaphone className="mt-0.5 h-5 w-5 shrink-0 text-brand-link" aria-hidden />
                <div className="min-w-0"><p className="text-title font-semibold">{a.title}</p><p className="line-clamp-2 text-small text-muted-foreground">{a.body}</p></div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
