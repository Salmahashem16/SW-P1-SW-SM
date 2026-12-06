import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import type { AuthUser } from '../../auth/auth.types';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { TestConfirmPaymentDto } from '../hotel-bookings/dto/hotel-booking.dto';
import {
  CreateFlightBookingDto,
  ListMyFlightBookingsQueryDto,
} from './dto/flight-booking.dto';
import { FlightBookingsService } from './flight-bookings.service';

@ApiTags('Flight Bookings')
@ApiCookieAuth('access_token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('flight-bookings')
export class FlightBookingsController {
  constructor(private readonly bookings: FlightBookingsService) {}

  @Post()
  @Roles('registeredUser')
  @ApiOperation({
    summary:
      'Book a one-way or round-trip flight with passenger details; holds the seats for 10 minutes as Pending Payment (FLT-12, FLT-19, FLT-22)',
  })
  create(@Body() dto: CreateFlightBookingDto, @CurrentUser() user: AuthUser) {
    return this.bookings.createHold(user, dto);
  }

  @Get()
  @Roles('registeredUser')
  @ApiOperation({ summary: 'My flight bookings (FLT-25)' })
  listMine(@Query() query: ListMyFlightBookingsQueryDto, @CurrentUser() user: AuthUser) {
    return this.bookings.listMine(user, query);
  }

  @Get(':id')
  @Roles('registeredUser', 'admin')
  @ApiOperation({ summary: 'Flight booking details, incl. refund status (FLT-25, PAY-03)' })
  getOne(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.bookings.getOne(user, id);
  }

  /**
   * Development only, until the shared payment service (PAY-01) is merged:
   * stands in for its verified-payment callback. Disabled in production.
   */
  @Post(':id/test-confirm-payment')
  @Roles('registeredUser')
  @ApiOperation({
    summary: 'DEV ONLY: simulate a verified payment and confirm the booking (FLT-23)',
  })
  async testConfirm(
    @Param('id') id: string,
    @Body() dto: TestConfirmPaymentDto,
    @CurrentUser() user: AuthUser,
  ) {
    if (process.env.NODE_ENV === 'production') {
      throw new NotFoundException();
    }
    await this.bookings.getPayable(user, id);
    return this.bookings.confirmPayment(id, dto.paymentId ?? `test_${Date.now()}`);
  }
}
