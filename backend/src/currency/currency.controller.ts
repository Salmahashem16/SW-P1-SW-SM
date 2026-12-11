import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrencyService } from './currency.service';

@ApiTags('Currency')
@Controller('currency')
export class CurrencyController {
  constructor(private readonly currency: CurrencyService) {}

  @Get('rates')
  @ApiOperation({
    summary:
      'Exchange rates from the platform currency, for showing approximate prices in the preferred currency. Charges stay in USD.',
  })
  rates() {
    return this.currency.getRates();
  }
}
