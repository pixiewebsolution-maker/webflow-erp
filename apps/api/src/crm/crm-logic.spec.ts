import { normalizeEmail, normalizePhone, splitFullName, fieldKeyFromLabel } from '@wtflo/shared';
import { CustomFieldError, mergeCustomFields, sanitizeCustomFields } from './custom-field-values.js';
import { positionBetween } from './positions.js';
import { computeScore, type ScorableLead } from './scoring.js';

describe('positionBetween', () => {
  it('places cards in an empty column, at the top, bottom and between', () => {
    expect(positionBetween(null, null)).toBe(0);
    expect(positionBetween(null, 0)).toBe(-1000);
    expect(positionBetween(500, null)).toBe(1500);
    expect(positionBetween(0, 1000)).toBe(500);
  });
  it('asks for a renumber when neighbours are too close', () => {
    expect(positionBetween(1, 1 + 1e-9)).toBeNull();
  });
});

describe('computeScore', () => {
  const lead: ScorableLead = {
    source: 'META',
    email: 'a@b.com',
    phone: null,
    company: 'Acme',
    value: 5000,
    tags: ['Hot', 'Retail'],
    customFields: { budget: 20000, city: 'Mumbai' },
  };
  const rule = (field: string, operator: any, value: string | null, points: number) => ({
    field,
    operator,
    value,
    points,
    active: true,
  });

  it('adds points for matching rules only', () => {
    expect(
      computeScore(
        [
          rule('source', 'EQUALS', 'meta', 10),
          rule('phone', 'IS_SET', null, 5),
          rule('phone', 'IS_NOT_SET', null, -5),
          rule('value', 'GT', '1000', 20),
          rule('custom:budget', 'LT', '10000', 50),
          rule('custom:city', 'CONTAINS', 'mum', 7),
          rule('tag', 'EQUALS', 'hot', 15),
          rule('tag', 'NOT_EQUALS', 'cold', 1),
        ],
        lead,
      ),
    ).toBe(10 - 5 + 20 + 7 + 15 + 1);
  });

  it('skips inactive rules', () => {
    expect(computeScore([{ ...rule('source', 'EQUALS', 'META', 10), active: false }], lead)).toBe(0);
  });
});

describe('custom field values', () => {
  const defs = [
    { key: 'budget', label: 'Budget', type: 'NUMBER' as const, options: [] },
    { key: 'plan', label: 'Plan', type: 'SELECT' as const, options: ['Basic', 'Pro'] },
    { key: 'site', label: 'Website', type: 'URL' as const, options: [] },
    { key: 'vip', label: 'VIP', type: 'BOOLEAN' as const, options: [] },
  ];

  it('converts values and drops unknown keys', () => {
    expect(
      sanitizeCustomFields(defs, { budget: '₹25,000', plan: 'pro', site: 'acme.com', vip: 'yes', other: 'x' }),
    ).toEqual({ budget: 25000, plan: 'Pro', site: 'https://acme.com/', vip: true });
  });

  it('rejects number ranges and words instead of mangling them', () => {
    expect(() => sanitizeCustomFields(defs, { budget: '₹1–2 lakh' })).toThrow(CustomFieldError);
    expect(() => sanitizeCustomFields(defs, { budget: '2L+' })).toThrow(CustomFieldError);
    expect(sanitizeCustomFields(defs, { budget: '1,50,000.50' })).toEqual({ budget: 150000.5 });
    expect(sanitizeCustomFields(defs, { budget: '1–2 lakh' }, { lenient: true })).toEqual({});
  });

  it('throws on bad values unless lenient', () => {
    expect(() => sanitizeCustomFields(defs, { plan: 'Enterprise' })).toThrow(CustomFieldError);
    expect(sanitizeCustomFields(defs, { plan: 'Enterprise', budget: '10' }, { lenient: true })).toEqual({ budget: 10 });
  });

  it('merges with null removing a key', () => {
    expect(mergeCustomFields({ budget: 1, plan: 'Pro' }, { budget: null, vip: true })).toEqual({ plan: 'Pro', vip: true });
  });
});

describe('normalizers', () => {
  it('normalizes phones to E.164 using the workspace country', () => {
    expect(normalizePhone('98123 45678', 'IN')).toBe('+919812345678');
    expect(normalizePhone('+1 (415) 555-2671', 'IN')).toBe('+14155552671');
    expect(normalizePhone('0091 98123 45678')).toBe('+919812345678');
    expect(normalizePhone('12', 'IN')).toBeNull();
    expect(normalizePhone('', 'IN')).toBeNull();
  });

  it('normalizes emails, names and field keys', () => {
    expect(normalizeEmail('  Priya@Example.COM ')).toBe('priya@example.com');
    expect(normalizeEmail('not-an-email')).toBeNull();
    expect(splitFullName('Priya  Kumari Sharma')).toEqual({ firstName: 'Priya', lastName: 'Kumari Sharma' });
    expect(fieldKeyFromLabel('Budget (USD)')).toBe('budget_usd');
  });
});
