"use client";
import * as React from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/app/status-badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { Chips, Pager, ReasonDialog, TableWrap, useRun } from "@/components/admin/kit";
import { getSocialAccounts, reviewSocialAccount, type R } from "@/lib/admin-api";
import { useApi } from "@/lib/use-api";
import { formatDateTime, humanize, platformLabel } from "@/lib/format";

export default function SocialAccounts() {
  const [status, setStatus] = React.useState("PENDING");
  const [page, setPage] = React.useState(1);
  const state = useApi(s => getSocialAccounts(status, page, s), [status, page]);
  const { run } = useRun();
  const [verify, setVerify] = React.useState<R | null>(null);
  const [reject, setReject] = React.useState<R | null>(null);
  const safeUrl = (u?: string | null) => (u && /^https?:\/\//i.test(u) ? u : null);
  return (
    <div className="space-y-4">
      <PageHeader title="Social accounts" description="Check that earners’ accounts look real and active before they can do tasks." />
      <Alert tone="info">Boostora does not check accounts with Instagram, TikTok or any platform API. Open the profile yourself and judge whether it is genuine.</Alert>
      <Chips value={status} onChange={s => { setStatus(s); setPage(1); }} options={["PENDING", "VERIFIED", "REJECTED"].map(s => ({ value: s, label: humanize(s) }))} />
      {state.data === null && state.loading ? <Skeleton className="h-48 w-full rounded-card" />
        : state.data === null ? <ErrorState message={state.error?.message} onRetry={state.reload} />
        : state.data.items.length === 0 ? <EmptyState title={`No ${status.toLowerCase()} accounts`} />
        : (<>
          <TableWrap><Table>
            <THead><tr><TH>Account</TH><TH>Earner</TH><TH>Status</TH><TH>Submitted</TH><TH /></tr></THead>
            <TBody>{state.data.items.map(a => (
              <TR key={a.id}>
                <TD><div className="font-semibold">{platformLabel(a.platform)} · @{a.username}</div>{safeUrl(a.profileUrl) && <a href={safeUrl(a.profileUrl)!} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-small text-brand-link hover:underline">Open profile<ExternalLink className="h-3 w-3" aria-hidden /></a>}</TD>
                <TD><Link href={`/admin/users/${a.user?.id}`} className="text-brand-ink hover:underline">@{a.user?.username}</Link><div className="text-meta text-muted-foreground">{a.user?.email}</div></TD>
                <TD><StatusBadge status={a.status} />{a.rejectionReason && <div className="mt-1 max-w-[220px] text-meta text-muted-foreground">{a.rejectionReason}</div>}</TD>
                <TD className="text-muted-foreground">{formatDateTime(a.createdAt)}</TD>
                <TD>{a.status === "PENDING" && <div className="flex gap-1.5"><Button size="sm" onClick={() => setVerify(a)}>Verify</Button><Button size="sm" variant="outline" onClick={() => setReject(a)}>Reject</Button></div>}</TD>
              </TR>))}</TBody>
          </Table></TableWrap>
          <Pager page={state.data.page} pages={state.data.pages} total={state.data.total} onPage={setPage} />
        </>)}
      <ConfirmDialog open={!!verify} onOpenChange={o => !o && setVerify(null)} title="Verify this account?" description={`${platformLabel(verify?.platform ?? "")} @${verify?.username ?? ""} will be able to do tasks. The earner is told.`} confirmLabel="Verify"
        onConfirm={async () => { const a = verify!; setVerify(null); await run(a.id, () => reviewSocialAccount(a.id, "VERIFY"), "Account verified", state.reload); }} />
      <ReasonDialog open={!!reject} onOpenChange={o => !o && setReject(null)} title="Reject this account?" label="Reason the earner will see" min={5} danger confirmLabel="Reject" onSubmit={r => run(reject!.id, () => reviewSocialAccount(reject!.id, "REJECT", r), "Account rejected", state.reload)} />
    </div>
  );
}
