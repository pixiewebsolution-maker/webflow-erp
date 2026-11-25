import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

/** Trimmed, lower-cased email, or null if empty/invalid-looking. */
export function normalizeEmail(raw: string | null | undefined): string | null {
  const v = raw?.trim().toLowerCase();
  if (!v || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return null;
  return v;
}

/**
 * Phone number in E.164 (+919812345678). Numbers without a country code are read using
 * `defaultCountry` (the workspace's country). Returns null when it can't be understood.
 */
export function normalizePhone(raw: string | null | undefined, defaultCountry?: string | null): string | null {
  const v = raw?.trim();
  if (!v) return null;
  // "00" international prefix -> "+"
  const cleaned = v.startsWith('00') ? `+${v.slice(2)}` : v;
  const parsed = parsePhoneNumberFromString(
    cleaned,
    defaultCountry ? (defaultCountry.toUpperCase() as CountryCode) : undefined,
  );
  if (!parsed || !parsed.isPossible()) return null;
  return parsed.number;
}

/** "Priya Sharma" -> { firstName: "Priya", lastName: "Sharma" } */
export function splitFullName(full: string | null | undefined): { firstName: string | null; lastName: string | null } {
  const parts = (full ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: null, lastName: null };
  return { firstName: parts[0]!, lastName: parts.length > 1 ? parts.slice(1).join(' ') : null };
}

export function leadDisplayName(lead: {
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
  company?: string | null;
}): string {
  const name = [lead.firstName, lead.lastName].filter(Boolean).join(' ').trim();
  return name || lead.email || lead.phone || lead.company || 'Unnamed lead';
}

/** "Budget (USD)" -> "budget_usd" */
export function fieldKeyFromLabel(label: string): string {
  return (
    label
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'field'
  );
}
