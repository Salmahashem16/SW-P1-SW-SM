import Link from "next/link";
import { Suspense } from "react";

import { DataTable, Td } from "@/components/admin/DataTable";
import { FilterBar } from "@/components/admin/FilterBar";
import { ReportActions } from "@/components/admin/ReportActions";
import { ApiErrorState } from "@/components/auth/Protected";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/Loading";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { REPORT_TARGET_LABELS, REPORT_TARGET_TYPES, RESOLUTION_LABELS } from "@/lib/blog-types";
import type { ReportRow } from "@/lib/blog-types";
import { formatDateTime } from "@/lib/format";
import { postPath, ROUTES } from "@/lib/routes";
import { serverApi, toQuery } from "@/lib/server-api";
import type { Paginated } from "@/lib/types";

export const metadata = { title: "Reports" };

type Search = Record<string, string | string[] | undefined>;

/**
 * GEN-09 / GEN-10: reported posts, comments, reviews and itineraries.
 * Dismiss the report, hide the content (only its author and admins see it)
 * or delete it. Every action is audit-logged by the backend (GEN-07).
 * Dynamic SSR; the actions are Client Components.
 */
export default function ReportsPage({ searchParams }: { searchParams: Promise<Search> }) {
  return (
    <>
      <PageHeader
        title="Reports"
        description="Review what users reported. Hiding or deleting resolves every open report on the same content."
      />
      <Suspense fallback={<TableSkeleton />}>
        <StatusTabs searchParams={searchParams} />
        <FilterBar
          filters={[
            {
              name: "targetType",
              label: "Content type",
              type: "select",
              options: REPORT_TARGET_TYPES.map((t) => ({ value: t, label: REPORT_TARGET_LABELS[t] })),
            },
          ]}
        />
        <ReportsTable searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function StatusTabs({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const current = params.status === "resolved" ? "resolved" : "open";
  const type = typeof params.targetType === "string" ? params.targetType : "";
  const href = (status: string) => {
    const q = new URLSearchParams({ status });
    if (type) q.set("targetType", type);
    return `${ROUTES.adminReports}?${q.toString()}`;
  };

  return (
    <div role="tablist" aria-label="Report status" className="mb-4 inline-flex rounded-lg border border-border bg-white p-1">
      {(["open", "resolved"] as const).map((status) => (
        <Link
          key={status}
          role="tab"
          aria-selected={current === status}
          href={href(status)}
          className={`rounded-md px-4 py-1.5 text-sm font-medium ${current === status ? "bg-primary text-white" : "text-muted hover:text-foreground"}`}
        >
          {status === "open" ? "Open" : "Resolved"}
        </Link>
      ))}
    </div>
  );
}

function contentHref(report: ReportRow): string | null {
  if (!report.target.exists) return null;
  if (report.targetType === "post") return postPath(report.targetId);
  if (report.targetType === "itinerary") return `${ROUTES.publicItineraries}/${report.targetId}`;
  return null;
}

async function ReportsTable({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const result = await serverApi<Paginated<ReportRow>>(
    `/admin/reports${toQuery(params, ["status", "targetType", "page"])}`,
  );
  if (!result.ok) return <ApiErrorState result={result} />;
  const { items, page, totalPages, total } = result.data;
  const resolved = params.status === "resolved";

  if (items.length === 0) {
    return (
      <EmptyState
        icon="✅"
        title={resolved ? "No resolved reports" : "No open reports"}
        message={resolved ? "Reports you handle will appear here." : "Nothing needs your attention right now."}
      />
    );
  }

  return (
    <div className="space-y-4">
      <DataTable head={["Content", "Reason", "Reported", resolved ? "Outcome" : "Actions"]} caption="Reports">
        {items.map((report) => {
          const href = contentHref(report);
          return (
            <tr key={report.id}>
              <Td className="max-w-sm">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone="info">{REPORT_TARGET_LABELS[report.targetType]}</Badge>
                  {report.target.isHidden && <Badge tone="warning">Hidden</Badge>}
                  {!report.target.exists && <Badge tone="neutral">Deleted</Badge>}
                  {report.openReportsOnTarget > 1 && (
                    <Badge tone="danger">{report.openReportsOnTarget} open reports</Badge>
                  )}
                </div>
                <p className="mt-1.5 line-clamp-3 break-words text-sm">
                  {report.target.preview ?? <span className="text-muted">No preview available</span>}
                </p>
                {href && (
                  <Link href={href} className="text-xs text-primary hover:underline">
                    Open {report.targetType}
                  </Link>
                )}
              </Td>
              <Td className="max-w-xs">
                <p className="break-words">{report.reason}</p>
                <p className="mt-1 text-xs text-muted">
                  by {report.reporter?.name ?? "Deleted user"}
                  {report.reporter?.email && ` (${report.reporter.email})`}
                </p>
              </Td>
              <Td className="whitespace-nowrap text-sm">{formatDateTime(report.createdAt)}</Td>
              <Td>
                {report.status === "resolved" ? (
                  <div className="space-y-1 text-sm">
                    <Badge tone={report.resolution === "dismissed" ? "neutral" : "danger"}>
                      {report.resolution ? RESOLUTION_LABELS[report.resolution] : "Resolved"}
                    </Badge>
                    <p className="text-xs text-muted">
                      {report.resolvedBy?.name ?? "Admin"} · {formatDateTime(report.resolvedAt)}
                    </p>
                    {report.adminNote && <p className="text-xs italic text-muted">“{report.adminNote}”</p>}
                    {report.target.exists && report.target.isHidden && <ReportActions report={report} unhideOnly />}
                  </div>
                ) : (
                  <ReportActions report={report} />
                )}
              </Td>
            </tr>
          );
        })}
      </DataTable>
      <Pagination page={page} totalPages={totalPages} total={total} basePath={ROUTES.adminReports} query={params} />
    </div>
  );
}
