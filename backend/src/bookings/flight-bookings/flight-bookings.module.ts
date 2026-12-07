import { Module } from '@nestjs/common';

import { FlightsModule } from '../../flights/flights.module';
import { FlightBookingStatusJob } from './flight-booking-status.job';
import { FlightBookingsController } from './flight-bookings.controller';
import { FlightBookingsService } from './flight-bookings.service';

/**
 * Owner: Member 5. Flight bookings on top of Member 3's flights. The
 * FlightBooking model and FlightCancellationService (FLT-06) come from the
 * global BookingsModule.
 *
 * For the payment service (PAY-01 to PAY-03), FlightBookingsService exposes
 * getPayable(), confirmPayment() and recordRefund(), and
 * 'flightBooking.cancelled' carries refundAmount for PAY-03.
 */
@Module({
  imports: [FlightsModule],
  controllers: [FlightBookingsController],
  providers: [FlightBookingsService, FlightBookingStatusJob],
  exports: [FlightBookingsService],
})
export class FlightBookingsModule {}
