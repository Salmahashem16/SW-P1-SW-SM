import type { Metadata } from "next";
import { Suspense } from "react";

import { Card } from "@/components/ui/PageHeader";
import { LoadingState } from "@/components/ui/Loading";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = {
  title: "Log in",
  description: "Log in to book flights and hotels and manage your trips.",
};

/** ACC-04 / ACC-05. Static shell; the form is a Client Component. */
export default function LoginPage() {
  return (
    <Card>
      <h1 className="text-2xl font-bold">Welcome back</h1>
      <p className="mt-1 text-sm text-muted">Log in to your account.</p>
      <div className="mt-6">
        <Suspense fallback={<LoadingState />}>
          <LoginForm />
        </Suspense>
      </div>
    </Card>
  );
}
