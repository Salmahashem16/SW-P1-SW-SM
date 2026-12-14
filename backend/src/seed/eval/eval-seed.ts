/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Final evaluation data (Seed List sheet). Synthetic data only.
 *
 * Usage (from the backend folder, after importing the official reference
 * datasets with scripts/seed-reference-data-fixed.mjs):
 *
 *   npm run seed:eval -- 2026-12-15          first run on an empty database
 *   npm run seed:eval:reset -- 2026-12-15    wipe the evaluation data and seed again
 *   npm run seed:eval:reapply                right before the slot: U4 lock, S1 session, HOLD-F5
 *
 * D is the evaluation date; "D+5" means 5 days after it. Every Confirmed
 * booking is paid with a real Stripe test PaymentIntent (STRIPE_SECRET_KEY,
 * sk_test_...) through the application's own payment and booking services.
 * --fake-stripe replaces Stripe with an in-memory fake; it is refused unless
 * MONGODB_URI points at localhost (for local testing only).
 *
 * Writes eval-output/EVAL-DATA.md (accounts, IDs, times) and test files in
 * eval-files/. Both folders are git-ignored.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import * as bcrypt from 'bcryptjs';
import { Types } from 'mongoose';
import Stripe from 'stripe';

import { AppModule } from '../../app.module';
import { FlightBookingsService } from '../../bookings/flight-bookings/flight-bookings.service';
import { HotelBookingsService } from '../../bookings/hotel-bookings/hotel-bookings.service';
import { DomainEvents } from '../../common/events/domain-events';
import { ReviewsService } from '../../hotels/reviews.service';
import { FxRatesService } from '../../itineraries/fx-rates.service';
import { PaymentsService } from '../../payments/payments.service';
import { RefundsService } from '../../payments/refunds.service';
import { bigJpeg, picture, SMALL_JPEG, SMALL_PDF } from './eval-assets';

type Mode = 'seed' | 'reset' | 'reapply';
const DAY = 24 * 60 * 60 * 1000;
const PASSWORD = 'Travel2026';
const MOD_PASSWORD = 'Moderator2026';
const U7_PASSWORD = 'ResetMe2026';

// ---------- arguments ----------
const args = process.argv.slice(2);
const mode = (args[0] ?? 'seed') as Mode;
const fake = args.includes('--fake-stripe');
const dateArg = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a) || /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(a));

