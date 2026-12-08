import type { Metadata } from "next";

import { Card } from "@/components/ui/PageHeader";
import { RegisterForm } from "./RegisterForm";

export const metadata: Metadata = {
  title: "Create an account",
  description: "Sign up to book flights and hotels, plan itineraries and write blog posts.",
};

/** ACC-01. Static shell; the form is a Client Component. */
export default function RegisterPage() {
  return (
    <Card>
      <h1 className="text-2xl font-bold">Create your account</h1>
      <p className="mt-1 text-sm text-muted">It only takes a minute.</p>
      <div className="mt-6">
        <RegisterForm />
      </div>
    </Card>
  );
}
