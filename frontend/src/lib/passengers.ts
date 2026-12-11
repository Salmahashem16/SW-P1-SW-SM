import type { PassengerType } from "./booking-types";

/**
 * FLT-12 (b) / FLT-19, mirroring backend flight-booking.rules.ts: a
 * passenger's type comes from their age on the outbound departure date.
 * The backend checks the same rules again.
 */
export const MAX_PASSENGERS = 9;

/** Whole years between two YYYY-MM-DD / ISO dates, read as UTC days. */
export function ageOn(dateOfBirth: string, on: string | Date): number | null {
  const dob = new Date(`${dateOfBirth.slice(0, 10)}T00:00:00Z`);
  const day = typeof on === "string" ? new Date(on) : on;
  if (Number.isNaN(dob.getTime()) || Number.isNaN(day.getTime())) return null;
  let age = day.getUTCFullYear() - dob.getUTCFullYear();
  if (
    day.getUTCMonth() < dob.getUTCMonth() ||
    (day.getUTCMonth() === dob.getUTCMonth() && day.getUTCDate() < dob.getUTCDate())
  ) {
    age -= 1;
  }
  return age;
}

export function passengerTypeForAge(age: number): PassengerType {
  if (age >= 12) return "adult";
  if (age >= 2) return "child";
  return "infant";
}

export interface PassengerDraft {
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  documentNumber: string;
}

export type PassengerErrors = Partial<Record<keyof PassengerDraft, string>>;

export const blankPassenger = (): PassengerDraft => ({
  firstName: "",
  lastName: "",
  dateOfBirth: "",
  documentNumber: "",
});

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Field errors for one passenger, checked against the outbound departure. */
export function validatePassenger(p: PassengerDraft, departureAt: string | null): PassengerErrors {
  const errors: PassengerErrors = {};
  const name = (v: string, label: string) => {
    const t = v.trim();
    if (!t) return `${label} is required`;
    if (t.length > 100) return `${label} must be at most 100 characters`;
    if (!/^[\p{L}][\p{L}\s'.-]*$/u.test(t)) return `${label} can only contain letters, spaces, ' . and -`;
    return null;
  };
  const first = name(p.firstName, "First name");
  if (first) errors.firstName = first;
  const last = name(p.lastName, "Last name");
  if (last) errors.lastName = last;

  if (!DAY.test(p.dateOfBirth)) {
    errors.dateOfBirth = "Date of birth is required";
  } else if (departureAt && new Date(`${p.dateOfBirth}T00:00:00Z`) > new Date(departureAt)) {
    errors.dateOfBirth = "Date of birth can't be after the flight";
  } else if ((ageOn(p.dateOfBirth, departureAt ?? new Date()) ?? 0) > 120) {
    errors.dateOfBirth = "Check the year of birth";
  }

  const doc = p.documentNumber.trim();
  if (!doc) errors.documentNumber = "Passport or ID number is required";
  else if (doc.length > 50) errors.documentNumber = "Passport or ID number must be at most 50 characters";
  else if (!/^[A-Za-z0-9][A-Za-z0-9 -]{3,49}$/.test(doc)) {
    errors.documentNumber = "Use 4–50 letters, digits, spaces or dashes, as printed on the document";
  }
  return errors;
}

/** The type each passenger will be booked as, or null until their DOB is valid. */
export function derivedTypes(passengers: PassengerDraft[], departureAt: string | null): (PassengerType | null)[] {
  return passengers.map((p) => {
    if (!departureAt || !DAY.test(p.dateOfBirth)) return null;
    const age = ageOn(p.dateOfBirth, departureAt);
    return age === null || age < 0 ? null : passengerTypeForAge(age);
  });
}

/** Booking-wide rules: at least one adult, no more infants than adults. */
export function groupError(types: (PassengerType | null)[]): string | null {
  if (types.length > MAX_PASSENGERS) return `A booking can have at most ${MAX_PASSENGERS} passengers`;
  if (types.some((t) => t === null)) return null;
  const adults = types.filter((t) => t === "adult").length;
  const infants = types.filter((t) => t === "infant").length;
  if (adults < 1) return "A booking needs at least one adult (12 or older on the departure date)";
  if (infants > adults) return "Each infant must travel with an adult";
  return null;
}
