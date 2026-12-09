import { Suspense } from "react";

import { FilterBar } from "@/components/admin/FilterBar";
import { ApiErrorState } from "@/components/auth/Protected";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/Loading";
import type { AvailabilityCalendar, DayStatus } from "@/lib/hotel-types";
import { addDaysIso, DAY_PATTERN } from "@/lib/hotel-types";
import { serverApi } from "@/lib/server-api";
import { moderatorHotelId } from "../moderator-hotel";

export const metadata = { title: "Room calendar" };

type Search = Record<string, string | string[] | undefined>;

const DEFAULT_NIGHTS = 14;

const CELL: Record<DayStatus["status"], { className: string; short: string }> = {
  Available: { className: "bg-success/15 text-success-dark", short: "A" },
  Booked: { className: "bg-primary/15 text-primary-dark", short: "B" },
  Blocked: { className: "bg-warning/20 text-warning-dark", short: "X" },
  Unavailable: { className: "bg-surface text-muted", short: "–" },
};

/** HTL-08: each room's status per night for a chosen range (max 62 nights). */
export default function HotelCalendarPage({ searchParams }: { searchParams: Promise<Search> }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <FilterBar
        filters={[
          { name: "from", label: "From", type: "date" },
          { name: "to", label: "To (not included)", type: "date" },
        ]}
      />
      <CalendarContent searchParams={searchParams} />
    </Suspense>
  );
}

async function CalendarContent({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const hotelId = await moderatorHotelId();
  if (!hotelId) return null;

  const pick = (key: string) => {
    const value = params[key];
    const single = Array.isArray(value) ? value[0] : value;
    return single && DAY_PATTERN.test(single) ? single : undefined;
  };
  const from = pick("from") ?? new Date().toISOString().slice(0, 10);
  const to = pick("to") ?? addDaysIso(from, DEFAULT_NIGHTS);

  const result = await serverApi<AvailabilityCalendar>(
    `/hotels/${hotelId}/availability?from=${from}&to=${to}`,
  );
  if (!result.ok) return <ApiErrorState result={result} />;
  const { rooms } = result.data;

  if (rooms.length === 0) {
    return <EmptyState icon="📅" title="No rooms yet" message="Add a room in the Rooms tab first." />;
  }

  const days = rooms[0].days.map((d) => d.date);

  return (
    <div className="space-y-3">
      <ul className="flex flex-wrap gap-3 text-xs" aria-label="Legend">
        {(Object.keys(CELL) as DayStatus["status"][]).map((status) => (
          <li key={status} className="flex items-center gap-1">
            <span className={`inline-flex h-5 w-5 items-center justify-center rounded font-semibold ${CELL[status].className}`}>
              {CELL[status].short}
            </span>
            {status === "Unavailable" ? "Not bookable / deactivated" : status}
          </li>
        ))}
      </ul>
      <div className="overflow-x-auto rounded-xl border border-border bg-white">
        <table className="text-center text-xs">
          <caption className="sr-only">Room status per night</caption>
          <thead className="bg-surface text-muted">
            <tr>
              <th scope="col" className="sticky left-0 bg-surface px-3 py-2 text-left">
                Room
              </th>
              {days.map((day) => {
                const d = new Date(`${day}T00:00:00Z`);
                return (
                  <th key={day} scope="col" className="px-1 py-2 font-medium">
                    <span className="block">{d.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })}</span>
                    <span className="block">{d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" })}</span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rooms.map((room) => (
              <tr key={room.id}>
                <th scope="row" className="sticky left-0 bg-white px-3 py-2 text-left font-medium whitespace-nowrap">
                  {room.name}
                  <span className="block font-normal text-muted">
                    {room.type}
                    {!room.isActive && " · deactivated"}
                  </span>
                </th>
                {room.days.map((day) => {
                  const label =
                    day.status === "Booked"
                      ? `Booked${day.bookingReference ? ` (${day.bookingReference})` : " (awaiting payment)"}`
                      : day.status;
                  return (
                    <td key={day.date} className="p-0.5">
                      <span
                        title={`${room.name}, ${day.date}: ${label}`}
                        className={`flex h-9 min-w-9 items-center justify-center rounded px-1 font-semibold ${CELL[day.status].className}`}
                      >
                        <span aria-hidden="true">
                          {day.status === "Booked" ? (day.bookingReference ?? "Hold") : CELL[day.status].short}
                        </span>
                        <span className="sr-only">{label}</span>
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted">Booked nights show the reservation reference. Up to 62 nights at a time.</p>
    </div>
  );
}
