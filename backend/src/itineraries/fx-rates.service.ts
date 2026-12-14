import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';

type RatesResponse = {
  success?: boolean;
  base?: string;
  date?: string;
  timestamp?: number;
  rates?: Record<string, number>;
  /** True when the API failed and the last cached rates were used. */
  stale?: boolean;
};

/** One cached day of rates in the `fxrates` collection. */
type CachedRates = {
  rateDate: string;
  base: string;
  rates: Record<string, number>;
  fetchedAt: Date;
  source: string;
};

/**
 * ITN-18: exchange rates are fetched at most once per day from the configured
 * public API (FXRatesAPI) and cached in the database. If the API is
 * unavailable, the last cached rates are used and marked stale.
 *
 * FX_RATES_DISABLED=true makes every API call fail (used to demonstrate the
 * fallback without touching the API key).
 */
@Injectable()
export class FxRatesService {
  private readonly logger = new Logger(FxRatesService.name);

  constructor(@InjectConnection() private readonly connection: Connection) {}

  private get collection() {
    return this.connection.collection<CachedRates>('fxrates');
  }

  private today(): string {
    return new Date().toISOString().slice(0, 10);
  }

  private toResponse(cached: CachedRates, stale: boolean): RatesResponse {
    return {
      success: true,
      base: cached.base,
      date: cached.rateDate,
      rates: cached.rates,
      stale,
    };
  }

  async getRates(): Promise<RatesResponse> {
    const todays = await this.collection.findOne({ rateDate: this.today() });
    if (todays) return this.toResponse(todays, false);

    try {
      const fresh = await this.fetchFromApi();
      const doc: CachedRates = {
        rateDate: fresh.date?.slice(0, 10) || this.today(),
        base: fresh.base!.toUpperCase(),
        rates: fresh.rates!,
        fetchedAt: new Date(),
        source: 'api.fxratesapi.com',
      };
      await this.collection.updateOne(
        { rateDate: doc.rateDate },
        { $set: doc },
        { upsert: true },
      );
      // Store today's fetch under today's date too, so the API is called once a day.
      if (doc.rateDate !== this.today()) {
        await this.collection.updateOne(
          { rateDate: this.today() },
          { $setOnInsert: { ...doc, rateDate: this.today() } },
          { upsert: true },
        );
      }
      return this.toResponse(doc, false);
    } catch (error) {
      const last = await this.collection.find().sort({ rateDate: -1 }).limit(1).next();
      if (last) {
        this.logger.warn(`FX API unavailable, using cached rates from ${last.rateDate}: ${(error as Error).message}`);
        return this.toResponse(last, true);
      }
      throw error;
    }
  }

  private async fetchFromApi(): Promise<RatesResponse> {
    if (process.env.FX_RATES_DISABLED?.trim().toLowerCase() === 'true') {
      throw new BadGatewayException('FXRatesAPI is disabled (FX_RATES_DISABLED=true)');
    }
    const apiKey = process.env.FXRATESAPI_KEY?.trim();
    const url = new URL(process.env.FXRATESAPI_URL?.trim() || 'https://api.fxratesapi.com/latest');
    if (apiKey) url.searchParams.set('api_key', apiKey);

    let response: Response;
    try {
      response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    } catch {
      throw new BadGatewayException('Unable to reach FXRatesAPI');
    }
    if (!response.ok) {
      throw new BadGatewayException(`FXRatesAPI returned HTTP ${response.status}`);
    }

    let data: RatesResponse;
    try {
      data = (await response.json()) as RatesResponse;
    } catch {
      throw new BadGatewayException('FXRatesAPI returned invalid JSON');
    }
    if (data.success !== true || !data.base || !data.rates ||
        typeof data.rates !== 'object') {
      throw new BadGatewayException('FXRatesAPI did not return valid base exchange rates');
    }
    return data;
  }
}
