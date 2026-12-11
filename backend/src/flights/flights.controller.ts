import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
  Delete,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';

import {
  ApiCookieAuth,
  ApiOperation,
  ApiTags,
  ApiBody,
 ApiConsumes,
} from '@nestjs/swagger';

import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';

import { CreateAirlineDto } from './dto/create-airline.dto';
import { UpdateAirlineDto } from './dto/update-airline.dto';
import { CreateFlightDto } from './dto/create-flight.dto';
import { CreateCabinDto } from './dto/create-cabin.dto';
import { UpdateCabinDto } from './dto/update-cabin.dto';
import { UpdateBaggagePolicyDto } from './dto/update-baggage-policy.dto';
import { UpdateFlightDto } from './dto/update-flight.dto';
import { UpdateCancellationPolicyDto } from './dto/update-cancellation-policy.dto';
import { SearchFlightsDto } from './dto/search-flights.dto';

import { FlightsService } from './flights.service';
import { FileInterceptor } from '@nestjs/platform-express';

import {
  imageUploadOptions,
} from '../common/uploads/image-upload';

import type {
  UploadedImage,
} from '../common/uploads/image-upload';

@ApiTags('Flights')
@Controller()
export class FlightsController {
  constructor(
    private readonly flightsService: FlightsService,
  ) {}

  @Get('airports')
  @ApiOperation({
    summary: 'Get airports (FLT-02)',
  })
  getAirports() {
    return this.flightsService.getAirports();
  }

  @Post('airlines')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'Create airline (FLT-01)',
  })
  createAirline(@Body() dto: CreateAirlineDto) {
    return this.flightsService.createAirline(dto);
  }

  @Get('airlines/:id')
  @ApiOperation({
    summary: 'Get airline (FLT-01)',
  })
  getAirline(@Param('id') id: string) {
    return this.flightsService.getAirline(id);
  }

  @Patch('airlines/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('airlineModerator')
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'Update airline (FLT-01)',
  })
  updateAirline(
    @Param('id') id: string,
    @Body() dto: UpdateAirlineDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.flightsService.updateAirline(
      id,
      dto,
      user,
    );
  }

  // FLT-01 / GEN-08: Upload or replace an airline logo.
@Post('airlines/:id/logo')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('airlineModerator')
@ApiCookieAuth('access_token')
@ApiConsumes('multipart/form-data')
@ApiBody({
  schema: {
    type: 'object',
    required: ['logo'],
    properties: {
      logo: {
        type: 'string',
        format: 'binary',
        description: 'JPG or PNG, maximum 5 MB',
      },
    },
  },
})
@UseInterceptors(
  FileInterceptor('logo', {
    ...imageUploadOptions,
    limits: {
      ...imageUploadOptions.limits,
      files: 1,
    },
  }),
)
@ApiOperation({
  summary: 'Upload or replace airline logo (FLT-01, GEN-08)',
})
uploadAirlineLogo(
  @Param('id') id: string,
  @UploadedFile() file: UploadedImage | undefined,
  @CurrentUser() user: AuthUser,
) {
  return this.flightsService.uploadAirlineLogo(
    id,
    file,
    user,
  );
}

// FLT-01: Remove the airline logo.
@Delete('airlines/:id/logo')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('airlineModerator')
@ApiCookieAuth('access_token')
@ApiOperation({
  summary: 'Remove airline logo (FLT-01)',
})
removeAirlineLogo(
  @Param('id') id: string,
  @CurrentUser() user: AuthUser,
) {
  return this.flightsService.removeAirlineLogo(
    id,
    user,
  );
}

  @Get('flights/search')
  @ApiOperation({
    summary: 'Search flights (FLT-11, FLT-12, FLT-15)',
  })
  searchFlights(@Query() dto: SearchFlightsDto) {
    return this.flightsService.searchFlights(dto);
  }

  // Airline moderator dashboard: list owned flights.
  @Get('flights/mine')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('airlineModerator')
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'List flights belonging to the assigned airline',
  })
  @Header('Cache-Control', 'no-store')
  getMyAirlineFlights(
    @CurrentUser() user: AuthUser,
  ) {
    return this.flightsService.getMyAirlineFlights(user);
  }

  @Get('flights/:id')
  @ApiOperation({
    summary: 'Get flight details (FLT-17)',
  })
  getFlightDetails(@Param('id') id: string) {
    return this.flightsService.getFlightDetails(id);
  }

  @Post('flights')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('airlineModerator')
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'Create flight (FLT-03)',
  })
  createFlight(
    @Body() dto: CreateFlightDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.flightsService.createFlight(dto, user);
  }

  @Patch('flights/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('airlineModerator')
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'Update flight details (FLT-05)',
  })
  updateFlight(
    @Param('id') id: string,
    @Body() dto: UpdateFlightDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.flightsService.updateFlight(
      id,
      dto,
      user,
    );
  }

  @Post('flights/:id/cabins')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('airlineModerator')
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'Add flight cabin (FLT-04)',
  })
  addCabin(
    @Param('id') id: string,
    @Body() dto: CreateCabinDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.flightsService.addCabin(id, dto, user);
  }

  @Patch('flights/:id/cabins/:cabinId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('airlineModerator')
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'Update flight cabin (FLT-04)',
  })
  updateCabin(
    @Param('id') id: string,
    @Param('cabinId') cabinId: string,
    @Body() dto: UpdateCabinDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.flightsService.updateCabin(
      id,
      cabinId,
      dto,
      user,
    );
  }

  @Put('airlines/:id/baggage-policy')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('airlineModerator')
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'Update extra baggage policy (FLT-08)',
  })
  updateBaggagePolicy(
    @Param('id') id: string,
    @Body() dto: UpdateBaggagePolicyDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.flightsService.updateBaggagePolicy(
      id,
      dto,
      user,
    );
  }

  @Put('airlines/:id/cancellation-policy')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('airlineModerator')
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'Update airline cancellation policy (FLT-09)',
  })
  updateCancellationPolicy(
    @Param('id') id: string,
    @Body() dto: UpdateCancellationPolicyDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.flightsService.updateCancellationPolicy(
      id,
      dto,
      user,
    );
  }

  @Get('flights/:id/cancel-preview')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('airlineModerator')
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary:
      'Bookings and refunds affected if this flight is cancelled (FLT-06)',
  })
  previewFlightCancellation(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.flightsService.previewFlightCancellation(
      id,
      user,
    );
  }

  @Post('flights/:id/cancel')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('airlineModerator')
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary:
      'Cancel flight; cancels its bookings with 100% refund and releases holds (FLT-06)',
  })
  cancelFlight(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.flightsService.cancelFlight(
      id,
      user,
    );
  }

  @Get('flights/:id/bookings')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('airlineModerator')
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'View flight bookings (FLT-29)',
  })
  @Header('Cache-Control', 'no-store')
  getFlightBookings(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.flightsService.getFlightBookings(
      id,
      user,
    );
  }

  @Get('flights/:id/passengers/export')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('airlineModerator')
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'Export flight passengers as CSV (FLT-29)',
  })
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header(
    'Content-Disposition',
    'attachment; filename="passengers.csv"',
  )
  @Header('Cache-Control', 'no-store')
  exportFlightPassengers(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.flightsService.exportFlightPassengers(
      id,
      user,
    );
  }
}