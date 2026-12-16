import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-meta font-semibold", {
  variants: {
    tone: {
      success: "bg-success/10 text-success", warning: "bg-warning/15 text-warning-foreground", error: "bg-error/10 text-error",
      info: "bg-info/10 text-info", neutral: "bg-subtle text-muted-foreground ring-1 ring-inset ring-border", lime: "bg-brand-lime text-brand-forest",
    },
  },
  defaultVariants: { tone: "neutral" },
});
export function Badge({ className, tone, ...p }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...p} />;
}
