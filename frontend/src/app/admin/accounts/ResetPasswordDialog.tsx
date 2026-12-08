"use client";

import { useState } from "react";

import { Alert, ErrorList } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/FormField";
import { Modal } from "@/components/ui/Modal";
import { api, ApiError } from "@/lib/api";
import type { AccountRow } from "@/lib/types";
import { PASSWORD_RULE, rules } from "@/lib/validation";

/** A random temporary password that passes the password rule. */
export function generateTempPassword(): string {
  const letters = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ";
  const digits = "23456789";
  const pick = (set: string) => set[crypto.getRandomValues(new Uint32Array(1))[0] % set.length];
  const chars = [pick(letters), pick(digits), ...Array.from({ length: 8 }, () => pick(letters + digits))];
  return chars.sort(() => crypto.getRandomValues(new Uint8Array(1))[0] - 128).join("");
}

/** ACC-07a: set a temporary password the user must change at next login. */
export function ResetPasswordDialog({
  open,
  account,
  onDone,
  onClose,
}: {
  open: boolean;
  account: AccountRow;
  onDone: () => void;
  onClose: () => void;
}) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [general, setGeneral] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);

  const close = () => {
    if (busy) return;
    setPassword("");
    setError(null);
    setGeneral([]);
    setSaved(null);
    onClose();
  };

  const submit = async () => {
    const problem = rules.password(password);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    setGeneral([]);
    try {
      await api(`/admin/users/${account.id}/reset-password`, {
        method: "POST",
        body: { temporaryPassword: password },
      });
      setSaved(password);
      onDone();
    } catch (e) {
      setGeneral(e instanceof ApiError ? e.messages : ["Could not reset the password"]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} title={`Reset password for ${account.name}`} onClose={close}>
      {saved ? (
        <div className="space-y-4">
          <Alert tone="success" title="Temporary password set">
            Give this password to {account.name} privately. They must choose a new one at their next login, and any open sessions were ended.
          </Alert>
          <p className="rounded-lg bg-surface px-3 py-2 font-mono text-sm">{saved}</p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => void navigator.clipboard?.writeText(saved)}>
              Copy
            </Button>
            <Button onClick={close}>Done</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <ErrorList messages={general} />
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <TextField
                label="Temporary password"
                required
                value={password}
                autoComplete="off"
                onChange={(e) => setPassword(e.target.value)}
                error={error ?? undefined}
                hint={PASSWORD_RULE}
              />
            </div>
            <Button variant="secondary" onClick={() => setPassword(generateTempPassword())} className="mb-6">
              Generate
            </Button>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={close} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={submit} loading={busy}>
              Reset password
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
