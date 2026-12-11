import { Suspense } from "react";

import { DataTable, Td } from "@/components/admin/DataTable";
import { FilterBar } from "@/components/admin/FilterBar";
import { ApiErrorState } from "@/components/auth/Protected";
import { Badge, statusTone } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/Loading";
import { Pagination } from "@/components/ui/Pagination";
import { BOOKING_STATUS_LABELS, formatDate, formatMoney } from "@/lib/format";
import type { HotelReservation } from "@/lib/hotel-types";
import { ROUTES } from "@/lib/routes";
import { serverApi, toQuery } from "@/lib/server-api";
import { BOOKING_STATUSES } from "@/lib/types";
import type { Paginated } from "@/lib/types";
import { moderatorHotelId } from "../moderator-hotel";

export const metadata = { title: "Reservations" };

type Search = Record<string, string | string[] | undefined>;

const BASE_PATH = `${ROUTES.hotelDashboard}/reservations`;

/** HTL-22: reservations for the moderator's hotel (guest, dates, status). */
export default function HotelReservationsPage({ searchParams }: { searchParams: Promise<Search> }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <FilterBar
        filters={[
          {
            name: "status",
            label: "Status",
            type: "select",
            options: BOOKING_STATUSES.map((s) => ({ value: s, label: BOOKING_STATUS_LABELS[s] })),
          },
          { name: "from", label: "Staying after", type: "date" },
          { name: "to", label: "Staying before", type: "date" },
        ]}
      />
      <ReservationsTable searchParams={searchParams} />
    </Suspense>
  );
}

function guestsLabel(rooms: HotelReservation["rooms"]): string {
  const adults = rooms.reduce((sum, r) => sum + (r.adults ?? 0), 0);
  const children = rooms.reduce((sum, r) => sum + r.children.length, 0);
  return `${adults} adult${adults === 1 ? "" : "s"}${children ? `, ${children} child${children === 1 ? "" : "ren"}` : ""}`;
}

async function ReservationsTable({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const hotelId = await moderatorHotelId();
  if (!hotelId) return null;

  const result = await serverApi<Paginated<HotelReservation>>(
    `/hotels/${hotelId}/reservations${toQuery(params, ["status", "from", "to", "page"])}`,
  );
  if (!result.ok) return <ApiErrorState result={result} />;
  const { items, page, totalPages, total } = result.data;

  if (items.length === 0) {
    return <EmptyState icon="🧾" title="No reservations" message="No reservations match these filters yet." />;
  }

  return (
    <div className="space-y-4">
      <DataTable head={["Reference", "Guest", "Rooms", "Guests", "Check-in", "Check-out", "Total", "Status"]} caption="Reservations">
        {items.map((r) => (
          <tr key={r.id}>
            <Td className="font-mono text-xs">{r.bookingReference ?? "—"}</Td>
            <Td>
              {r.guest ? (
                <>
                  <span className="font-medium">{r.guest.name}</span>
                  <span className="block text-xs text-muted">{r.guest.email}</span>
                </>
              ) : (
                "—"
              )}
            </Td>
            <Td>{r.rooms.map((room) => room.name ?? "Removed room").join(", ")}</Td>
            <Td>{guestsLabel(r.rooms)}</Td>
            <Td>{formatDate(r.checkIn)}</Td>
            <Td>{formatDate(r.checkOut)}</Td>
            <Td>{formatMoney(r.totalAmount, r.currency)}</Td>
            <Td>
              <Badge tone={statusTone(r.status)}>{BOOKING_STATUS_LABELS[r.status] ?? r.status}</Badge>
            </Td>
          </tr>
        ))}
      </DataTable>
      <Pagination page={page} totalPages={totalPages} total={total} basePath={BASE_PATH} query={params} />
    </div>
  );
}
