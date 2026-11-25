import { slugify } from './slug.js';

describe('slugify', () => {
  it('normalises names', () => {
    expect(slugify('Acme Marketing Co.')).toBe('acme-marketing-co');
    expect(slugify('  Café   Ads!! ')).toBe('cafe-ads');
  });

  it('falls back when nothing is left', () => {
    expect(slugify('!!!')).toBe('workspace');
  });
});
