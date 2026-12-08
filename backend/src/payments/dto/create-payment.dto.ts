import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsMongoId } from 'class-validator';

import { BOOKING_TYPES } from '../../bookings/booking-status';
import type { BookingType } from '../../bookings/booking-status';

export class CreatePaymentDto {
  @ApiProperty({
    enum: [...BOOKING_TYPES],
    example: 'flight',
  })
  @IsIn(BOOKING_TYPES)
  bookingType: BookingType;

  @ApiProperty({
    example: '507f1f77bcf86cd799439011',
  })
  @IsMongoId()
  bookingId: string;
}