import { AlertTriangle } from "lucide-react";
import { PageHero } from "./blocks";
import { LEGAL_DRAFT, LEGAL_UPDATED } from "@/lib/site";

export type LegalSection = { id: string; title: string; body: (string | string[])[] };

/** Shared layout for Terms, Privacy and Cookie pages: contents list, numbered sections, draft notice. */
export function LegalPage({ title, intro, sections }: { title: string; intro: string; sections: LegalSection[] }) {
  return (
    <>
      <PageHero eyebrow="Legal" title={title} intro={intro} />
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-10 lg:grid-cols-[240px_1fr]">
        <nav aria-label="Contents" className="lg:sticky lg:top-24 lg:self-start">
          <p className="text-small font-semibold text-foreground">On this page</p>
          <ol className="mt-2 space-y-1.5 text-small text-muted-foreground">
            {sections.map((s, i) => <li key={s.id}><a href={`#${s.id}`} className="hover:text-brand-ink">{i + 1}. {s.title}</a></li>)}
          </ol>
        </nav>
        <article className="max-w-2xl">
          <p className="text-small text-muted-foreground">Last updated: {LEGAL_UPDATED}</p>
          {LEGAL_DRAFT && (
            <div role="note" className="mt-4 flex gap-3 rounded-2xl border border-warning/40 bg-warning/10 p-4 text-small">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
              <p>This document is a working draft that has not yet been reviewed by a lawyer. The final wording may change before launch.</p>
            </div>
          )}
          {sections.map((s, i) => (
            <section key={s.id} id={s.id} className="mt-8 scroll-mt-24">
              <h2 className="text-[19px] font-bold">{i + 1}. {s.title}</h2>
              {s.body.map((b, j) => Array.isArray(b)
                ? <ul key={j} className="mt-3 list-disc space-y-1.5 pl-5 text-body text-foreground/85">{b.map(li => <li key={li}>{li}</li>)}</ul>
                : <p key={j} className="mt-3 text-body text-foreground/85">{b}</p>)}
            </section>
          ))}
        </article>
      </div>
    </>
  );
}
