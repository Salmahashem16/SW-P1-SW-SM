import type { ReactNode } from "react";

type Tone = "neutral" | "success" | "warning" | "danger" | "info";

const TONES: Record<Tone, string> = {
  neutral: "bg-surface text-muted",
  success: "bg-success/10 text-success-dark",
  warning: "bg-warning/15 text-warning-dark",
  danger: "bg-danger/10 text-danger-dark",
  info: "bg-primary/10 text-primary-dark",
};

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${TONES[tone]}`}>
      {children}
    </span>
  );
}

/** Consistent colours for account and booking statuses. */
export function statusTone(status: string): Tone {
  switch (status) {
    case "active":
    case "confirmed":
    case "completed":
      return "success";
    case "pendingPayment":
      return "warning";
    case "suspended":
    case "cancelled":
      return "danger";
    case "expired":
    case "deactivated":
      return "neutral";
    default:
      return "info";
  }
}
