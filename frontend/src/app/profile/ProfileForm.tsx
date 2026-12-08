"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FormEvent } from "react";

import { useAuth } from "@/components/auth/AuthProvider";
import { ErrorList } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/FormField";
import { useToast } from "@/components/ui/Toast";
import { api, splitFieldErrors } from "@/lib/api";
import type { PublicUser } from "@/lib/types";
import { COMMON_CURRENCIES, rules, validate } from "@/lib/validation";

type Field = "name" | "phone" | "preferredCurrency";
const FIELDS = ["name", "phone", "preferredCurrency"] as const;

export function ProfileForm({ user }: { user: PublicUser }) {
  const router = useRouter();
  const toast = useToast();
  const { setUser } = useAuth();
  const initial = {
    name: user.name,
    phone: user.phone ?? "",
    preferredCurrency: user.preferredCurrency ?? "USD",
  };
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [general, setGeneral] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const dirty =
    form.name !== initial.name ||
    form.phone !== initial.phone ||
    form.preferredCurrency.toUpperCase() !== initial.preferredCurrency;

  const set = (key: Field) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const fieldErrors = validate<Field>({
      name: rules.name(form.name),
      phone: rules.phone(form.phone),
      preferredCurrency: rules.currency(form.preferredCurrency),
    });
    setErrors(fieldErrors);
    setGeneral([]);
    if (Object.keys(fieldErrors).length) return;

    // Only send what changed.
    const body: Partial<Record<Field, string>> = {};
    if (form.name.trim() !== initial.name) body.name = form.name.trim();
    if (form.phone.trim() !== initial.phone && form.phone.trim()) body.phone = form.phone.trim();
    if (form.preferredCurrency.toUpperCase() !== initial.preferredCurrency) {
      body.preferredCurrency = form.preferredCurrency.trim().toUpperCase();
    }

    setBusy(true);
    try {
      const { user: updated } = await api<{ user: PublicUser }>("/users/me", { method: "PATCH", body });
      setUser(updated);
      toast.success("Profile updated");
      router.refresh();
    } catch (error) {
      const { fieldErrors: server, general: rest } = splitFieldErrors(error, FIELDS, {
        phone: /phone/i,
        preferredCurrency: /currency/i,
      });
      setErrors(server);
      setGeneral(rest);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <ErrorList messages={general} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Full name" required value={form.name} onChange={set("name")} error={errors.name} />
        <TextField
          label="Phone number"
          type="tel"
          autoComplete="tel"
          value={form.phone}
          onChange={set("phone")}
          error={errors.phone}
          hint="Optional, e.g. +20 100 123 4567"
        />
        <TextField
          label="Preferred currency"
          list="currency-options"
          maxLength={3}
          value={form.preferredCurrency}
          onChange={set("preferredCurrency")}
          error={errors.preferredCurrency}
          hint="Itinerary budgets are converted to this currency"
        />
        <datalist id="currency-options">
          {COMMON_CURRENCIES.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </div>
      <div className="flex justify-end gap-2">
        <Button
          variant="secondary"
          disabled={!dirty || busy}
          onClick={() => {
            setForm(initial);
            setErrors({});
            setGeneral([]);
          }}
        >
          Discard changes
        </Button>
        <Button type="submit" loading={busy} disabled={!dirty}>
          Save changes
        </Button>
      </div>
    </form>
  );
}
