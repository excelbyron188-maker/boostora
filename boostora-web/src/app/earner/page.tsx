"use client";
import Link from "next/link";
import { ArrowDownToLine, CheckCircle2, Clock, ListChecks, Megaphone, Wallet, XCircle } from "lucide-react";
import { useSession } from "@/components/auth/session-provider";
import { BalanceCard } from "@/components/app/balance-card";
import { SectionHeading } from "@/components/app/section-heading";
import { StatCard } from "@/components/app/stat-card";
import { NotificationBell } from "@/components/earner/bell";
import { ListSkeleton, Loadable } from "@/components/earner/loadable";
import { QuickActions } from "@/components/earner/quick-actions";
import { RecentActivity } from "@/components/earner/recent-activity";
import { TaskCard } from "@/components/earner/task-card";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { GettingStarted } from "@/components/onboarding/getting-started";
import { getAnnouncements, getBankAccounts, getHistory, getSocialEligibility, getTasks, getTaskSummary, getTransactions, getWalletSummary } from "@/lib/earner-api";
import { buildActivity, greetingFor, withdrawAvailability } from "@/lib/earner-dashboard";
import { formatNaira } from "@/lib/money";
import { useNow } from "@/lib/use-now";
import type { OnboardingStep } from "@/lib/onboarding";
import { useApi } from "@/lib/use-api";

