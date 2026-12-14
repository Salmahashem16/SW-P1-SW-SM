/** Member 6: shapes returned by the itineraries API. */

export interface ActivityImage {
  _id: string;
  url: string;
  filename: string;
}

export interface Activity {
  _id: string;
  name: string;
  description?: string;
  attractionId?: string;
  /** ITN-10: optional time (HH:MM) and cost. */
  time?: string;
  cost?: number;
  costCurrency?: string;
  images?: ActivityImage[];
}

export const BUDGET_CATEGORIES = ["food", "accommodation", "localTransportation", "activities"] as const;
export type BudgetCategory = (typeof BUDGET_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<string, string> = {
  food: "Food",
  accommodation: "Accommodation",
  localTransportation: "In-city transport",
  activities: "Activities",
  intercityTransportation: "Intercity transport",
};

export interface BudgetEntry {
  _id: string;
  category: BudgetCategory;
  amount: number;
  currency: string;
  description?: string;
}

export interface ItineraryDay {
  _id: string;
  dayNumber: number;
  cityId: string;
  date: string;
  /** ITN-05 */
  notes?: string;
  activities: Activity[];
  budgets: BudgetEntry[];
}

export interface TransportCost {
  _id: string;
  fromCityId: string;
  toCityId: string;
  amount: number;
  currency: string;
  description?: string;
  /** ITN-16 */
  mode?: TransportMode;
  dayNumber?: number;
}

export const TRANSPORT_MODES = ["flight", "train", "bus", "car", "ferry", "other"] as const;
export type TransportMode = (typeof TRANSPORT_MODES)[number];
export const TRANSPORT_MODE_LABELS: Record<TransportMode, string> = {
  flight: "Flight",
  train: "Train",
  bus: "Bus",
  car: "Car",
  ferry: "Ferry",
  other: "Other",
};

export interface Itinerary {
  _id: string;
  ownerId: string;
  title: string;
  countries: string[];
  startDate: string;
  isPublic: boolean;
  clonedFrom?: string;
  days: ItineraryDay[];
  transportCosts: TransportCost[];
  createdAt: string;
  updatedAt: string;
}

/** GET /api/itineraries/:id/budget-summary[/converted] (ITN-14, ITN-18) */
export interface BudgetSummary {
  totalsByCurrency: Record<string, number>;
  categoriesByCurrency: Record<string, Record<string, number>>;
  conversionApplied: boolean;
  targetCurrency?: string;
  convertedTotal?: number;
  convertedCategories?: Record<string, number>;
  rateDate?: string | null;
  /** ITN-18: true when the API failed and the last cached rates were used. */
  ratesStale?: boolean;
  note?: string;
}

export interface PublicItineraryPage {
  items: Itinerary[];
  total: number;
  page: number;
  limit: number;
}

export interface Country {
  code: string;
  name: string;
}
export interface City {
  id: string;
  name: string;
  countryCode: string;
}
export interface Attraction {
  id: string;
  name: string;
  cityId: string;
}

/** ITN-01, ITN-05: same limits the requirements set. */
export const MAX_TITLE = 100;
export const MAX_DAYS = 60;

/** Day (YYYY-MM-DD) of a stored date. Itinerary dates are stored at UTC midnight. */
export const dayOf = (value: string) => value.slice(0, 10);

export function addDays(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Sum amounts per currency (amounts in different currencies are never added together). */
export function sumByCurrency(entries: { amount: number; currency: string }[]): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const e of entries) totals[e.currency] = Math.round(((totals[e.currency] ?? 0) + e.amount) * 100) / 100;
  return totals;
}

/** ITN-10 / ITN-14: activity costs as budget-like entries (counted under Activities). */
export function activityCosts(day: ItineraryDay): { amount: number; currency: string }[] {
  return (day.activities ?? [])
    .filter((a) => typeof a.cost === "number" && a.cost > 0)
    .map((a) => ({ amount: a.cost!, currency: a.costCurrency ?? "EGP" }));
}

/** ITN-14: a day's total: budget entries, activity costs and transport entries set on that day. */
export function dayTotals(itinerary: Itinerary, day: ItineraryDay): Record<string, number> {
  return sumByCurrency([
    ...(day.budgets ?? []),
    ...activityCosts(day),
    ...(itinerary.transportCosts ?? []).filter((t) => t.dayNumber === day.dayNumber),
  ]);
}

/** Adds several { currency: amount } maps together. */
export function sumTotals(maps: Record<string, number>[]): Record<string, number> {
  return sumByCurrency(maps.flatMap((m) => Object.entries(m).map(([currency, amount]) => ({ currency, amount }))));
}

export interface CityGroup {
  cityId: string;
  days: ItineraryDay[];
  firstDay: string;
  lastDay: string;
}

/** ITN-09: consecutive days in the same city form one group. */
export function groupDaysByCity(days: ItineraryDay[]): CityGroup[] {
  const groups: CityGroup[] = [];
  for (const day of days) {
    const last = groups.at(-1);
    if (last && last.cityId === day.cityId) {
      last.days.push(day);
      last.lastDay = dayOf(day.date);
    } else {
      groups.push({ cityId: day.cityId, days: [day], firstDay: dayOf(day.date), lastDay: dayOf(day.date) });
    }
  }
  return groups;
}
