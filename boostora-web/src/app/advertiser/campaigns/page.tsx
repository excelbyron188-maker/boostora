"use client";
import * as React from "react";
import Link from "next/link";
import { Megaphone, Plus, Search } from "lucide-react";
import { CampaignCard } from "@/components/advertiser/campaign-card";
import { ListSkeleton } from "@/components/earner/loadable";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { getCampaigns, type Campaign } from "@/lib/advertiser-api";
import { STATUS_FILTERS } from "@/lib/advertiser-rules";
import { PLATFORM_KEYS, platformLabel } from "@/lib/format";
import { usePaged } from "@/lib/use-paged";
import { cn } from "@/lib/utils";

export default function CampaignsPage() {
  const [q, setQ] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [platform, setPlatform] = React.useState("");
  React.useEffect(() => { const t = setTimeout(() => setSearch(q.trim()), 350); return () => clearTimeout(t); }, [q]);
  const list = usePaged<Campaign>((p, s) => getCampaigns({ q: search || undefined, status: status || undefined, platform: platform || undefined }, p, s), [search, status, platform]);
  const filtered = Boolean(search || status || platform);

  return (
    <div className="space-y-4">
      <PageHeader title="Campaigns" actions={<Button asChild size="sm"><Link href="/advertiser/create"><Plus className="h-4 w-4" aria-hidden />New</Link></Button>} />
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search by name or link" aria-label="Search campaigns" className="pl-10" />
      </div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="tablist" aria-label="Filter by status">
        {STATUS_FILTERS.map(f => (
          <button key={f.label} role="tab" aria-selected={status === f.value} onClick={() => setStatus(f.value)}
            className={cn("shrink-0 rounded-full border px-3.5 py-1.5 text-small font-semibold", status === f.value ? "border-brand-deep bg-brand-deep text-white" : "border-border bg-card text-muted-foreground")}>{f.label}</button>
        ))}
      </div>
      <Select aria-label="Platform" value={platform} onChange={e => setPlatform(e.target.value)}>
        <option value="">All platforms</option>
        {PLATFORM_KEYS.map(p => <option key={p} value={p}>{platformLabel(p)}</option>)}
      </Select>

      {list.loading ? <ListSkeleton rows={4} height="h-[104px]" />
        : list.error && list.items.length === 0 ? <ErrorState message={list.error} onRetry={list.reload} />
        : list.items.length === 0 ? <EmptyState icon={Megaphone} title={filtered ? "No matching campaigns" : "No campaigns yet"} message={filtered ? "Try a different search or filter." : "Create a campaign to start getting engagement."} action={!filtered ? <Button asChild size="sm"><Link href="/advertiser/create">Create campaign</Link></Button> : undefined} />
        : (
          <>
            <ul className="space-y-2.5">{list.items.map(c => <li key={c.id}><CampaignCard c={c} /></li>)}</ul>
            {list.hasMore && <Button variant="outline" block loading={list.moreLoading} onClick={list.more}>Show more</Button>}
            {list.error && <p role="alert" className="text-center text-small text-error">{list.error}</p>}
          </>
        )}
    </div>
  );
}
