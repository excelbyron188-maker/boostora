import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, Coins, Megaphone, ShieldCheck, Wallet, Users, ListChecks } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CtaBand, IconCard, Section } from "@/components/public/blocks";
import { SITE_DESCRIPTION } from "@/lib/site";

export const metadata: Metadata = { title: { absolute: "Boostora · Earn from social tasks, grow with real engagement" }, description: SITE_DESCRIPTION };

export default function HomePage() {
  return (
    <>
      <section className="bg-brand-pale">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-14 md:grid-cols-2 md:items-center md:py-20">
          <div>
            <h1 className="text-[36px] font-extrabold leading-[1.1] tracking-tight text-brand-ink md:text-[48px]">Earn from social tasks. Grow with real engagement.</h1>
            <p className="mt-4 max-w-md text-[16px] text-muted-foreground">Boostora connects people who want to earn with brands that want to be seen. Every task is reviewed and every naira is recorded.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button asChild size="lg"><Link href="/register?type=earner">Start earning</Link></Button>
              <Button asChild size="lg" variant="dark"><Link href="/register?type=advertiser">Advertise with us</Link></Button>
            </div>
            <p className="mt-4 text-small text-muted-foreground">Already have an account? <Link href="/login" className="font-semibold text-brand-link">Sign in</Link></p>
          </div>
          <div className="hidden justify-self-end md:block" aria-hidden>
            <div className="relative h-72 w-72 rounded-[40px] bg-brand-deep p-6 text-white shadow-frame">
              <p className="text-small text-white/70">Available balance</p>
              <p className="text-[34px] font-bold">₦0.00</p>
              <p className="mt-1 text-meta text-white/50">Example wallet</p>
              <span className="mt-6 inline-flex rounded-full bg-brand-lime px-4 py-2 text-small font-semibold text-brand-forest">Withdraw</span>
            </div>
          </div>
        </div>
      </section>

      <Section id="how-it-works" title="How it works" intro="Two sides, one platform. Pick the side that fits you.">
        <div className="grid gap-4 md:grid-cols-3">
          <IconCard icon={Coins} title="Earn" text="Pick a task, do it on your own account, send proof, and get paid once it is approved." />
          <IconCard icon={Megaphone} title="Advertise" text="Fund your wallet, create a campaign and watch real engagement come in." />
          <IconCard icon={ShieldCheck} title="Stay protected" text="Every submission is reviewed and every transaction is recorded in a ledger." />
        </div>
        <p className="mt-5"><Link href="/how-it-works" className="text-body font-semibold text-brand-link hover:underline">See the full process →</Link></p>
      </Section>

      <Section tone="subtle" title="Built for both sides">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-card border border-border bg-card p-6 shadow-card">
            <span className="grid h-11 w-11 place-items-center rounded-full bg-brand-lime text-brand-forest"><Wallet className="h-5 w-5" aria-hidden /></span>
            <h3 className="mt-3 text-section font-bold">For earners</h3>
            <p className="mt-1 text-body text-muted-foreground">Browse tasks on the platforms you already use, see the reward before you start, and withdraw to your bank account.</p>
            <Button asChild variant="soft" className="mt-4"><Link href="/earners">Learn more</Link></Button>
          </div>
          <div className="rounded-card border border-border bg-card p-6 shadow-card">
            <span className="grid h-11 w-11 place-items-center rounded-full bg-brand-deep text-brand-lime"><Megaphone className="h-5 w-5" aria-hidden /></span>
            <h3 className="mt-3 text-section font-bold">For advertisers</h3>
            <p className="mt-1 text-body text-muted-foreground">Choose the platform and engagement, see the price before you pay, and follow progress as it happens.</p>
            <Button asChild variant="soft" className="mt-4"><Link href="/advertisers">Learn more</Link></Button>
          </div>
        </div>
      </Section>

      <Section title="Why people trust the process">
        <div className="grid gap-4 md:grid-cols-3">
          <IconCard icon={ListChecks} title="Reviewed work" text="Proof is checked before a reward is paid or an engagement is counted." />
          <IconCard icon={BadgeCheck} title="Clear records" text="Every deposit, reward and withdrawal shows in your transaction history." />
          <IconCard icon={Users} title="Real people" text="Accounts are reviewed, and duplicate or fake activity is flagged and removed." />
        </div>
      </Section>

      <CtaBand title="Ready to get started?" text="Creating an account is free. Choose whether you want to earn or advertise." primary={{ label: "Create an account", href: "/register" }} secondary={{ label: "Read the FAQ", href: "/faq" }} />
    </>
  );
}
