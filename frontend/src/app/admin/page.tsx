import Link from "next/link";
import { Suspense } from "react";

import { ApiErrorState } from "@/components/auth/Protected";
import { TableSkeleton } from "@/components/ui/Loading";
import { Card, PageHeader } from "@/components/ui/PageHeader";
import { AUDIT_ACTION_LABELS, timeAgo } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { serverApi } from "@/lib/server-api";
import type { AuditLogRow, Paginated } from "@/lib/types";

export const metadata = { title: "Overview" };

/** Admin overview: key counts and the latest admin actions. */
export default function AdminHome() {
  return (
    <>
      <PageHeader title="Admin dashboard" description="Accounts, bookings and moderation at a glance." />
      <Suspense fallback={<TableSkeleton rows={4} />}>
        <Overview />
      </Suspense>
    </>
  );
}

async function count(path: string): Promise<number | null> {
  const result = await serverApi<{ total: number }>(path);
  return result.ok ? result.data.total : null;
}

async function Overview() {
  const [accounts, suspended, bookings, pending, reports, logs] = await Promise.all([
    count("/admin/accounts?limit=1"),
    count("/admin/accounts?status=suspended&limit=1"),
    count("/admin/bookings?limit=1"),
    count("/admin/bookings?status=pendingPayment&limit=1"),
    count("/admin/reports?status=open&limit=1"),
    serverApi<Paginated<AuditLogRow>>("/admin/audit-logs?limit=5"),
  ]);

  if (!logs.ok) return <ApiErrorState result={logs} />;

  const stats = [
    { label: "Accounts", value: accounts, href: ROUTES.adminAccounts },
    { label: "Suspended accounts", value: suspended, href: `${ROUTES.adminAccounts}?status=suspended` },
    { label: "Bookings", value: bookings, href: ROUTES.adminBookings },
    { label: "Awaiting payment", value: pending, href: `${ROUTES.adminBookings}?status=pendingPayment` },
    { label: "Open reports", value: reports, href: ROUTES.adminReports },
  ];

  return (
    <div className="space-y-6">
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {stats.map((s) => (
          <li key={s.label}>
            <Link href={s.href} className="block rounded-xl border border-border bg-white p-4 shadow-sm hover:border-primary">
              <p className="text-sm text-muted">{s.label}</p>
              <p className="mt-1 text-2xl font-bold">{s.value ?? "—"}</p>
            </Link>
          </li>
        ))}
      </ul>

      <Card>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Recent admin actions</h2>
          <Link href={ROUTES.adminAuditLogs} className="text-sm font-medium text-primary hover:underline">
            View all
          </Link>
        </div>
        {logs.data.items.length === 0 ? (
          <p className="mt-4 text-sm text-muted">No admin actions yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-border">
            {logs.data.items.map((log) => (
              <li key={log._id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                <span>
                  <span className="font-medium">{AUDIT_ACTION_LABELS[log.action] ?? log.action}</span>
                  <span className="text-muted"> by {typeof log.actorId === "object" && log.actorId ? log.actorId.name : "admin"}</span>
                </span>
                <span className="text-muted">{timeAgo(log.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
