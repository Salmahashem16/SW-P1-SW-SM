import type { Metadata } from "next";

import { Protected } from "@/components/auth/Protected";
import { Badge, statusTone } from "@/components/ui/Badge";
import { Card, PageHeader } from "@/components/ui/PageHeader";
import { formatDate, ROLE_LABELS, STATUS_LABELS } from "@/lib/format";
import { DeactivateAccount } from "./DeactivateAccount";
import { ProfileForm } from "./ProfileForm";

export const metadata: Metadata = { title: "My profile", robots: { index: false } };

/** ACC-09 (edit profile), ACC-12 (deactivate). Dynamic SSR. */
export default function ProfilePage() {
  return (
    <Protected>
      {(user) => (
        <div className="mx-auto max-w-3xl space-y-6">
          <PageHeader title="My profile" description="Your account details and preferences." />

          <Card>
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted">Email</dt>
                <dd className="font-medium">{user.email}</dd>
              </div>
              <div>
                <dt className="text-muted">Account type</dt>
                <dd className="font-medium">{ROLE_LABELS[user.role]}</dd>
              </div>
              <div>
                <dt className="text-muted">Status</dt>
                <dd>
                  <Badge tone={statusTone(user.status)}>{STATUS_LABELS[user.status]}</Badge>
                </dd>
              </div>
              <div>
                <dt className="text-muted">Member since</dt>
                <dd className="font-medium">{formatDate(user.createdAt)}</dd>
              </div>
            </dl>
          </Card>

          <Card>
            <h2 className="text-lg font-semibold">Edit details</h2>
            <div className="mt-4">
              <ProfileForm user={user} />
            </div>
          </Card>

          {user.role === "registeredUser" && (
            <Card className="border-danger/30">
              <h2 className="text-lg font-semibold text-danger">Deactivate account</h2>
              <p className="mt-1 text-sm text-muted">
                You won&apos;t be able to log in afterwards. You can&apos;t deactivate while you have upcoming confirmed bookings.
              </p>
              <div className="mt-4">
                <DeactivateAccount />
              </div>
            </Card>
          )}
        </div>
      )}
    </Protected>
  );
}
