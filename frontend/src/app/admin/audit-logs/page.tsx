import { Suspense } from "react";

import { DataTable, Td } from "@/components/admin/DataTable";
import { FilterBar } from "@/components/admin/FilterBar";
import { ApiErrorState } from "@/components/auth/Protected";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/Loading";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { AUDIT_ACTION_LABELS, formatDateTime } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { serverApi, toQuery } from "@/lib/server-api";
import { AUDIT_ACTIONS } from "@/lib/types";
import type { AuditLogRow, Paginated } from "@/lib/types";

export const metadata = { title: "Audit log" };

type Search = Record<string, string | string[] | undefined>;

/** GEN-07: who did what, newest first. */
export default function AuditLogsPage({ searchParams }: { searchParams: Promise<Search> }) {
  return (
    <>
      <PageHeader title="Audit log" description="Every admin action: suspensions, password resets, moderation and more." />
      <Suspense fallback={<TableSkeleton />}>
        <FilterBar
          filters={[
            {
              name: "action",
              label: "Action",
              type: "select",
              options: AUDIT_ACTIONS.map((a) => ({ value: a, label: AUDIT_ACTION_LABELS[a] })),
            },
          ]}
        />
        <LogsTable searchParams={searchParams} />
      </Suspense>
    </>
  );
}

function describeDetails(details?: Record<string, unknown>): string {
  if (!details) return "";
  return Object.entries(details)
    .filter(([, v]) => v !== null && v !== undefined && v !== "")
    .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
    .join(" · ");
}

async function LogsTable({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const result = await serverApi<Paginated<AuditLogRow>>(
    `/admin/audit-logs${toQuery(params, ["action", "page"])}`,
  );
  if (!result.ok) return <ApiErrorState result={result} />;
  const { items, page, totalPages, total } = result.data;

  if (items.length === 0) {
    return <EmptyState title="No entries" message="No admin actions match this filter yet." />;
  }

  return (
    <div className="space-y-4">
      <DataTable head={["When", "Admin", "Action", "Target", "Details"]} caption="Audit log">
        {items.map((log) => (
          <tr key={log._id}>
            <Td className="whitespace-nowrap">{formatDateTime(log.createdAt)}</Td>
            <Td>{typeof log.actorId === "object" && log.actorId ? log.actorId.name : "—"}</Td>
            <Td className="font-medium">{AUDIT_ACTION_LABELS[log.action] ?? log.action}</Td>
            <Td>
              <span className="text-muted">{log.targetType}</span>
              <p className="font-mono text-xs">{log.targetId}</p>
            </Td>
            <Td className="max-w-xs break-words text-xs text-muted">{describeDetails(log.details) || "—"}</Td>
          </tr>
        ))}
      </DataTable>
      <Pagination page={page} totalPages={totalPages} total={total} basePath={ROUTES.adminAuditLogs} query={params} />
    </div>
  );
}
