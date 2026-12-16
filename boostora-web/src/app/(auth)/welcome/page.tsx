import Link from "next/link";
import { Coins, Megaphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/brand/logo";

export const metadata = { title: "Welcome" };

const JOURNEYS = [
  { icon: Coins, title: "Earn", text: "Complete available tasks and earn rewards." },
  { icon: Megaphone, title: "Advertise", text: "Create campaigns and reach people through task-based engagement." },
] as const;

export default function WelcomePage() {
  return (
    <main className="flex min-h-dvh flex-col bg-brand-deep px-5 pb-8 pt-safe text-white">
      <div className="mx-auto flex w-full max-w-[430px] flex-1 flex-col">
        <div className="py-6"><Logo tone="light" /></div>
        <div className="flex flex-1 flex-col justify-center animate-in fade-in-0 slide-in-from-bottom-2 duration-500">
          <h1 className="text-[34px] font-extrabold leading-[1.1] tracking-tight">Earn from social tasks. Grow with real engagement.</h1>
          <p className="mt-3 text-[15px] text-white/75">One platform, two ways to use it. Pick the one that fits you when you sign up.</p>
          <ul className="mt-7 space-y-3">
            {JOURNEYS.map(j => (
              <li key={j.title} className="flex items-center gap-3.5 rounded-card border border-white/10 bg-white/5 p-4">
                <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-lime text-brand-forest"><j.icon className="h-6 w-6" /></span>
                <span className="min-w-0"><span className="block text-title font-semibold">{j.title}</span><span className="block text-small text-white/70">{j.text}</span></span>
              </li>
            ))}
          </ul>
        </div>
        <div className="space-y-3 pt-8">
          <Button asChild size="lg" block><Link href="/register">Create an account</Link></Button>
          <Button asChild size="lg" block variant="soft"><Link href="/login">Sign in</Link></Button>
        </div>
      </div>
    </main>
  );
}
