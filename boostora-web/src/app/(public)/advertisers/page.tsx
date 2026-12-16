import type { Metadata } from "next";
import Link from "next/link";
import { BarChart3, Calculator, PauseCircle, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checklist, CtaBand, IconCard, PageHero, Section } from "@/components/public/blocks";

export const metadata: Metadata = { title: "Advertise with Boostora", description: "Create social media campaigns, see the price up front and follow progress as real people complete them." };

export default function AdvertisersPage() {
  return (
    <>
      <PageHero eyebrow="For advertisers" title="Grow your reach with real people" intro="Choose a platform and engagement, see the price before you pay, and follow your campaign from approval to completion.">
        <Button asChild size="lg"><Link href="/register?type=advertiser">Start advertising</Link></Button>
        <Button asChild size="lg" variant="outline"><Link href="/how-it-works">How it works</Link></Button>
      </PageHero>
      <Section title="What you get">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <IconCard icon={Calculator} title="Clear pricing" text="The price is calculated for you from your quantity, before you submit." />
          <IconCard icon={BarChart3} title="Live progress" text="See completed and remaining engagements for every campaign." />
          <IconCard icon={PauseCircle} title="Stay in control" text="Pause, resume or cancel a campaign when it is eligible." />
          <IconCard icon={Receipt} title="Full records" text="Deposits, spending and refunds all appear in your history." />
        </div>
      </Section>
      <Section tone="subtle" title="Before you start">
        <Checklist items={[
          "Fund your advertiser wallet first. A campaign can only use confirmed funds.",
          "Every campaign is reviewed by our team before it goes live.",
          "Your link must be public so earners can reach it.",
          "Prices are set by Boostora and shown in the campaign form. They are never taken from the browser.",
          "Engagements are completed by people on their own accounts and reviewed before they count.",
        ]} />
      </Section>
      <CtaBand title="Ready to launch?" text="Create a free Advertiser account and fund your wallet when you are ready." primary={{ label: "Create an Advertiser account", href: "/register?type=advertiser" }} secondary={{ label: "Contact us", href: "/contact" }} />
    </>
  );
}
