"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { StatusBadge } from "@/components/app/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { FilterSelect, Pager, SearchBox, TableWrap, useFilters } from "@/components/admin/kit";
import { getUsers } from "@/lib/admin-api";
import { useApi } from "@/lib/use-api";
import { formatDate, humanize } from "@/lib/format";

const STATUSES = ["ACTIVE", "PENDING_VERIFICATION", "RESTRICTED", "SUSPENDED", "BANNED", "DEACTIVATED"];

function Users() {
  const sp = useSearchParams();
  const { f, set, page, setPage } = useFilters({ q: sp.get("q") ?? "", accountType: "", status: sp.get("status") ?? "", verified: "", sort: "newest" });
  const state = useApi(s => getUsers({ ...f, page }, s), [f.q, f.accountType, f.status, f.verified, f.sort, page]);
  return (
    <div className="space-y-4">
      <PageHeader title="Users" description="Search every account. Open one to see its activity and change its status." />
      <div className="flex flex-wrap gap-2">
        <SearchBox className="min-w-[220px] flex-1" value={f.q} onChange={q => set({ q })} placeholder="Name, email, username or referral code" />
        <FilterSelect label="Account type" value={f.accountType} onChange={accountType => set({ accountType })} options={[{ value: "", label: "All types" }, { value: "EARNER", label: "Earners" }, { value: "ADVERTISER", label: "Advertisers" }, { value: "ADMIN", label: "Admins" }]} />
        <FilterSelect label="Status" value={f.status} onChange={status => set({ status })} options={[{ value: "", label: "All statuses" }, ...STATUSES.map(s => ({ value: s, label: humanize(s) }))]} />
        <FilterSelect label="Email" value={f.verified} onChange={verified => set({ verified })} options={[{ value: "", label: "Any email state" }, { value: "true", label: "Verified" }, { value: "false", label: "Not verified" }]} />
        <FilterSelect label="Sort" value={f.sort} onChange={sort => set({ sort })} options={[{ value: "newest", label: "Newest" }, { value: "oldest", label: "Oldest" }, { value: "name", label: "Name A–Z" }]} />
      </div>
      {state.data === null && state.loading ? <Skeleton className="h-64 w-full rounded-card" />
        : state.data === null ? <ErrorState message={state.error?.message} onRetry={state.reload} />
        : state.data.items.length === 0 ? <EmptyState title="No users match" message="Try different filters." />
        : (<>
          <TableWrap><Table>
            <THead><tr><TH>User</TH><TH>Type</TH><TH>Status</TH><TH>Email</TH><TH>Joined</TH></tr></THead>
            <TBody>{state.data.items.map(u => (
              <TR key={u.id}>
                <TD><Link href={`/admin/users/${u.id}`} className="font-semibold text-brand-ink hover:underline">{u.firstName} {u.lastName}</Link><div className="text-meta text-muted-foreground">@{u.username} · {u.email}</div></TD>
                <TD>{humanize(u.accountType)}</TD><TD><StatusBadge status={u.status} /></TD>
                <TD className="text-muted-foreground">{u.emailVerifiedAt ? "Verified" : "Not verified"}</TD><TD className="text-muted-foreground">{formatDate(u.createdAt)}</TD>
              </TR>))}</TBody>
          </Table></TableWrap>
          <Pager page={state.data.page} pages={state.data.pages} total={state.data.total} onPage={setPage} />
        </>)}
    </div>
  );
}
// Keyed on the URL so a new header search refreshes the filters even when this screen is already open.
function FromUrl() { return <Users key={useSearchParams().toString()} />; }
export default function Page() { return <Suspense fallback={<Skeleton className="h-64 w-full rounded-card" />}><FromUrl /></Suspense>; }
