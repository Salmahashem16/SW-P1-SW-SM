"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";

import { Button, ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatMoney } from "@/lib/format";
import type { AvailableRooms } from "@/lib/hotel-types";
import { HOTEL_CURRENCY } from "@/lib/hotel-types";
import { newHotelBookingPath } from "@/lib/routes";

/**
 * HTL-15: every room free for the stay (type, beds, max guests, price per
 * night and total), and select one or more to book. The selection is kept
 * in the URL (?rooms=id1,id2) next to checkIn/checkOut, and "Book selected
 * rooms" carries it to the booking step (HTL-16, Member 5).
 */
export function RoomPicker({ availability }: { availability: AvailableRooms }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { rooms, nights, hotelId, checkIn, checkOut } = availability;

  const selected = useMemo(() => {
    const ids = new Set((params.get("rooms") ?? "").split(",").filter(Boolean));
    return rooms.filter((r) => ids.has(r.id));
  }, [params, rooms]);

  const toggle = (id: string) => {
    const ids = new Set(selected.map((r) => r.id));
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    const next = new URLSearchParams(params.toString());
    if (ids.size) next.set("rooms", [...ids].join(","));
    else next.delete("rooms");
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  if (rooms.length === 0) {
    return <EmptyState icon="🛏" title="No free rooms" message="No room is free for the whole stay. Try other dates." />;
  }

  const total = selected.reduce((sum, r) => sum + r.totalPrice, 0);
  const capacity = selected.reduce((sum, r) => sum + r.maxOccupancy, 0);

  return (
    <div className="space-y-4">
      <ul className="grid gap-3 md:grid-cols-2">
        {rooms.map((room) => {
          const isSelected = selected.some((r) => r.id === room.id);
          return (
            <li key={room.id}>
              <label
                className={`flex cursor-pointer items-start gap-3 rounded-xl border bg-white p-4 ${
                  isSelected ? "border-primary ring-2 ring-primary/30" : "border-border hover:border-primary/50"
                }`}
              >
                <input type="checkbox" className="mt-1 h-4 w-4 accent-primary" checked={isSelected} onChange={() => toggle(room.id)} />
                <span className="flex flex-1 flex-wrap justify-between gap-2">
                  <span>
                    <span className="block font-semibold">
                      {room.type} <span className="font-normal text-muted">· Room {room.name}</span>
                    </span>
                    <span className="block text-sm text-muted">
                      {room.beds} bed{room.beds === 1 ? "" : "s"} · up to {room.maxOccupancy} guest{room.maxOccupancy === 1 ? "" : "s"}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block font-semibold">{formatMoney(room.totalPrice, HOTEL_CURRENCY)}</span>
                    <span className="block text-xs text-muted">
                      {formatMoney(room.pricePerNight, HOTEL_CURRENCY)} × {nights} night{nights === 1 ? "" : "s"}
                    </span>
                  </span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>

      <div className="sticky bottom-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-white p-4 shadow-sm" aria-live="polite">
        {selected.length === 0 ? (
          <p className="text-sm text-muted">Select one or more rooms to book them together.</p>
        ) : (
          <p className="text-sm">
            <span className="font-semibold">
              {selected.length} room{selected.length === 1 ? "" : "s"}
            </span>{" "}
            · up to {capacity} guests · {nights} night{nights === 1 ? "" : "s"} ·{" "}
            <span className="font-semibold">{formatMoney(total, HOTEL_CURRENCY)}</span> total
          </p>
        )}
        {selected.length === 0 ? (
          <Button disabled>Book selected rooms</Button>
        ) : (
          <ButtonLink href={newHotelBookingPath({ hotelId, checkIn, checkOut, roomIds: selected.map((r) => r.id) })}>
            Book selected rooms
          </ButtonLink>
        )}
      </div>
    </div>
  );
}
