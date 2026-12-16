"use client";
import * as React from "react";
import { ImagePlus, Send, X } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { submitProof, uploadScreenshot, type TaskDetail } from "@/lib/earner-api";
import { checkImageFile, checkProofInput, normalizeUsername, proofFieldsFor, secondsUntil, formatCountdown } from "@/lib/earner-rules";
import { fitImage } from "@/lib/image";
import { errorMessage } from "@/lib/use-api";
import { useNow } from "@/lib/use-now";

const MAX_BYTES = 2_000_000; // the API's default MAX_UPLOAD_BYTES; larger images are shrunk in the browser first

/** Proof form for a started task. Uploads the screenshot first (if any), then submits; the API re-checks everything. */
export function ProofForm({ task, onSubmitted }: { task: TaskDetail; onSubmitted: () => void }) {
  const { toast } = useToast();
  const fields = proofFieldsFor(task.proofType);
  const [file, setFile] = React.useState<File | null>(null);
  const [preview, setPreview] = React.useState<string | null>(null);
  const [username, setUsername] = React.useState("");
  const [link, setLink] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<"upload" | "submit" | null>(null);
  const now = useNow(1000);
  const waitSeconds = secondsUntil(task.myStart?.earliestSubmitAt, now);
  const expired = task.myStart ? secondsUntil(task.myStart.expiresAt, now) === 0 : false;

  React.useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    const problem = checkImageFile({ type: f.type, size: 1 }, MAX_BYTES); // type check only; oversize images are shrunk below
    if (problem) { setError(problem); return; }
    setError(null); setFile(f); setPreview(URL.createObjectURL(f));
  }
  function clearFile() { setFile(null); setPreview(null); }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const problem = checkProofInput(task.proofType, { username, link, hasFile: !!file });
    if (problem) { setError(problem); return; }
    setError(null);
    try {
      const body: { proofText?: string; proofUrl?: string; proofFileKey?: string } = {};
      if (file && fields.screenshot) {
        setBusy("upload");
        const blob = await fitImage(file, MAX_BYTES);
        const sizeProblem = checkImageFile({ type: blob.type, size: blob.size }, MAX_BYTES);
        if (sizeProblem) throw new Error(sizeProblem);
        body.proofFileKey = (await uploadScreenshot(blob)).key;
      }
      if (username.trim() && fields.username) body.proofText = normalizeUsername(username);
      if (link.trim() && fields.link) body.proofUrl = link.trim();
      setBusy("submit");
      await submitProof(task.id, body);
      toast({ kind: "success", title: "Proof submitted", message: "It is now waiting for review." });
      onSubmitted();
    } catch (err) { setError(err instanceof Error && !("code" in err) ? err.message : errorMessage(err)); setBusy(null); }
  }

  if (expired) return <Alert tone="warning" title="Your start has expired">Start the task again to get a fresh window, then submit your proof.</Alert>;

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div><h3 className="text-title font-semibold">Submit your proof</h3><p className="text-small text-muted-foreground">{task.proofRequirements}</p></div>

      {fields.screenshot && (
        <div>
          <p className="mb-1.5 text-small font-medium">Screenshot</p>
          {preview ? (
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt="Your screenshot" className="max-h-64 w-full rounded-2xl border border-border bg-subtle object-contain" />
              <Button type="button" size="icon" variant="outline" aria-label="Remove screenshot" onClick={clearFile} className="absolute right-2 top-2 h-8 w-8 bg-card"><X className="h-4 w-4" /></Button>
            </div>
          ) : (
            <label className="flex cursor-pointer flex-col items-center gap-1 rounded-2xl border border-dashed border-brand-green/40 bg-brand-pale px-4 py-6 text-center hover:bg-brand-lime-soft/40">
              <ImagePlus className="h-6 w-6 text-brand-link" aria-hidden />
              <span className="text-body font-semibold text-brand-ink">Choose a screenshot</span>
              <span className="text-meta text-muted-foreground">PNG, JPEG or WebP</span>
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={pick} className="sr-only" />
            </label>
          )}
        </div>
      )}
      {fields.username && <Field id="proof-username" label="Username you used" hint="Without the @"><Input id="proof-username" value={username} onChange={e => setUsername(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="your_username" /></Field>}
      {fields.link && <Field id="proof-link" label="Proof link" hint="Must start with https://"><Input id="proof-link" type="url" inputMode="url" value={link} onChange={e => setLink(e.target.value)} placeholder="https://" /></Field>}

      {error && <Alert tone="error">{error}</Alert>}
      {waitSeconds > 0 && <p className="text-center text-small text-muted-foreground" aria-live="polite">Finish the task first. You can submit in {formatCountdown(waitSeconds)}.</p>}
      <Button type="submit" block size="lg" loading={busy !== null} disabled={waitSeconds > 0}>
        <Send className="h-4 w-4" aria-hidden />{busy === "upload" ? "Uploading screenshot…" : busy === "submit" ? "Submitting…" : "Submit for review"}
      </Button>
    </form>
  );
}
