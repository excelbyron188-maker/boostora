import type { Metadata } from "next";
import { LegalPage, type LegalSection } from "@/components/public/legal";

export const metadata: Metadata = { title: "Cookie policy", description: "What Boostora stores in your browser and why." };

const SECTIONS: LegalSection[] = [
  { id: "what", title: "What this covers", body: ["Websites can store small pieces of data in your browser. This page explains what Boostora stores, and why."] },
  { id: "used", title: "What we store", body: [["Sign-in session: an HttpOnly session cookie managed by Boostora. It is Secure in production, revocable on the server, and expires automatically."], "This is needed for Boostora to work. Without it you could not stay signed in.", ["Display choice: your light or dark theme, and a note that you have seen the cookie notice, so we do not show it again."]] },
  { id: "not", title: "What we do not do", body: ["At the time of writing, Boostora does not use advertising cookies or third-party tracking tools. If we add analytics later, we will update this page and ask for your choice where the law requires."] },
  { id: "control", title: "Your control", body: ["You can clear stored data from your browser settings at any time. If you do, you will be signed out. You can also block storage, but then Boostora will not be able to keep you signed in."] },
  { id: "contact", title: "Questions", body: ["Please reach us through the Contact page."] },
];

export default function CookiesPage() {
  return <LegalPage title="Cookie policy" intro="A short explanation of what Boostora stores in your browser." sections={SECTIONS} />;
}
