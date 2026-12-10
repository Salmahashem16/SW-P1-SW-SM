"use client";

import { useCallback, useEffect, useState } from "react";

import { useAuth } from "@/components/auth/AuthProvider";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Pagination } from "@/components/ui/Pagination";
import { ReportButton } from "@/components/ui/ReportButton";
import { useToast } from "@/components/ui/Toast";
import { api, ApiError } from "@/lib/api";
import { formatDate } from "@/lib/format";
import type { MyHotelBooking, MyReview, ReviewList } from "@/lib/hotel-types";
import type { Paginated } from "@/lib/types";
import { RatingSummary } from "./HotelCard";
import { ReviewForm } from "./ReviewForm";

/**
 * HTL-24: average rating, number of ratings and reviews (newest first,
 * paginated). HTL-23: a registered user rates, edits or deletes their own
 * review for each Completed stay at this hotel.
 */
export function HotelReviews({ hotelId, initial }: { hotelId: string; initial: ReviewList }) {
  const [data, setData] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (page: number) => {
      try {
        setData(await api<ReviewList>(`/hotels/${hotelId}/reviews?page=${page}`));
        setError(null);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "Could not load reviews");
      }
    },
    [hotelId],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <RatingSummary average={data.ratingAverage} count={data.ratingCount} />
      </div>

      <MyStays hotelId={hotelId} onChange={() => load(1)} />

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {data.items.length === 0 ? (
        <EmptyState icon="💬" title="No reviews yet" message="Guests can review the hotel after their stay." />
      ) : (
        <ul className="space-y-3">
          {data.items.map((review) => (
            <li key={review.id} className="rounded-xl border border-border bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium">
                  {review.author?.name ?? "Former guest"}{" "}
                  <span className="text-warning" aria-label={`${review.rating} out of 5`}>
                    {"★".repeat(review.rating)}
                    <span className="text-border">{"★".repeat(5 - review.rating)}</span>
                  </span>
                </p>
                <p className="text-xs text-muted">
                  {formatDate(review.createdAt)}
                  {review.updatedAt !== review.createdAt && " · edited"}
                </p>
              </div>
              {review.comment && <p className="mt-2 whitespace-pre-line text-sm">{review.comment}</p>}
              <div className="mt-2">
                <ReportButton targetType="review" targetId={review.id} authorId={review.userId} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPageChange={load} />
    </div>
  );
}

type Stay = MyHotelBooking & { review: MyReview["review"] };

/** HTL-23: the signed-in user's Completed stays at this hotel and their reviews. */
function MyStays({ hotelId, onChange }: { hotelId: string; onChange: () => void }) {
  const { user } = useAuth();
  const toast = useToast();
  const [stays, setStays] = useState<Stay[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Stay | null>(null);
  const isGuestUser = user?.role === "registeredUser";

  const refresh = useCallback(async () => {
    try {
      // Member 5's "my reservations" list (HTL-20), read-only.
      const past = await api<Paginated<MyHotelBooking>>("/hotel-bookings?group=past&limit=50");
      const completed = past.items.filter((b) => b.status === "completed" && b.hotel.id === hotelId);
      const withReviews = await Promise.all(
        completed.map(async (b) => ({ ...b, review: (await api<MyReview>(`/hotel-bookings/${b.id}/review`)).review })),
      );
      setStays(withReviews);
    } catch {
      setStays([]); // Reviewing is optional; the public list still works.
    }
  }, [hotelId]);

  useEffect(() => {
    if (!isGuestUser) return;
    // Loads after hydration; setState happens after the awaits.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [isGuestUser, refresh]);

  if (!isGuestUser || !stays || stays.length === 0) return null;

  const afterChange = async (message: string) => {
    toast.success(message);
    setEditing(null);
    await refresh();
    onChange();
  };

  return (
    <section aria-labelledby="my-stays" className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
      <h3 id="my-stays" className="font-semibold">
        Your stays here
      </h3>
      <ul className="space-y-3">
        {stays.map((stay) => (
          <li key={stay.id} className="rounded-lg bg-white p-3">
            <p className="text-sm">
              <span className="font-medium">{stay.bookingReference ?? "Reservation"}</span> · {formatDate(stay.checkIn)} – {formatDate(stay.checkOut)}
            </p>
            {stay.review && editing !== stay.id ? (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm">
                  You rated <span className="text-warning">{"★".repeat(stay.review.rating)}</span>
                  {stay.review.comment && <span className="text-muted"> · “{stay.review.comment.slice(0, 80)}{stay.review.comment.length > 80 ? "…" : ""}”</span>}
                  {stay.review.hidden && (
                    <>
                      {" "}
                      <Badge tone="warning">Hidden by a moderator</Badge>
                    </>
                  )}
                </p>
                <span className="flex gap-1">
                  <Button size="sm" variant="secondary" onClick={() => setEditing(stay.id)}>
                    Edit
                  </Button>
                  <Button size="sm" variant="ghost" className="text-danger" onClick={() => setDeleting(stay)}>
                    Delete
                  </Button>
                </span>
              </div>
            ) : stay.review || editing === stay.id ? (
              <div className="mt-2">
                <ReviewForm
                  bookingId={stay.id}
                  review={stay.review}
                  onCancel={() => setEditing(null)}
                  onSaved={() => afterChange("Review saved")}
                />
              </div>
            ) : (
              <div className="mt-2 flex items-center justify-between gap-2">
                <p className="text-sm text-muted">How was your stay?</p>
                <Button size="sm" onClick={() => setEditing(stay.id)}>
                  Rate your stay
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={deleting !== null}
        title="Delete your review?"
        message="Your rating will be removed from the hotel's average. You can review this stay again later."
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!deleting?.review) return;
          await api(`/reviews/${deleting.review.id}`, { method: "DELETE" });
          await afterChange("Review deleted");
        }}
        onClose={() => setDeleting(null)}
      />
    </section>
  );
}
