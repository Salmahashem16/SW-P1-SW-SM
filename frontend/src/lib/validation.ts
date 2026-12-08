/**
 * Client-side checks that mirror the backend's rules, so users see
 * field-level messages before submitting (GEN-02). The backend still
 * validates everything (GEN-13).
 */

export const PASSWORD_RULE =
  "Password must be at least 8 characters and include a letter and a digit";

export const rules = {
  required: (value: string, label: string) =>
    value.trim() ? null : `${label} is required`,

  name: (value: string) => {
    const v = value.trim();
    if (!v) return "Name is required";
    if (v.length < 2) return "Name must be at least 2 characters";
    if (v.length > 100) return "Name must be at most 100 characters";
    return null;
  },

  email: (value: string) => {
    const v = value.trim();
    if (!v) return "Email is required";
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? null : "Enter a valid email address";
  },

  password: (value: string) =>
    /^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(value) ? null : PASSWORD_RULE,

  phone: (value: string) =>
    !value.trim() || /^\+?[0-9][0-9\s-]{6,19}$/.test(value.trim())
      ? null
      : "Phone number must contain 7 to 20 digits and may start with +",

  currency: (value: string) =>
    /^[A-Za-z]{3}$/.test(value.trim())
      ? null
      : "Preferred currency must be a 3-letter currency code",

  objectId: (value: string, label: string) =>
    /^[a-f0-9]{24}$/i.test(value.trim()) ? null : `${label} must be a valid id (24 characters)`,

  maxLength: (value: string, max: number, label: string) =>
    value.length <= max ? null : `${label} must be at most ${max} characters`,
};

/** Runs a map of checks and returns only the failing fields. */
export function validate<F extends string>(
  checks: Record<F, string | null>,
): Partial<Record<F, string>> {
  const errors: Partial<Record<F, string>> = {};
  for (const [field, error] of Object.entries(checks) as [F, string | null][]) {
    if (error) errors[field] = error;
  }
  return errors;
}

/** Common ISO codes for the currency picker; any 3-letter code is accepted. */
export const COMMON_CURRENCIES = [
  "USD", "EUR", "GBP", "EGP", "SAR", "AED", "KWD", "QAR", "JOD", "TRY",
  "CHF", "JPY", "CNY", "INR", "CAD", "AUD",
];
