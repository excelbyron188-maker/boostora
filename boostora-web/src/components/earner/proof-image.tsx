"use client";
import * as React from "react";
import { ImageOff } from "lucide-react";
import { ApiError, fetchImageUrl } from "@/lib/api";
import { Skeleton } from "@/components/ui/skeleton";

const note = "flex h-28 items-center justify-center gap-2 rounded-2xl bg-subtle px-4 text-center text-small text-muted-foreground";

/**
 * Shows a screenshot the person uploaded. The file is private, so it is fetched with the sign-in token.
 * Once a task is approved, rejected or cancelled the screenshot is deleted from storage (the API answers 410), and `removed` lets a page
 * that already knows this skip the request.
 */
export function ProofImage({ fileKey, alt = "Uploaded screenshot", removed = false }: { fileKey: string; alt?: string; removed?: boolean }) {
  const [src, setSrc] = React.useState<string | null>(null);
  const [state, setState] = React.useState<"loading" | "failed" | "removed">(removed ? "removed" : "loading");
  React.useEffect(() => {
    if (removed) { setState("removed"); return; }
    const ctrl = new AbortController();
    let url: string | null = null;
    fetchImageUrl(`/api/uploads/${fileKey}`, ctrl.signal)
      .then(u => { url = u; if (ctrl.signal.aborted) URL.revokeObjectURL(u); else { setSrc(u); setState("loading"); } })
      .catch(e => { if ((e as Error).name !== "AbortError") setState(e instanceof ApiError && e.status === 410 ? "removed" : "failed"); });
    return () => { ctrl.abort(); if (url) URL.revokeObjectURL(url); };
  }, [fileKey, removed]);
  if (state === "removed") return <div className={note}><ImageOff className="h-4 w-4 shrink-0" aria-hidden />Screenshot deleted after review</div>;
  if (state === "failed") return <div className={note}><ImageOff className="h-4 w-4 shrink-0" aria-hidden />Screenshot unavailable</div>;
  if (!src) return <Skeleton className="h-40 w-full rounded-2xl" />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} className="max-h-72 w-full rounded-2xl border border-border bg-subtle object-contain" />;
}
