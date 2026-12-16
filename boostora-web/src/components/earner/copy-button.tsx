"use client";
import * as React from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through to the older method */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand("copy"); document.body.removeChild(ta); return ok;
  } catch { return false; }
}

export function CopyButton({ text, label = "Copy", onResult }: { text: string; label?: string; onResult?: (ok: boolean) => void }) {
  const [done, setDone] = React.useState(false);
  return (
    <Button type="button" variant="soft" size="sm" onClick={async () => { const ok = await copyText(text); onResult?.(ok); if (ok) { setDone(true); window.setTimeout(() => setDone(false), 1800); } }}>
      {done ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}{done ? "Copied" : label}
    </Button>
  );
}
