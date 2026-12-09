"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { refreshBlogCache } from "@/app/blog/actions";
import { api } from "@/lib/api";
import { REPORT_TARGET_LABELS } from "@/lib/blog-types";
import type { ReportRow } from "@/lib/blog-types";
import { Button } from "../ui/Button";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { useToast } from "../ui/Toast";

type Action = "dismiss" | "hide" | "delete" | "unhide";

/**
 * GEN-10: dismiss a report, or hide / delete the reported content, each
 * after confirmation (GEN-03) with an optional note for the audit log.
 * `unhideOnly` shows just "Unhide" for content hidden earlier.
 */
export function ReportActions({ report, unhideOnly = false }: { report: ReportRow; unhideOnly?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [action, setAction] = useState<Action | null>(null);
  const label = REPORT_TARGET_LABELS[report.targetType].toLowerCase();
  const exists = report.target.exists;

  const run = async (chosen: Action, note: string) => {
    if (chosen === "unhide") {
      await api(`/admin/content/${report.targetType}/${report.targetId}/unhide`, {
        method: "PATCH",
        body: note ? { note } : {},
      });
    } else {
      await api(`/admin/reports/${report.id}`, {
        method: "PATCH",
        body: note ? { action: chosen, note } : { action: chosen },
      });
    }
    // Public post pages are cached (ISR): refresh the moderated post.
    if (report.targetType === "post" && chosen !== "dismiss") {
      await refreshBlogCache(report.targetId, report.target.authorId);
    }
    const messages: Record<Action, string> = {
      dismiss: "Report dismissed",
      hide: `The ${label} is now hidden`,
      delete: `The ${label} was deleted`,
      unhide: `The ${label} is visible again`,
    };
    toast.success(messages[chosen]);
    router.refresh();
  };

  const dialogs: Record<Action, { title: string; message: string; confirm: string; tone: "danger" | "primary" }> = {
    dismiss: {
      title: "Dismiss this report?",
      message: `The ${label} stays as it is. Only this report is closed.`,
      confirm: "Dismiss report",
      tone: "primary",
    },
    hide: {
      title: `Hide this ${label}?`,
      message: `Only its author and admins will see it. Every open report on this ${label} is resolved.`,
      confirm: `Hide ${label}`,
      tone: "danger",
    },
    delete: {
      title: `Delete this ${label}?`,
      message: `It is removed permanently and every open report on it is resolved. This cannot be undone.`,
      confirm: `Delete ${label}`,
      tone: "danger",
    },
    unhide: {
      title: `Make this ${label} visible again?`,
      message: "Everyone who could see it before will see it again.",
      confirm: "Unhide",
      tone: "primary",
    },
  };

  const current = action ? dialogs[action] : null;

  return (
    <div className="flex flex-wrap gap-2">
      {unhideOnly ? (
        <Button size="sm" variant="secondary" onClick={() => setAction("unhide")}>
          Unhide
        </Button>
      ) : (
        <>
          <Button size="sm" variant="secondary" onClick={() => setAction("dismiss")}>
            Dismiss
          </Button>
          {exists && !report.target.isHidden && (
            <Button size="sm" variant="secondary" onClick={() => setAction("hide")}>
              Hide
            </Button>
          )}
          {exists && report.target.isHidden && (
            <Button size="sm" variant="secondary" onClick={() => setAction("unhide")}>
              Unhide
            </Button>
          )}
          {exists && (
            <Button size="sm" variant="danger" onClick={() => setAction("delete")}>
              Delete
            </Button>
          )}
        </>
      )}

      {current && action && (
        <ConfirmDialog
          open
          title={current.title}
          message={current.message}
          confirmLabel={current.confirm}
          tone={current.tone}
          reasonLabel="Note for the audit log"
          onConfirm={(note) => run(action, note)}
          onClose={() => setAction(null)}
        />
      )}
    </div>
  );
}
