import { cn } from "@/lib/utils";
export const Skeleton = ({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) => <div aria-hidden className={cn("animate-pulse rounded-lg bg-brand-pale", className)} {...p} />;
