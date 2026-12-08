"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { api } from "@/lib/api";
import type { AccountRow } from "@/lib/types";
import { ResetPasswordDialog } from "./ResetPasswordDialog";

/** Row actions. Admin accounts and deactivated accounts can't be changed. */
export function AccountActions({ account }: { account: AccountRow }) {
  const router = useRouter();
  const toast = useToast();
  const [dialog, setDialog] = useState<"suspend" | "reactivate" | "reset" | null>(null);

  if (account.role === "admin") return <span className="text-xs text-muted">—</span>;
  if (account.status === "deactivated") return <span className="text-xs text-muted">Deactivated by user</span>;

  const done = (message: string) => {
    toast.success(message);
    router.refresh();
  };

  return (
    <div className="flex flex-wrap gap-2">
      {account.status === "active" ? (
        <Button size="sm" variant="secondary" onClick={() => setDialog("suspend")}>
          Suspend
        </Button>
      ) : (
        <Button size="sm" variant="secondary" onClick={() => setDialog("reactivate")}>
          Reactivate
        </Button>
      )}
      <Button size="sm" variant="ghost" onClick={() => setDialog("reset")}>
        Reset password
      </Button>

      <ConfirmDialog
        open={dialog === "suspend"}
        title={`Suspend ${account.name}?`}
        message={
          account.role === "registeredUser"
            ? "They won't be able to log in until you reactivate the account. They will get a notification."
            : "This moderator won't be able to log in until you reactivate the account."
        }
        confirmLabel="Suspend"
        reasonLabel="Reason"
        onConfirm={async (reason) => {
          await api(`/admin/accounts/${account.id}/suspend`, {
            method: "PATCH",
            body: reason ? { reason } : {},
          });
          done(`${account.name} was suspended`);
        }}
        onClose={() => setDialog(null)}
      />

      <ConfirmDialog
        open={dialog === "reactivate"}
        title={`Reactivate ${account.name}?`}
        message="They will be able to log in again."
        confirmLabel="Reactivate"
        tone="primary"
        onConfirm={async () => {
          await api(`/admin/accounts/${account.id}/reactivate`, { method: "PATCH" });
          done(`${account.name} was reactivated`);
        }}
        onClose={() => setDialog(null)}
      />

      <ResetPasswordDialog
        open={dialog === "reset"}
        account={account}
        onDone={() => done(`Temporary password set for ${account.name}`)}
        onClose={() => setDialog(null)}
      />
    </div>
  );
}
