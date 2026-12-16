import Link from "next/link";
import { cn } from "@/lib/utils";

/** Placeholder wordmark until the final logo is supplied: a lime tile with a "B" and the name. */
export function Logo({ href = "/", tone = "dark", className, compact }: { href?: string; tone?: "dark" | "light"; className?: string; /** Hides the name on very narrow screens (under 400px), keeping the tile. */ compact?: boolean }) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2 font-bold tracking-tight", tone === "dark" ? "text-brand-ink" : "text-white", className)} aria-label="Boostora home">
      <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-brand-lime text-[17px] font-extrabold text-brand-forest">B</span>
      <span className={cn("text-[19px]", compact && "hidden min-[400px]:inline")}>Boostora</span>
    </Link>
  );
}
