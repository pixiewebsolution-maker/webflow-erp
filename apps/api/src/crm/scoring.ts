import type { ScoringOperator } from '@wtflo/shared';

export interface ScoringRuleLike {
  field: string;
  operator: ScoringOperator;
  value: string | null;
  points: number;
  active: boolean;
}

export interface ScorableLead {
  source: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  value: number | null;
  tags: string[];
  customFields: Record<string, unknown>;
}

function isEmpty(v: unknown): boolean {
  return v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);
}

function fieldValue(lead: ScorableLead, field: string): unknown {
  if (field.startsWith('custom:')) return lead.customFields[field.slice('custom:'.length)];
  switch (field) {
    case 'source':
      return lead.source;
    case 'email':
      return lead.email;
    case 'phone':
      return lead.phone;
    case 'company':
      return lead.company;
    case 'value':
      return lead.value;
    case 'tag':
      return lead.tags;
    default:
      return undefined;
  }
}

const lower = (v: unknown) => String(v).trim().toLowerCase();

export function ruleMatches(rule: ScoringRuleLike, lead: ScorableLead): boolean {
  const actual = fieldValue(lead, rule.field);
  const expected = rule.value ?? '';

  if (rule.operator === 'IS_SET') return !isEmpty(actual);
  if (rule.operator === 'IS_NOT_SET') return isEmpty(actual);

  // Tags: compare against each tag name.
  if (Array.isArray(actual)) {
    const tags = actual.map(lower);
    switch (rule.operator) {
      case 'EQUALS':
        return tags.includes(lower(expected));
      case 'NOT_EQUALS':
        return !tags.includes(lower(expected));
      case 'CONTAINS':
        return tags.some((t) => t.includes(lower(expected)));
      default:
        return false;
    }
  }

  if (isEmpty(actual)) return rule.operator === 'NOT_EQUALS';

  switch (rule.operator) {
    case 'EQUALS':
      return lower(actual) === lower(expected);
    case 'NOT_EQUALS':
      return lower(actual) !== lower(expected);
    case 'CONTAINS':
      return lower(actual).includes(lower(expected));
    case 'GT':
    case 'LT': {
      const a = typeof actual === 'number' ? actual : Number(actual);
      const b = Number(expected);
      if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
      return rule.operator === 'GT' ? a > b : a < b;
    }
    default:
      return false;
  }
}

/** Sum of points from every active rule the lead matches. */
export function computeScore(rules: ScoringRuleLike[], lead: ScorableLead): number {
  return rules.reduce((sum, r) => (r.active && ruleMatches(r, lead) ? sum + r.points : sum), 0);
}
