import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';

import {
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';

import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';

import { FlightBookingsService } from './flight-bookings/flight-bookings.service';
import { HotelBookingsService } from './hotel-bookings/hotel-bookings.service';

@ApiTags('Booking Policies')
@ApiCookieAuth('access_token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('registeredUser')
@Controller('bookings')
export class BookingPoliciesController {
  constructor(
    private readonly flights: FlightBookingsService,
    private readonly hotels: HotelBookingsService,
  ) {}

  @Get(':type/:id/policies')
  @ApiParam({
    name: 'type',
    enum: ['flight', 'hotel'],
  })
  @ApiOperation({
    summary: 'Retrieve booking policies (PAY-02)',
  })
  getPolicies(
    @Param('type') type: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.getService(type).getPolicies(user, id);
  }

  @Post(':type/:id/accept-policies')
  @ApiParam({
    name: 'type',
    enum: ['flight', 'hotel'],
  })
  @ApiOperation({
    summary: 'Accept booking policies (PAY-02)',
  })
  acceptPolicies(
    @Param('type') type: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.getService(type).acceptPolicies(user, id);
  }

  private getService(type: string) {
    if (type === 'flight') {
      return this.flights;
    }

    if (type === 'hotel') {
      return this.hotels;
    }

    throw new BadRequestException(
      'Booking type must be flight or hotel',
    );
  }
}