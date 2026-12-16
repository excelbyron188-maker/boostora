import type { Metadata } from "next";
import Link from "next/link";
import { Eye, KeyRound, Landmark, Lock, ScrollText, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checklist, CtaBand, IconCard, PageHero, Section } from "@/components/public/blocks";

export const metadata: Metadata = { title: "Security", description: "How Boostora protects accounts, money and personal data, and how you can help." };

export default function SecurityPage() {
  return (
    <>
      <PageHero eyebrow="Security" title="Your account and your money come first" intro="Here is what we do to protect you, and what you can do to stay safe." />
      <Section title="What we do">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <IconCard icon={KeyRound} title="Protected passwords" text="Passwords are stored as one-way hashes, never as readable text." />
          <IconCard icon={Lock} title="Email verification" text="Accounts must verify their email address before they can be used." />
          <IconCard icon={Landmark} title="Encrypted bank details" text="Bank account numbers are encrypted before they are stored, and shown only in masked form." />
          <IconCard icon={ScrollText} title="Ledger and audit trail" text="Money movements are recorded in a ledger, and sensitive admin actions are logged." />
          <IconCard icon={Eye} title="Reviewed activity" text="Task proof, campaigns and withdrawals are reviewed by people, and duplicate or suspicious activity is flagged." />
          <IconCard icon={ShieldAlert} title="Account controls" text="We can suspend or restrict accounts that break the rules to protect other users." />
        </div>
      </Section>
      <Section tone="subtle" title="How you can stay safe">
        <Checklist items={[
          "Use a strong password that you do not use anywhere else.",
          "Never share your password, email code or bank details with anyone. Boostora staff will never ask for your password.",
          "Do not send passwords or card details in a support message.",
          "Check the web address before you sign in, and log out on shared devices.",
          "Report anything suspicious to us right away.",
        ]} />
        <p className="mt-6 text-small text-muted-foreground">Payments are recorded by Boostora's own ledger. Online card and bank payment providers are not connected yet, and this page will be updated when they are.</p>
        <Button asChild variant="outline" className="mt-4"><Link href="/contact">Report a security concern</Link></Button>
      </Section>
      <CtaBand title="Questions about safety?" text="Read our privacy policy or talk to us." primary={{ label: "Privacy policy", href: "/privacy" }} secondary={{ label: "Contact us", href: "/contact" }} />
    </>
  );
}
