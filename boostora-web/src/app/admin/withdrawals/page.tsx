
"use client";
import * as React from "react";
import Link from "next/link";
import { Eye } from "lucide-react";
import { StatusBadge } from "@/components/app/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Alert } from "@/components/ui/alert";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { Chips, Kv, ReasonDialog, SearchBox, TableWrap, useRun } from "@/components/admin/kit";
import { actOnWithdrawal, getBankDetails, getWithdrawals, getPayoutBalance, initiateWithdrawalPayout, reconcileWithdrawalPayout, markWithdrawalNotSent, overrideBankNameMatch, type R } from "@/lib/admin-api";
import { useApi, errorMessage } from "@/lib/use-api";
import { withdrawalActions, type ActionOption, type WithdrawalAction } from "@/lib/admin-rules";
import { formatDateTime } from "@/lib/format";
import { formatNaira } from "@/lib/money";

const TABS = ["PENDING", "APPROVED", "PROCESSING", "PAID", "REJECTED", "FAILED"];

export default function Withdrawals() {
  const [status, setStatus] = React.useState("PENDING");
  const [query, setQuery] = React.useState("");
  const state = useApi(s => getWithdrawals(status, s, query), [status, query]);
  const payoutBalance = useApi(s => getPayoutBalance(s), []);
  const { run } = useRun();
  const [ask, setAsk] = React.useState<{ w: R; opt: ActionOption<WithdrawalAction> } | null>(null);
  const [bank, setBank] = React.useState<{ w: R; data?: R; error?: string } | null>(null);
  const [confirmBank, setConfirmBank] = React.useState<R | null>(null);
  const [loadingBank, setLoadingBank] = React.useState(false);
  const [payoutConfirm, setPayoutConfirm] = React.useState<R | null>(null);
  const [notSent, setNotSent] = React.useState<R | null>(null);
  const [nameMismatch, setNameMismatch] = React.useState<R | null>(null);

  const visible = state.data?.items ?? [];
  const askPassword = () => window.prompt("Enter your current admin password to confirm this money action:") || "";

  const act = (w: R, opt: ActionOption<WithdrawalAction>, note?: string) => {
    const password = askPassword();
    if (!password) return;
    return run(
      w.id,
      () => actOnWithdrawal(w.id, opt.action, note, password),
      `${opt.label}: done`,
      state.reload
    );
  };

  const showBank = async (w: R) => {
    setConfirmBank(null);
    setBank({ w });
    setLoadingBank(true);
    try {
      setBank({ w, data: await getBankDetails(w.id) });
    } catch (e) {
      setBank({ w, error: errorMessage(e) });
    } finally {
      setLoadingBank(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Withdrawals"
        description="Review earner and advertiser withdrawals. Approved requests are sent to Korapay; final status is verified before wallet funds are debited."
      />

      <div className="rounded-card border border-border bg-card px-3 py-2 text-small">
        Korapay available balance:{" "}
        <strong className="tabular-nums">
          {payoutBalance.data
            ? formatNaira(payoutBalance.data.availableBalanceKobo)
            : payoutBalance.error
              ? "Unavailable"
              : "Loading…"}
        </strong>
        <button
          type="button"
          className="ml-2 text-brand-link underline"
          onClick={payoutBalance.reload}
        >
          Refresh
        </button>
      </div>

      <Chips
        value={status}
        onChange={setStatus}
        options={TABS.map(t => ({
          value: t,
          label: t === "PENDING" ? "Pending" : t.charAt(0) + t.slice(1).toLowerCase(),
        }))}
      />

      <SearchBox
        className="max-w-md"
        value={query}
        onChange={setQuery}
        placeholder="Username, reference, account or bank name"
      />

      {state.data === null && state.loading ? (
        <Skeleton className="h-48 w-full rounded-card" />
      ) : state.data === null ? (
        <ErrorState message={state.error?.message} onRetry={state.reload} />
      ) : state.data.items.length === 0 ? (
        <EmptyState title={`No ${status.toLowerCase()} withdrawals`} />
      ) : visible.length === 0 ? (
        <EmptyState title="No withdrawals match" message="Clear the search, or look under another status." />
      ) : (
        <TableWrap>
          <Table>
            <THead>
              <tr>
                <TH>Account</TH>
                <TH className="text-right">Amount</TH>
                <TH>Bank</TH>
                <TH>Status</TH>
                <TH>Requested</TH>
                <TH>Actions</TH>
              </tr>
            </THead>
            <TBody>
              {visible.map(w => (
                <TR key={w.id}>
                  <TD>
                    <Link
                      href={`/admin/users/${w.user?.id ?? w.userId}`}
                      className="font-semibold text-brand-ink hover:underline"
                    >
                      @{w.user?.username ?? "—"}
                    </Link>
                    <div className="text-meta text-muted-foreground">
                      {w.user?.accountType === "ADVERTISER" ? "Advertiser" : "Earner"} · {w.reference}
                    </div>
                    {w.user?.status && w.user.status !== "ACTIVE" && (
                      <div className="mt-1 inline-flex rounded-md border border-red-300 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">
                        Account {String(w.user.status).toLowerCase().replaceAll("_", " ")}
                      </div>
                    )}
                    {w.riskBadges?.firstWithdrawal && (
                      <div className="mt-1 inline-flex rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">
                        First withdrawal
                      </div>
                    )}
                    {w.riskBadges?.isBankAccountCoolingOff && (
                      <div className="mt-1 text-xs font-semibold text-amber-800">
                        New bank account ({w.riskBadges.newBankAccountHoursOld} hours old)
                      </div>
                    )}
                    {w.riskBadges?.passwordChangedRecently && (
                      <div className="mt-1 text-xs font-semibold text-red-700">
                        Password changed recently
                      </div>
                    )}
                    {w.riskBadges?.bankNameMismatch && (
                      <div className="mt-1 text-xs font-semibold text-red-700">
                        Bank name mismatch
                      </div>
                    )}
                  </TD>

                  <TD className="text-right tabular-nums">
                    <div className="font-semibold">{formatNaira(w.amountKobo)}</div>
                    {w.feeKobo > 0 && (
                      <div className="text-meta text-muted-foreground">
                        + {formatNaira(w.feeKobo)} user fee
                      </div>
                    )}
                    {w.payoutProviderFeeKobo > 0 && (
                      <div className="text-meta text-muted-foreground">
                        Korapay fee: {formatNaira(w.payoutProviderFeeKobo)}
                      </div>
                    )}
                  </TD>

                  <TD>
                    <div>{w.bankAccount?.bankName}</div>
                    <div className="text-meta text-muted-foreground">
                      {w.bankAccount?.accountName} · ····{w.bankAccount?.accountNumberLast4}
                    </div>
                  </TD>

                  <TD>
                    <StatusBadge status={w.status} />
                    {w.payoutState && w.payoutState !== "NOT_SUBMITTED" && (
                      <div className="mt-1 text-meta text-muted-foreground">
                        Payout: {String(w.payoutState).toLowerCase().replaceAll("_", " ")}
                      </div>
                    )}
                    {w.adminNote && (
                      <div className="mt-1 max-w-[200px] text-meta text-muted-foreground">
                        {w.adminNote}
                      </div>
                    )}
                  </TD>

                  <TD className="text-muted-foreground">{formatDateTime(w.createdAt)}</TD>

                  <TD>
                    <div className="flex flex-wrap gap-1.5">
                      {(w.status === "APPROVED" || w.status === "PROCESSING") && (
                        <Button size="sm" variant="outline" onClick={() => setConfirmBank(w)}>
                          <Eye className="h-4 w-4" />Bank details
                        </Button>
                      )}

                      {w.riskBadges?.bankNameMismatch && (
                        <Button size="sm" variant="outline" onClick={() => setNameMismatch(w)}>
                          Override bank name
                        </Button>
                      )}

                      {w.status === "APPROVED" && (
                        <Button size="sm" variant="primary" onClick={() => setPayoutConfirm(w)}>
                          Send payout
                        </Button>
                      )}

                      {w.status === "PROCESSING" && w.payoutState !== "LEGACY_MANUAL" && (
                        <Button
                          size="sm"
                          variant="soft"
                          onClick={() => run(w.id, () => reconcileWithdrawalPayout(w.id), "Payout status checked", state.reload)}
                        >
                          Reconcile
                        </Button>
                      )}

                      {w.status === "PROCESSING" && w.payoutState === "NOT_FOUND_AT_PROVIDER" && (
                        <Button size="sm" variant="outline" onClick={() => setNotSent(w)}>
                          Mark not sent…
                        </Button>
                      )}

                      {w.status === "PROCESSING" && w.payoutState === "LEGACY_MANUAL" && (
                        <>
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => setAsk({
                              w,
                              opt: {
                                action: "LEGACY_MARK_PAID" as WithdrawalAction,
                                label: "Confirm legacy paid",
                                needsNote: false,
                                confirm: "Only continue if the old manual bank transfer has already reached the recipient.",
                              },
                            })}
                          >
                            Confirm manual paid
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setAsk({
                              w,
                              opt: {
                                action: "LEGACY_MARK_FAILED" as WithdrawalAction,
                                label: "Mark legacy failed",
                                needsNote: true,
                                danger: true,
                              },
                            })}
                          >
                            Mark failed
                          </Button>
                        </>
                      )}

                      {withdrawalActions(w.status).map(o => {
                        const option = w.firstWithdrawalReview && o.action === "APPROVE"
                          ? { ...o, label: "Approve first withdrawal", needsNote: true }
                          : o;

                        return (
                          <Button
                            key={option.action}
                            size="sm"
                            variant={option.danger ? "outline" : "soft"}
                            onClick={() => setAsk({ w, opt: option })}
                          >
                            {option.label}
                          </Button>
                        );
                      })}
                    </div>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </TableWrap>
      )}

      <ReasonDialog
        open={!!ask && ask.opt.needsNote}
        onOpenChange={o => !o && setAsk(null)}
        title={`${ask?.opt.label} this withdrawal?`}
        label={ask?.w.firstWithdrawalReview && ask.opt.action === "APPROVE" ? "First withdrawal review note" : "Note for the earner"}
        description="The note is recorded with the decision. Funds reserved for a rejected withdrawal are released."
        danger
        confirmLabel={ask?.opt.label}
        onSubmit={async note => {
          if (!ask) return false;
          return (await act(ask.w, ask.opt, note)) ?? false;
        }}
      />

      <ConfirmDialog
        open={!!ask && !ask.opt.needsNote}
        onOpenChange={o => !o && setAsk(null)}
        title={`${ask?.opt.label}?`}
        description={ask?.opt.confirm ?? `${formatNaira(ask?.w.amountKobo ?? 0)} for @${ask?.w.user?.username ?? ""}.`}
        confirmLabel={ask?.opt.label}
        onConfirm={async () => {
          const a = ask!;
          setAsk(null);
          await act(a.w, a.opt);
        }}
      />

      <ConfirmDialog
        open={!!payoutConfirm}
        onOpenChange={o => !o && setPayoutConfirm(null)}
        title="Send this withdrawal through Korapay?"
        description={payoutConfirm
          ? `${formatNaira(payoutConfirm.amountKobo)} will be sent to ${payoutConfirm.bankAccount?.bankName} · ${payoutConfirm.bankAccount?.accountName}. If the provider times out, funds remain reserved and the payout must be reconciled; it will not be blindly retried.`
          : undefined}
        confirmLabel="Send payout"
        onConfirm={async () => {
          const w = payoutConfirm;
          setPayoutConfirm(null);
          if (w) {
            const password = askPassword();
            if (password) {
              await run(w.id, () => initiateWithdrawalPayout(w.id, password), "Payout submitted", state.reload);
            }
          }
        }}
      />

      <ReasonDialog
        open={!!notSent}
        onOpenChange={o => !o && setNotSent(null)}
        title="Confirm Korapay did not send this payout?"
        label="Required admin note (at least 10 characters)"
        min={10}
        description="This performs a fresh provider verification. Only a 404 after the configured grace period or a provider-confirmed failed status can release the reserved funds."
        danger
        confirmLabel="Mark not sent"
        onSubmit={async note => {
          const w = notSent;
          setNotSent(null);
          if (w) {
            const password = askPassword();
            if (password) {
              await run(w.id, () => markWithdrawalNotSent(w.id, note, password), "Withdrawal marked not sent", state.reload);
            }
          }
        }}
      />

      <ReasonDialog
        open={!!nameMismatch}
        onOpenChange={o => !o && setNameMismatch(null)}
        title="Override bank account name mismatch?"
        label="Review note"
        min={10}
        description="Only continue after checking that the account belongs to this user. The override is recorded in the audit log."
        danger
        confirmLabel="Override name check"
        onSubmit={async note => {
          const w = nameMismatch;
          setNameMismatch(null);
          if (w) {
            await run(w.id, () => overrideBankNameMatch(w.bankAccountId, note), "Bank name override saved", state.reload);
          }
        }}
      />

      <ConfirmDialog
        open={!!confirmBank}
        onOpenChange={o => !o && setConfirmBank(null)}
        title="Show full bank details?"
        description="You need these to make the transfer. Each view is written to the audit log with your name."
        confirmLabel="Show details"
        onConfirm={() => confirmBank && showBank(confirmBank)}
      />

      <Dialog open={!!bank} onOpenChange={o => !o && setBank(null)}>
        <DialogContent title="Bank details" description="Handle with care. Close this when you are done.">
          {loadingBank ? (
            <Skeleton className="h-32 w-full" />
          ) : bank?.error ? (
            <Alert tone="error">{bank.error}</Alert>
          ) : bank?.data ? (
            <dl className="divide-y divide-border">
              <Kv label="Bank">{bank.data.bankName}</Kv>
              <Kv label="Account name">{bank.data.accountName}</Kv>
              <Kv label="Account number">
                <span className="font-mono text-title tracking-wider">{bank.data.accountNumber}</span>
              </Kv>
              <Kv label="Amount to send">{formatNaira(bank.data.amountKobo)}</Kv>
              <Kv label="Reference">{bank.data.reference}</Kv>
            </dl>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
