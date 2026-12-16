import type { Metadata } from "next";
import { LegalPage, type LegalSection } from "@/components/public/legal";

export const metadata: Metadata = { title: "Privacy policy", description: "What personal information Boostora collects, why, and the choices you have." };

const SECTIONS: LegalSection[] = [
  { id: "who", title: "Who we are", body: ["Boostora runs the Boostora website and apps. This policy explains how we handle personal information when you use them."] },
  { id: "collect", title: "What we collect", body: [["Account details: your name, username, email address and account type.", "Security data: your password (stored only as a hash), sign-in history, device and IP address information.", "Social media details: the usernames and links you give us, and the proof you upload, such as screenshots. Proof screenshots are deleted from storage once your task has been reviewed; the review result and a fingerprint used to detect duplicate proof are kept.", "Financial records: wallet balances, transactions, deposits, withdrawals, and the bank details you add for payouts.", "Messages you send to support, and your notification history.", "Referral details, such as who invited you."]] },
  { id: "use", title: "How we use it", body: [["To create and run your account and keep it secure.", "To review tasks and campaigns, and to pay rewards and process withdrawals.", "To detect and prevent fraud, duplicate proof and misuse.", "To send you notices about your account, transactions and security.", "To answer your questions and improve Boostora."]] },
  { id: "share", title: "Who we share it with", body: ["We do not sell your personal information. We may share it with service providers that help us run Boostora, such as hosting, email, payment and payout providers, only as far as they need to do their work. We may also share it when the law requires, or to protect users from fraud or harm.", "Proof you upload is private and is seen by you and by our reviewers. Other users do not see your email, bank details or proof."] },
  { id: "bank", title: "Bank details", body: ["Bank account numbers are encrypted when stored, and shown in masked form. We use them only to pay out your withdrawals."] },
  { id: "keep", title: "How long we keep it", body: ["We keep information for as long as your account is open and as long as we need it to meet legal, accounting and fraud-prevention duties. Financial records are kept longer than other data."] },
  { id: "rights", title: "Your choices", body: ["You can ask to see, correct or delete personal information we hold about you, and to close your account, by contacting us. Some records, such as financial transactions, may have to be kept. You may also have rights under the law where you live, including the Nigeria Data Protection Act."] },
  { id: "security", title: "Security", body: ["We use technical and organisational measures to protect your information. No system is completely secure, so please also protect your password. See our Security page for more."] },
  { id: "cookies", title: "Cookies and similar tools", body: ["See our Cookie Policy for what we store in your browser and why."] },
  { id: "children", title: "Children", body: ["Boostora is not for people under 18, and we do not knowingly collect their information."] },
  { id: "changes", title: "Changes and contact", body: ["We may update this policy and will tell you about important changes. Privacy questions and requests can be sent through the Contact page."] },
];

export default function PrivacyPage() {
  return <LegalPage title="Privacy policy" intro="Your information matters. This page explains what we collect, why, and the choices you have." sections={SECTIONS} />;
}
