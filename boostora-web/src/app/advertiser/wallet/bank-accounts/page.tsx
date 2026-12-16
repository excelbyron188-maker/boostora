
"use client";
import * as React from "react";
import { Landmark, Plus, Star, Trash2 } from "lucide-react";
import { ScreenHeader } from "@/components/earner/screen-header";
import { ListSkeleton, Loadable } from "@/components/earner/loadable";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog, Dialog, DialogContent } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/states";
import { Field, Input, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/components/auth/session-provider";
import {
  addBankAccount,
  getBankAccounts,
  getBanks,
  resolveBankAccount,
  removeBank,
  setDefaultBank,
  verifySavedBank,
  type BankAccount,
} from "@/lib/earner-api";
import { checkBankForm, mask, type BankFormErrors } from "@/lib/earner-rules";
import { ApiError } from "@/lib/api";
import { errorMessage, useApi } from "@/lib/use-api";

export default function BankAccountsPage() {
  const { toast } = useToast();
  const { user } = useSession();
  const state = useApi(s => getBankAccounts(s), []);
  const directory = useApi(s => getBanks(s), []);
  const [addOpen, setAddOpen] = React.useState(false);
  const [bankCode, setBankCode] = React.useState("");
  const [accountNumber, setAccountNumber] = React.useState("");
  const [accountName, setAccountName] = React.useState("");
  const [verifiedPreview, setVerifiedPreview] = React.useState(false);
  const [verifying, setVerifying] = React.useState(false);
  const [makeDefault, setMakeDefault] = React.useState(false);
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [errors, setErrors] = React.useState<BankFormErrors>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [removing, setRemoving] = React.useState<BankAccount | null>(null);
  const [removeBusy, setRemoveBusy] = React.useState(false);
  const restricted = user?.status === "RESTRICTED";

  function reset() {
    setBankCode("");
    setAccountNumber("");
    setAccountName("");
    setVerifiedPreview(false);
    setMakeDefault(false);
    setCurrentPassword("");
    setErrors({});
    setFormError(null);
  }

  async function verifyAccount() {
    const errs = checkBankForm({ bankCode, accountNumber });
    setErrors(errs);
    setFormError(null);
    if (Object.keys(errs).length) return;

    setVerifying(true);
    try {
      const resolved = await resolveBankAccount({
        bankCode,
        accountNumber: accountNumber.trim(),
      });
      setAccountName(resolved.accountName);
      setVerifiedPreview(true);
    } catch (e) {
      setVerifiedPreview(false);
      setAccountName("");
      setFormError(errorMessage(e));
    } finally {
      setVerifying(false);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const errs = checkBankForm({ bankCode, accountNumber });
    setErrors(errs);
    setFormError(null);

    if (Object.keys(errs).length) return;
    if (!verifiedPreview || !accountName) {
      setFormError("Verify the bank account before saving it.");
      return;
    }

    setBusy(true);
    try {
      await addBankAccount({
        bankCode,
        accountNumber: accountNumber.trim(),
        isDefault: makeDefault,
        currentPassword,
      });
      toast({ kind: "success", title: "Bank account saved" });
      setAddOpen(false);
      reset();
      state.reload();
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) {
        setErrors({ accountNumber: err.fieldError("accountNumber") });
      }
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function verifySaved(a: BankAccount) {
    try {
      await verifySavedBank(a.id);
      toast({ kind: "success", title: "Bank account verified" });
      state.reload();
    } catch (e) {
      toast({
        kind: "error",
        title: "Could not verify account",
        message: errorMessage(e),
      });
    }
  }

  async function makeDefaultFor(a: BankAccount) {
    try {
      await setDefaultBank(a.id);
      toast({ kind: "success", title: "Default account updated" });
      state.reload();
    } catch (e) {
      toast({
        kind: "error",
        title: "Could not update",
        message: errorMessage(e),
      });
    }
  }

  async function doRemove() {
    if (!removing) return;
    setRemoveBusy(true);
    try {
      await removeBank(removing.id);
      toast({ kind: "success", title: "Bank account removed" });
      setRemoving(null);
      state.reload();
    } catch (e) {
      toast({
        kind: "error",
        title: "Could not remove",
        message: errorMessage(e),
      });
      setRemoving(null);
    } finally {
      setRemoveBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <ScreenHeader
        title="Bank accounts"
        backHref="/advertiser/wallet"
        action={
          <Button
            size="sm"
            onClick={() => {
              reset();
              setAddOpen(true);
            }}
            disabled={restricted || !directory.data?.items.length}
          >
            <Plus className="h-4 w-4" aria-hidden />
            Add
          </Button>
        }
      />

      {restricted && (
        <Alert tone="warning">
          You cannot add or change bank accounts while your account is under review.
        </Alert>
      )}

      <Alert tone="info">
        Bank accounts are resolved against Korapay before they can be saved. Only
        the verified account name and last four digits are shown after saving.
        New accounts have a 48-hour cooling-off period.
      </Alert>

      {state.data?.items.some(a => a.nameMatchStatus === "MISMATCH") && (
        <Alert tone="warning">
          The name on this account must match your Boostora name. A mismatched
          account cannot receive withdrawals until an administrator reviews it.
        </Alert>
      )}

      {directory.error && (
        <Alert tone="warning">
          The live bank directory could not be loaded. Check that Korapay payouts
          are configured and try again.
        </Alert>
      )}

      <Loadable state={state} skeleton={<ListSkeleton rows={2} />}>
        {d =>
          d.items.length === 0 ? (
            <EmptyState
              icon={Landmark}
              title="No bank accounts"
              message="Add the account you want withdrawals paid into."
              action={
                <Button
                  size="sm"
                  onClick={() => {
                    reset();
                    setAddOpen(true);
                  }}
                  disabled={restricted || !directory.data?.items.length}
                >
                  Add bank account
                </Button>
              }
            />
          ) : (
            <ul className="space-y-2.5">
              {d.items.map(a => (
                <li key={a.id}>
                  <Card className="space-y-3 p-4">
                    <div className="flex items-start gap-3">
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-pale text-brand-ink">
                        <Landmark className="h-5 w-5" aria-hidden />
                      </span>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-title font-semibold">
                          {a.bankName}
                        </p>
                        <p className="text-small text-muted-foreground tabular-nums">
                          {mask(a.accountNumberLast4)}
                        </p>
                        <p className="truncate text-small">{a.accountName}</p>
                      </div>

                      <div className="flex flex-wrap gap-1">
                        {a.isDefault && (
                          <Badge tone="lime">Default</Badge>
                        )}
                        {!a.verifiedAt && (
                          <Badge tone="warning">Verify before withdrawal</Badge>
                        )}
                        {a.nameMatchStatus === "MISMATCH" && (
                          <Badge tone="error">Name mismatch</Badge>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {!a.verifiedAt && (
                        <Button
                          variant="soft"
                          size="sm"
                          onClick={() => verifySaved(a)}
                        >
                          Verify account
                        </Button>
                      )}

                      {!a.isDefault && (
                        <Button
                          variant="soft"
                          size="sm"
                          onClick={() => makeDefaultFor(a)}
                        >
                          <Star className="h-4 w-4" aria-hidden />
                          Make default
                        </Button>
                      )}

                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setRemoving(a)}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                        Remove
                      </Button>
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          )
        }
      </Loadable>

      <Dialog
        open={addOpen}
        onOpenChange={o => {
          setAddOpen(o);
          if (!o) reset();
        }}
      >
        <DialogContent
          variant="sheet"
          title="Add bank account"
          description="Withdrawals are paid to this account."
        >
          <form onSubmit={save} noValidate className="space-y-4">
            <Field id="bank-code" label="Bank" error={errors.bank}>
              <Select
                id="bank-code"
                value={bankCode}
                onChange={e => {
                  setBankCode(e.target.value);
                  setVerifiedPreview(false);
                  setAccountName("");
                }}
                aria-invalid={!!errors.bank}
              >
                <option value="">Choose your bank</option>
                {(directory.data?.items ?? []).map(b => (
                  <option key={b.code} value={b.code}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </Field>

            <Field id="acc-no" label="Account number" error={errors.accountNumber}>
              <Input
                id="acc-no"
                inputMode="numeric"
                maxLength={10}
                autoComplete="off"
                placeholder="10 digits"
                value={accountNumber}
                onChange={e => {
                  setAccountNumber(e.target.value.replace(/\D/g, ""));
                  setVerifiedPreview(false);
                  setAccountName("");
                }}
                aria-invalid={!!errors.accountNumber}
              />
            </Field>

            <Button
              type="button"
              variant="soft"
              block
              loading={verifying}
              disabled={!bankCode || accountNumber.length !== 10}
              onClick={verifyAccount}
            >
              Verify account with Korapay
            </Button>

            {verifiedPreview && (
              <Alert tone="success" title="Account verified">
                {accountName}
              </Alert>
            )}

            <label className="flex items-center gap-2.5 text-body">
              <input
                type="checkbox"
                checked={makeDefault}
                onChange={e => setMakeDefault(e.target.checked)}
                className="h-4 w-4 accent-[hsl(var(--brand-green))]"
              />
              Make this my default account
            </label>

            <Field
              id="bank-current-password"
              label="Current password"
              hint="Confirm your password before adding a payout account."
            >
              <Input
                id="bank-current-password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={e => setCurrentPassword(e.target.value)}
                required
              />
            </Field>

            {formError && <Alert tone="error">{formError}</Alert>}

            <Button
              type="submit"
              block
              size="lg"
              loading={busy}
              disabled={!verifiedPreview || !currentPassword}
            >
              Save verified account
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!removing}
        onOpenChange={o => !o && setRemoving(null)}
        title="Remove this bank account?"
        description={
          removing
            ? `${removing.bankName} ${mask(removing.accountNumberLast4)} will be removed. Accounts with an active withdrawal cannot be removed.`
            : undefined
        }
        confirmLabel="Remove"
        danger
        loading={removeBusy}
        onConfirm={doRemove}
      />
    </div>
  );
}
