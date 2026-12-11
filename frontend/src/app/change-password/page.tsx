import type { Metadata } from "next";

import { Protected } from "@/components/auth/Protected";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/PageHeader";
import { ChangePasswordForm } from "./ChangePasswordForm";

export const metadata: Metadata = { title: "Change password", robots: { index: false } };

/** ACC-08, and the forced change after an admin reset (ACC-07a). */
export default function ChangePasswordPage() {
  return (
    <div className="mx-auto w-full max-w-md">
      <Protected allowPasswordChange>
        {(user) => (
          <Card>
            <h1 className="text-2xl font-bold">Change password</h1>
            {user.mustChangePassword && (
              <div className="mt-4">
                <Alert tone="warning" title="Set a new password to continue">
                  An administrator gave you a temporary password. Choose your own password before using the site.
                </Alert>
              </div>
            )}
            <div className="mt-6">
              <ChangePasswordForm />
            </div>
          </Card>
        )}
      </Protected>
    </div>
  );
}
