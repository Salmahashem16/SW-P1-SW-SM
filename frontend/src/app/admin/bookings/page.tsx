import { Suspense } from "react";

import { DataTable, Td } from "@/components/admin/DataTable";
import { FilterBar } from "@/components/admin/FilterBar";
import { ApiErrorState } from "@/components/auth/Protected";
import { Badge, statusTone } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/Loading";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { BOOKING_STATUS_LABELS, formatDate, formatMoney } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { serverApi, toQuery } from "@/lib/server-api";
import { BOOKING_STATUSES } from "@/lib/types";
import type { AdminBookingRow, Paginated } from "@/lib/types";

export const metadata = { title: "Bookings" };

type Search = Record<string, string | string[] | undefined>;

/** ACC-17: every flight booking and hotel reservation on the platform. */
export default function AdminBookingsPage({ searchParams }: { searchParams: Promise<Search> }) {
  return (
    <>
      <PageHeader title="All bookings" description="Flight bookings and hotel reservations across the platform." />
      <Suspense fallback={<TableSkeleton />}>
        <FilterBar
          filters={[
            {
              name: "type",
              label: "Type",
              type: "select",
              options: [
                { value: "flight", label: "Flights" },
                { value: "hotel", label: "Hotels" },
              ],
            },
            {
              name: "status",
              label: "Status",
              type: "select",
              options: BOOKING_STATUSES.map((s) => ({ value: s, label: BOOKING_STATUS_LABELS[s] })),
            },
            { name: "from", label: "From", type: "date" },
            { name: "to", label: "To", type: "date" },
          ]}
        />
        <BookingsTable searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function BookingsTable({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const result = await serverApi<Paginated<AdminBookingRow>>(
    `/admin/bookings${toQuery(params, ["type", "status", "from", "to", "page"])}`,
  );
  if (!result.ok) return <ApiErrorState result={result} />;
  const { items, page, totalPages, total } = result.data;

  if (items.length === 0) {
    return <EmptyState title="No bookings found" message="Try other filters or a wider date range." />;
  }

  return (
    <div className="space-y-4">
      <DataTable head={["Reference", "Type", "Customer", "Provider", "Dates", "Amount", "Status"]} caption="Bookings">
        {items.map((b) => (
          <tr key={b.id}>
            <Td className="font-mono text-xs">{b.reference ?? "—"}</Td>
            <Td>{b.type === "flight" ? "✈ Flight" : "🏨 Hotel"}</Td>
            <Td>
              {b.user ? (
                <>
                  <p className="font-medium">{b.user.name}</p>
                  <p className="text-xs text-muted">{b.user.email}</p>
                </>
              ) : (
                "—"
              )}
            </Td>
            <Td>{b.provider?.name ?? "—"}</Td>
            <Td className="whitespace-nowrap">
              {formatDate(b.startDate)}
              {b.endDate && b.endDate !== b.startDate && ` – ${formatDate(b.endDate)}`}
            </Td>
            <Td className="whitespace-nowrap">{formatMoney(b.amount, b.currency)}</Td>
            <Td>
              <Badge tone={statusTone(b.status)}>{BOOKING_STATUS_LABELS[b.status] ?? b.status}</Badge>
            </Td>
          </tr>
        ))}
      </DataTable>
      <Pagination page={page} totalPages={totalPages} total={total} basePath={ROUTES.adminBookings} query={params} />
    </div>
  );
}
