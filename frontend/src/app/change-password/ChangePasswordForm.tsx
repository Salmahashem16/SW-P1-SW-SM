"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FormEvent } from "react";

import { useAuth } from "@/components/auth/AuthProvider";
import { ErrorList } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/FormField";
import { api, splitFieldErrors } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import { PASSWORD_RULE, rules, validate } from "@/lib/validation";

type Field = "currentPassword" | "newPassword" | "confirm";

export function ChangePasswordForm() {
  const router = useRouter();
  const { setUser } = useAuth();
  const [form, setForm] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [general, setGeneral] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const set = (key: Field) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const fieldErrors = validate<Field>({
      currentPassword: rules.required(form.currentPassword, "Current password"),
      newPassword:
        rules.password(form.newPassword) ??
        (form.newPassword === form.currentPassword ? "New password must be different from the current one" : null),
      confirm: form.confirm === form.newPassword ? null : "Passwords do not match",
    });
    setErrors(fieldErrors);
    setGeneral([]);
    if (Object.keys(fieldErrors).length) return;

    setBusy(true);
    try {
      await api("/auth/change-password", {
        method: "PATCH",
        body: { currentPassword: form.currentPassword, newPassword: form.newPassword },
      });
      // The backend ends the session after a password change.
      setUser(null);
      router.replace(`${ROUTES.login}?passwordChanged=1`);
      router.refresh();
    } catch (error) {
      const { fieldErrors: server, general: rest } = splitFieldErrors(
        error,
        ["currentPassword", "newPassword"] as const,
        { currentPassword: /current password|incorrect/i, newPassword: /new password|at least 8/i },
      );
      setErrors(server);
      setGeneral(rest);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <ErrorList messages={general} />
      <TextField
        label="Current password"
        type="password"
        autoComplete="current-password"
        required
        value={form.currentPassword}
        onChange={set("currentPassword")}
        error={errors.currentPassword}
      />
      <TextField
        label="New password"
        type="password"
        autoComplete="new-password"
        required
        value={form.newPassword}
        onChange={set("newPassword")}
        error={errors.newPassword}
        hint={PASSWORD_RULE}
      />
      <TextField
        label="Confirm new password"
        type="password"
        autoComplete="new-password"
        required
        value={form.confirm}
        onChange={set("confirm")}
        error={errors.confirm}
      />
      <Button type="submit" loading={busy} className="w-full">
        Change password
      </Button>
      <p className="text-center text-xs text-muted">You will be asked to log in again afterwards.</p>
    </form>
  );
}
