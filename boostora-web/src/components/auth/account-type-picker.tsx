"use client";
import * as React from "react";
import { Check, Coins, Megaphone } from "lucide-react";
import { cn } from "@/lib/utils";

export type AccountChoice = "EARNER" | "ADVERTISER";
const OPTIONS = [
  { value: "EARNER" as const, icon: Coins, title: "Earn with Boostora", text: "Complete simple social tasks and withdraw your rewards." },
  { value: "ADVERTISER" as const, icon: Megaphone, title: "Advertise with Boostora", text: "Fund a wallet and buy real engagement for your pages and posts." },
];

export function AccountTypePicker({ value, onChange }: { value: AccountChoice | null; onChange: (v: AccountChoice) => void }) {
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
  // Radio-group keyboard behaviour: arrows move and select; only one option is in the tab order.
  function onKeyDown(e: React.KeyboardEvent, i: number) {
    const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const n = (i + step + OPTIONS.length) % OPTIONS.length;
    onChange(OPTIONS[n].value);
    refs.current[n]?.focus();
  }
  return (
    <div role="radiogroup" aria-label="Account type" className="space-y-3">
      {OPTIONS.map((o, i) => {
        const selected = value === o.value;
        const tabbable = selected || (value === null && i === 0);
        return (
          <button key={o.value} ref={el => { refs.current[i] = el; }} type="button" role="radio" aria-checked={selected} tabIndex={tabbable ? 0 : -1}
            onClick={() => onChange(o.value)} onKeyDown={e => onKeyDown(e, i)}
            className={cn("flex w-full items-center gap-3 rounded-card border p-4 text-left transition-colors", selected ? "border-brand-green bg-brand-pale ring-1 ring-brand-link" : "border-border bg-card hover:bg-subtle")}>
            <span className={cn("grid h-12 w-12 shrink-0 place-items-center rounded-2xl", selected ? "bg-brand-deep text-brand-lime" : "bg-brand-pale text-brand-link")}><o.icon className="h-6 w-6" aria-hidden /></span>
            <span className="min-w-0 flex-1"><span className="block text-title font-semibold">{o.title}</span><span className="block text-small text-muted-foreground">{o.text}</span></span>
            <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full border", selected ? "border-brand-green bg-brand-green text-white" : "border-border")}>{selected && <Check className="h-4 w-4" aria-hidden />}</span>
          </button>
        );
      })}
    </div>
  );
}
