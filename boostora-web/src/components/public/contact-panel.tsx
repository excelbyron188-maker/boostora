"use client";
import * as React from "react";
import { CheckCircle2, Clock, Mail, MessageCircle, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Field, Input, Textarea } from "@/components/ui/input";
import { ApiError } from "@/lib/api";
import { useApi, errorMessage } from "@/lib/use-api";
import { publicApi, validateContact } from "@/lib/public-api";
import { contactHref } from "@/lib/site";
import { Turnstile, TURNSTILE_ENABLED } from "@/components/security/turnstile";

export function ContactInfo() {
  const { data, loading } = useApi(s => publicApi.contact(s), []);
  if (loading) return <Card className="p-5"><div className="h-24 animate-pulse rounded-xl bg-subtle" aria-hidden /></Card>;
  const rows = [
    { key: "email" as const, label: "Email", icon: Mail, value: data?.email },
    { key: "whatsapp" as const, label: "WhatsApp", icon: MessageCircle, value: data?.whatsapp },
    { key: "telegram" as const, label: "Telegram", icon: Send, value: data?.telegram },
  ].filter(r => r.value);
  return (
    <Card className="p-5">
      <h2 className="text-title font-semibold">Other ways to reach us</h2>
      {rows.length === 0 ? <p className="mt-2 text-body text-muted-foreground">Use the form and we will reply by email.</p> : (
        <ul className="mt-3 space-y-3">
          {rows.map(r => { const href = contactHref(r.key, r.value!); return (
            <li key={r.key} className="flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-pale text-brand-link"><r.icon className="h-4 w-4" aria-hidden /></span>
              <div className="min-w-0"><p className="text-meta text-muted-foreground">{r.label}</p>
                {href ? <a href={href} target={r.key === "email" ? undefined : "_blank"} rel="noopener noreferrer" className="block truncate text-body font-semibold text-brand-link hover:underline">{r.value}</a> : <p className="truncate text-body font-semibold">{r.value}</p>}</div>
            </li>); })}
        </ul>
      )}
      {data?.hours && <p className="mt-4 flex items-center gap-2 text-small text-muted-foreground"><Clock className="h-4 w-4" aria-hidden />{data.hours}</p>}
    </Card>
  );
}

export function ContactForm() {
  const [f, setF] = React.useState({ name: "", email: "", message: "" });
  const [errors, setErrors] = React.useState<ReturnType<typeof validateContact>>({});
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState(false);
  const [fail, setFail] = React.useState<string | null>(null);
  const [captchaToken, setCaptchaToken] = React.useState("");
  const setCaptcha = React.useCallback((token: string) => setCaptchaToken(token), []);
  const set = (k: keyof typeof f, v: string) => { setF(s => ({ ...s, [k]: v })); setErrors(s => ({ ...s, [k]: undefined })); };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const errs = validateContact(f);
    setErrors(errs); setFail(null);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try { await publicApi.sendContact({ name: f.name.trim(), email: f.email.trim(), message: f.message.trim(), captchaToken }); setDone(true); }
    catch (err) {
      if (err instanceof ApiError && err.code === "RATE_LIMITED") setFail("You have sent several messages recently. Please try again later.");
      else if (err instanceof ApiError && err.fieldErrors) setErrors({ name: err.fieldError("name"), email: err.fieldError("email"), message: err.fieldError("message") });
      else setFail(errorMessage(err));
    } finally { setBusy(false); }
  }

  if (done) return (
    <Card className="flex flex-col items-center p-8 text-center">
      <CheckCircle2 className="h-12 w-12 text-success" aria-hidden />
      <h2 className="mt-3 text-section font-bold">Message received</h2>
      <p className="mt-1 max-w-sm text-body text-muted-foreground">Thanks. Our team will read it and reply to {f.email.trim()}.</p>
      <Button variant="outline" className="mt-5" onClick={() => { setF({ name: "", email: "", message: "" }); setDone(false); }}>Send another message</Button>
    </Card>
  );
  return (
    <Card className="p-5 md:p-6">
      <h2 className="text-section font-bold">Send us a message</h2>
      <form onSubmit={submit} noValidate className="mt-4 space-y-4">
        {fail && <Alert tone="error">{fail}</Alert>}
        <Field id="c-name" label="Your name" error={errors.name}><Input id="c-name" autoComplete="name" value={f.name} onChange={e => set("name", e.target.value)} aria-invalid={!!errors.name} aria-describedby={errors.name ? "c-name-error" : undefined} /></Field>
        <Field id="c-email" label="Email" error={errors.email}><Input id="c-email" type="email" autoComplete="email" value={f.email} onChange={e => set("email", e.target.value)} aria-invalid={!!errors.email} aria-describedby={errors.email ? "c-email-error" : undefined} /></Field>
        <Field id="c-message" label="Message" hint="Never include your password or bank details." error={errors.message}><Textarea id="c-message" rows={6} value={f.message} onChange={e => set("message", e.target.value)} aria-invalid={!!errors.message} aria-describedby={errors.message ? "c-message-error" : undefined} /></Field>
        <Turnstile onToken={setCaptcha} />
        <Button type="submit" size="lg" block loading={busy} disabled={TURNSTILE_ENABLED && !captchaToken}>Send message</Button>
      </form>
    </Card>
  );
}
