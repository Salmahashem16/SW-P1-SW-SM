import {
  Controller,
  Get,
  Param,
  UseGuards,
} from '@nestjs/common';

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

import { RefundsService } from './refunds.service';

@ApiTags('Refunds')
@ApiCookieAuth('access_token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('refunds')
export class RefundsController {
  constructor(
    private readonly refunds: RefundsService,
  ) {}

  @Get(':id')
  @Roles('registeredUser')
  @ApiOperation({
    summary: 'Retrieve refund status (PAY-03)',
  })
  getOne(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.refunds.getOne(user, id);
  }
}