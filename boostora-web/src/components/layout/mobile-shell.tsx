import { BottomNav } from "./bottom-nav";
import { UnreadProvider } from "./unread-provider";

/**
 * Earner and Advertiser frame: a phone-width column (max 430px) with the bottom navigation.
 * On a desktop browser the column is centred on a soft background, matching the mobile-first design.
 * Access is guarded by <RequireRole> in each area's layout. The unread-notification count is fetched once here and shared by the bell and the bottom navigation.
 */
export function MobileShell({ variant, children }: { variant: "earner" | "advertiser"; children: React.ReactNode }) {
  return (
    <UnreadProvider>
      <div className="min-h-dvh bg-subtle">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-card focus:px-3 focus:py-2 focus:text-body focus:font-semibold focus:shadow-lg">Skip to content</a>
        <div className="relative mx-auto min-h-dvh w-full max-w-[430px] bg-card pb-28 pt-safe sm:shadow-frame">
          <main id="main" tabIndex={-1} className="px-4 pt-4 focus:outline-none">{children}</main>
          <BottomNav variant={variant} />
        </div>
      </div>
    </UnreadProvider>
  );
}
