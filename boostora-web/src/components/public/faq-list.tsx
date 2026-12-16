"use client";
import * as React from "react";
import { ChevronDown, Search } from "lucide-react";
import { ErrorState, EmptyState, Spinner } from "@/components/ui/states";
import { Input } from "@/components/ui/input";
import { useApi } from "@/lib/use-api";
import { categoryLabel, groupFaqs, publicApi, STARTER_FAQS, type PublicFaq } from "@/lib/public-api";
import { cn } from "@/lib/utils";

function Item({ f }: { f: PublicFaq }) {
  const [open, setOpen] = React.useState(false);
  const id = `faq-${f.id}`;
  return (
    <li className="border-b border-border last:border-0">
      <h3>
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(o => !o)} className="flex w-full items-center justify-between gap-4 py-4 text-left text-[15px] font-semibold">
          {f.question}
          <ChevronDown className={cn("h-4 w-4 shrink-0 text-brand-link transition-transform", open && "rotate-180")} aria-hidden />
        </button>
      </h3>
      <div id={id} hidden={!open} className="pb-4 text-body text-muted-foreground whitespace-pre-line">{f.answer}</div>
    </li>
  );
}

export function FaqList() {
  const { data, error, loading, reload } = useApi(s => publicApi.faqs(s), []);
  const [q, setQ] = React.useState("");
  const [cat, setCat] = React.useState("ALL");

  if (loading) return <div className="grid place-items-center py-16"><Spinner /></div>;
  if (error) return <ErrorState title="Could not load the FAQ" message={error.message} onRetry={reload} />;

  const all = data && data.items.length > 0 ? data.items : STARTER_FAQS;
  const cats = ["ALL", ...Array.from(new Set(all.map(f => f.category || "GENERAL")))];
  const term = q.trim().toLowerCase();
  const shown = all.filter(f => (cat === "ALL" || (f.category || "GENERAL") === cat) && (!term || f.question.toLowerCase().includes(term) || f.answer.toLowerCase().includes(term)));
  const groups = groupFaqs(shown);

  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input aria-label="Search the FAQ" placeholder="Search questions" value={q} onChange={e => setQ(e.target.value)} className="pl-10" />
      </div>
      {cats.length > 2 && (
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Filter by topic">
          {cats.map(c => (
            <button key={c} type="button" aria-pressed={cat === c} onClick={() => setCat(c)} className={cn("rounded-full border px-3.5 py-1.5 text-small font-medium", cat === c ? "border-brand-deep bg-brand-deep text-white" : "border-border bg-card text-foreground/80 hover:bg-subtle")}>{c === "ALL" ? "All" : categoryLabel(c)}</button>
          ))}
        </div>
      )}
      {groups.length === 0 ? (
        <EmptyState className="mt-6" title="No matching questions" message="Try different words, or contact us and we will help." />
      ) : groups.map(g => (
        <section key={g.category} className="mt-8">
          {(groups.length > 1 || cat === "ALL") && <h2 className="mb-1 text-section font-bold">{categoryLabel(g.category)}</h2>}
          <ul className="rounded-card border border-border bg-card px-5 shadow-card">{g.faqs.map(f => <Item key={f.id} f={f} />)}</ul>
        </section>
      ))}
    </div>
  );
}
