import { Injectable, Logger } from '@nestjs/common';
import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';

import { FlightBookingsService } from './flight-bookings.service';

const EVERY_MINUTE = 60 * 1000;

/**
 * GEN-11: once a minute, expired holds become Expired (FLT-22) and trips
 * whose last flight has landed become Completed. Seat counts never wait for
 * this job: holds past holdExpiresAt already stop taking seats.
 */
@Injectable()
export class FlightBookingStatusJob implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(FlightBookingStatusJob.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly bookings: FlightBookingsService) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    this.timer = setInterval(() => void this.run(), EVERY_MINUTE);
    this.timer.unref();
    void this.run();
  }

  onApplicationShutdown() {
    if (this.timer) {
      clearInterval(this.timer);
    }
  }

  async run(now: Date = new Date()) {
    try {
      const expired = await this.bookings.expireHolds(now);
      const completed = await this.bookings.completeTrips(now);
      if (expired || completed) {
        this.logger.log(`Flight bookings: ${expired} hold(s) expired, ${completed} trip(s) completed`);
      }
    } catch (error) {
      this.logger.error(`Flight booking status job failed: ${String(error)}`);
    }
  }
}
