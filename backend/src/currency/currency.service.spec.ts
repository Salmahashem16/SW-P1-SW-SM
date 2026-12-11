import { parseRates } from './currency.service';

describe('parseRates', () => {
  it('reads the open.er-api.com shape and keeps only valid codes', () => {
    const view = parseRates(
      {
        result: 'success',
        base_code: 'USD',
        time_last_update_utc: 'Fri, 11 Dec 2026 00:02:31 +0000',
        rates: { USD: 1, EUR: 0.92, EGP: 48.5, bad: 2, XXX: -1, YYY: 'x' },
      },
      'https://open.er-api.com/v6/latest/USD',
    );
    expect(view.available).toBe(true);
    expect(view.rates).toEqual({ USD: 1, EUR: 0.92, EGP: 48.5 });
    expect(view.source).toBe('open.er-api.com');
    expect(view.updatedAt).toBe('2026-12-11T00:02:31.000Z');
  });

  it('reads the Frankfurter shape', () => {
    const view = parseRates(
      { base: 'USD', date: '2026-12-10', rates: { EUR: 0.9 } },
      'https://api.frankfurter.app/latest?from=USD',
    );
    expect(view.rates.EUR).toBe(0.9);
    expect(view.rates.USD).toBe(1);
  });

  it('refuses rates quoted against another base', () => {
    expect(() => parseRates({ base: 'EUR', rates: { USD: 1.1 } }, 'https://x.test')).toThrow();
  });

  it('refuses a source error', () => {
    expect(() =>
      parseRates({ result: 'error', base_code: 'USD', rates: {} }, 'https://x.test'),
    ).toThrow();
  });
});
