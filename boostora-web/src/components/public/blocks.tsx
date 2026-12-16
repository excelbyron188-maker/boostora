import Link from "next/link";
import { Check, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** Page title band used at the top of every inner public page. */
export function PageHero({ eyebrow, title, intro, children }: { eyebrow?: string; title: string; intro?: string; children?: React.ReactNode }) {
  return (
    <section className="bg-brand-pale">
      <div className="mx-auto max-w-6xl px-4 py-12 md:py-16">
        {eyebrow && <p className="text-small font-semibold uppercase tracking-wide text-brand-link">{eyebrow}</p>}
        <h1 className="mt-1 max-w-2xl text-[32px] font-extrabold leading-[1.12] tracking-tight text-brand-ink md:text-[42px]">{title}</h1>
        {intro && <p className="mt-3 max-w-xl text-[16px] text-muted-foreground">{intro}</p>}
        {children && <div className="mt-6 flex flex-wrap gap-3">{children}</div>}
      </div>
    </section>
  );
}

export function Section({ title, intro, children, tone = "white", id }: { title?: string; intro?: string; children: React.ReactNode; tone?: "white" | "subtle"; id?: string }) {
  return (
    <section id={id} className={cn(tone === "subtle" && "bg-subtle")}>
      <div className="mx-auto max-w-6xl px-4 py-12 md:py-14">
        {title && <h2 className="text-[24px] font-bold text-foreground md:text-[28px]">{title}</h2>}
        {intro && <p className="mt-2 max-w-2xl text-body text-muted-foreground">{intro}</p>}
        <div className={cn(title && "mt-7")}>{children}</div>
      </div>
    </section>
  );
}

export function IconCard({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <Card className="p-5">
      <span className="grid h-11 w-11 place-items-center rounded-full bg-brand-pale text-brand-link"><Icon className="h-5 w-5" aria-hidden /></span>
      <h3 className="mt-3 text-title font-semibold">{title}</h3>
      <p className="mt-1 text-body text-muted-foreground">{text}</p>
    </Card>
  );
}

export function Steps({ items }: { items: { title: string; text: string }[] }) {
  return (
    <ol className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      {items.map((s, i) => (
        <li key={s.title}>
          <Card className="h-full p-5">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-brand-deep text-small font-bold text-brand-lime" aria-hidden>{i + 1}</span>
            <h3 className="mt-3 text-title font-semibold">{s.title}</h3>
            <p className="mt-1 text-body text-muted-foreground">{s.text}</p>
          </Card>
        </li>
      ))}
    </ol>
  );
}

export function Checklist({ items }: { items: string[] }) {
  return (
    <ul className="space-y-2.5">
      {items.map(t => (
        <li key={t} className="flex gap-2.5 text-body">
          <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-lime text-brand-forest"><Check className="h-3 w-3" strokeWidth={3} aria-hidden /></span>
          <span>{t}</span>
        </li>
      ))}
    </ul>
  );
}

export function CtaBand({ title, text, primary, secondary }: { title: string; text: string; primary: { label: string; href: string }; secondary?: { label: string; href: string } }) {
  return (
    <section className="px-4 pb-14">
      <div className="mx-auto max-w-6xl rounded-[28px] bg-brand-deep px-6 py-10 text-center text-white md:px-12">
        <h2 className="text-[24px] font-bold md:text-[30px]">{title}</h2>
        <p className="mx-auto mt-2 max-w-lg text-body text-white/75">{text}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button asChild size="lg"><Link href={primary.href}>{primary.label}</Link></Button>
          {secondary && <Button asChild size="lg" variant="outline" className="border-white/30 bg-transparent text-white hover:bg-white/10"><Link href={secondary.href}>{secondary.label}</Link></Button>}
        </div>
      </div>
    </section>
  );
}
