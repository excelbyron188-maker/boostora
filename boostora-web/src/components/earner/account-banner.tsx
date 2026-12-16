"use client";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { useSession } from "@/components/auth/session-provider";

/** Shown at the top of every Earner screen when the account is restricted (can look, cannot start tasks or withdraw). */
export function AccountBanner() {
  const { user } = useSession();
  if (user?.status !== "RESTRICTED") return null;
  return (
    <Alert tone="warning" title="Your account is under review" className="mb-4">
      You can see your wallet and history, but you cannot start tasks, upload proof, save bank accounts or withdraw until the review ends.{" "}
      <Link href="/earner/support" className="font-semibold underline">Contact support</Link>
    </Alert>
  );
}
