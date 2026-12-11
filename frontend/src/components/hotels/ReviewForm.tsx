"use client";

import { useState } from "react";
import type { FormEvent } from "react";

import { ErrorList } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextAreaField } from "@/components/ui/FormField";
import { api, ApiError } from "@/lib/api";
import type { Review } from "@/lib/hotel-types";

const MAX_COMMENT = 1000;

/**
 * HTL-23: rate a Completed reservation (1-5) with an optional review
 * (max 1000 characters), or edit your existing review. Reusable anywhere a
 * Completed reservation is shown (e.g. Member 5's My bookings).
 */
export function ReviewForm({
  bookingId,
  review,
  onSaved,
  onCancel,
}: {
  bookingId: string;
  review?: Pick<Review, "id" | "rating" | "comment"> | null;
  onSaved: (review: Review) => void;
  onCancel?: () => void;
}) {
  const [rating, setRating] = useState(review?.rating ?? 0);
  const [comment, setComment] = useState(review?.comment ?? "");
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const problems: string[] = [];
    if (rating < 1 || rating > 5) problems.push("Choose a rating from 1 to 5 stars");
    if (comment.length > MAX_COMMENT) problems.push(`Review must be at most ${MAX_COMMENT} characters`);
    setErrors(problems);
    if (problems.length) return;

    setBusy(true);
    try {
      const body = { rating, comment: comment.trim() };
      const saved = review
        ? await api<Review>(`/reviews/${review.id}`, { method: "PATCH", body })
        : await api<Review>(`/hotel-bookings/${bookingId}/review`, { method: "POST", body });
      onSaved(saved);
    } catch (error) {
      setErrors(error instanceof ApiError ? error.messages : ["Something went wrong. Please try again."]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <ErrorList messages={errors} />
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Your rating</legend>
        <div className="flex gap-1" role="radiogroup" aria-label="Rating">
          {[1, 2, 3, 4, 5].map((value) => (
            <label key={value} className="cursor-pointer">
              <input
                type="radio"
                name={`rating-${bookingId}`}
                value={value}
                checked={rating === value}
                onChange={() => setRating(value)}
                className="sr-only"
              />
              <span
                aria-hidden
                className={`text-3xl leading-none ${value <= rating ? "text-warning" : "text-border"} hover:text-warning`}
              >
                ★
              </span>
              <span className="sr-only">
                {value} star{value === 1 ? "" : "s"}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <TextAreaField
        label="Your review (optional)"
        rows={3}
        maxLength={MAX_COMMENT}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        hint={`${comment.length}/${MAX_COMMENT}`}
      />
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" loading={busy}>
          {review ? "Save review" : "Submit review"}
        </Button>
      </div>
    </form>
  );
}
