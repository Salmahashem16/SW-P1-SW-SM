"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import type { FormEvent } from "react";

import { useAuth } from "@/components/auth/AuthProvider";
import { Alert, ErrorList } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/FormField";
import { api, ApiError } from "@/lib/api";
import { homeForRole, ROUTES, safeNext } from "@/lib/routes";
import type { PublicUser } from "@/lib/types";
import { rules, validate } from "@/lib/validation";

type Field = "email" | "password";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { setUser } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [general, setGeneral] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const notice =
    params.get("registered") === "1"
      ? "Account created. You can log in now."
      : params.get("passwordChanged") === "1"
        ? "Password changed. Please log in with your new password."
        : params.get("deactivated") === "1"
          ? "Your account has been deactivated."
          : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const fieldErrors = validate<Field>({
      email: rules.email(email),
      password: rules.required(password, "Password"),
    });
    setErrors(fieldErrors);
    setGeneral([]);
    if (Object.keys(fieldErrors).length) return;

    setBusy(true);
    try {
      const { user } = await api<{ user: PublicUser }>("/auth/login", {
        method: "POST",
        body: { email: email.trim(), password },
        retryOnUnauthorized: false,
      });
      setUser(user);
      // ACC-07a: a temporary password must be replaced first.
      const target = user.mustChangePassword
        ? ROUTES.changePassword
        : (safeNext(params.get("next")) ?? homeForRole(user.role));
      router.replace(target);
      router.refresh();
    } catch (error) {
      // Wrong password, suspended account and lockout (ACC-05) all come
      // back as a message from the backend.
      setGeneral(
        error instanceof ApiError ? error.messages : ["Could not log in. Please try again."],
      );
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {notice && <Alert tone="success">{notice}</Alert>}
      <ErrorList messages={general} />
      <TextField
        label="Email"
        type="email"
        autoComplete="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={errors.email}
      />
      <TextField
        label="Password"
        type="password"
        autoComplete="current-password"
        required
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={errors.password}
        hint="After 5 failed attempts the account is locked for 15 minutes."
      />
      <Button type="submit" loading={busy} className="w-full">
        Log in
      </Button>
      <p className="text-center text-sm text-muted">
        New here?{" "}
        <Link href={ROUTES.register} className="font-medium text-primary hover:underline">
          Create an account
        </Link>
      </p>
      <p className="text-center text-xs text-muted">
        Forgot your password? Ask an administrator to reset it.
      </p>
    </form>
  );
}
