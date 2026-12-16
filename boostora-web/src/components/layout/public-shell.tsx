"use client";
import { ThemeSwitch } from "@/components/theme-provider";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { FOOTER_GROUPS, NAV_LINKS, SITE_NAME } from "@/lib/site";
import { cn } from "@/lib/utils";

/** Public website frame: sticky header with a mobile menu, and a footer with every public page. */
export function PublicShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => { setOpen(false); }, [pathname]);
  const active = (href: string) => pathname === href;

  return (
    <div className="flex min-h-dvh flex-col bg-card">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-brand-deep focus:px-3 focus:py-2 focus:text-white">Skip to content</a>
      <header className="sticky top-0 z-30 border-b border-border bg-card/90 pt-safe backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
          <Logo />
          <nav aria-label="Main" className="hidden items-center gap-6 lg:flex">
            {NAV_LINKS.map(l => (
              <Link key={l.href} href={l.href} aria-current={active(l.href) ? "page" : undefined} className={cn("text-body font-medium hover:text-brand-ink", active(l.href) ? "text-brand-ink" : "text-foreground/75")}>{l.label}</Link>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <ThemeSwitch />
            <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex"><Link href="/login">Sign in</Link></Button>
            <Button asChild size="sm"><Link href="/register">Get started</Link></Button>
            <Button variant="ghost" size="icon" className="lg:hidden" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} aria-controls="mobile-menu" onClick={() => setOpen(o => !o)}>
              {open ? <X className="h-5 w-5" aria-hidden /> : <Menu className="h-5 w-5" aria-hidden />}
            </Button>
          </div>
        </div>
        {open && (
          <nav id="mobile-menu" aria-label="Mobile" className="border-t border-border bg-card px-4 pb-4 pt-2 lg:hidden">
            <ul className="flex flex-col">
              {NAV_LINKS.map(l => (
                <li key={l.href}><Link href={l.href} aria-current={active(l.href) ? "page" : undefined} className={cn("block rounded-lg px-2 py-3 text-[15px] font-medium", active(l.href) ? "bg-brand-pale text-brand-ink" : "text-foreground/80")}>{l.label}</Link></li>
              ))}
              <li className="mt-2 sm:hidden"><Button asChild variant="outline" block><Link href="/login">Sign in</Link></Button></li>
            </ul>
          </nav>
        )}
      </header>

      <main id="main" className="flex-1">{children}</main>

      <footer className="bg-brand-forest text-white">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 md:grid-cols-[1.4fr_repeat(3,1fr)]">
          <div>
            <Logo tone="light" />
            <p className="mt-3 max-w-xs text-small text-white/70">Earn from simple social tasks, or grow your reach with real engagement.</p>
          </div>
          {FOOTER_GROUPS.map(g => (
            <nav key={g.title} aria-label={g.title}>
              <p className="text-small font-semibold text-brand-lime">{g.title}</p>
              <ul className="mt-3 space-y-2 text-small text-white/80">
                {g.links.map(l => <li key={l.href}><Link href={l.href} className="hover:text-white">{l.label}</Link></li>)}
              </ul>
            </nav>
          ))}
        </div>
        <p className="border-t border-white/10 px-4 py-4 text-center text-meta text-white/60">© {new Date().getFullYear()} {SITE_NAME}. All rights reserved.</p>
      </footer>
    </div>
  );
}
