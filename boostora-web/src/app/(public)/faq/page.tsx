import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PageHero } from "@/components/public/blocks";
import { FaqList } from "@/components/public/faq-list";

export const metadata: Metadata = { title: "FAQ", description: "Answers to common questions about earning and advertising on Boostora." };

export default function FaqPage() {
  return (
    <>
      <PageHero eyebrow="FAQ" title="Frequently asked questions" intro="Quick answers about tasks, payments, campaigns and your account." />
      <div className="mx-auto max-w-3xl px-4 py-10">
        <FaqList />
        <div className="mt-10 rounded-card bg-brand-pale p-6 text-center">
          <p className="text-title font-semibold">Did not find your answer?</p>
          <p className="mt-1 text-body text-muted-foreground">Send us a message and we will help.</p>
          <Button asChild className="mt-4"><Link href="/contact">Contact us</Link></Button>
        </div>
      </div>
    </>
  );
}
