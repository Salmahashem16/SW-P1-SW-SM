export const CABIN_CLASSES = [
  "Economy",
  "Premium Economy",
  "Business",
  "First",
] as const;

export type CabinClass = (typeof CABIN_CLASSES)[number];

export type TripType = "one-way" | "round-trip";

export type FlightStatus =
  | "Scheduled"
  | "Cancelled"
  | "Departed";

export interface Airport {
  _id: string;
  code: string;
  name: string;
  city: string;
  country: string;
  timeZone: string;
}

export interface Airline {
  _id: string;
  name: string;
  code: string;
  logo?: string | null;
}

export interface Cabin {
  _id: string;
  cabinClass: CabinClass;
  capacity: number;
  price: number;
  currency: string;
  freeBaggageCount: number;
  maxBagWeightKg: number;
}

export interface Flight {
  _id: string;
  airlineId: string;
  flightNumber: string;
  departureAirportId: string;
  arrivalAirportId: string;
  departureAt: string;
  arrivalAt: string;
  departureLocalDate: string;
  status: FlightStatus;
  cabins: Cabin[];
}

export interface FlightSearchResult extends Flight {
  selectedCabin: Cabin;
  displayedPrice: number;
  currency: string;
}

export interface FlightPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface FlightLeg {
  data: FlightSearchResult[];
  pagination: FlightPagination;
}

export interface FlightSearchResponse {
  tripType: TripType;
  outbound: FlightLeg;
  inbound?: FlightLeg;
}

export interface FlightSearchQuery {
  departureAirportId: string;
  arrivalAirportId: string;
  departureDate: string;
  tripType?: TripType;
  returnDate?: string;
  cabinClass?: CabinClass;
  adults?: number;
  children?: number;
  infants?: number;
  minPrice?: number;
  maxPrice?: number;
  sortBy?: "price" | "departure" | "arrival";
  sortOrder?: "asc" | "desc";
  page?: number;
  limit?: number;
}

export const FLIGHT_SEARCH_KEYS = [
  "departureAirportId",
  "arrivalAirportId",
  "departureDate",
  "tripType",
  "returnDate",
  "cabinClass",
  "adults",
  "children",
  "infants",
  "minPrice",
  "maxPrice",
  "sortBy",
  "sortOrder",
  "page",
  "limit",
] as const;

export function buildFlightSearchQuery(
  query: FlightSearchQuery,
): string {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") {
      params.set(key, String(value));
    }
  }

  return params.toString();
}

// GEN-06: Display times in the relevant airport's time zone.
export function formatAirportTime(
  date: string,
  timeZone = "UTC",
): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZoneName: "short",
  }).format(new Date(date));
}
export interface BaggagePolicy {
  extraBagPrice: number;
  maxExtraBags: number;
}

/** FLT-09: one cancellation tier. */
export interface CancellationTier {
  daysBeforeDeparture: number;
  refundPercentage: number;
}

/**
 * FLT-09: an airline's cancellation tiers. Older data may still hold the
 * single { cancellationDeadlineHours, refundPercentage } rule.
 */
export type CancellationPolicy =
  | { tiers: CancellationTier[] }
  | { cancellationDeadlineHours: number; refundPercentage: number };

/** The tiers of a policy, highest threshold first. */
export function policyTiers(policy: CancellationPolicy | null | undefined): CancellationTier[] {
  if (!policy) return [];
  if ("tiers" in policy && Array.isArray(policy.tiers)) {
    return [...policy.tiers].sort((a, b) => b.daysBeforeDeparture - a.daysBeforeDeparture);
  }
  if ("cancellationDeadlineHours" in policy) {
    return [{ daysBeforeDeparture: Math.ceil(policy.cancellationDeadlineHours / 24), refundPercentage: policy.refundPercentage }];
  }
  return [];
}

/** "7+ days before departure: 100% refund" */
export function describeTier(t: CancellationTier): string {
  const when = t.daysBeforeDeparture === 0
    ? "Any time before departure"
    : `${t.daysBeforeDeparture}+ day${t.daysBeforeDeparture === 1 ? "" : "s"} before departure`;
  return `${when}: ${t.refundPercentage}% refund`;
}

export interface AirlineDetails extends Airline {
  isActive: boolean;
  baggagePolicy: BaggagePolicy | null;
  cancellationPolicy: CancellationPolicy | null;
}

export interface FlightDetails extends Omit<
  Flight,
  "airlineId" | "departureAirportId" | "arrivalAirportId"
> {
  airlineId: Airline & {
    isActive: boolean;
  };
  departureAirportId: Airport;
  arrivalAirportId: Airport;
}

export function formatFlightDuration(
  departureAt: string,
  arrivalAt: string,
): string {
  const minutes = Math.round(
    (new Date(arrivalAt).getTime() -
      new Date(departureAt).getTime()) /
      60000,
  );

  if (!Number.isFinite(minutes) || minutes < 0) {
    return "Unavailable";
  }

  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  return `${hours}h ${remainingMinutes}m`;
}