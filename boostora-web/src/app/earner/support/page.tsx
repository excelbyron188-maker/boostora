"use client";
import { useBase } from "@/lib/area";
import Link from "next/link";
import { ChevronDown, LifeBuoy, Mail, MessageCircle, Plus, Send } from "lucide-react";
import { StatusBadge } from "@/components/app/status-badge";
import { ListSkeleton, Loadable } from "@/components/earner/loadable";
import { ScreenHeader } from "@/components/earner/screen-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { getContactInfo, getFaqs, getTickets } from "@/lib/earner-api";
import { contactHref } from "@/lib/earner-rules";
import { humanize, timeAgo } from "@/lib/format";
import { useApi } from "@/lib/use-api";

export default function SupportPage() {
  const base = useBase();
  const contact = useApi(s => getContactInfo(s), []);
  const faqs = useApi(s => getFaqs(s), []);
  const tickets = useApi(s => getTickets(s), []);
  const channels = contact.data ? ([["email", "Email", Mail], ["whatsapp", "WhatsApp", MessageCircle], ["telegram", "Telegram", Send]] as const).flatMap(([k, label, Icon]) => {
    const value = contact.data?.[k]; if (!value) return [];
    return [{ k, label, Icon, value, href: contactHref(k, value) }];
  }) : [];

  return (
    <div className="space-y-6">
      <ScreenHeader title="Support" backHref={`${base}/profile`} />

      <section className="space-y-2.5">
        <div className="flex items-center justify-between"><h2 className="text-section font-bold">Your tickets</h2><Button asChild size="sm"><Link href={`${base}/support/tickets/new`}><Plus className="h-4 w-4" aria-hidden />New</Link></Button></div>
        <Loadable state={tickets} skeleton={<ListSkeleton rows={2} height="h-16" />}>
          {d => d.items.length === 0 ? <EmptyState icon={LifeBuoy} title="No tickets" message="Need help with a task, a payment or your account? Open a ticket and our team will reply here." />
            : <ul className="space-y-2">{d.items.map(t => (
              <li key={t.id}><Link href={`${base}/support/tickets/${t.id}`} className="block"><Card className="flex items-center gap-3 p-3.5"><div className="min-w-0 flex-1"><p className="truncate text-title font-semibold">{t.subject}</p><p className="text-meta text-muted-foreground">{humanize(t.category)} · updated {timeAgo(t.lastMessageAt)}</p></div><StatusBadge status={t.status} /></Card></Link></li>
            ))}</ul>}
        </Loadable>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-section font-bold">Frequently asked questions</h2>
        <Loadable state={faqs} skeleton={<ListSkeleton rows={3} height="h-14" />}>
          {d => d.items.length === 0 ? <p className="text-small text-muted-foreground">No FAQs have been published yet.</p>
            : <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-card">{d.items.map(f => (
              <li key={f.id}><details className="group"><summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-3.5 text-body font-semibold"><span>{f.question}</span><ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden /></summary><p className="whitespace-pre-wrap px-3.5 pb-3.5 text-small text-muted-foreground">{f.answer}</p></details></li>
            ))}</ul>}
        </Loadable>
      </section>

      {channels.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-section font-bold">Contact us</h2>
          <ul className="space-y-2">
            {channels.map(c => (
              <li key={c.k} className="flex items-center gap-3 rounded-card border border-border p-3.5">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-brand-pale text-brand-link"><c.Icon className="h-5 w-5" aria-hidden /></span>
                <div className="min-w-0 flex-1"><p className="text-small text-muted-foreground">{c.label}</p>{c.href ? <a href={c.href} target={c.href.startsWith("mailto:") ? undefined : "_blank"} rel="noopener noreferrer" className="block truncate text-body font-semibold text-brand-link">{c.value}</a> : <p className="truncate text-body font-semibold">{c.value}</p>}</div>
              </li>
            ))}
          </ul>
          {contact.data?.hours && <p className="text-small text-muted-foreground">Support hours: {contact.data.hours}</p>}
        </section>
      )}
    </div>
  );
}
