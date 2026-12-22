import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * Shared Boostora identity: the emerald growth-mark lives inside the original
 * lime rounded tile, so every header and dashboard uses the same brand asset.
 */
export function Logo({ href = "/", tone = "dark", className, compact }: { href?: string; tone?: "dark" | "light"; className?: string; /** Hides the name on very narrow screens (under 400px), keeping the mark. */ compact?: boolean }) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2 font-bold tracking-tight", tone === "dark" ? "text-brand-ink" : "text-white", className)} aria-label="Boostora home">
      <Image
        src="/icons/boostora-brand.svg"
        alt=""
        width={32}
        height={32}
        priority
        className="h-8 w-8 shrink-0 rounded-[10px] object-contain"
      />
      <span className={cn("text-[19px]", compact && "hidden min-[400px]:inline")}>Boostora</span>
    </Link>
  );
}
