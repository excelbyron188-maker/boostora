
"use client";
import * as React from "react";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/app/status-badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { Chips, Pager, ReasonDialog, TableWrap, useRun } from "@/components/admin/kit";
import { ConfirmDialog } from "@/components/ui/dialog";
import { actOnCommission, getCommissions, type R } from "@/lib/admin-api";
import { useApi } from "@/lib/use-api";
import { formatDateTime, humanize } from "@/lib/format";
import { formatNaira } from "@/lib/money";

export default function Referrals() {
  const [status, setStatus] = React.useState("PENDING");
  const [page, setPage] = React.useState(1);
  const state = useApi(s => getCommissions(status, page, s), [status, page]);
  const { run } = useRun();
  const [pay, setPay] = React.useState<R | null>(null);
  const [cancel, setCancel] = React.useState<R | null>(null);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Referral commissions"
        description="Commissions are earned automatically. Paying one adds it to the referrer’s wallet."
      />

      <Alert tone="info">
        Commission rates are set under Settings. A rate change applies to new commissions only.
      </Alert>

      <Chips
        value={status}
        onChange={s => {
          setStatus(s);
          setPage(1);
        }}
        options={["PENDING", "PAID", "CANCELLED"].map(s => ({
          value: s,
          label: humanize(s),
        }))}
      />

      {state.data === null && state.loading ? (
        <Skeleton className="h-48 w-full rounded-card" />
      ) : state.data === null ? (
        <ErrorState message={state.error?.message} onRetry={state.reload} />
      ) : state.data.items.length === 0 ? (
        <EmptyState title={`No ${status.toLowerCase()} commissions`} />
      ) : (
        <>
          <TableWrap>
            <Table>
              <THead>
                <tr>
                  <TH>Referrer</TH>
                  <TH>From</TH>
                  <TH>Source</TH>
                  <TH className="text-right">Commission</TH>
                  <TH>Status</TH>
                  <TH>Date</TH>
                  <TH />
                </tr>
              </THead>
              <TBody>
                {state.data.items.map(c => (
                  <TR key={c.id}>
                    <TD>
                      <Link
                        href={`/admin/users/${c.referrer?.id}`}
                        className="font-semibold text-brand-ink hover:underline"
                      >
                        @{c.referrer?.username}
                      </Link>
                      {c.referrer?.status !== "ACTIVE" && (
                        <div className="text-meta text-error">
                          {humanize(c.referrer?.status ?? "")}
                        </div>
                      )}
                    </TD>
                    <TD>
                      @{c.referral?.referredUser?.username ?? "—"}
                      <div className="text-meta text-muted-foreground">
                        {humanize(c.referral?.referredUser?.accountType ?? "")}
                      </div>
                    </TD>
                    <TD className="text-muted-foreground">
                      {humanize(c.source ?? "")}
                    </TD>
                    <TD className="text-right tabular-nums">
                      <div className="font-semibold">
                        {formatNaira(c.amountKobo)}
                      </div>
                      <div className="text-meta text-muted-foreground">
                        {c.rateBps !== undefined
                          ? `${c.rateBps / 100}% of ${formatNaira(c.baseAmountKobo ?? 0)}`
                          : ""}
                      </div>
                    </TD>
                    <TD>
                      <StatusBadge status={c.status} />
                      {c.referral?.flagged && (
                        <div className="mt-1 text-xs font-semibold text-red-700">
                          Same sign-up IP — review before paying
                        </div>
                      )}
                      {c.note && (
                        <div className="mt-1 max-w-[180px] text-meta text-muted-foreground">
                          {c.note}
                        </div>
                      )}
                    </TD>
                    <TD className="text-muted-foreground">
                      {formatDateTime(c.createdAt)}
                    </TD>
                    <TD>
                      {c.status === "PENDING" && (
                        <div className="flex gap-1.5">
                          <Button
                            size="sm"
                            onClick={() => setPay(c)}
                            disabled={c.referrer?.status !== "ACTIVE"}
                          >
                            Pay
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setCancel(c)}
                          >
                            Cancel
                          </Button>
                        </div>
                      )}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrap>

          <Pager
            page={state.data.page}
            pages={state.data.pages}
            total={state.data.total}
            onPage={setPage}
          />
        </>
      )}

      <ConfirmDialog
        open={!!pay}
        onOpenChange={o => !o && setPay(null)}
        title="Pay this commission?"
        description={`${formatNaira(pay?.amountKobo ?? 0)} is added to @${pay?.referrer?.username ?? ""}’s wallet. This cannot be undone.`}
        confirmLabel="Pay"
        onConfirm={async () => {
          const c = pay!;
          setPay(null);
          const password =
            window.prompt("Enter your current admin password:") || "";
          const note = c.referral?.flagged
            ? window.prompt(
                "Same-IP flagged referral. Enter a review note (at least 10 characters):"
              ) || ""
            : undefined;

          if (
            password &&
            (!c.referral?.flagged || (note && note.trim().length >= 10))
          ) {
            await run(
              c.id,
              () => actOnCommission(c.id, "PAY", note, password),
              "Commission paid",
              state.reload
            );
          }
        }}
      />

      <ReasonDialog
        open={!!cancel}
        onOpenChange={o => !o && setCancel(null)}
        title="Cancel this commission?"
        label="Note"
        min={3}
        danger
        confirmLabel="Cancel commission"
        onSubmit={async n => {
          const password =
            window.prompt("Enter your current admin password:") || "";

          if (!password) return false;

          return (await run(
            cancel!.id,
            () => actOnCommission(cancel!.id, "CANCEL", n, password),
            "Commission cancelled",
            state.reload
          )) ?? false;
        }}
      />
    </div>
  );
}
