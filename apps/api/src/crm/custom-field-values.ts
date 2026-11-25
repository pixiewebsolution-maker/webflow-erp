import type { CustomFieldType } from '@wtflo/shared';

export interface FieldDef {
  key: string;
  label: string;
  type: CustomFieldType;
  options: string[];
}

export type FieldValue = string | number | boolean | null;

export class CustomFieldError extends Error {}

/**
 * Checks and converts incoming custom field values against the workspace's field definitions.
 * Unknown keys are dropped. `null` or "" clears a value. Throws CustomFieldError on bad values.
 * In `lenient` mode (imports) bad values are skipped instead of throwing.
 */
export function sanitizeCustomFields(
  defs: FieldDef[],
  input: Record<string, unknown> | undefined,
  opts: { lenient?: boolean } = {},
): Record<string, FieldValue> {
  const out: Record<string, FieldValue> = {};
  if (!input) return out;
  const byKey = new Map(defs.map((d) => [d.key, d]));

  for (const [key, raw] of Object.entries(input)) {
    const def = byKey.get(key);
    if (!def) continue;
    if (raw === null || raw === undefined || raw === '') {
      out[key] = null;
      continue;
    }
    try {
      out[key] = convert(def, raw);
    } catch (err) {
      if (!opts.lenient) throw err;
    }
  }
  return out;
}

function convert(def: FieldDef, raw: unknown): FieldValue {
  const text = String(raw).trim();
  switch (def.type) {
    case 'TEXT':
      return text.slice(0, 2000);
    case 'NUMBER': {
      if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
      // Allow currency symbols, thousands separators and spaces ("₹1,50,000"), but not ranges or words
      // ("1–2 lakh" must not become 12).
      const cleaned = text.replace(/[\s,₹$€£]/g, '');
      if (!/^-?\d+(\.\d+)?$/.test(cleaned)) throw new CustomFieldError(`${def.label} must be a number`);
      return Number(cleaned);
    }
    case 'BOOLEAN': {
      if (typeof raw === 'boolean') return raw;
      const t = text.toLowerCase();
      if (['true', 'yes', 'y', '1'].includes(t)) return true;
      if (['false', 'no', 'n', '0'].includes(t)) return false;
      throw new CustomFieldError(`${def.label} must be yes or no`);
    }
    case 'SELECT': {
      const match = def.options.find((o) => o.toLowerCase() === text.toLowerCase());
      if (!match) throw new CustomFieldError(`${def.label} must be one of: ${def.options.join(', ')}`);
      return match;
    }
    case 'DATE': {
      const d = new Date(text);
      if (Number.isNaN(d.getTime())) throw new CustomFieldError(`${def.label} must be a date`);
      return d.toISOString().slice(0, 10);
    }
    case 'URL': {
      const withScheme = /^https?:\/\//i.test(text) ? text : `https://${text}`;
      try {
        return new URL(withScheme).toString();
      } catch {
        throw new CustomFieldError(`${def.label} must be a web address`);
      }
    }
  }
}

/** Merges a patch into existing values; null removes a key. */
export function mergeCustomFields(
  existing: Record<string, unknown>,
  patch: Record<string, FieldValue>,
): Record<string, FieldValue> {
  const merged: Record<string, FieldValue> = { ...(existing as Record<string, FieldValue>) };
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) delete merged[k];
    else merged[k] = v;
  }
  return merged;
}
