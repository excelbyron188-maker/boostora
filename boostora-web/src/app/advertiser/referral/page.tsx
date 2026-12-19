"use client";
import * as React from "react";
import { Share2, Users } from "lucide-react";
import { StatusBadge } from "@/components/app/status-badge";
import { StatCard } from "@/components/app/stat-card";
import { CopyButton } from "@/components/earner/copy-button";
import { ListSkeleton, Loadable } from "@/components/earner/loadable";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { getCommissions, getReferralHistory, getReferralStats } from "@/lib/earner-api";
import { shareText } from "@/lib/earner-rules";
import { formatDate, humanize } from "@/lib/format";
import { formatNaira } from "@/lib/money";
import { useApi } from "@/lib/use-api";
import { usePaged } from "@/lib/use-paged";
import { cn } from "@/lib/utils";

export default function ReferralPage() {
  const { toast } = useToast();
  const stats = useApi(s => getReferralStats(s), []);
  const [tab, setTab] = React.useState<"people" | "commissions">("people");
  const people = usePaged((p, s) => getReferralHistory(p, s), []);
  const commissions = usePaged((p, s) => getCommissions(p, s), []);
  const list = tab === "people" ? people : commissions;
  const copied = (ok: boolean) => toast(ok ? { kind: "success", title: "Copied" } : { kind: "error", title: "Could not copy", message: "Select the text and copy it by hand." });

  async function share(code: string, link: string) {
    const text = shareText(code, link);
    if (typeof navigator !== "undefined" && "share" in navigator) { try { await navigator.share({ title: "Join Boostora", text, url: link }); return; } catch (e) { if ((e as Error).name === "AbortError") return; } }
    const { copyText } = await import("@/components/earner/copy-button");
    copied(await copyText(text));
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Referral" description="Invite friends. You earn a commission when they earn or fund their wallet." />
      <Loadable state={stats} skeleton={<ListSkeleton rows={3} height="h-24" />}>
        {s => (
          <>
            <section className="relative overflow-hidden rounded-[24px] bg-brand-deep p-5 text-white shadow-card" aria-label="Your referral code">
              <span aria-hidden className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-brand-lime/15" />
              <p className="relative text-small font-medium text-white/70">Your referral code</p>
              <p className="relative mt-3 text-[30px] font-extrabold leading-tight tracking-wider">{s.referralCode}</p>
              <p className="relative mt-3 break-all rounded-2xl bg-white/10 px-3 py-2 text-small text-white/90">{s.referralLink}</p>
              <div className="relative mt-3 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => share(s.referralCode, s.referralLink)}><Share2 className="h-4 w-4" aria-hidden />Share</Button>
                <CopyButton text={s.referralLink} label="Copy link" onResult={copied} />
                <CopyButton text={s.referralCode} label="Copy code" onResult={copied} />
              </div>
            </section>

            <div className="grid grid-cols-2 gap-2.5">
              <StatCard label="People joined" value={String(s.totalReferrals)} hint={`${s.earnerReferrals} earners · ${s.advertiserReferrals} advertisers`} icon={Users} />
              <StatCard label="Active" value={String(s.activeReferrals)} hint="verified accounts" />
              <StatCard label="Pending commission" value={formatNaira(s.commissions.pending.totalKobo, { hideKobo: true })} hint={`${s.commissions.pending.count} awaiting payout`} />
              <StatCard label="Paid commission" value={formatNaira(s.commissions.paid.totalKobo, { hideKobo: true })} hint={`${s.commissions.paid.count} paid to wallet`} />
            </div>
            <p className="text-meta text-muted-foreground">Commissions are checked by Boostora before they are paid into your wallet. You cannot refer yourself, and each person can only be credited to one referrer.</p>
          </>
        )}
      </Loadable>

      <section className="space-y-3">
        <div className="flex gap-2" role="tablist">
          {([["people", "Referrals"], ["commissions", "Commissions"]] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn("rounded-full border px-4 py-1.5 text-small font-semibold", tab === k ? "border-brand-deep bg-brand-deep text-white" : "border-border bg-card hover:bg-subtle")}>{l}</button>
          ))}
        </div>
        {list.loading ? <ListSkeleton rows={3} height="h-16" />
          : list.error && list.items.length === 0 ? <ErrorState message={list.error} onRetry={list.reload} />
          : list.items.length === 0 ? <EmptyState icon={Users} title={tab === "people" ? "No referrals yet" : "No commissions yet"} message={tab === "people" ? "Share your code. People who sign up with it appear here." : "You earn a commission when someone you referred earns or funds their wallet."} />
          : (
            <>
              <ul className="space-y-2">
                {tab === "people"
                  ? people.items.map(r => (
                    <li key={r.id}><Card className="flex items-center gap-3 p-3.5"><span className="grid h-10 w-10 place-items-center rounded-full bg-brand-pale text-small font-bold text-brand-ink" aria-hidden>{r.referredUser.username.slice(0, 2).toUpperCase()}</span>
                      <div className="min-w-0 flex-1"><p className="truncate text-body font-semibold">@{r.referredUser.username}</p><p className="text-meta text-muted-foreground">{humanize(r.referredUser.accountType)} · joined {formatDate(r.createdAt)}</p></div><StatusBadge status={r.referredUser.status} /></Card></li>
                  ))
                  : commissions.items.map(c => (
                    <li key={c.id}><Card className="flex items-center gap-3 p-3.5"><div className="min-w-0 flex-1"><p className="truncate text-body font-semibold">@{c.referral.referredUser.username}</p><p className="text-meta text-muted-foreground">{c.source === "ADVERTISER_DEPOSIT" ? "Advertiser deposit" : "Task reward"} · {(c.rateBps / 100).toFixed(c.rateBps % 100 ? 2 : 0)}% · {formatDate(c.createdAt)}</p></div>
                      <div className="flex flex-col items-end gap-1"><span className="text-title font-bold tabular-nums text-brand-link">{formatNaira(c.amountKobo, { hideKobo: true })}</span><StatusBadge status={c.status} /></div></Card></li>
                  ))}
              </ul>
              {list.hasMore && <Button variant="outline" block loading={list.moreLoading} onClick={list.more}>Show more</Button>}
            </>
          )}
      </section>
    </div>
  );
}
