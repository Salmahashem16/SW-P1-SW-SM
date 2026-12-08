"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FormEvent } from "react";

import { ErrorList } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/FormField";
import { useToast } from "@/components/ui/Toast";
import { api, splitFieldErrors } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import { PASSWORD_RULE, rules, validate } from "@/lib/validation";

type Field = "name" | "email" | "password" | "confirm" | "termsAccepted";
const SERVER_FIELDS = ["name", "email", "password", "termsAccepted"] as const;

export function RegisterForm() {
  const router = useRouter();
  const toast = useToast();
  const [form, setForm] = useState({ name: "", email: "", password: "", confirm: "" });
  const [terms, setTerms] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [general, setGeneral] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const fieldErrors = validate<Field>({
      name: rules.name(form.name),
      email: rules.email(form.email),
      password: rules.password(form.password),
      confirm: form.confirm === form.password ? null : "Passwords do not match",
      termsAccepted: terms ? null : "You must accept the terms and privacy policy",
    });
    setErrors(fieldErrors);
    setGeneral([]);
    if (Object.keys(fieldErrors).length) return;

    setBusy(true);
    try {
      await api("/auth/register", {
        method: "POST",
        body: {
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
          termsAccepted: terms,
        },
        retryOnUnauthorized: false,
      });
      toast.success("Account created. Please log in.");
      router.push(`${ROUTES.login}?registered=1`);
    } catch (error) {
      const { fieldErrors: server, general: rest } = splitFieldErrors(error, SERVER_FIELDS, {
        email: /email/i,
        password: /password/i,
        termsAccepted: /terms/i,
      });
      setErrors(server);
      setGeneral(rest);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <ErrorList messages={general} />
      <TextField label="Full name" autoComplete="name" required value={form.name} onChange={set("name")} error={errors.name} />
      <TextField label="Email" type="email" autoComplete="email" required value={form.email} onChange={set("email")} error={errors.email} />
      <TextField
        label="Password"
        type="password"
        autoComplete="new-password"
        required
        value={form.password}
        onChange={set("password")}
        error={errors.password}
        hint={PASSWORD_RULE}
      />
      <TextField
        label="Confirm password"
        type="password"
        autoComplete="new-password"
        required
        value={form.confirm}
        onChange={set("confirm")}
        error={errors.confirm}
      />
      <div>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={terms}
            onChange={(e) => setTerms(e.target.checked)}
            aria-invalid={errors.termsAccepted ? true : undefined}
            className="mt-0.5 h-4 w-4 rounded border-border accent-primary"
          />
          <span>I accept the terms of service and privacy policy</span>
        </label>
        {errors.termsAccepted && (
          <p role="alert" className="mt-1 text-sm text-danger">
            {errors.termsAccepted}
          </p>
        )}
      </div>
      <Button type="submit" loading={busy} className="w-full">
        Create account
      </Button>
      <p className="text-center text-sm text-muted">
        Already have an account?{" "}
        <Link href={ROUTES.login} className="font-medium text-primary hover:underline">
          Log in
        </Link>
      </p>
    </form>
  );
}