function parseEvalDate(value: string | undefined): Date {
  if (!value) throw new Error('Give the evaluation date, e.g. npm run seed:eval -- 2026-12-15');
  let iso = value;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (m) iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const d = new Date(`${iso}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso) throw new Error(`Invalid date: ${value}`);
  return d;
}

// ---------- date helpers ----------
let D = new Date();
const day = (n: number) => new Date(D.getTime() + n * DAY).toISOString().slice(0, 10);
const dayDate = (n: number) => new Date(`${day(n)}T00:00:00.000Z`);

function tzOffsetMs(at: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(at);
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second')) - at.getTime();
}
/** A local wall-clock time at an airport, as a UTC instant. */
function localToUtc(dayStr: string, time: string, tz: string): Date {
  const guess = new Date(`${dayStr}T${time}:00.000Z`);
  let utc = new Date(guess.getTime() - tzOffsetMs(guess, tz));
  utc = new Date(guess.getTime() - tzOffsetMs(utc, tz));
  return utc;
}
const localString = (at: Date, tz: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' }).format(at);

// ---------- fake Stripe (local tests only) ----------
function fakeStripe(): any {
  const intents = new Map<string, any>();
  const refunds = new Map<string, any>();
  let n = 0;
  const id = (p: string) => `${p}_fake${Date.now().toString(36)}${(n++).toString(36)}`;
  return {
    paymentIntents: {
      create: async (p: any) => {
        const pi = { id: id('pi'), object: 'payment_intent', amount: p.amount, currency: p.currency, metadata: p.metadata ?? {},
          status: 'requires_payment_method', client_secret: 'fake_secret', livemode: false, amount_received: 0 };
        intents.set(pi.id, pi);
        return pi;
      },
      retrieve: async (i: string) => intents.get(i),
      confirm: async (i: string) => Object.assign(intents.get(i), { status: 'succeeded', amount_received: intents.get(i).amount }),
      cancel: async (i: string) => Object.assign(intents.get(i), { status: 'canceled' }),
    },
    refunds: {
      list: async () => ({ data: [] }),
      create: async (p: any) => {
        const r = { id: id('re'), amount: p.amount, currency: intents.get(p.payment_intent).currency, status: 'succeeded', metadata: p.metadata };
        refunds.set(r.id, r);
        return r;
      },
      retrieve: async (i: string) => refunds.get(i),
    },
  };
}

async function main() {
  process.env.DISABLE_JOBS = 'true'; // the seed runs the status jobs itself
  if (mode !== 'reapply') D = parseEvalDate(dateArg);
  if (!['seed', 'reset', 'reapply'].includes(mode)) throw new Error(`Unknown mode ${mode}`);

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const config = app.get(ConfigService);
    const uri = config.get<string>('MONGODB_URI') ?? '';
    let stripe: any;
    if (mode === 'reapply') {
      stripe = null; // re-apply does not pay anything
    } else if (fake) {
      if (!/\/\/(localhost|127\.0\.0\.1)[:/]/.test(uri)) throw new Error('--fake-stripe is only allowed with a local MONGODB_URI');
      stripe = fakeStripe();
      console.log('WARNING: fake Stripe in use (local test). Use a real sk_test_ key for the evaluation.');
    } else {
      const key = config.get<string>('STRIPE_SECRET_KEY') ?? '';
      if (!key.startsWith('sk_test_')) throw new Error('Set STRIPE_SECRET_KEY=sk_test_... in .env (real Stripe test payments are required)');
      stripe = new Stripe(key);
    }
    const payments = app.get(PaymentsService);
    const refundsSvc = app.get(RefundsService);
    (payments as any).getStripe = () => stripe;
    (refundsSvc as any).getStripe = () => stripe;

    const M = (name: string) => app.get(getModelToken(name), { strict: false });
    const models = {
      User: M('User'), Airline: M('Airline'), Airport: M('Airport'), Flight: M('Flight'), FlightBooking: M('FlightBooking'),
      Hotel: M('Hotel'), Room: M('Room'), HotelBooking: M('HotelBooking'), Review: M('Review'), Payment: M('Payment'),
      Post: M('Post'), Comment: M('Comment'), PostLike: M('PostLike'), Report: M('Report'), Notification: M('Notification'),
      AuditLog: M('AuditLog'), Itinerary: M('Itinerary'),
    };
    const ctx = {
      app, config, stripe, payments, refundsSvc, models,
      flights: app.get(FlightBookingsService), hotels: app.get(HotelBookingsService),
      reviews: app.get(ReviewsService), events: app.get(DomainEvents), fx: app.get(FxRatesService),
    };

    if (mode === 'reapply') {
      await reapply(ctx);
    } else {
      const existing = await models.User.countDocuments();
      if (existing > 0 && mode === 'seed') {
        throw new Error(`The database already has ${existing} users. Run "npm run seed:eval:reset -- <date>" to wipe and seed again.`);
      }
      if (mode === 'reset') await wipe(models);
      await seed(ctx);
    }
    await new Promise((r) => setTimeout(r, 1500)); // let event listeners (notifications) finish
  } finally {
    await app.close();
  }
}

async function wipe(models: Record<string, any>) {
  for (const [name, model] of Object.entries(models)) {
    const { deletedCount } = await model.deleteMany({});
    console.log(`  wiped ${name}: ${deletedCount}`);
  }
}

const authOf = (u: any) => ({
  userId: String(u._id), email: u.email, role: u.role, mustChangePassword: false,
  providerType: u.providerType ?? null, providerId: u.providerId ? String(u.providerId) : null,
});
const idOf = (r: any) => String(r?.id ?? r?._id);

// =====================================================================
async function seed(ctx: any) {
  const { models: m, config, stripe, payments, refundsSvc, flights, hotels, reviews, events, fx } = ctx;
  const out: string[] = [];
  const log = (s: string) => { console.log(s); out.push(s); };
  const conn = m.User.db;
  log(`# Final evaluation data\n\nD = ${day(0)} (seeded ${new Date().toISOString()}${fake ? ', FAKE STRIPE' : ''})\n`);

  // ---------- files ----------
  const uploadDir = process.env.UPLOAD_DIR ?? join(process.cwd(), 'uploads');
  await mkdir(uploadDir, { recursive: true });
  let pic = 0;
  // Same names and folders as the app's own uploads, so the server serves them:
  // GEN-08 images are <uuid>.png in UPLOAD_DIR, activity images are in uploads/itinerary-activities.
  const activityDir = join(process.cwd(), 'uploads', 'itinerary-activities');
  await mkdir(activityDir, { recursive: true });
  const upload = async (label: string) => {
    const filename = `${randomUUID()}.png`;
    const isActivity = label === 'activity';
    await writeFile(join(isActivity ? activityDir : uploadDir, filename), picture(pic++));
    const url = isActivity ? `/api/activities/images/${filename}` : `/api/uploads/${filename}`;
    return { _id: new Types.ObjectId(), filename, url };
  };
  const filesDir = join(process.cwd(), 'eval-files');
  await mkdir(filesDir, { recursive: true });
  await writeFile(join(filesDir, 'valid.jpg'), SMALL_JPEG);
  await writeFile(join(filesDir, 'valid.png'), picture(1));
  await writeFile(join(filesDir, 'doc.pdf'), SMALL_PDF);
  await writeFile(join(filesDir, 'big.jpg'), bigJpeg());
  for (let i = 1; i <= 6; i += 1) await writeFile(join(filesDir, `image-${i}.png`), picture(i + 10));
  await writeFile(join(filesDir, 'airline-logo.png'), picture(20));
  await writeFile(join(filesDir, 'hotel-photo.png'), picture(21));

  // ---------- REF: reference data (official import first; only missing rows are added) ----------
  const refAirports = [
    { code: 'CAI', name: 'Cairo International Airport', city: 'Cairo', cityId: 'cairo', country: 'Egypt', cc: 'EG', timeZone: 'Africa/Cairo' },
    { code: 'LXR', name: 'Luxor International Airport', city: 'Luxor', cityId: 'luxor', country: 'Egypt', cc: 'EG', timeZone: 'Africa/Cairo' },
    { code: 'DXB', name: 'Dubai International Airport', city: 'Dubai', cityId: 'dubai', country: 'United Arab Emirates', cc: 'AE', timeZone: 'Asia/Dubai' },
    { code: 'RUH', name: 'King Khalid International Airport', city: 'Riyadh', cityId: 'riyadh', country: 'Saudi Arabia', cc: 'SA', timeZone: 'Asia/Riyadh' },
    { code: 'LHR', name: 'Heathrow Airport', city: 'London', cityId: 'london', country: 'United Kingdom', cc: 'GB', timeZone: 'Europe/London' },
    { code: 'JFK', name: 'John F. Kennedy International Airport', city: 'New York', cityId: 'new_york', country: 'United States', cc: 'US', timeZone: 'America/New_York' },
  ];
  const missingRef: string[] = [];
  for (const a of refAirports) {
    if (!(await m.Airport.exists({ code: a.code }))) {
      missingRef.push(a.code);
      await m.Airport.create({ code: a.code, name: a.name, city: a.city, country: a.country, timeZone: a.timeZone });
    }
    const cities = conn.collection('cities');
    if (!(await cities.findOne({ city_id: a.cityId }))) {
      missingRef.push(a.cityId);
      await cities.insertOne({ city_id: a.cityId, name: a.city, country_code: a.cc });
    }
    const countries = conn.collection('countries');
    if (!(await countries.findOne({ code: a.cc }))) {
      missingRef.push(a.cc);
      await countries.insertOne({ code: a.cc, name: a.country });
    }
  }
  if (missingRef.length) log(`WARNING: reference rows missing from the official import were added: ${missingRef.join(', ')}. Import the official CSVs first.`);
  const ap: Record<string, any> = {};
  for (const a of refAirports) ap[a.code] = await m.Airport.findOne({ code: a.code }).lean();
  const cityName = async (id: string) => (await conn.collection('cities').findOne({ city_id: id }))?.name ?? id;
  const attractionsOf = async (cityId: string) => conn.collection('attractions').find({ city_id: cityId }).limit(5).toArray();
  const cairoAttr = await attractionsOf('cairo');
  const luxorAttr = await attractionsOf('luxor');

  // ---------- accounts ----------
  const hash = (p: string) => bcrypt.hash(p, 10);
  const pw = await hash(PASSWORD);
  const mk = async (key: string, data: any, password = PASSWORD) => {
    const u = await m.User.create({
      role: 'registeredUser', status: 'active', preferredCurrency: 'EGP', termsAcceptedAt: new Date(), mustChangePassword: false,
      ...data, email: data.email.toLowerCase(), passwordHash: password === PASSWORD ? pw : await hash(password),
    });
    log(`| ${key} | ${data.name} | ${u.email} | ${password} | ${data.role ?? 'registeredUser'} | ${data.status ?? 'active'} |`);
    return u;
  };
  log('## Accounts\n\n| Seed | Name | Email | Password | Role | Status |\n|---|---|---|---|---|---|');
  const adminEmail = config.get('ADMIN_EMAIL')?.trim() || 'admin@example.com';
  const adminPassword = config.get('ADMIN_PASSWORD') || 'Admin12345';
  const A1 = await mk('A1', { name: config.get('ADMIN_NAME') || 'Platform Admin', email: adminEmail, role: 'admin' }, adminPassword);
  const U1 = await mk('U1', { name: 'Nour Hassan', email: 'u1.nour@example.com', phone: '+201000000001' });
  const U2 = await mk('U2', { name: 'Omar Fathy', email: 'u2.omar@example.com' });
  const U3 = await mk('U3', { name: 'Laila Suspended', email: 'u3.laila@example.com', status: 'suspended' });
  const U4 = await mk('U4', { name: 'Karim Locked', email: 'u4.karim@example.com' });
  const U5 = await mk('U5', { name: 'Mona Disposable', email: 'u5.mona@example.com' });
  const U6 = await mk('U6', { name: 'Youssef Adel', email: 'u6.youssef@example.com' });
  const U7 = await mk('U7', { name: 'Hana Reset', email: 'u7.hana@example.com' }, U7_PASSWORD);
  const extra: any[] = [];
  for (let i = 1; i <= 6; i += 1) extra.push(await mk(`R${i}`, { name: `Reviewer ${i}`, email: `reviewer${i}@example.com` }));

  // ---------- airlines ----------
  const tiers = { tiers: [
    { daysBeforeDeparture: 7, refundPercentage: 100 }, { daysBeforeDeparture: 3, refundPercentage: 50 }, { daysBeforeDeparture: 1, refundPercentage: 20 },
  ] };
  const logo = await upload('airline-logo');
  const AL1 = await m.Airline.create({ name: 'Nile Wings', code: 'NW', logo: logo.url, baggagePolicy: { extraBagPrice: 200, maxExtraBags: 2 }, cancellationPolicy: tiers, isActive: true });
  const AL2 = await m.Airline.create({ name: 'Red Sea Airways', code: 'RS', logo: null, baggagePolicy: { extraBagPrice: 250, maxExtraBags: 1 }, cancellationPolicy: tiers, isActive: true });
  const AL4 = await m.Airline.create({ name: 'Oasis Air', code: 'OA', logo: null, baggagePolicy: { extraBagPrice: 150, maxExtraBags: 1 }, cancellationPolicy: tiers, isActive: true });
  const modOf = (provider: any, type: 'airline' | 'hotel') => ({ role: type === 'airline' ? 'airlineModerator' : 'hotelModerator', providerType: type, providerId: provider._id });

  // ---------- hotels (created before moderators) ----------
  const cairo = await cityName('cairo');
  const luxor = await cityName('luxor');
  const egypt = ap.CAI.country;
  const hotelTiers = [{ daysBeforeCheckIn: 7, refundPercentage: 100 }, { daysBeforeCheckIn: 3, refundPercentage: 50 }, { daysBeforeCheckIn: 1, refundPercentage: 20 }];
  const H1 = await m.Hotel.create({
    name: 'Nile View Hotel', address: '12 Corniche El Nil, Garden City', city: cairo, country: egypt,
    description: 'Riverside hotel with Nile views, close to downtown Cairo.', starClass: 4,
    amenities: ['Free Wi-Fi', 'Pool', 'Breakfast', 'Airport shuttle', 'Gym'],
    photos: [await upload('h1-photo'), await upload('h1-photo'), await upload('h1-photo')],
    checkInTime: '14:00', checkOutTime: '12:00', cancellationTiers: hotelTiers, isActive: true,
  });
  const H2 = await m.Hotel.create({
    name: 'Garden City Inn', address: '5 Kasr El Ainy St', city: cairo, country: egypt, description: 'Small quiet inn.', starClass: 3,
    amenities: ['Free Wi-Fi'], photos: [await upload('h2-photo')], checkInTime: '14:00', checkOutTime: '12:00', cancellationTiers: hotelTiers, isActive: true,
  });
  const H4 = await m.Hotel.create({
    name: 'Luxor Palace Hotel', address: 'Corniche El Nil, Luxor', city: luxor, country: egypt, description: 'Near Karnak Temple.', starClass: 4,
    amenities: ['Pool', 'Breakfast'], photos: [await upload('h4-photo')], checkInTime: '14:00', checkOutTime: '12:00', cancellationTiers: hotelTiers, isActive: true,
  });

  log('\n## Moderators\n\n| Seed | Name | Email | Password | Role | Status |\n|---|---|---|---|---|---|');
  const M1 = await mk('M1', { name: 'Nile Wings Moderator', email: 'm1.nilewings@example.com', ...modOf(AL1, 'airline') }, MOD_PASSWORD);
  await mk('M2', { name: 'Red Sea Moderator', email: 'm2.redsea@example.com', ...modOf(AL2, 'airline') }, MOD_PASSWORD);
  const M3 = await mk('M3', { name: 'Nile View Moderator', email: 'm3.nileview@example.com', ...modOf(H1, 'hotel') }, MOD_PASSWORD);
  await mk('M4', { name: 'Garden City Moderator', email: 'm4.gardencity@example.com', ...modOf(H2, 'hotel') }, MOD_PASSWORD);
  await mk('M5', { name: 'Oasis Air Moderator', email: 'm5.oasis@example.com', ...modOf(AL4, 'airline') }, MOD_PASSWORD);

  // ---------- rooms ----------
  const avail = [{ _id: new Types.ObjectId(), from: dayDate(1), to: dayDate(31) }];
  const room = (hotel: any, name: string, price: number, blocks: any[] = []) => m.Room.create({
    hotelId: hotel._id, name, type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: price, isActive: true, availability: avail, blocks,
  });
  const R1 = await room(H1, 'Room 101', 1000);
  const R2 = await room(H1, 'Room 102', 1500);
  const R3 = await room(H1, 'Room 103', 1200);
  const R4 = await room(H1, 'Room 104', 1100);
  const R5 = await room(H1, 'Room 105', 1000, [{ _id: new Types.ObjectId(), from: dayDate(5), to: dayDate(9), reason: 'Maintenance' }]);
  const R6 = await room(H1, 'Room 106', 2000);
  const R7 = await room(H1, 'Room 107', 2000);
  const R8 = await room(H1, 'Room 108', 900);
  await room(H2, 'Room A', 800);
  await room(H2, 'Room B', 800);
  await room(H4, 'Room 1', 1300);
  await room(H4, 'Room 2', 1300);

  // ---------- flights ----------
  const cabins = (econCap: number, bizCap = 8) => [
    { cabinClass: 'Economy', capacity: econCap, price: 1000, currency: 'EGP', freeBaggageCount: 1, maxBagWeightKg: 23 },
    { cabinClass: 'Business', capacity: bizCap, price: 2000, currency: 'EGP', freeBaggageCount: 2, maxBagWeightKg: 32 },
  ];
  const flight = async (airline: any, number: string, from: string, to: string, n: number, time: string, minutes: number, econCap = 30) => {
    const departureAt = localToUtc(day(n), time, ap[from].timeZone);
    return m.Flight.create({
      airlineId: airline._id, flightNumber: number, departureAirportId: ap[from]._id, arrivalAirportId: ap[to]._id,
      departureAt, arrivalAt: new Date(departureAt.getTime() + minutes * 60000), departureLocalDate: day(n), status: 'Scheduled', cabins: cabins(econCap),
    });
  };
  const F1 = await flight(AL1, 'NW101', 'CAI', 'LXR', 5, '08:00', 70);
  const F2 = await flight(AL1, 'NW102', 'LXR', 'CAI', 9, '18:00', 70);
  const F3 = await flight(AL1, 'NW201', 'CAI', 'DXB', 6, '10:00', 210, 1);
  const F4 = await flight(AL1, 'NW301', 'CAI', 'DXB', 5, '14:00', 210, 20);
  const F5 = await flight(AL1, 'NW401', 'CAI', 'RUH', 7, '09:30', 150, 20);
  const F6 = await flight(AL1, 'NW501', 'CAI', 'DXB', 12, '07:00', 210, 20); // moved to the past after FB6
  const F7 = await flight(AL1, 'NW701', 'CAI', 'LHR', 10, '09:00', 300, 20);
  const F8 = await flight(AL2, 'RS801', 'CAI', 'DXB', 6, '16:00', 210, 20);
  const F9 = await flight(AL4, 'OA901', 'CAI', 'RUH', 8, '11:00', 150, 20);
  const F10 = await flight(AL2, 'RS110', 'DXB', 'CAI', 5, '06:00', 230, 20);
  const F11 = await flight(AL2, 'RS111', 'CAI', 'DXB', 8, '20:00', 210, 20);

  // ---------- bookings through the real services + Stripe test payments ----------
  const passenger = (u: any, i = 0) => ({
    firstName: u.name.split(' ')[0], lastName: u.name.split(' ').slice(1).join(' ') || 'Traveler',
    passengerType: 'adult', dateOfBirth: `198${i}-05-1${i}`, documentNumber: `A${String(10000000 + i * 7919 + u.email.length)}`,
  });
  const pay = async (kind: 'flight' | 'hotel', u: any, bookingId: string) => {
    const auth = authOf(u);
    await (kind === 'flight' ? flights : hotels).acceptPolicies(auth, bookingId);
    const created = await payments.create(auth, { bookingType: kind, bookingId });
    const payment = await m.Payment.findById(created.id).lean();
    const intent = await stripe.paymentIntents.confirm(payment.stripePaymentIntentId, fake ? undefined : { payment_method: 'pm_card_visa' });
    await (payments as any).processPaymentIntent(intent);
    const booking = await (kind === 'flight' ? m.FlightBooking : m.HotelBooking).findById(bookingId).lean();
    if (booking.status !== 'confirmed') throw new Error(`${kind} booking ${bookingId} was not confirmed after payment`);
    return booking;
  };
  const holdFlight = async (u: any, f: any, cabinClass = 'Economy', returnFlight?: any) =>
    idOf(await flights.createHold(authOf(u), {
      outboundFlightId: String(f._id), ...(returnFlight ? { returnFlightId: String(returnFlight._id) } : {}), cabinClass, passengers: [passenger(u, 1)],
    }));
  const bookFlight = async (u: any, f: any) => pay('flight', u, await holdFlight(u, f));
  const holdHotel = async (u: any, r: any, from: number, to: number) =>
    idOf(await hotels.createHold(authOf(u), { hotelId: String(r.hotelId), checkIn: day(from), checkOut: day(to), rooms: [{ roomId: String(r._id), adults: 2, children: [] }] }));
  const bookHotel = async (u: any, r: any, from: number, to: number) => pay('hotel', u, await holdHotel(u, r, from, to));

  const FB1 = await bookFlight(U1, F4);
  const FB3 = await bookFlight(U2, F4);
  const FB4 = await bookFlight(U6, F9);
  const FB5 = await bookFlight(U2, F5);
  // FB2: U1 booked F1, then cancelled (real Stripe refund: 50% tier at 5 days).
  const FB2 = await bookFlight(U1, F1);
  await flights.cancel(authOf(U1), String(FB2._id));
  await (refundsSvc as any).issueRefund('flight', String(FB2._id));
  // FB6: U1's past trip on F6 (F6 then becomes Departed in the past).
  const FB6 = await bookFlight(U1, F6);
  const f6Dep = localToUtc(day(-3), '07:00', 'Africa/Cairo');
  const f6Arr = new Date(f6Dep.getTime() + 210 * 60000);
  await m.Flight.updateOne({ _id: F6._id }, { $set: { departureAt: f6Dep, arrivalAt: f6Arr, departureLocalDate: day(-3), status: 'Departed' } });
  await m.FlightBooking.updateOne({ _id: FB6._id }, { $set: { departureAt: f6Dep, lastArrivalAt: f6Arr, 'segments.0.departureAt': f6Dep, 'segments.0.arrivalAt': f6Arr } });
  await flights.completeTrips(new Date());
  // FB7: U2 hold older than 10 minutes, Expired, PaymentIntent cancelled.
  const fb7 = await holdFlight(U2, F1);
  await flights.acceptPolicies(authOf(U2), fb7);
  await payments.create(authOf(U2), { bookingType: 'flight', bookingId: fb7 });
  const past = new Date(Date.now() - 15 * 60000);
  await m.FlightBooking.updateOne({ _id: fb7 }, { $set: { holdExpiresAt: past, createdAt: new Date(past.getTime() - 10 * 60000) } }, { timestamps: false });
  await m.Payment.updateOne({ bookingId: new Types.ObjectId(fb7) }, { $set: { holdExpiresAt: past } });
  await flights.expireHolds(new Date());
  await payments.cancelExpiredIntents(new Date());
  // HOLD-F5 (re-apply right before FLT-S08 as well)
  await holdFlight(U1, F5);

  // Hotels
  const HB2 = await bookHotel(U1, R1, 20, 22);
  const HB4 = await bookHotel(U2, R8, 5, 6);
  const HB5 = await bookHotel(U2, R4, 6, 7);
  const HB6 = await bookHotel(U1, R2, 15, 16);
  await hotels.cancel(authOf(U1), String(HB6._id));
  await (refundsSvc as any).issueRefund('hotel', String(HB6._id));
  const hb3 = await holdHotel(U2, R2, 25, 26);
  await m.HotelBooking.updateOne({ _id: hb3 }, { $set: { holdExpiresAt: past } });
  await hotels.expireHolds(new Date());
  // Completed stays: booked and paid for future nights, then moved into the past.
  const completeStay = async (u: any, r: any, from: number, to: number, pastIn: number) => {
    const b = await bookHotel(u, r, from, to);
    const nights = to - from;
    await m.HotelBooking.updateOne({ _id: b._id }, { $set: { checkIn: dayDate(pastIn), checkOut: dayDate(pastIn + nights) } });
    return b;
  };
  const HB1 = await completeStay(U1, R7, 10, 12, -6);
  const reviewers = [U2, U4, U5, U6, U7, ...extra];
  const stays: any[] = [];
  for (let i = 0; i < reviewers.length; i += 1) {
    const r = i < 5 ? R2 : R3;
    const start = 10 + (i < 5 ? i : i - 5);
    stays.push(await completeStay(reviewers[i], r, start, start + 1, -60 + i * 4));
  }
  await hotels.completeStays(new Date());
  const ratings = [5, 4, 5, 3, 4, 5, 2, 4, 5, 3, 4];
  const comments = ['Great view of the Nile.', 'Clean rooms, friendly staff.', 'Lovely stay, breakfast was good.', 'Average, a bit noisy.',
    'Good location.', 'Excellent service!', 'Air conditioning did not work well.', 'Would stay again.', 'Perfect for a weekend.',
    'Okay for the price.', 'Nice pool.'];
  const reviewDocs: any[] = [];
  for (let i = 0; i < stays.length; i += 1) {
    const rv = await reviews.create(authOf(reviewers[i]), String(stays[i]._id), { rating: ratings[i], comment: comments[i] });
    const rid = idOf(rv);
    await m.Review.updateOne({ _id: rid }, { $set: { createdAt: dayDate(-55 + i * 4) } }, { timestamps: false });
    reviewDocs.push(await m.Review.findById(rid).lean());
  }

  // ---------- notifications (NOT1): schedule change for U1's FB1 flight ----------
  await events.emit('flight.scheduleChanged', {
    flightId: String(F4._id), flightNumber: 'NW301', userIds: [String(U1._id)],
    oldDeparture: localString(new Date(F4.departureAt.getTime() - 3600000), 'Africa/Cairo'),
    newDeparture: localString(F4.departureAt, 'Africa/Cairo'),
    oldArrival: localString(new Date(F4.arrivalAt.getTime() - 3600000), 'Asia/Dubai'),
    newArrival: localString(F4.arrivalAt, 'Asia/Dubai'),
  });

  // ---------- itineraries ----------
  const actImg = async () => [await upload('activity'), await upload('activity')];
  const act = (name: string, attr?: any, extraFields: any = {}) => ({
    _id: new Types.ObjectId(), name, description: `${name} visit`, ...(attr ? { attractionId: String(attr.attraction_id) } : {}), images: [], ...extraFields,
  });
  const mkDays = (start: number, cities: string[], perDay: (i: number) => any = () => ({})) =>
    cities.map((cityId, i) => ({ _id: new Types.ObjectId(), dayNumber: i + 1, cityId, date: dayDate(start + i), activities: [], budgets: [], notes: '', ...perDay(i) }));
  const budget = (category: string, amount: number, currency = 'EGP') => ({ _id: new Types.ObjectId(), category, amount, currency });
  const transport = (from: string, to: string, amount: number, mode: string, dayNumber: number, currency = 'EGP') =>
    ({ _id: new Types.ObjectId(), fromCityId: from, toCityId: to, amount, currency, mode, dayNumber });

  const I1 = await m.Itinerary.create({
    ownerId: U1._id, title: 'Cairo and Luxor getaway', countries: ['EG'], startDate: dayDate(5), isPublic: false,
    days: mkDays(5, ['cairo', 'cairo', 'luxor', 'luxor'], (i) => ({
      notes: ['Arrive and check in; evening walk on the Corniche.', 'Museum day, book tickets online.', 'Train to Luxor in the morning.', 'West Bank tombs, early start.'][i],
      activities: [act(['Egyptian Museum', 'Khan el-Khalili bazaar', 'Karnak Temple', 'Valley of the Kings'][i], (i < 2 ? cairoAttr : luxorAttr)[i % 2])],
    })),
  });
  const i2Images: any[] = [];
  for (let i = 0; i < 5; i += 1) i2Images.push(await actImg());
  const I2 = await m.Itinerary.create({
    ownerId: U1._id, title: 'Nile Discovery', countries: ['EG'], startDate: dayDate(12), isPublic: true,
    days: mkDays(12, ['cairo', 'cairo', 'luxor', 'luxor', 'luxor'], (i) => ({
      notes: `Day ${i + 1} on the Nile trip.`,
      activities: [act(['Pyramids of Giza', 'Nile felucca ride', 'Luxor Temple', 'Hot air balloon', 'Karnak sound and light'][i], (i < 2 ? cairoAttr : luxorAttr)[0], { images: i2Images[i], cost: 300 + i * 100, costCurrency: 'EGP' })],
      budgets: [budget('food', 400), budget('accommodation', 1500)],
    })),
    transportCosts: [transport('cairo', 'luxor', 900, 'train', 3)],
  });
  const I3 = await m.Itinerary.create({
    ownerId: U1._id, title: 'Grand Egypt in 60 days', countries: ['EG'], startDate: dayDate(30), isPublic: true,
    days: mkDays(30, Array.from({ length: 60 }, (_, i) => (i < 30 ? 'cairo' : 'luxor')), (i) => ({ notes: `Day ${i + 1}` })),
  });
  const I3c = await m.Itinerary.create({
    ownerId: U2._id, title: 'Grand Egypt in 60 days (copy)', countries: ['EG'], startDate: dayDate(30), isPublic: false, clonedFrom: I3._id,
    days: mkDays(30, Array.from({ length: 60 }, (_, i) => (i < 30 ? 'cairo' : 'luxor')), (i) => ({ notes: `Day ${i + 1}` })),
  });
  const I4 = await m.Itinerary.create({
    ownerId: U1._id, title: 'Budget trip (EGP)', countries: ['EG'], startDate: dayDate(6), isPublic: false,
    days: mkDays(6, ['cairo', 'luxor'], (i) => (i === 0
      ? { budgets: [budget('food', 500), budget('accommodation', 2000), budget('localTransportation', 300)], activities: [act('Pyramids tour', cairoAttr[0], { cost: 700, costCurrency: 'EGP' })] }
      : {})),
    transportCosts: [transport('cairo', 'luxor', 1000, 'train', 2)],
  });
  const I5 = await m.Itinerary.create({
    ownerId: U1._id, title: 'Mixed currency trip', countries: ['EG'], startDate: dayDate(7), isPublic: false,
    days: mkDays(7, ['cairo'], () => ({ budgets: [budget('food', 1000)], activities: [act('Sound and light show', undefined, { cost: 50, costCurrency: 'USD' })] })),
  });
  const I6 = await m.Itinerary.create({ ownerId: U5._id, title: 'Weekend in Luxor', countries: ['EG'], startDate: dayDate(9), isPublic: true, days: mkDays(9, ['luxor', 'luxor']) });
  const I7 = await m.Itinerary.create({ ownerId: U2._id, title: 'Cairo food tour', countries: ['EG'], startDate: dayDate(11), isPublic: true, days: mkDays(11, ['cairo']) });

  // ---------- FX1: today's rates cached in the database ----------
  let fxNote: string;
  try {
    const r = await fx.getRates();
    fxNote = `cached from the API for ${r.date} (base ${r.base}, EGP ${r.rates?.EGP}, USD ${r.rates?.USD})`;
  } catch (e) {
    const today = new Date().toISOString().slice(0, 10);
    await conn.collection('fxrates').updateOne({ rateDate: today }, { $set: {
      rateDate: today, base: 'USD', rates: { USD: 1, EGP: 50.6, EUR: 0.95, GBP: 0.79, SAR: 3.75, AED: 3.6725 }, fetchedAt: new Date(), source: 'seed fallback (API unreachable)',
    } }, { upsert: true });
    fxNote = `API unreachable (${(e as Error).message}); fallback rates stored for ${today}. Set FXRATESAPI_KEY and run the seed again for real rates.`;
  }

  // ---------- blog ----------
  const post = async (author: any, title: string, body: string, tags: string[], publishedDaysAgo: number | null, images = 0) => {
    const imgs: any[] = [];
    for (let i = 0; i < images; i += 1) imgs.push(await upload('post'));
    const p = await m.Post.create({ authorId: author._id, title, body, tags, images: imgs, status: publishedDaysAgo === null ? 'draft' : 'published',
      publishedAt: publishedDaysAgo === null ? null : dayDate(-publishedDaysAgo) });
    if (publishedDaysAgo !== null) await m.Post.updateOne({ _id: p._id }, { $set: { createdAt: dayDate(-publishedDaysAgo) } }, { timestamps: false });
    return p;
  };
  const likeAll = async (p: any, users: any[]) => {
    for (const u of users) await m.PostLike.create({ postId: p._id, userId: u._id });
  };
  const comment = async (p: any, u: any, body: string) => m.Comment.create({ postId: p._id, authorId: u._id, body });
  const recount = async (p: any) => m.Post.updateOne({ _id: p._id }, { $set: {
    likeCount: await m.PostLike.countDocuments({ postId: p._id }), commentCount: await m.Comment.countDocuments({ postId: p._id }) } });

  const P1 = await post(U1, 'Draft: packing list for Egypt', 'What to pack for a week in Cairo and Luxor.', ['egypt', 'packing'], null, 1);
  const P2 = await post(U1, 'Sunset on the Nile', 'A felucca ride at sunset was the highlight of our trip along the Nile.', ['egypt', 'nile'], 8, 2);
  const C1 = await comment(P2, U2, 'Beautiful photos!');
  await comment(P2, U5, 'Adding this to my list.');
  const C2 = await comment(P2, extra[5], 'Spam spam visit my site');
  await likeAll(P2, [U2]);
  await recount(P2);
  const P3 = await post(U2, 'Street food in Cairo', 'Koshari, ful and ta3meya: a quick guide.', ['cairo', 'food'], 6);
  const authors = [U1, U2, U3, U4, U6, U7, extra[0], extra[1], extra[2], extra[3], extra[4]];
  const pool = [U1, U2, U3, U4, U5, U6, U7, ...extra];
  const scores = [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 3];
  const searchPosts: any[] = [];
  let C3: any = null;
  for (let i = 0; i < 11; i += 1) {
    const p = await post(authors[i], `Luxor guide #${i + 4}`, `Tips for visiting Luxor: temples, tombs and the Nile. Part ${i + 4}.`, ['luxor', 'egypt'], 30 - i);
    const commentsHere = i === 2 ? 1 : 0;
    await likeAll(p, pool.filter((u) => u !== authors[i]).slice(0, scores[i] - commentsHere));
    if (i === 2) C3 = await comment(p, U4, 'Rude comment for direct moderation');
    await recount(p);
    searchPosts.push(p);
  }
  const P15 = await post(U5, 'My first trip', 'A short note about my weekend in Luxor.', ['travel'], 3);

  // ---------- reports and audit log ----------
  const report = (by: any, targetType: string, targetId: any, reason: string) =>
    m.Report.create({ reporterId: by._id, targetType, targetId, reason, status: 'open' });
  await report(U1, 'post', searchPosts[1]._id, 'Copied content');
  await report(U7, 'comment', C2._id, 'Spam');
  await report(U6, 'review', reviewDocs[6]._id, 'Offensive language');
  await report(extra[0], 'itinerary', I7._id, 'Misleading information');
  for (const [action, target, i] of [['moderator.created', M1, 9], ['moderator.created', M3, 8], ['account.suspended', U3, 7]] as const) {
    const doc = await m.AuditLog.create({ actorId: A1._id, action, targetType: 'user', targetId: String((target as any)._id), details: { email: (target as any).email } });
    await m.AuditLog.updateOne({ _id: doc._id }, { $set: { createdAt: dayDate(-i) } }, { timestamps: false });
  }

  // ---------- re-apply rows ----------
  await m.User.updateOne({ _id: U4._id }, { $set: { failedLoginAttempts: 5, lockUntil: new Date(Date.now() + 15 * 60000) } });
  await m.User.updateOne({ _id: U2._id }, { $set: { lastActivityAt: new Date(Date.now() - 31 * 60000) } });

  // ---------- summary ----------
  const ref = async (b: any, model: any) => (await model.findById(b._id ?? b).lean())?.bookingReference ?? `(id ${String(b._id ?? b)})`;
  log('\n## Flights (times are local at each airport)\n\n| Seed | Flight | Route | Departs (local) | Departs (UTC) | Notes |\n|---|---|---|---|---|---|');
  const fl = (s: string, f: any, from: string, to: string, note: string) =>
    log(`| ${s} | ${f.flightNumber} | ${from} → ${to} | ${localString(f.departureAt, ap[from].timeZone)} | ${f.departureAt.toISOString()} | ${note} |`);
  fl('F1', F1, 'CAI', 'LXR', 'Economy 1,000 / Business 2,000');
  fl('F2', F2, 'LXR', 'CAI', 'return of F1');
  fl('F3', F3, 'CAI', 'DXB', 'exactly 1 Economy seat');
  fl('F4', F4, 'CAI', 'DXB', 'FB1 (U1), FB3 (U2)');
  fl('F5', F5, 'CAI', 'RUH', 'FB5 (U2) + HOLD-F5');
  log(`| F6 | NW501 | CAI → DXB | ${localString(f6Dep, 'Africa/Cairo')} | ${f6Dep.toISOString()} | Departed, FB6 (U1) |`);
  log(`| F7 | NW701 | CAI → LHR | ${localString(F7.departureAt, 'Africa/Cairo')} | ${F7.departureAt.toISOString()} | arrives ${localString(F7.arrivalAt, 'Europe/London')} London = ${F7.arrivalAt.toISOString()} UTC |`);
  fl('F8', F8, 'CAI', 'DXB', 'AL2 (cross-ownership)');
  fl('F9', F9, 'CAI', 'RUH', 'AL4, FB4 (U6)');
  fl('F10', F10, 'DXB', 'CAI', 'AL2, itinerary search');
  fl('F11', F11, 'CAI', 'DXB', 'AL2, itinerary search');
  log(`\nEMPTY search: CAI → JFK on ${day(5)} (no flights).`);
  log('\n## Bookings\n\n| Seed | Reference | Notes |\n|---|---|---|');
  for (const [s, b, mm, note] of [
    ['FB1', FB1, m.FlightBooking, 'U1, F4, Confirmed: never cancel'], ['FB2', FB2, m.FlightBooking, 'U1, Cancelled (refund 500)'],
    ['FB3', FB3, m.FlightBooking, 'U2, F4, Confirmed 1,000 (fallback, refund 500)'], ['FB4', FB4, m.FlightBooking, 'U6, F9'],
    ['FB5', FB5, m.FlightBooking, 'U2, F5'], ['FB6', FB6, m.FlightBooking, 'U1, F6 past'], ['FB7', fb7, m.FlightBooking, 'U2, Expired'],
    ['HB1', HB1, m.HotelBooking, 'U1, R7, Completed, no review'], ['HB2', HB2, m.HotelBooking, 'U1, R1, Confirmed: never cancel'],
    ['HB3', hb3, m.HotelBooking, 'U2, Expired'], ['HB4', HB4, m.HotelBooking, 'U2, R8 900 (fallback, refund 450)'],
    ['HB5', HB5, m.HotelBooking, 'U2, R4'], ['HB6', HB6, m.HotelBooking, 'U1, Cancelled'],
  ] as const) log(`| ${s} | ${await ref(b, mm)} | ${note} |`);
  log('\n## IDs\n');
  const ids: Record<string, any> = { AL1, AL2, AL4, H1, H2, H4, R1, R2, R3, R4, R5, R6, R7, R8, I1, I2, I3, I3c, I4, I5, I6, I7, P1, P2, P3, P15, C1, C3,
    P4: searchPosts[0], P5: searchPosts[1], P6: searchPosts[2], P13: searchPosts[9], P14: searchPosts[10] };
  for (const [k, v] of Object.entries(ids)) log(`- ${k}: ${String(v?._id)}`);
  log(`\n## Other\n\n- FX1: ${fxNote}\n- FXF: set FX_RATES_DISABLED=true in .env and restart the backend; the itinerary budget then uses the last cached rates.`);
  log('- NEW-MOD / ACC-S01: use unused emails, e.g. newmod.eval@example.com / TempPass2026 and newuser.eval@example.com.');
  log('- AL3 / H3: name "Desert Air" code DA / "Aswan Nile Lodge", Aswan; logo/photo: eval-files/airline-logo.png, eval-files/hotel-photo.png.');
  log('- IMG: test files are in backend/eval-files (valid.jpg, valid.png, doc.pdf, big.jpg, image-1..6.png, airline-logo.png).');
  log('- U4 lock and S1 inactive session expire: run "npm run seed:eval:reapply" right before the slot (log in as U2 in a browser first).');
  log(`- Stripe: ${fake ? 'FAKE (local test only)' : 'real test PaymentIntents; refunds for FB2 and HB6 are in the Stripe dashboard'}.`);

  const outDir = join(process.cwd(), 'eval-output');
  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, 'EVAL-DATA.md'), out.join('\n') + '\n');
  console.log(`\nDone. Summary written to ${join(outDir, 'EVAL-DATA.md')}`);
}

