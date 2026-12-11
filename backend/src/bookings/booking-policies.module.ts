import { Module } from '@nestjs/common';

import { BookingPoliciesController } from './booking-policies.controller';
import { FlightBookingsModule } from './flight-bookings/flight-bookings.module';
import { HotelBookingsModule } from './hotel-bookings/hotel-bookings.module';

@Module({
  imports: [
    FlightBookingsModule,
    HotelBookingsModule,
  ],
  controllers: [BookingPoliciesController],
})
export class BookingPoliciesModule {}