export default function EarnerHome() {
  const { user } = useSession();
  const now = useNow(60_000);
  const wallet = useApi(s => getWalletSummary(s), []);
  const summary = useApi(s => getTaskSummary(s), []);
  const tasks = useApi(s => getTasks({ hideMine: true, sort: "newest" }, s), []);
  const news = useApi(s => getAnnouncements(s), []);
  const eligibility = useApi(s => getSocialEligibility(s), []);
  const banks = useApi(s => getBankAccounts(s), []);
  const txns = useApi(s => getTransactions(1, s), []);
  const subs = useApi(s => getHistory(undefined, 1, s), []);
  const activity = txns.data && subs.data ? buildActivity(txns.data.items, subs.data.items) : null;
  const withdraw = withdrawAvailability({ status: user?.status, availableKobo: wallet.data?.availableBalanceKobo, minKobo: wallet.data?.minWithdrawalKobo });
  const inProgress = [
    ...(wallet.data && wallet.data.pendingTaskCount > 0 ? [{ id: "review", text: `${wallet.data.pendingTaskCount} submission${wallet.data.pendingTaskCount === 1 ? " is" : "s are"} being reviewed. ${formatNaira(wallet.data.pendingTaskRewardKobo, { hideKobo: true })} is pending and cannot be withdrawn yet.`, href: "/earner/tasks/history", label: "View history" }] : []),
    ...(wallet.data && wallet.data.pendingWithdrawalKobo > 0 ? [{ id: "withdrawal", text: `${formatNaira(wallet.data.pendingWithdrawalKobo, { hideKobo: true })} is in a withdrawal waiting to be paid.`, href: "/earner/wallet/withdrawals", label: "Track it" }] : []),
  ];
  const submitted = summary.data ? Object.values(summary.data.counts).reduce((a, n) => a + (n ?? 0), 0) : undefined;
  const steps: OnboardingStep[] = [
    ...(eligibility.data?.verifiedAccountRequiredForTasks ? [{ id: "social", title: "Verify a social account", hint: "Tasks need a verified account on their platform.", href: "/earner/social-accounts", done: eligibility.data.verifiedPlatforms.length > 0 }] : []),
    { id: "browse", title: "See what tasks are available", hint: "Open the task list and pick one.", href: "/earner/tasks", markOnVisit: true },
    { id: "first", title: "Submit your first task", hint: "Follow the instructions, then upload your proof.", href: "/earner/tasks", done: submitted === undefined ? undefined : submitted > 0 },
    { id: "bank", title: "Add a bank account", hint: "You need one before you can withdraw.", href: "/earner/wallet/bank-accounts", optional: true, done: banks.data ? banks.data.items.length > 0 : undefined },
  ];
  const latest = news.data?.items[0];
  const needsAccount = eligibility.data?.verifiedAccountRequiredForTasks && eligibility.data.verifiedPlatforms.length === 0;

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-page font-extrabold">{greetingFor(new Date(now).getHours(), user?.firstName)}</h1>
          <p className="text-body text-muted-foreground">Here&apos;s what&apos;s happening with your Boostora account.</p>
        </div>
        <NotificationBell />
      </div>

      {latest && (
        <Alert tone="info" title={latest.title}>
          <span className="line-clamp-2">{latest.body}</span>
        </Alert>
      )}

      {wallet.data === null && wallet.loading ? <Skeleton className="h-[188px] w-full rounded-[24px]" />
        : wallet.data === null ? <ErrorState title="Could not load your balance" message={wallet.error?.message} onRetry={wallet.reload} className="py-6" />
        : (
          <BalanceCard label="Available balance" balanceKobo={wallet.data.availableBalanceKobo}
            secondary={[{ label: "Pending rewards", kobo: wallet.data.pendingTaskRewardKobo }, { label: "Total earned", kobo: summary.data?.approvedRewardKobo ?? 0 }]}
            actions={<><Button asChild size="sm"><Link href="/earner/wallet/withdrawals"><ArrowDownToLine className="h-4 w-4" aria-hidden />Withdraw</Link></Button><Button asChild size="sm" variant="soft"><Link href="/earner/wallet"><Wallet className="h-4 w-4" aria-hidden />Wallet</Link></Button></>} />
        )}

      <QuickActions withdraw={withdraw} />

      <GettingStarted ready={!eligibility.loading && !summary.loading && !banks.loading} steps={steps} tour={[
        { href: "/earner/tasks", title: "Tasks", text: "Browse available tasks, start one and submit proof when you are done." },
        { href: "/earner/wallet", title: "Wallet", text: "See your balance, pending rewards, bank accounts and withdrawals." },
        { href: "/earner/referral", title: "Referral", text: "Share your code to invite friends." },
        { href: "/earner/profile", title: "Profile", text: "Your account, notifications, social accounts, security and support." },
      ]} />

      {needsAccount && (
        <Alert tone="warning" title="Verify a social account to submit tasks">
          Boostora requires a verified account for the platform of each task. <Link href="/earner/social-accounts" className="font-semibold underline">Add your accounts</Link>
        </Alert>
      )}

      {inProgress.length > 0 && (
        <ul className="space-y-2">
          {inProgress.map(n => <li key={n.id}><Alert tone="info">{n.text} <Link href={n.href} className="font-semibold underline">{n.label}</Link></Alert></li>)}
        </ul>
      )}

      <Link href="/earner/tasks/history" className="grid grid-cols-3 gap-2.5">
        <StatCard label="Approved" value={String(summary.data?.counts.APPROVED ?? (summary.loading ? "…" : 0))} icon={CheckCircle2} />
        <StatCard label="In review" value={String(summary.data?.counts.PENDING ?? (summary.loading ? "…" : 0))} icon={Clock} />
        <StatCard label="Rejected" value={String(summary.data?.counts.REJECTED ?? (summary.loading ? "…" : 0))} icon={XCircle} />
      </Link>

      <section>
        <SectionHeading title="Available tasks" href="/earner/tasks" />
        <Loadable state={tasks} skeleton={<ListSkeleton rows={3} />}>
          {d => d.items.length === 0
            ? <EmptyState icon={ListChecks} title="No tasks right now" message="New tasks appear here as advertisers launch campaigns. Check back soon." />
            : <ul className="space-y-2.5">{d.items.slice(0, 5).map(t => <li key={t.id}><TaskCard task={t} /></li>)}</ul>}
        </Loadable>
      </section>

      <section>
        <SectionHeading title="Recent activity" href="/earner/wallet" linkLabel="Wallet" />
        <RecentActivity items={activity} loading={txns.loading || subs.loading} error={(txns.error ?? subs.error)?.message} onRetry={() => { txns.reload(); subs.reload(); }} now={now} />
      </section>

      {news.data && news.data.items.length > 1 && (
        <section>
          <SectionHeading title="Announcements" />
          <ul className="space-y-2">
            {news.data.items.slice(1, 4).map(a => (
              <li key={a.id} className="flex gap-3 rounded-card border border-border p-3.5">
                <Megaphone className="mt-0.5 h-5 w-5 shrink-0 text-brand-link" aria-hidden />
                <div className="min-w-0"><p className="text-title font-semibold">{a.title}</p><p className="line-clamp-2 text-small text-muted-foreground">{a.body}</p></div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
