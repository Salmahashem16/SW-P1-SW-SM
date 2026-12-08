"use client";

import { useState } from "react";
import type { ReactNode } from "react";

import { Button } from "./Button";
import { ErrorList } from "./Alert";
import { TextAreaField } from "./FormField";
import { Modal } from "./Modal";

/**
 * GEN-03: ask before destructive actions (delete, cancel, suspend).
 *
 *   <ConfirmDialog
 *     open={open}
 *     title="Delete post?"
 *     message="This cannot be undone."
 *     confirmLabel="Delete"
 *     onConfirm={async () => { await api(`/posts/${id}`, { method: "DELETE" }); }}
 *     onClose={() => setOpen(false)}
 *   />
 *
 * If onConfirm throws, the error is shown in the dialog and it stays open.
 * Set `reasonLabel` to collect an optional reason (e.g. suspensions).
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  tone = "danger",
  reasonLabel,
  reasonMaxLength = 500,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  tone?: "danger" | "primary";
  reasonLabel?: string;
  reasonMaxLength?: number;
  onConfirm: (reason: string) => Promise<void> | void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [reason, setReason] = useState("");

  const close = () => {
    if (busy) return;
    setErrors([]);
    setReason("");
    onClose();
  };

  const confirm = async () => {
    if (reason.length > reasonMaxLength) {
      setErrors([`Reason must be at most ${reasonMaxLength} characters`]);
      return;
    }
    setBusy(true);
    setErrors([]);
    try {
      await onConfirm(reason.trim());
      setReason("");
      onClose();
    } catch (error) {
      setErrors([error instanceof Error ? error.message : "Something went wrong"]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} title={title} onClose={close}>
      <div className="space-y-4">
        <div className="text-sm text-muted">{message}</div>
        {reasonLabel && (
          <TextAreaField
            label={reasonLabel}
            value={reason}
            maxLength={reasonMaxLength}
            onChange={(e) => setReason(e.target.value)}
            hint={`Optional, up to ${reasonMaxLength} characters`}
          />
        )}
        <ErrorList messages={errors} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button variant={tone} onClick={confirm} loading={busy}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
