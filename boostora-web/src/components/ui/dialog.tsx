"use client";
import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

/**
 * `variant="modal"`  centred box (confirmations, short forms).
 * `variant="sheet"`  slides up from the bottom on phones.
 * `variant="drawer"` slides in from the right (admin detail panels); `drawer-left` from the left (menus).
 */
export const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & { variant?: "modal" | "sheet" | "drawer" | "drawer-left"; title: string; description?: string }
>(({ className, children, variant = "modal", title, description, ...props }, ref) => (
  <DialogPrimitive.Portal>
    <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-brand-forest/40 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
    <DialogPrimitive.Content
      ref={ref}
      className={cn(
        "fixed z-50 bg-card shadow-frame focus-visible:outline-none data-[state=open]:animate-in data-[state=closed]:animate-out",
        variant === "modal" && "left-1/2 top-1/2 w-[calc(100%-2rem)] max-h-[calc(100dvh-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-card p-5 data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95",
        variant === "sheet" && "inset-x-0 bottom-0 mx-auto max-h-[88dvh] w-full max-w-[430px] overflow-y-auto rounded-t-[24px] p-5 pb-safe data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom",
        variant === "drawer" && "inset-y-0 right-0 w-full max-w-lg overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right",
        variant === "drawer-left" && "inset-y-0 left-0 flex h-dvh w-full max-w-[300px] flex-col overflow-hidden p-4 pb-safe data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left",
        className,
      )}
      {...props}
    >
      <div className="mb-4 flex shrink-0 items-start justify-between gap-3">
        <div>
          <DialogPrimitive.Title className="text-section font-semibold">{title}</DialogPrimitive.Title>
          {description ? <DialogPrimitive.Description className="mt-1 text-small text-muted-foreground">{description}</DialogPrimitive.Description> : <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>}
        </div>
        <DialogPrimitive.Close asChild><Button variant="ghost" size="icon" aria-label="Close"><X className="h-5 w-5" /></Button></DialogPrimitive.Close>
      </div>
      {children}
    </DialogPrimitive.Content>
  </DialogPrimitive.Portal>
));
DialogContent.displayName = "DialogContent";

/** Confirmation dialog for risky actions (suspend, reject, cancel). */
export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel = "Confirm", danger, loading, confirmDisabled, onConfirm, children }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; confirmLabel?: string; danger?: boolean; loading?: boolean; confirmDisabled?: boolean; onConfirm: () => void;
  /** Optional details shown above the buttons (for example the amount and destination of a payment request). */
  children?: React.ReactNode;
}) {
  // While the request is running the dialog cannot be dismissed by Esc, the backdrop or the X, so a second attempt cannot start by accident.
  return (
    <Dialog open={open} onOpenChange={o => { if (!o && loading) return; onOpenChange(o); }}>
      <DialogContent title={title} description={description}>
        {children && <div className="mb-4">{children}</div>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>Cancel</Button>
          <Button variant={danger ? "danger" : "primary"} onClick={onConfirm} loading={loading} disabled={loading || confirmDisabled}>{confirmLabel}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
