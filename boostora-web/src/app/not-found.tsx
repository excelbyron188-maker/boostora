import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/brand/logo";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center bg-brand-pale px-4 text-center">
      <div>
        <Logo className="mb-6" />
        <p className="text-amount text-[56px] font-extrabold leading-none text-brand-ink">404</p>
        <h1 className="mt-2 text-section font-bold">Page not found</h1>
        <p className="mt-1 text-body text-muted-foreground">The page you are looking for does not exist or has moved.</p>
        <Button asChild className="mt-5"><Link href="/">Back to Boostora</Link></Button>
      </div>
    </main>
  );
}