// =====================================================================
/** Rows that expire: U4 lock (15 min), S1 inactive session (30 min), HOLD-F5 (10 min). */
async function reapply(ctx: any) {
  const { models: m, flights } = ctx;
  const U4 = await m.User.findOne({ email: 'u4.karim@example.com' });
  const U2 = await m.User.findOne({ email: 'u2.omar@example.com' });
  const U1 = await m.User.findOne({ email: 'u1.nour@example.com' });
  const F5 = await m.Flight.findOne({ flightNumber: 'NW401' });
  if (!U4 || !U2 || !U1 || !F5) throw new Error('Evaluation data not found. Run seed:eval first.');
  await m.User.updateOne({ _id: U4._id }, { $set: { failedLoginAttempts: 5, lockUntil: new Date(Date.now() + 15 * 60000) } });
  console.log(`U4 ${U4.email} locked until ${new Date(Date.now() + 15 * 60000).toLocaleTimeString()}`);
  await m.User.updateOne({ _id: U2._id }, { $set: { lastActivityAt: new Date(Date.now() - 31 * 60000) } });
  console.log(`S1: ${U2.email} last activity moved 31 minutes back; the next request in U2's browser is rejected.`);
  if (F5.status === 'Scheduled' && F5.departureAt > new Date()) {
    const hold = await flights.createHold(authOf(U1), {
      outboundFlightId: String(F5._id), cabinClass: 'Economy',
      passengers: [{ firstName: 'Nour', lastName: 'Hassan', passengerType: 'adult', dateOfBirth: '1990-05-10', documentNumber: 'A55500011' }],
    });
    console.log(`HOLD-F5: pending hold ${hold.bookingReference ?? idOf(hold)} on NW401 for U1, expires in 10 minutes.`);
  } else {
    console.log('HOLD-F5 skipped: F5 is no longer Scheduled (reset the data first).');
  }
}

main().catch((error) => {
  console.error(`\nSeed failed: ${(error as Error).message}`);
  process.exitCode = 1;
});
