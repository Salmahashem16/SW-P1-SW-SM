"use client";

import Link from "next/link";
import { useState } from "react";
import type { FormEvent } from "react";

import { Alert, ErrorList } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/FormField";
import { useToast } from "@/components/ui/Toast";
import { api, splitFieldErrors } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import type { PublicUser } from "@/lib/types";
import { PASSWORD_RULE, rules, validate } from "@/lib/validation";
import { generateTempPassword } from "../../accounts/ResetPasswordDialog";

type Field = "name" | "email" | "role" | "providerId" | "temporaryPassword";
const FIELDS = ["name", "email", "role", "providerId", "temporaryPassword"] as const;
const EMPTY = { name: "", email: "", role: "hotelModerator", providerId: "", temporaryPassword: "" };

export function CreateModeratorForm() {
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [general, setGeneral] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ user: PublicUser; password: string } | null>(null);

  const set = (key: Field) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const providerLabel = form.role === "hotelModerator" ? "Hotel ID" : "Airline ID";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const fieldErrors = validate<Field>({
      name: rules.name(form.name),
      email: rules.email(form.email),
      role: null,
      providerId: rules.objectId(form.providerId, providerLabel),
      temporaryPassword: rules.password(form.temporaryPassword),
    });
    setErrors(fieldErrors);
    setGeneral([]);
    if (Object.keys(fieldErrors).length) return;

    setBusy(true);
    try {
      const { user } = await api<{ user: PublicUser }>("/admin/moderators", {
        method: "POST",
        body: {
          name: form.name.trim(),
          email: form.email.trim(),
          role: form.role,
          providerId: form.providerId.trim(),
          temporaryPassword: form.temporaryPassword,
        },
      });
      setCreated({ user, password: form.temporaryPassword });
      toast.success("Moderator account created");
      setForm(EMPTY);
    } catch (error) {
      const { fieldErrors: server, general: rest } = splitFieldErrors(error, FIELDS, {
        email: /email/i,
        providerId: /hotel|airline|provider/i,
        temporaryPassword: /password/i,
      });
      setErrors(server);
      setGeneral(rest);
    } finally {
      setBusy(false);
    }
  };

  if (created) {
    return (
      <div className="space-y-4">
        <Alert tone="success" title={`${created.user.name} can now log in`}>
          Share these details privately. They will be asked to choose a new password at first login.
        </Alert>
        <dl className="grid gap-2 rounded-lg bg-surface p-4 text-sm sm:grid-cols-[10rem_1fr]">
          <dt className="text-muted">Email</dt>
          <dd className="font-medium">{created.user.email}</dd>
          <dt className="text-muted">Temporary password</dt>
          <dd className="font-mono">{created.password}</dd>
        </dl>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setCreated(null)}>Create another</Button>
          <ButtonLink href={`${ROUTES.adminAccounts}?role=${created.user.role}`} variant="secondary">
            View moderators
          </ButtonLink>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <ErrorList messages={general} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Full name" required value={form.name} onChange={set("name")} error={errors.name} />
        <TextField label="Email" type="email" required value={form.email} onChange={set("email")} error={errors.email} />
        <SelectField label="Moderator type" required value={form.role} onChange={set("role")} error={errors.role}>
          <option value="hotelModerator">Hotel moderator</option>
          <option value="airlineModerator">Airline moderator</option>
        </SelectField>
        <TextField
          label={providerLabel}
          required
          value={form.providerId}
          onChange={set("providerId")}
          error={errors.providerId}
          hint={
            <>
              The id of the {form.role === "hotelModerator" ? "hotel" : "airline"} this moderator will manage (shown on its admin page
              {" "}or in <Link href={ROUTES.adminProviders} className="text-primary hover:underline">Providers</Link>).
            </>
          }
        />
      </div>
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <TextField
            label="Temporary password"
            required
            autoComplete="off"
            value={form.temporaryPassword}
            onChange={set("temporaryPassword")}
            error={errors.temporaryPassword}
            hint={PASSWORD_RULE}
          />
        </div>
        <Button
          variant="secondary"
          className="mb-6"
          onClick={() => setForm((f) => ({ ...f, temporaryPassword: generateTempPassword() }))}
        >
          Generate
        </Button>
      </div>
      <div className="flex justify-end">
        <Button type="submit" loading={busy}>
          Create moderator
        </Button>
      </div>
    </form>
  );
}
