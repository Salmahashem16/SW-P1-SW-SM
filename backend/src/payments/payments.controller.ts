import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';

import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';

import {
  ApiCookieAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';

import { CreatePaymentDto } from './dto/create-payment.dto';
import { PaymentsService } from './payments.service';

@ApiTags('Payments')
@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
  ) {}

  @Post()
  @ApiCookieAuth('access_token')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('registeredUser')
  @ApiOperation({ summary: 'Create payment (PAY-01)' })
  create(
    @Body() dto: CreatePaymentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.payments.create(user, dto);
  }

  @Get(':id')
  @ApiCookieAuth('access_token')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('registeredUser')
  @ApiOperation({ summary: 'Get payment status (PAY-01)' })
  getOne(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.payments.getOne(user, id);
  }

  @Post(':id/retry')
  @ApiCookieAuth('access_token')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('registeredUser')
  @ApiOperation({ summary: 'Retry payment (PAY-01)' })
  retry(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.payments.retry(user, id);
  }

  @Post('webhook')
  @HttpCode(200)
  @ApiOperation({ summary: 'Stripe webhook (PAY-01)' })
  webhook(
    @Req() request: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string,
  ) {
    if (!request.rawBody || !signature) {
      throw new BadRequestException(
        'Missing Stripe webhook signature or body',
      );
    }

    return this.payments.handleWebhook(
      request.rawBody,
      signature,
    );
  }
}