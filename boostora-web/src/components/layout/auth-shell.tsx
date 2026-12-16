import { ThemeSwitch } from "@/components/theme-provider";
import { Logo } from "@/components/brand/logo";

/** Frame for sign-in, registration and password screens: logo on top, one centred card. */
export function AuthShell({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-brand-pale px-4 pb-10 pt-safe">
      <div className="mx-auto flex w-full max-w-[430px] items-center justify-between py-6"><Logo /><ThemeSwitch /></div>
      <main className="mx-auto w-full max-w-[430px] flex-1">
        <div className="rounded-[24px] border border-border bg-card p-6 shadow-card">
          <h1 className="text-page font-bold">{title}</h1>
          {description && <p className="mt-1 text-body text-muted-foreground">{description}</p>}
          <div className="mt-5">{children}</div>
        </div>
      </main>
    </div>
  );
}
