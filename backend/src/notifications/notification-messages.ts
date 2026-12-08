import type { DomainEventMap } from '../common/events/domain-events';
import type { NotificationType } from './schemas/notification.schema';

/** What NotificationsService stores for one recipient. */
export interface NotificationDraft {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  link: string | null;
}

/**
 * Frontend paths a notification opens. Change them here if the frontend
 * uses different routes.
 */
export const NOTIFICATION_LINKS = {
  flightBooking: (id: string) => `/bookings/flights/${id}`,
  hotelBooking: (id: string) => `/bookings/hotels/${id}`,
  profile: () => '/profile',
  moderatorDashboard: (type: 'hotel' | 'airline') =>
    type === 'hotel' ? '/moderator/hotel' : '/moderator/airline',
};

export function money(amount: number, currency: string): string {
  return `${amount.toFixed(2)} ${currency}`;
}

function ref(reference: string | null): string {
  return reference ? ` ${reference}` : '';
}

function providerLabel(type: 'hotel' | 'airline'): string {
  return type === 'hotel' ? 'hotel' : 'airline';
}

/*
 * Pure functions: one event in, the notifications to store out.
 * Kept separate from the service so they are easy to unit test.
 */

export function hotelBookingConfirmed(
  e: DomainEventMap['hotelBooking.confirmed'],
): NotificationDraft[] {
  return [
    {
      userId: e.userId,
      type: 'bookingConfirmed',
      title: 'Hotel reservation confirmed',
      message: `Your reservation ${e.bookingReference} at ${e.hotelName} (${e.checkIn} to ${e.checkOut}) is confirmed. Total paid: ${money(e.totalAmount, e.currency)}.`,
      link: NOTIFICATION_LINKS.hotelBooking(e.bookingId),
    },
  ];
}

export function flightBookingConfirmed(
  e: DomainEventMap['flightBooking.confirmed'],
): NotificationDraft[] {
  const flights = e.flightNumbers.join(' / ');
  const passengers =
    e.passengerCount === 1 ? '1 passenger' : `${e.passengerCount} passengers`;
  return [
    {
      userId: e.userId,
      type: 'bookingConfirmed',
      title: 'Flight booking confirmed',
      message: `Your booking ${e.bookingReference} for flight ${flights} (${passengers}) is confirmed. Total paid: ${money(e.totalAmount, e.currency)}.`,
      link: NOTIFICATION_LINKS.flightBooking(e.bookingId),
    },
  ];
}

export function hotelBookingCancelled(
  e: DomainEventMap['hotelBooking.cancelled'],
): NotificationDraft[] {
  const refund =
    e.refundAmount > 0
      ? ` A refund of ${money(e.refundAmount, e.currency)} is being processed.`
      : ' No refund applies under the hotel’s cancellation policy.';
  return [
    {
      userId: e.userId,
      type: 'bookingCancelled',
      title: 'Hotel reservation cancelled',
      message: `Your reservation${ref(e.bookingReference)} at ${e.hotelName} was cancelled.${refund}`,
      link: NOTIFICATION_LINKS.hotelBooking(e.bookingId),
    },
  ];
}

export function flightBookingCancelled(
  e: DomainEventMap['flightBooking.cancelled'],
): NotificationDraft[] {
  const flight = e.flightNumber ? ` on flight ${e.flightNumber}` : '';
  const why =
    e.reason === 'flightCancelled'
      ? `The airline cancelled the flight, so your booking${ref(e.bookingReference)}${flight} was cancelled.`
      : `Your booking${ref(e.bookingReference)}${flight} was cancelled.`;
  const refund =
    e.refundAmount > 0
      ? ` A refund of ${money(e.refundAmount, e.currency)} is being processed.`
      : ' No refund applies under the airline’s cancellation policy.';
  return [
    {
      userId: e.userId,
      type: 'bookingCancelled',
      title:
        e.reason === 'flightCancelled'
          ? 'Flight cancelled by the airline'
          : 'Flight booking cancelled',
      message: why + refund,
      link: NOTIFICATION_LINKS.flightBooking(e.bookingId),
    },
  ];
}

export function bookingRefunded(
  e: DomainEventMap['booking.refunded'],
): NotificationDraft[] {
  const what = e.bookingType === 'hotel' ? 'reservation' : 'booking';
  return [
    {
      userId: e.userId,
      type: 'refundIssued',
      title: 'Refund issued',
      message: `${money(e.amount, e.currency)} was refunded for your cancelled ${what}${ref(e.bookingReference)}.`,
      link:
        e.bookingType === 'hotel'
          ? NOTIFICATION_LINKS.hotelBooking(e.bookingId)
          : NOTIFICATION_LINKS.flightBooking(e.bookingId),
    },
  ];
}

export function flightScheduleChanged(
  e: DomainEventMap['flight.scheduleChanged'],
): NotificationDraft[] {
  const message =
    `The schedule of flight ${e.flightNumber} has changed. ` +
    `Departure: ${e.newDeparture} (was ${e.oldDeparture}). ` +
    `Arrival: ${e.newArrival} (was ${e.oldArrival}).`;
  return [...new Set(e.userIds)].map((userId) => ({
    userId,
    type: 'flightScheduleChanged' as const,
    title: `Flight ${e.flightNumber} schedule changed`,
    message,
    link: null,
  }));
}

export function accountSuspended(
  e: DomainEventMap['account.suspended'],
): NotificationDraft[] {
  return [
    {
      userId: e.userId,
      type: 'accountSuspended',
      title: 'Your account was suspended',
      message: e.reason
        ? `An administrator suspended your account. Reason: ${e.reason}`
        : 'An administrator suspended your account.',
      link: null,
    },
  ];
}

export function accountReactivated(
  e: DomainEventMap['account.reactivated'],
): NotificationDraft[] {
  return [
    {
      userId: e.userId,
      type: 'accountReactivated',
      title: 'Your account was reactivated',
      message: 'An administrator reactivated your account. Welcome back!',
      link: NOTIFICATION_LINKS.profile(),
    },
  ];
}

export function providerDeactivated(
  e: DomainEventMap['provider.deactivated'],
): NotificationDraft[] {
  const label = providerLabel(e.providerType);
  const reason = e.reason ? ` Reason: ${e.reason}` : '';
  return [...new Set(e.moderatorIds)].map((userId) => ({
    userId,
    type: 'providerDeactivated' as const,
    title: `Your ${label} was deactivated`,
    message: `An administrator deactivated ${e.providerName}. It is hidden from search and cannot be booked; existing confirmed bookings remain valid.${reason}`,
    link: NOTIFICATION_LINKS.moderatorDashboard(e.providerType),
  }));
}

export function providerReactivated(
  e: DomainEventMap['provider.reactivated'],
): NotificationDraft[] {
  const label = providerLabel(e.providerType);
  return [...new Set(e.moderatorIds)].map((userId) => ({
    userId,
    type: 'providerReactivated' as const,
    title: `Your ${label} was reactivated`,
    message: `An administrator reactivated ${e.providerName}. It is visible in search and can be booked again.`,
    link: NOTIFICATION_LINKS.moderatorDashboard(e.providerType),
  }));
}
