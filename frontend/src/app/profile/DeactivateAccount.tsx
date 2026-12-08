"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { useAuth } from "@/components/auth/AuthProvider";
import { ErrorList } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/FormField";
import { Modal } from "@/components/ui/Modal";
import { api, ApiError } from "@/lib/api";
import { ROUTES } from "@/lib/routes";

/** ACC-12: confirm with the password (GEN-03), then end the session. */
export function DeactivateAccount() {
  const router = useRouter();
  const { setUser } = useAuth();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [general, setGeneral] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const close = () => {
    if (busy) return;
    setOpen(false);
    setPassword("");
    setError(null);
    setGeneral([]);
  };

  const confirm = async () => {
    if (!password) return setError("Enter your password to confirm");
    setBusy(true);
    setError(null);
    setGeneral([]);
    try {
      await api("/users/me", { method: "DELETE", body: { password } });
      await api("/auth/logout", { method: "POST", retryOnUnauthorized: false }).catch(() => undefined);
      setUser(null);
      router.replace(`${ROUTES.login}?deactivated=1`);
      router.refresh();
    } catch (e) {
      if (e instanceof ApiError && /password/i.test(e.message)) setError(e.message);
      else setGeneral(e instanceof ApiError ? e.messages : ["Could not deactivate the account"]);
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>
        Deactivate my account
      </Button>
      <Modal open={open} title="Deactivate your account?" onClose={close}>
        <div className="space-y-4">
          <p className="text-sm text-muted">This will log you out and you won&apos;t be able to log in again.</p>
          <ErrorList messages={general} />
          <TextField
            label="Password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={error ?? undefined}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={close} disabled={busy}>
              Cancel
            </Button>
            <Button variant="danger" onClick={confirm} loading={busy}>
              Deactivate
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
