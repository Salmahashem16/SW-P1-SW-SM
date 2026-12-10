import Link from "next/link";

import { formatMoney } from "@/lib/format";
import type { HotelSearchItem } from "@/lib/hotel-types";
import { HOTEL_CURRENCY } from "@/lib/hotel-types";
import { hotelPath } from "@/lib/routes";

export function Stars({ count }: { count: number | null }) {
  if (!count) return null;
  return (
    <span className="text-warning" aria-label={`${count} star hotel`} title={`${count} star hotel`}>
      {"★".repeat(count)}
    </span>
  );
}

export function RatingSummary({ average, count }: { average: number | null; count: number }) {
  if (average === null || count === 0) return <span className="text-sm text-muted">No ratings yet</span>;
  return (
    <span className="inline-flex items-center gap-1 text-sm">
      <span className="rounded-md bg-primary px-1.5 py-0.5 text-xs font-bold text-white">{average.toFixed(1)}</span>
      <span className="text-muted">
        / 5 · {count} rating{count === 1 ? "" : "s"}
      </span>
    </span>
  );
}

/** One search result (HTL-11), linking to the hotel page with the same stay. */
export function HotelCard({ hotel, checkIn, checkOut, nights }: { hotel: HotelSearchItem; checkIn: string; checkOut: string; nights: number }) {
  return (
    <article className="flex flex-col overflow-hidden rounded-xl border border-border bg-white sm:flex-row">
      {hotel.photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- served by the backend uploads folder
        <img src={hotel.photo} alt={hotel.name} loading="lazy" className="h-48 w-full object-cover sm:h-auto sm:w-56" />
      ) : (
        <div className="flex h-48 w-full items-center justify-center bg-surface text-4xl sm:h-auto sm:w-56" aria-hidden>
          🏨
        </div>
      )}
      <div className="flex flex-1 flex-col gap-2 p-4 sm:flex-row sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">
            <Link href={hotelPath(hotel.id, { checkIn, checkOut })} className="hover:text-primary hover:underline">
              {hotel.name}
            </Link>{" "}
            <Stars count={hotel.starClass} />
          </h2>
          <p className="text-sm text-muted">
            {hotel.address ? `${hotel.address}, ` : ""}
            {hotel.city}, {hotel.country}
          </p>
          <RatingSummary average={hotel.ratingAverage} count={hotel.ratingCount} />
          {hotel.amenities.length > 0 && (
            <ul className="flex flex-wrap gap-1 pt-1" aria-label="Amenities">
              {hotel.amenities.slice(0, 5).map((a) => (
                <li key={a} className="rounded-full bg-surface px-2 py-0.5 text-xs">
                  {a}
                </li>
              ))}
              {hotel.amenities.length > 5 && <li className="px-1 text-xs text-muted">+{hotel.amenities.length - 5} more</li>}
            </ul>
          )}
        </div>
        <div className="flex flex-col items-start gap-1 sm:items-end sm:text-right">
          <p className="text-xs text-muted">from</p>
          <p className="text-xl font-bold">{formatMoney(hotel.minPricePerNight, HOTEL_CURRENCY)}</p>
          <p className="text-xs text-muted">per night · {nights} night{nights === 1 ? "" : "s"}</p>
          <p className="text-xs text-success-dark">
            {hotel.freeRooms} room{hotel.freeRooms === 1 ? "" : "s"} free
          </p>
          <Link
            href={hotelPath(hotel.id, { checkIn, checkOut })}
            className="mt-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-dark"
          >
            See rooms
          </Link>
        </div>
      </div>
    </article>
  );
}
