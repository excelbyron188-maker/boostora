"use client";
import * as React from "react";
import { useBase } from "@/lib/area";
import { useRouter } from "next/navigation";
import { ScreenHeader } from "@/components/earner/screen-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { createTicket, type TicketCategory } from "@/lib/earner-api";
import { humanize } from "@/lib/format";
import { ApiError, apiUpload } from "@/lib/api";
import { errorMessage } from "@/lib/use-api";

const EARNER_CATEGORIES: TicketCategory[] = ["ACCOUNT", "TASKS", "PAYMENTS", "WITHDRAWALS", "TECHNICAL", "OTHER"];
const ADVERTISER_CATEGORIES: TicketCategory[] = ["ACCOUNT", "CAMPAIGNS", "PAYMENTS", "TECHNICAL", "OTHER"];

export default function NewTicketPage() {
  const base = useBase();
  const router = useRouter();
  const { toast } = useToast();
  const [subject, setSubject] = React.useState("");
  const [category, setCategory] = React.useState<TicketCategory>("OTHER");
  const [message, setMessage] = React.useState("");
  const [files, setFiles] = React.useState<File[]>([]);
  const [errors, setErrors] = React.useState<{ subject?: string; message?: string }>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: typeof errors = {};
    if (subject.trim().length < 4) errs.subject = "Give your ticket a short title (at least 4 characters).";
    if (message.trim().length < 10) errs.message = "Tell us a little more (at least 10 characters).";
    setErrors(errs); setFormError(null);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try { const attachmentKeys: string[] = []; for (const file of files) { const uploaded = await apiUpload<{ key: string }>("/api/support/attachments", file); attachmentKeys.push(uploaded.key); } const t = await createTicket({ subject: subject.trim(), category, message: message.trim(), attachmentKeys }); toast({ kind: "success", title: "Ticket created" }); router.replace(`${base}/support/tickets/${t.id}`); }
    catch (err) { if (err instanceof ApiError && err.fieldErrors) setErrors({ subject: err.fieldError("subject"), message: err.fieldError("message") }); setFormError(errorMessage(err)); setBusy(false); }
  }

  return (
    <div className="space-y-4">
      <ScreenHeader title="New ticket" backHref={`${base}/support`} />
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field id="t-cat" label="Topic"><Select id="t-cat" value={category} onChange={e => setCategory(e.target.value as TicketCategory)}>{(base === "/advertiser" ? ADVERTISER_CATEGORIES : EARNER_CATEGORIES).map(c => <option key={c} value={c}>{humanize(c)}</option>)}</Select></Field>
        <Field id="t-subject" label="Title" error={errors.subject}><Input id="t-subject" value={subject} maxLength={150} onChange={e => setSubject(e.target.value)} aria-invalid={!!errors.subject} /></Field>
        <Field id="t-msg" label="What happened?" hint="Include the task name or withdrawal reference if it helps." error={errors.message}><Textarea id="t-msg" rows={6} maxLength={4000} value={message} onChange={e => setMessage(e.target.value)} aria-invalid={!!errors.message} /></Field>
        <Field id="t-attachments" label="Evidence (optional)" hint="Up to 3 PNG, JPEG or WebP images. Maximum file size follows the platform upload limit.">
          <Input id="t-attachments" type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={e => setFiles(Array.from(e.target.files ?? []).slice(0, 3))} />
          {files.length > 0 && <p className="text-meta text-muted-foreground">{files.map(f => f.name).join(", ")}</p>}
        </Field>
        {formError && <Alert tone="error">{formError}</Alert>}
        <Button type="submit" block size="lg" loading={busy}>Send ticket</Button>
      </form>
    </div>
  );
}
