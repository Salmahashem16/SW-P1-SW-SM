import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";

import { ApiErrorState } from "@/components/auth/Protected";
import { RatingSummary, Stars } from "@/components/hotels/HotelCard";
import { HotelReviews } from "@/components/hotels/HotelReviews";
import { RoomPicker } from "@/components/hotels/RoomPicker";
import { StayDatesForm } from "@/components/hotels/StayDatesForm";
import { Alert } from "@/components/ui/Alert";
import { LoadingState } from "@/components/ui/Loading";
import { Card } from "@/components/ui/PageHeader";
import { formatDate } from "@/lib/format";
import { getHotelForMetadata } from "@/lib/hotel-cache";
import type { HotelDetails, ReviewList } from "@/lib/hotel-types";
import { DAY_PATTERN, describeTiers, stayDatesError } from "@/lib/hotel-types";
import { ROUTES } from "@/lib/routes";
import { serverApi } from "@/lib/server-api";

type Params = Promise<{ id: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  const hotel = await getHotelForMetadata(id).catch(() => null);
  if (!hotel) return { title: "Hotel", robots: { index: false } };
  const description = (hotel.description || `Hotel in ${hotel.city}, ${hotel.country}.`).replace(/\s+/g, " ").slice(0, 160);
  return {
    title: `${hotel.name}, ${hotel.city}`,
    description,
    openGraph: {
      title: hotel.name,
      description,
      images: hotel.photos[0] ? [hotel.photos[0].url] : undefined,
    },
  };
}

/**
 * HTL-02 hotel page, HTL-15 free rooms for the chosen dates, HTL-24 reviews,
 * HTL-23 your own review. Dynamic SSR, like the other search-driven pages in
 * section 9: free rooms depend on the dates in the URL and on live bookings.
 * Picking rooms and reviewing are Client Components.
 */
export default function HotelPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  return (
    <>
      <Link href={ROUTES.hotels} className="text-sm font-medium text-primary hover:underline">
        ← Back to hotel search
      </Link>
      <Suspense fallback={<LoadingState label="Loading hotel…" />}>
        <HotelContent params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

async function HotelContent({ params, searchParams }: { params: Params; searchParams: Search }) {
  // Request time: the date checks below read today's date.
  await connection();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!/^[a-f0-9]{24}$/i.test(id)) notFound();

  const checkIn = first(query.checkIn);
  const checkOut = first(query.checkOut);
  const hasDates = Boolean(checkIn && checkOut && DAY_PATTERN.test(checkIn) && DAY_PATTERN.test(checkOut));
  // Bad dates would fail the whole request, so only send valid ones.
  const datesError = hasDates ? stayDatesError(checkIn!, checkOut!) : null;
  const stay = hasDates && !datesError ? `?checkIn=${checkIn}&checkOut=${checkOut}` : "";

  const [result, reviews] = await Promise.all([
    serverApi<HotelDetails>(`/hotels/${id}${stay}`),
    serverApi<ReviewList>(`/hotels/${id}/reviews?page=1`),
  ]);
  if (!result.ok) {
    if (result.status === 404) notFound();
    return <ApiErrorState result={result} />;
  }
  const hotel = result.data;
  const [cover, ...morePhotos] = hotel.photos;

  return (
    <article className="mt-4 space-y-8">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold sm:text-3xl">
          {hotel.name} <Stars count={hotel.starClass} />
        </h1>
        <p className="text-muted">
          {hotel.address}, {hotel.city}, {hotel.country}
        </p>
        <RatingSummary average={hotel.ratingAverage} count={hotel.ratingCount} />
      </header>

      {cover && (
        <div className="grid gap-2 sm:grid-cols-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- served by the backend uploads folder */}
          <img src={cover.url} alt={`${hotel.name}, photo 1`} className="h-72 w-full rounded-xl object-cover sm:col-span-4 sm:h-96" />
          {morePhotos.map((photo, i) => (
            // eslint-disable-next-line @next/next/no-img-element -- served by the backend uploads folder
            <img key={photo.id} src={photo.url} alt={`${hotel.name}, photo ${i + 2}`} loading="lazy" className="aspect-[4/3] w-full rounded-lg object-cover" />
          ))}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {hotel.description && (
            <section aria-labelledby="about">
              <h2 id="about" className="mb-2 text-lg font-semibold">
                About
              </h2>
              <p className="whitespace-pre-line">{hotel.description}</p>
            </section>
          )}
          {hotel.amenities.length > 0 && (
            <section aria-labelledby="amenities">
              <h2 id="amenities" className="mb-2 text-lg font-semibold">
                Amenities
              </h2>
              <ul className="flex flex-wrap gap-2">
                {hotel.amenities.map((a) => (
                  <li key={a} className="rounded-full bg-surface px-3 py-1 text-sm">
                    {a}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <Card className="h-fit space-y-4">
          <section aria-labelledby="times">
            <h2 id="times" className="font-semibold">
              Check-in and check-out
            </h2>
            <p className="text-sm">Check-in from {hotel.checkInTime}</p>
            <p className="text-sm">Check-out until {hotel.checkOutTime}</p>
          </section>
          <section aria-labelledby="cancellation">
            <h2 id="cancellation" className="font-semibold">
              Cancellation policy
            </h2>
            <ul className="list-inside list-disc text-sm">
              {describeTiers(hotel.cancellationTiers).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
        </Card>
      </div>

      <section aria-labelledby="rooms" className="space-y-4">
        <h2 id="rooms" className="text-xl font-semibold">
          Rooms
        </h2>
        {!hotel.isActive ? (
          <Alert tone="warning" title="Not accepting bookings">
            This hotel is currently not accepting bookings.
          </Alert>
        ) : (
          <>
            <StayDatesForm checkIn={checkIn} checkOut={checkOut} />
            {datesError && <Alert tone="warning">{datesError}</Alert>}
            {hotel.availability ? (
              <>
                <p className="text-sm text-muted">
                  Free from {formatDate(hotel.availability.checkIn)} to {formatDate(hotel.availability.checkOut)} ({hotel.availability.nights} night
                  {hotel.availability.nights === 1 ? "" : "s"}).
                </p>
                <RoomPicker availability={hotel.availability} />
                <div className="space-y-2 rounded-xl border p-4">
                  <h3 className="font-semibold">Book an available room</h3>
                  {hotel.availability.rooms.map(room => (
                    <div key={room.id} className="flex flex-wrap items-center justify-between gap-2 border-t py-2">
                      <span>{room.name} · {room.totalPrice.toFixed(2)} USD total</span>
                      <Link className="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700"
                        href={`/bookings?hotelId=${encodeURIComponent(hotel.id)}&roomId=${encodeURIComponent(room.id)}&checkIn=${encodeURIComponent(hotel.availability!.checkIn)}&checkOut=${encodeURIComponent(hotel.availability!.checkOut)}`}>
                        Reserve room
                      </Link>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              !datesError && <p className="text-sm text-muted">Choose your dates to see which rooms are free and the total price.</p>
            )}
          </>
        )}
      </section>

      <section aria-labelledby="reviews" className="space-y-4">
        <h2 id="reviews" className="text-xl font-semibold">
          Guest reviews
        </h2>
        {reviews.ok ? <HotelReviews hotelId={hotel.id} initial={reviews.data} /> : <ApiErrorState result={reviews} />}
      </section>
    </article>
  );
}
