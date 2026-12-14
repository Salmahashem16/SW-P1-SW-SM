"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { guestsLabel } from "@/components/bookings/BookingBits";
import { CurrencyNote, Money } from "@/components/bookings/Currency";
import { TierList } from "@/components/bookings/PolicySummary";
import { useDebouncedQuote } from "@/components/bookings/useDebouncedQuote";
import { Alert, ErrorList } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/Loading";
import { Card, PageHeader } from "@/components/ui/PageHeader";
import { api, ApiError } from "@/lib/api";
import type { HotelBooking, HotelQuote } from "@/lib/booking-types";
import { PLATFORM_CURRENCY, formatDate } from "@/lib/format";
import type { AvailableRoom, HotelDetails } from "@/lib/hotel-types";
import { isValidDay } from "@/lib/hotel-types";
import { bookingPath, hotelPath, ROUTES } from "@/lib/routes";

const OBJECT_ID = /^[a-f\d]{24}$/i;
const MAX_CHILD_AGE = 17;

interface Selection {
  roomId: string;
  adults: number;
  children: number[];
}

/**
 * HTL-16: guests per room and a price summary for the rooms picked on the
 * hotel page, then hold them (HTL-18). Rooms are chosen from the hotel's free
 * rooms, and each child's age from a list; no ids or comma lists to type.
 */
export function HotelBookingForm() {
  const params = useSearchParams();
  const hotelId = params.get("hotelId") ?? "";
  const checkIn = params.get("checkIn") ?? "";
  const checkOut = params.get("checkOut") ?? "";
  const rooms = params.get("rooms") ?? params.get("roomId") ?? "";

  if (!OBJECT_ID.test(hotelId) || !isValidDay(checkIn) || !isValidDay(checkOut) || checkOut <= checkIn) {
    return (
      <EmptyState
        icon="🏨"
        title="Choose a hotel and dates first"
        message="Search for a hotel, pick your dates and rooms, then press Book selected rooms."
        action={<ButtonLink href={ROUTES.hotels}>Search hotels</ButtonLink>}
      />
    );
  }
  return <HotelForm key={`${hotelId}-${checkIn}-${checkOut}`} hotelId={hotelId} checkIn={checkIn} checkOut={checkOut} initialRooms={rooms} />;
}

