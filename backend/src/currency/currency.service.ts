import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { PLATFORM_CURRENCY } from '../bookings/booking-status';

/** Default source: ExchangeRate-API's free open endpoint (no key needed). */
const DEFAULT_RATES_URL = 'https://open.er-api.com/v6/latest/USD';
const CACHE_MS = 12 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 5000;

export interface RatesView {
  base: string;
  /** 1 unit of `base` = rates[code] units of `code`. Always contains `base`. */
  rates: Record<string, number>;
  /** False when no rates could be loaded; prices then show in the base currency only. */
  available: boolean;
  /** True when serving an older copy because the source could not be reached. */
  stale: boolean;
  source: string | null;
  updatedAt: string | null;
  /** Prices are charged in `base`; converted figures are estimates only. */
  indicative: true;
}

/**
 * Preferred-currency display. Every price, payment and refund stays in the
 * platform currency (PAY-04). This only lets the frontend show an
 * approximate amount in the user's preferred currency next to it, from
 * real published rates. Nothing is invented: with no source, only the
 * base currency is returned.
 */
@Injectable()
export class CurrencyService {
  private readonly logger = new Logger(CurrencyService.name);
  private cache: { view: RatesView; fetchedAt: number } | null = null;
  private inflight: Promise<RatesView> | null = null;

  constructor(private readonly config: ConfigService) {}

  async getRates(): Promise<RatesView> {
    if (this.cache && Date.now() - this.cache.fetchedAt < CACHE_MS) {
      return this.cache.view;
    }
    this.inflight ??= this.load().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async load(): Promise<RatesView> {
    const url = this.config.get<string>('FX_RATES_URL') || DEFAULT_RATES_URL;
    if (url === 'off') {
      return this.unavailable();
    }

    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const view = parseRates(await res.json(), url);
      this.cache = { view, fetchedAt: Date.now() };
      return view;
    } catch (error) {
      this.logger.warn(`Could not load exchange rates from ${url}: ${(error as Error).message}`);
      if (this.cache) {
        return { ...this.cache.view, stale: true };
      }
      return this.unavailable();
    }
  }

  private unavailable(): RatesView {
    return {
      base: PLATFORM_CURRENCY,
      rates: { [PLATFORM_CURRENCY]: 1 },
      available: false,
      stale: false,
      source: null,
      updatedAt: null,
      indicative: true,
    };
  }
}

/**
 * Accepts the open.er-api.com shape ({ base_code, rates, time_last_update_utc })
 * and the Frankfurter / exchangerate.host shape ({ base, rates, date }).
 * Rates must be quoted against the platform currency.
 */
export function parseRates(body: unknown, url: string): RatesView {
  const data = (body ?? {}) as Record<string, unknown>;
  const base = String(data.base_code ?? data.base ?? '').toUpperCase();
  if (base !== PLATFORM_CURRENCY) {
    throw new Error(`rates are based on ${base || 'an unknown currency'}, expected ${PLATFORM_CURRENCY}`);
  }
  if (data.result !== undefined && data.result !== 'success') {
    throw new Error('source reported an error');
  }

  const raw = (data.rates ?? {}) as Record<string, unknown>;
  const rates: Record<string, number> = { [PLATFORM_CURRENCY]: 1 };
  for (const [code, value] of Object.entries(raw)) {
    if (/^[A-Z]{3}$/.test(code) && typeof value === 'number' && Number.isFinite(value) && value > 0) {
      rates[code] = value;
    }
  }
  if (Object.keys(rates).length < 2) {
    throw new Error('no usable rates');
  }

  const updated =
    typeof data.time_last_update_utc === 'string'
      ? new Date(data.time_last_update_utc)
      : typeof data.date === 'string'
        ? new Date(`${data.date}T00:00:00Z`)
        : null;

  return {
    base: PLATFORM_CURRENCY,
    rates,
    available: true,
    stale: false,
    source: new URL(url).host,
    updatedAt: updated && !Number.isNaN(updated.getTime()) ? updated.toISOString() : null,
    indicative: true,
  };
}
