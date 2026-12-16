import type { Metadata } from "next";
import Link from "next/link";
import { Banknote, Gift, Smartphone, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checklist, CtaBand, IconCard, PageHero, Section } from "@/components/public/blocks";

export const metadata: Metadata = { title: "Earn with Boostora", description: "Complete simple social media tasks, send proof and get paid to your Boostora wallet." };
const PLATFORMS = ["Instagram", "Facebook", "TikTok", "YouTube", "Music streaming", "Social sharing"];

export default function EarnersPage() {
  return (
    <>
      <PageHero eyebrow="For earners" title="Turn spare minutes into rewards" intro="Do simple tasks on platforms you already use. See the reward before you start, and track every payment in your wallet.">
        <Button asChild size="lg"><Link href="/register?type=earner">Start earning</Link></Button>
        <Button asChild size="lg" variant="outline"><Link href="/how-it-works">How it works</Link></Button>
      </PageHero>
      <Section title="What you get">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <IconCard icon={Smartphone} title="Mobile friendly" text="Built for your phone, so you can work on tasks wherever you are." />
          <IconCard icon={Gift} title="Rewards up front" text="Each task shows its reward and instructions before you begin." />
          <IconCard icon={Banknote} title="Bank withdrawals" text="Add a bank account and request a withdrawal from your wallet." />
          <IconCard icon={ShieldCheck} title="Fair review" text="Rejections come with a reason, and some tasks allow you to try again." />
        </div>
      </Section>
      <Section tone="subtle" title="Task types">
        <p className="max-w-2xl text-body text-muted-foreground">Tasks include likes, follows, comments, subscribes, views, streams and shares. Which tasks you see depends on what advertisers are running at the time.</p>
        <ul className="mt-4 flex flex-wrap gap-2">{PLATFORMS.map(p => <li key={p} className="rounded-full border border-border bg-card px-4 py-2 text-small font-medium">{p}</li>)}</ul>
      </Section>
      <Section title="Good to know">
        <Checklist items={[
          "You do the task on your own account. Never share your passwords with anyone, including Boostora.",
          "Rewards are paid after your proof is approved, not before.",
          "Sending the same proof twice, or fake proof, can get your account restricted.",
          "Withdrawals have a minimum amount and are reviewed by our team, so they are not instant.",
          "You can invite friends with your referral link and earn a commission when they join and work.",
        ]} />
      </Section>
      <CtaBand title="Ready to earn?" text="Create a free Earner account." primary={{ label: "Create an Earner account", href: "/register?type=earner" }} secondary={{ label: "Read the FAQ", href: "/faq" }} />
    </>
  );
}
