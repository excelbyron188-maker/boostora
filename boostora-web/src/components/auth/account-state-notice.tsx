import { Alert } from "@/components/ui/alert";
import { EMAIL_DELIVERY_ON } from "@/lib/auth";

export type BlockedState = "ACCOUNT_PENDING_ACTIVATION" | "ACCOUNT_PENDING_VERIFICATION" | "ACCOUNT_SUSPENDED" | "ACCOUNT_BANNED" | "ACCOUNT_DEACTIVATED";
export const BLOCKED_CODES: BlockedState[] = ["ACCOUNT_PENDING_ACTIVATION", "ACCOUNT_PENDING_VERIFICATION", "ACCOUNT_SUSPENDED", "ACCOUNT_BANNED", "ACCOUNT_DEACTIVATED"];

/** The sign-in screen's explanation when the password was right but the account cannot be used. */
export function AccountStateNotice({ state }: { state: BlockedState }) {
  switch (state) {
    case "ACCOUNT_PENDING_ACTIVATION":
      return <Alert tone="warning" title="Your account is awaiting activation">Your email is verified. The Boostora team still needs to activate your account before you can sign in.</Alert>;
    case "ACCOUNT_PENDING_VERIFICATION":
      return <Alert tone="warning" title="Verify your email first">{EMAIL_DELIVERY_ON ? "Open the link we emailed you, or ask for a new one below." : "Email delivery is not switched on yet, so the Boostora team activates new accounts by hand. Please check back soon."}</Alert>;
    case "ACCOUNT_SUSPENDED":
      return <Alert tone="error" title="Your account is suspended">You cannot sign in right now. Please contact Boostora support if you think this is a mistake.</Alert>;
    case "ACCOUNT_DEACTIVATED":
      return <Alert tone="error" title="Your account is deactivated">Please contact Boostora support to ask about reactivating it.</Alert>;
    default:
      return <Alert tone="error" title="Your account has been closed">This account was closed for breaking the platform rules.</Alert>;
  }
}
