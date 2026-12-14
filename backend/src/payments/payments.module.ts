import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { AuthModule } from '../auth/auth.module';
import { BookingsModule } from '../bookings/bookings.module';
import { FlightBookingsModule } from '../bookings/flight-bookings/flight-bookings.module';
import { HotelBookingsModule } from '../bookings/hotel-bookings/hotel-bookings.module';
import { RefundsController } from './refunds.controller';
import { RefundsService } from './refunds.service';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { PaymentExpiryJob } from './payment-expiry.job';
import {
  Payment,
  PaymentSchema,
} from './schemas/payment.schema';

@Module({
  imports: [
    AuthModule,
    BookingsModule,
    FlightBookingsModule,
    HotelBookingsModule,
    MongooseModule.forFeature([
      {
        name: Payment.name,
        schema: PaymentSchema,
      },
    ]),
  ],
  controllers: [PaymentsController, RefundsController],
  providers: [PaymentsService, RefundsService, PaymentExpiryJob],
  exports: [PaymentsService, RefundsService, MongooseModule],
})
export class PaymentsModule {}