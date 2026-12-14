import { Injectable, Logger } from '@nestjs/common';
import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';

import { PaymentsService } from './payments.service';

const EVERY_MINUTE = 60 * 1000;

/** PAY-01: once a minute, cancel the PaymentIntents of expired holds. */
@Injectable()
export class PaymentExpiryJob implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(PaymentExpiryJob.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly payments: PaymentsService) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test' || process.env.DISABLE_JOBS === 'true') {
      return;
    }
    this.timer = setInterval(() => void this.run(), EVERY_MINUTE);
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) {
      clearInterval(this.timer);
    }
  }

  async run(now: Date = new Date()) {
    try {
      const cancelled = await this.payments.cancelExpiredIntents(now);
      if (cancelled) {
        this.logger.log(`Cancelled ${cancelled} PaymentIntent(s) for expired holds`);
      }
    } catch (error) {
      this.logger.error(`Payment expiry job failed: ${String(error)}`);
    }
  }
}
