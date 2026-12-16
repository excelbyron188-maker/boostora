import * as React from "react";
import { cn } from "@/lib/utils";

const field = "w-full rounded-xl border border-border bg-card px-3.5 text-[14px] text-foreground placeholder:text-muted-foreground transition-colors focus-visible:border-brand-green disabled:cursor-not-allowed disabled:bg-subtle disabled:text-muted-foreground disabled:opacity-70 aria-[invalid=true]:border-error aria-[invalid=true]:focus-visible:ring-error";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, type = "text", ...p }, ref) => (
  <input ref={ref} type={type} className={cn(field, "h-11", className)} {...p} />
));
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => (
  <textarea ref={ref} className={cn(field, "min-h-[96px] py-2.5", className)} {...p} />
));
Textarea.displayName = "Textarea";

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, children, ...p }, ref) => (
  <select ref={ref} className={cn(field, "h-11 appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2214%22 height=%2214%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%23737B75%22 stroke-width=%222.5%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[length:14px] bg-[right_14px_center] bg-no-repeat pr-9", className)} {...p}>{children}</select>
));
Select.displayName = "Select";

export const Label = ({ className, ...p }: React.LabelHTMLAttributes<HTMLLabelElement>) => <label className={cn("mb-1.5 block text-small font-medium text-foreground", className)} {...p} />;

/** Label + control + hint/error, wired for screen readers. Pass the control as children and give it the same id. */
export function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      {React.isValidElement<React.HTMLAttributes<HTMLElement>>(children) && (error || hint)
        ? React.cloneElement(children, {
            "aria-describedby": children.props["aria-describedby"] ?? (error ? `${id}-error` : `${id}-hint`),
            ...(error && children.props["aria-invalid"] === undefined ? { "aria-invalid": true } : {}),
          })
        : children}
      {error ? <p id={`${id}-error`} role="alert" className="mt-1 text-meta text-error">{error}</p> : hint ? <p id={`${id}-hint`} className="mt-1 text-meta text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
