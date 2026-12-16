"use client";
import { ErrorState } from "@/components/ui/states";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-brand-pale px-4">
      <ErrorState title="Something went wrong" message="An unexpected error occurred. Please try again." onRetry={reset} className="w-full max-w-sm bg-card" />
    </main>
  );
}