function HotelForm({
  hotelId,
  checkIn,
  checkOut,
  initialRooms,
}: {
  hotelId: string;
  checkIn: string;
  checkOut: string;
  /** Comma-separated room ids picked on the hotel page. */
  initialRooms: string;
}) {
  const router = useRouter();
  const [hotel, setHotel] = useState<HotelDetails | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selections, setSelections] = useState<Selection[]>([]);
  const [missing, setMissing] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    api<HotelDetails>(`/hotels/${hotelId}?checkIn=${checkIn}&checkOut=${checkOut}`)
      .then((h) => {
        if (!alive) return;
        const free = new Map((h.availability?.rooms ?? []).map((r) => [r.id, r]));
        const initialRoomIds = [...new Set(initialRooms.split(",").filter((id) => OBJECT_ID.test(id)))];
        const picked = initialRoomIds.filter((id) => free.has(id));
        setHotel(h);
        setMissing(initialRoomIds.length - picked.length);
        setSelections(picked.map((roomId) => ({ roomId, adults: Math.min(2, free.get(roomId)!.maxOccupancy), children: [] })));
      })
      .catch((e: unknown) => {
        if (alive) setLoadError(e instanceof ApiError ? e.message : "Could not load the hotel");
      });
    return () => {
      alive = false;
    };
  }, [hotelId, checkIn, checkOut, initialRooms]);

  const rooms = hotel?.availability?.rooms ?? [];
  const roomById = new Map(rooms.map((r) => [r.id, r]));

  const roomErrors = selections.map((s) => {
    const room = roomById.get(s.roomId);
    const guests = s.adults + s.children.length;
    if (guests < 1) return "Add at least one guest to this room";
    if (room && guests > room.maxOccupancy) return `This room sleeps at most ${room.maxOccupancy}`;
    return null;
  });
  const totalAdults = selections.reduce((sum, s) => sum + s.adults, 0);
  const formError =
    selections.length === 0 ? "Select at least one room" : totalAdults < 1 ? "A reservation needs at least one adult" : null;
  const valid = !formError && roomErrors.every((e) => e === null);

  const { quote, error: quoteError, loading: quoteLoading } = useDebouncedQuote<HotelQuote>(
    "/hotel-bookings/quote",
    valid ? { hotelId, checkIn, checkOut, rooms: selections } : null,
  );

  const toggleRoom = (room: AvailableRoom) =>
    setSelections((list) =>
      list.some((s) => s.roomId === room.id)
        ? list.filter((s) => s.roomId !== room.id)
        : [...list, { roomId: room.id, adults: Math.min(list.length === 0 ? 2 : 1, room.maxOccupancy), children: [] }],
    );
  const patch = (roomId: string, change: (s: Selection) => Selection) =>
    setSelections((list) => list.map((s) => (s.roomId === roomId ? change(s) : s)));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setServerErrors([]);
    if (!valid) return;
    setSaving(true);
    try {
      const booking = await api<HotelBooking>("/hotel-bookings", {
        method: "POST",
        body: { hotelId, checkIn, checkOut, rooms: selections },
      });
      router.push(bookingPath("hotel", booking.id));
    } catch (err) {
      setServerErrors(err instanceof ApiError ? err.messages : ["Could not hold the rooms. Please try again."]);
      setSaving(false);
    }
  };

  if (loadError) {
    return (
      <div className="space-y-4">
        <Alert tone="error" title="This hotel can't be booked">
          {loadError}
        </Alert>
        <ButtonLink href={ROUTES.hotels} variant="secondary">
          Back to hotel search
        </ButtonLink>
      </div>
    );
  }
  if (!hotel) return <LoadingState label="Loading rooms…" />;
  if (!hotel.isActive) {
    return <Alert tone="warning" title="Not accepting bookings">This hotel is currently not accepting bookings.</Alert>;
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <div className="space-y-6">
        <PageHeader
          title={`Book ${hotel.name}`}
          description={
            <>
              {formatDate(checkIn)} – {formatDate(checkOut)} · {hotel.city}, {hotel.country} ·{" "}
              <Link href={hotelPath(hotelId, { checkIn, checkOut })} className="font-medium text-primary hover:underline">
                Change dates
              </Link>
            </>
          }
        />
        {missing > 0 && (
          <Alert tone="warning">
            {missing} of the rooms you picked {missing === 1 ? "is" : "are"} no longer free for these dates. Choose from the free rooms below.
          </Alert>
        )}

        <Card>
          <h2 className="mb-3 text-base font-semibold">Rooms</h2>
          {rooms.length === 0 ? (
            <p className="text-sm text-muted">No room is free for the whole stay. Try other dates.</p>
          ) : (
            <ul className="space-y-3">
              {rooms.map((room) => {
                const selection = selections.find((s) => s.roomId === room.id);
                const index = selections.findIndex((s) => s.roomId === room.id);
                return (
                  <li key={room.id} className={`rounded-xl border p-4 ${selection ? "border-primary ring-2 ring-primary/20" : "border-border"}`}>
                    <label className="flex cursor-pointer items-start gap-3">
                      <input type="checkbox" className="mt-1 h-4 w-4 accent-primary" checked={Boolean(selection)} onChange={() => toggleRoom(room)} />
                      <span className="flex flex-1 flex-wrap justify-between gap-2 text-sm">
                        <span>
                          <span className="block font-semibold">
                            {room.type} <span className="font-normal text-muted">· Room {room.name}</span>
                          </span>
                          <span className="block text-muted">
                            {room.beds} bed{room.beds === 1 ? "" : "s"} · sleeps up to {room.maxOccupancy}
                          </span>
                        </span>
                        <span className="text-right">
                          <Money amount={room.totalPrice} currency={PLATFORM_CURRENCY} className="font-semibold" />
                          <span className="block text-xs text-muted">
                            <Money amount={room.pricePerNight} currency={PLATFORM_CURRENCY} inline approxClassName="hidden" /> / night
                          </span>
                        </span>
                      </span>
                    </label>
                    {selection && (
                      <GuestPicker
                        room={room}
                        selection={selection}
                        error={submitted || selection.adults + selection.children.length > room.maxOccupancy ? roomErrors[index] : null}
                        onChange={(change) => patch(room.id, change)}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        {submitted && formError && <Alert tone="warning">{formError}</Alert>}
      </div>

      <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        <Card>
          <h2 className="text-lg font-semibold">Price summary</h2>
          {!valid && !quote && <p className="mt-3 text-sm text-muted">Select rooms and guests to see the total.</p>}
          {valid && quoteLoading && !quote && <p className="mt-3 text-sm text-muted">Calculating…</p>}
          {quoteError && (
            <div className="mt-3">
              <Alert tone="error">{quoteError}</Alert>
            </div>
          )}
          {quote && (
            <div className={`mt-3 space-y-3 text-sm ${quoteLoading ? "opacity-60" : ""}`}>
              <ul className="space-y-2">
                {quote.rooms.map((r) => (
                  <li key={r.roomId} className="flex justify-between gap-2">
                    <span>
                      <span className="font-medium">Room {r.name}</span>
                      <span className="block text-xs text-muted">
                        <Money amount={r.pricePerNight} currency={quote.currency} inline approxClassName="hidden" /> × {quote.nights} night
                        {quote.nights === 1 ? "" : "s"} · {guestsLabel(r.adults, r.children)}
                      </span>
                    </span>
                    <Money amount={r.subtotal} currency={quote.currency} approxClassName="hidden" />
                  </li>
                ))}
              </ul>
              <div className="flex items-baseline justify-between border-t border-border pt-3">
                <span className="font-semibold">Total</span>
                <Money amount={quote.totalAmount} currency={quote.currency} className="text-right text-xl font-bold" />
              </div>
              <div className="text-xs text-muted">
                <p className="font-medium text-foreground">If you cancel</p>
                <TierList tiers={quote.cancellationTiers} />
              </div>
              <CurrencyNote />
            </div>
          )}
          <ErrorList messages={serverErrors} />
          <Button type="submit" className="mt-4 w-full" loading={saving} disabled={Boolean(quoteError)}>
            Hold rooms &amp; continue to payment
          </Button>
          <p className="mt-2 text-xs text-muted">
            Rooms are held for {quote?.holdMinutes ?? 10} minutes while you review the policies and pay. Nothing is charged yet.
          </p>
        </Card>
      </aside>
    </form>
  );
}

function GuestPicker({
  room,
  selection,
  error,
  onChange,
}: {
  room: AvailableRoom;
  selection: Selection;
  error: string | null;
  onChange: (change: (s: Selection) => Selection) => void;
}) {
  const guests = selection.adults + selection.children.length;
  const full = guests >= room.maxOccupancy;
  return (
    <div className="mt-4 space-y-3 border-t border-border pt-4 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-20 font-medium">Adults</span>
        <Stepper
          label={`Adults in room ${room.name}`}
          value={selection.adults}
          min={0}
          max={room.maxOccupancy - selection.children.length}
          onChange={(adults) => onChange((s) => ({ ...s, adults }))}
        />
      </div>
      <div className="flex flex-wrap items-start gap-3">
        <span className="w-20 pt-1.5 font-medium">Children</span>
        <div className="flex flex-1 flex-wrap items-center gap-2">
          {selection.children.map((age, i) => (
            <span key={i} className="inline-flex items-center gap-1 rounded-lg border border-border bg-white pl-2">
              <label className="sr-only" htmlFor={`age-${room.id}-${i}`}>
                Age of child {i + 1}
              </label>
              <select
                id={`age-${room.id}-${i}`}
                className="bg-transparent py-1 text-sm"
                value={age}
                onChange={(e) => onChange((s) => ({ ...s, children: s.children.map((a, j) => (j === i ? Number(e.target.value) : a)) }))}
              >
                {Array.from({ length: MAX_CHILD_AGE + 1 }, (_, a) => (
                  <option key={a} value={a}>
                    {a === 0 ? "Under 1" : `${a} yr${a === 1 ? "" : "s"}`}
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-label={`Remove child ${i + 1}`}
                className="px-2 py-1 text-muted hover:text-danger"
                onClick={() => onChange((s) => ({ ...s, children: s.children.filter((_, j) => j !== i) }))}
              >
                ✕
              </button>
            </span>
          ))}
          <Button variant="secondary" size="sm" disabled={full} onClick={() => onChange((s) => ({ ...s, children: [...s.children, 8] }))}>
            Add child
          </Button>
        </div>
      </div>
      <p className={error ? "text-danger" : "text-muted"} role={error ? "alert" : undefined}>
        {error ?? `${guests} of ${room.maxOccupancy} guests. Children are aged 0–${MAX_CHILD_AGE}.`}
      </p>
    </div>
  );
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <span className="inline-flex items-center rounded-lg border border-border bg-white" role="group" aria-label={label}>
      <button type="button" className="px-3 py-1 text-lg disabled:opacity-40" aria-label="Fewer" disabled={value <= min} onClick={() => onChange(value - 1)}>
        −
      </button>
      <span className="min-w-8 text-center font-semibold" aria-live="polite">
        {value}
      </span>
      <button type="button" className="px-3 py-1 text-lg disabled:opacity-40" aria-label="More" disabled={value >= max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </span>
  );
}
