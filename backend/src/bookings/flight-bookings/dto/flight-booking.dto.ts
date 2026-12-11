import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import { PaginationQueryDto } from '../../../common/pagination-query.dto';
import { CABIN_CLASSES } from '../../../flights/schemas/flight.schema';
import type { CabinClass } from '../../../flights/schemas/flight.schema';
import { PASSENGER_TYPES } from '../../schemas/flight-booking.schema';
import type { PassengerType } from '../../schemas/flight-booking.schema';
import { FLIGHT_BOOKING_GROUPS, MAX_PASSENGERS } from '../flight-booking.rules';
import type { FlightBookingGroup } from '../flight-booking.rules';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** FLT-19: one passenger's details. */
export class FlightPassengerDto {
  @ApiProperty({ example: 'Mohamed' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  firstName!: string;

  @ApiProperty({ example: 'Mahmoud' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  lastName!: string;

  @ApiProperty({
    enum: PASSENGER_TYPES,
    example: 'adult',
    description: 'adult 12+, child 2-11, infant under 2 (checked against dateOfBirth on the departure date)',
  })
  @IsIn([...PASSENGER_TYPES])
  passengerType!: PassengerType;

  @ApiProperty({ example: '1999-05-14' })
  @Matches(DAY, { message: 'dateOfBirth must be a date in YYYY-MM-DD format' })
  dateOfBirth!: string;

  @ApiProperty({ example: 'A12345678', description: 'Passport or ID number' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  documentNumber!: string;
}

/**
 * FLT-22 (+ FLT-12, FLT-19): proceeding to payment creates a Pending Payment
 * booking that holds the seats for 10 minutes.
 */
export class CreateFlightBookingDto {
  @ApiProperty({ example: '665f1c2e9b1d8a0012345678' })
  @IsMongoId()
  outboundFlightId!: string;

  @ApiPropertyOptional({
    example: '665f1c2e9b1d8a0012345679',
    description: 'Round trip only (FLT-12 a): the return flight',
  })
  @IsOptional()
  @IsMongoId()
  returnFlightId?: string;

  @ApiProperty({ enum: CABIN_CLASSES, example: 'Economy' })
  @IsIn([...CABIN_CLASSES])
  cabinClass!: CabinClass;

  @ApiPropertyOptional({
    enum: CABIN_CLASSES,
    description: 'Cabin on the return flight; defaults to cabinClass',
  })
  @IsOptional()
  @IsIn([...CABIN_CLASSES])
  returnCabinClass?: CabinClass;

  @ApiProperty({ type: [FlightPassengerDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_PASSENGERS)
  @ValidateNested({ each: true })
  @Type(() => FlightPassengerDto)
  passengers!: FlightPassengerDto[];
}

/** FLT-25: upcoming / past / cancelled tabs on My bookings. */
export class ListMyFlightBookingsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: FLIGHT_BOOKING_GROUPS, description: 'Leave out for all' })
  @IsOptional()
  @IsIn([...FLIGHT_BOOKING_GROUPS])
  group?: FlightBookingGroup;
}

/**
 * FLT-21: price summary before any seats are held. Same flights and cabins
 * as CreateFlightBookingDto, with passenger counts instead of details.
 */
export class QuoteFlightBookingDto {
  @ApiProperty({ example: '665f1c2e9b1d8a0012345678' })
  @IsMongoId()
  outboundFlightId!: string;

  @ApiPropertyOptional({ example: '665f1c2e9b1d8a0012345679' })
  @IsOptional()
  @IsMongoId()
  returnFlightId?: string;

  @ApiProperty({ enum: CABIN_CLASSES, example: 'Economy' })
  @IsIn([...CABIN_CLASSES])
  cabinClass!: CabinClass;

  @ApiPropertyOptional({ enum: CABIN_CLASSES })
  @IsOptional()
  @IsIn([...CABIN_CLASSES])
  returnCabinClass?: CabinClass;

  @ApiProperty({ example: 1, minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(MAX_PASSENGERS)
  adults!: number;

  @ApiPropertyOptional({ example: 0, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_PASSENGERS)
  children?: number;

  @ApiPropertyOptional({ example: 0, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_PASSENGERS)
  infants?: number;
}
