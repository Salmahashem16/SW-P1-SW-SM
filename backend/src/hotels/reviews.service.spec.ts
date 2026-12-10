import { NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';

import type { AuthUser } from '../auth/auth.types';
import { ReviewsService } from './reviews.service';

/** Minimal chainable stand-in for a Mongoose query. */
const query = <T>(result: T) => {
  const chain = {
    select: () => chain,
    lean: () => chain,
    exec: () => Promise.resolve(result),
  };
  return chain;
};

const user: AuthUser = {
  userId: new Types.ObjectId().toHexString(),
  email: 'guest@example.com',
  role: 'registeredUser',
  mustChangePassword: false,
  providerType: null,
  providerId: null,
};

function setup(booking: unknown, review: unknown) {
  const bookingModel = { findById: jest.fn(() => query(booking)) };
  const reviewModel = { findOne: jest.fn(() => query(review)) };
  const service = new ReviewsService(
    reviewModel as never,
    {} as never,
    bookingModel as never,
  );
  return { service, reviewModel };
}

describe('ReviewsService.findForBooking (HTL-23)', () => {
  const bookingId = new Types.ObjectId();
  const ownBooking = { _id: bookingId, userId: new Types.ObjectId(user.userId) };

  it('returns null when the user has not reviewed the reservation', async () => {
    const { service, reviewModel } = setup(ownBooking, null);

    await expect(service.findForBooking(user, String(bookingId))).resolves.toEqual({ review: null });
    expect(reviewModel.findOne).toHaveBeenCalledWith({
      bookingId,
      userId: new Types.ObjectId(user.userId),
    });
  });

  it("returns the user's review with its hidden flag", async () => {
    const review = {
      _id: new Types.ObjectId(),
      hotelId: new Types.ObjectId(),
      bookingId,
      userId: new Types.ObjectId(user.userId),
      rating: 4,
      comment: 'Nice',
      isHidden: true,
    };
    const { service } = setup(ownBooking, review);

    const result = await service.findForBooking(user, String(bookingId));
    expect(result.review).toMatchObject({
      id: String(review._id),
      bookingId: String(bookingId),
      rating: 4,
      comment: 'Nice',
      hidden: true,
    });
  });

  it("hides other users' reservations as not found", async () => {
    const othersBooking = { _id: bookingId, userId: new Types.ObjectId() };
    const { service } = setup(othersBooking, null);

    await expect(service.findForBooking(user, String(bookingId))).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects an invalid or unknown reservation id as not found', async () => {
    const { service } = setup(null, null);

    await expect(service.findForBooking(user, 'not-an-id')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.findForBooking(user, String(new Types.ObjectId()))).rejects.toBeInstanceOf(NotFoundException);
  });
});
