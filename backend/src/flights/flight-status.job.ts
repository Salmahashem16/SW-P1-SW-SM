import { Injectable, Logger } from '@nestjs/common';

import type {
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';

import { FlightsService } from './flights.service';

const EVERY_MINUTE = 60 * 1000;

// FLT-30: Automatically update departed flight statuses.
@Injectable()
export class FlightStatusJob
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(
    FlightStatusJob.name,
  );

  private timer: NodeJS.Timeout | null = null;

  private running = false;

  constructor(
    private readonly flightsService: FlightsService,
  ) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') {
      return;
    }

    this.timer = setInterval(
      () => void this.run(),
      EVERY_MINUTE,
    );

    this.timer.unref();

    void this.run();
  }

  onApplicationShutdown() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async run(now: Date = new Date()) {
    if (this.running) {
      return;
    }

    this.running = true;

    try {
      const departed =
        await this.flightsService.markDepartedFlights(
          now,
        );

      if (departed > 0) {
        this.logger.log(
          `${departed} flight(s) marked as Departed`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Flight status job failed: ${String(error)}`,
      );
    } finally {
      this.running = false;
    }
  }
}