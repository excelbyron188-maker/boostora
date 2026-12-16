import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap [&_svg]:shrink-0 rounded-xl text-[14px] font-semibold transition-all active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-foreground shadow-lime hover:brightness-95",
        dark: "bg-brand-deep text-white hover:bg-brand-forest",
        outline: "border border-border bg-card text-foreground hover:bg-subtle",
        soft: "bg-brand-pale text-brand-ink hover:bg-brand-lime-soft",
        ghost: "text-foreground hover:bg-subtle",
        danger: "bg-error text-white hover:brightness-95",
        link: "h-auto p-0 text-brand-link underline-offset-4 hover:underline",
      },
      size: { sm: "h-9 px-3.5 text-[13px]", md: "h-11 px-5", lg: "h-12 px-6 text-[15px]", icon: "h-10 w-10 rounded-full" },
      block: { true: "w-full", false: "" },
    },
    compoundVariants: [{ variant: "link", class: "h-auto px-0" }],
    defaultVariants: { variant: "primary", size: "md", block: false },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, block, asChild, loading, children, disabled, ...props }, ref) => {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp ref={ref} className={cn(buttonVariants({ variant, size, block }), className)} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
      {asChild ? children : (<>{loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{children}</>)}
    </Comp>
  );
});
Button.displayName = "Button";
export { buttonVariants };
