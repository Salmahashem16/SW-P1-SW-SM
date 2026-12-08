"use client";

import { useState } from "react";

import { useAuth } from "../auth/AuthProvider";
import { api } from "@/lib/api";
import { Button } from "./Button";
import { TextAreaField } from "./FormField";
import { Modal } from "./Modal";
import { useToast } from "./Toast";

/**
 * GEN-09: report a post, comment, review or itinerary with a reason, once
 * per item. Hidden for guests and for the item's own author.
 *
 *   <ReportButton targetType="post" targetId={post.id} authorId={post.author.id} />
 */
export function ReportButton({
  targetType,
  targetId,
  authorId,
}: {
  targetType: "post" | "comment" | "review" | "itinerary";
  targetId: string;
  authorId?: string | null;
}) {
  const { user } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  if (!user || user.role !== "registeredUser" || user.id === authorId) return null;

  const submit = async () => {
    const trimmed = reason.trim();
    if (!trimmed) return setError("Please tell us why you are reporting this");
    if (trimmed.length > 500) return setError("Reason must be at most 500 characters");
    setBusy(true);
    setError(null);
    try {
      await api("/reports", { method: "POST", body: { targetType, targetId, reason: trimmed } });
      setDone(true);
      setOpen(false);
      toast.success("Thanks, an admin will review your report.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send the report");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)} disabled={done}>
        {done ? "Reported" : "⚑ Report"}
      </Button>
      <Modal open={open} title={`Report this ${targetType}`} onClose={() => !busy && setOpen(false)}>
        <div className="space-y-4">
          <TextAreaField
            label="Reason"
            required
            value={reason}
            maxLength={500}
            onChange={(e) => setReason(e.target.value)}
            error={error ?? undefined}
            hint="Up to 500 characters"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="danger" onClick={submit} loading={busy}>
              Send report
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
