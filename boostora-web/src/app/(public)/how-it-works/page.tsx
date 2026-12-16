import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { CtaBand, PageHero, Section, Steps } from "@/components/public/blocks";

export const metadata: Metadata = { title: "How it works", description: "How earners get paid for social tasks and how advertisers run campaigns on Boostora." };

export default function HowItWorksPage() {
  return (
    <>
      <PageHero eyebrow="How it works" title="Simple steps, reviewed at every stage" intro="Whether you want to earn or to advertise, the process is the same: clear steps, proof, review, and a record of every transaction.">
        <Button asChild size="lg"><Link href="/register">Create an account</Link></Button>
      </PageHero>
      <Section title="If you want to earn">
        <Steps items={[
          { title: "Create an Earner account", text: "Sign up, verify your email and add your social media accounts for review." },
          { title: "Pick a task", text: "Browse available tasks. Each one shows the platform, the instructions and the reward." },
          { title: "Do the task yourself", text: "Open the link, complete the activity on your own account, then come back to Boostora." },
          { title: "Send your proof", text: "Submit a screenshot, your username or a link, as the task asks." },
          { title: "Wait for review", text: "Your proof is reviewed. If it is rejected, you will see the reason." },
          { title: "Get paid", text: "Approved rewards are added to your wallet. Withdraw to your bank account when you reach the minimum." },
        ]} />
      </Section>
      <Section tone="subtle" title="If you want to advertise">
        <Steps items={[
          { title: "Create an Advertiser account", text: "Sign up and verify your email." },
          { title: "Fund your wallet", text: "Add money to your advertising wallet. You can only spend funds that are confirmed." },
          { title: "Build a campaign", text: "Choose the platform and engagement, add your link and the quantity. The price is calculated for you." },
          { title: "Submit for approval", text: "Our team reviews each campaign before it goes live." },
          { title: "Follow progress", text: "See completed and remaining engagements, and pause, resume or cancel when needed." },
          { title: "Track spending", text: "Your orders and transactions stay in your history, with refunds shown where they apply." },
        ]} />
      </Section>
      <CtaBand title="Pick your side" text="You can start in a few minutes." primary={{ label: "Start earning", href: "/register?type=earner" }} secondary={{ label: "Start advertising", href: "/register?type=advertiser" }} />
    </>
  );
}
