import type { Metadata } from "next";
import { PageHero } from "@/components/public/blocks";
import { ContactForm, ContactInfo } from "@/components/public/contact-panel";

export const metadata: Metadata = { title: "Contact us", description: "Get in touch with the Boostora team." };

export default function ContactPage() {
  return (
    <>
      <PageHero eyebrow="Contact" title="We are here to help" intro="Send us a message, or use one of the channels below. If you already have an account, you can also open a support ticket from your dashboard." />
      <div className="mx-auto grid max-w-5xl gap-6 px-4 py-10 md:grid-cols-[1.4fr_1fr] md:items-start">
        <ContactForm />
        <ContactInfo />
      </div>
    </>
  );
}
