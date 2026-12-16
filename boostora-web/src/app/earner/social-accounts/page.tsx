"use client";
import * as React from "react";
import { BadgeCheck, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { StatusBadge } from "@/components/app/status-badge";
import { ListSkeleton, Loadable } from "@/components/earner/loadable";
import { ScreenHeader } from "@/components/earner/screen-header";
import { PlatformChip } from "@/components/earner/task-card";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog, Dialog, DialogContent } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/states";
import { Field, Input, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { addSocialAccount, editSocialAccount, getSocialAccounts, getSocialEligibility, MAX_SOCIAL_SUBMISSIONS, removeSocialAccount, resubmitSocialAccount, type SocialAccount } from "@/lib/earner-api";
import { checkSocialForm, normalizeUsername, type SocialFormErrors } from "@/lib/earner-rules";
import { PLATFORM_KEYS, formatDate, platformLabel } from "@/lib/format";
import { ApiError } from "@/lib/api";
import { errorMessage, useApi } from "@/lib/use-api";

export default function SocialAccountsPage() {
  const { toast } = useToast();
  const accounts = useApi(s => getSocialAccounts(s), []);
  const eligibility = useApi(s => getSocialEligibility(s), []);
  const [editing, setEditing] = React.useState<SocialAccount | "new" | null>(null);
  const [platform, setPlatform] = React.useState("INSTAGRAM");
  const [username, setUsername] = React.useState("");
  const [profileUrl, setProfileUrl] = React.useState("");
  const [errors, setErrors] = React.useState<SocialFormErrors>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [removing, setRemoving] = React.useState<SocialAccount | null>(null);
  const [removeBusy, setRemoveBusy] = React.useState(false);

  function openForm(target: SocialAccount | "new") {
    setErrors({}); setFormError(null); setEditing(target);
    if (target === "new") { setPlatform("INSTAGRAM"); setUsername(""); setProfileUrl(""); }
    else { setPlatform(target.platform); setUsername(target.username); setProfileUrl(target.profileUrl ?? ""); }
  }
  const reloadAll = () => { accounts.reload(); eligibility.reload(); };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const errs = checkSocialForm({ username, profileUrl }); setErrors(errs); setFormError(null);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const body = { username: normalizeUsername(username), ...(profileUrl.trim() ? { profileUrl: profileUrl.trim() } : {}) };
      if (editing === "new") await addSocialAccount({ platform, ...body }); else if (editing) await editSocialAccount(editing.id, body);
      toast({ kind: "success", title: editing === "new" ? "Account submitted" : "Account updated", message: "It is waiting for review." });
      setEditing(null); reloadAll();
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) setErrors({ username: err.fieldError("username"), profileUrl: err.fieldError("profileUrl") });
      setFormError(errorMessage(err));
    } finally { setBusy(false); }
  }
  async function resubmit(a: SocialAccount) {
    try { await resubmitSocialAccount(a.id); toast({ kind: "success", title: "Sent for review again" }); reloadAll(); }
    catch (e) { toast({ kind: "error", title: "Could not resubmit", message: errorMessage(e) }); reloadAll(); }
  }
  async function doRemove() {
    if (!removing) return;
    setRemoveBusy(true);
    try { await removeSocialAccount(removing.id); toast({ kind: "success", title: "Account removed" }); setRemoving(null); reloadAll(); }
    catch (e) { toast({ kind: "error", title: "Could not remove", message: errorMessage(e) }); setRemoving(null); }
    finally { setRemoveBusy(false); }
  }

  return (
    <div className="space-y-4">
      <ScreenHeader title="Social accounts" backHref="/earner/profile" action={<Button size="sm" onClick={() => openForm("new")}><Plus className="h-4 w-4" aria-hidden />Add</Button>} />
      <Alert tone="info" title="How verification works">
        A Boostora reviewer checks each account by hand for fake or inactive profiles. Boostora does not connect to Instagram, TikTok or other platforms, so no platform confirms your account.
        {eligibility.data?.verifiedAccountRequiredForTasks && " You need a verified account for a platform before you can submit its tasks."}
      </Alert>

      <Loadable state={accounts} skeleton={<ListSkeleton rows={3} />}>
        {d => d.items.length === 0 ? (
          <EmptyState icon={BadgeCheck} title="No accounts yet" message="Add the accounts you use for tasks so they can be reviewed." action={<Button size="sm" onClick={() => openForm("new")}>Add an account</Button>} />
        ) : (
          <ul className="space-y-2.5">
            {d.items.map(a => {
              const canResubmit = a.status === "REJECTED" && a.submissionCount < MAX_SOCIAL_SUBMISSIONS;
              return (
                <li key={a.id}>
                  <Card className="space-y-3 p-4">
                    <div className="flex items-start gap-3">
                      <PlatformChip platform={a.platform} />
                      <div className="min-w-0 flex-1"><p className="truncate text-title font-semibold">@{a.username}</p><p className="text-small text-muted-foreground">{platformLabel(a.platform)} · added {formatDate(a.createdAt)}</p></div>
                      <StatusBadge status={a.status} />
                    </div>
                    {a.status === "REJECTED" && <Alert tone="error" title="Rejected">{a.rejectionReason ?? "No reason was given."}{!canResubmit && " This account has reached the resubmission limit."}</Alert>}
                    {a.status === "PENDING" && <p className="text-small text-muted-foreground">Waiting for review.</p>}
                    <div className="flex flex-wrap gap-2">
                      {a.status !== "VERIFIED" && (a.status !== "REJECTED" || canResubmit) && <Button variant="soft" size="sm" onClick={() => openForm(a)}><Pencil className="h-4 w-4" aria-hidden />Edit</Button>}
                      {canResubmit && <Button variant="soft" size="sm" onClick={() => resubmit(a)}><RotateCcw className="h-4 w-4" aria-hidden />Resubmit</Button>}
                      <Button variant="outline" size="sm" onClick={() => setRemoving(a)}><Trash2 className="h-4 w-4" aria-hidden />Remove</Button>
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </Loadable>

      <Dialog open={editing !== null} onOpenChange={o => !o && setEditing(null)}>
        <DialogContent variant="sheet" title={editing === "new" ? "Add social account" : "Edit account"} description={editing === "new" ? undefined : "Saving sends it for review again."}>
          <form onSubmit={save} noValidate className="space-y-4">
            <Field id="sa-platform" label="Platform"><Select id="sa-platform" value={platform} onChange={e => setPlatform(e.target.value)} disabled={editing !== "new"}>{PLATFORM_KEYS.map(k => <option key={k} value={k}>{platformLabel(k)}</option>)}</Select></Field>
            <Field id="sa-username" label="Username" hint="Without the @" error={errors.username}><Input id="sa-username" value={username} onChange={e => setUsername(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-invalid={!!errors.username} /></Field>
            <Field id="sa-url" label="Profile link (optional)" hint="Helps the reviewer find your profile. Must start with https://" error={errors.profileUrl}><Input id="sa-url" type="url" inputMode="url" value={profileUrl} onChange={e => setProfileUrl(e.target.value)} placeholder="https://" aria-invalid={!!errors.profileUrl} /></Field>
            {formError && <Alert tone="error">{formError}</Alert>}
            <Button type="submit" block size="lg" loading={busy}>{editing === "new" ? "Submit for review" : "Save and resubmit"}</Button>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog open={!!removing} onOpenChange={o => !o && setRemoving(null)} title="Remove this account?" description={removing ? `@${removing.username} on ${platformLabel(removing.platform)} will be removed. If it was verified you will need to add and verify it again.` : undefined} confirmLabel="Remove" danger loading={removeBusy} onConfirm={doRemove} />
    </div>
  );
}
