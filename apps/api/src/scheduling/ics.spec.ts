import { buildIcs } from './ics.js';

describe('buildIcs', () => {
  const base = {
    uid: 'b1@wtflo',
    sequence: 0,
    start: new Date('2026-11-16T03:30:00Z'),
    end: new Date('2026-11-16T04:00:00Z'),
    summary: 'Discovery call, with Acme; Q4',
    description: 'Line one\nLine two',
    location: 'https://meet.google.com/abc-defg-hij',
    organizer: { name: 'Priya "PD" Demo', email: 'priya@example.com' },
    attendee: { name: 'Aarav Gupta', email: 'aarav@example.com' },
    method: 'REQUEST' as const,
  };

  it('builds a valid invite with escaped text and UTC times', () => {
    const ics = buildIcs(base, new Date('2026-11-11T00:00:00Z'));
    expect(ics).toContain('METHOD:REQUEST');
    expect(ics).toContain('DTSTART:20261116T033000Z');
    expect(ics).toContain('SUMMARY:Discovery call\\, with Acme\\; Q4');
    expect(ics).toContain('DESCRIPTION:Line one\\nLine two');
    expect(ics).toContain('ORGANIZER;CN="Priya \'PD\' Demo":mailto:priya@example.com');
    expect(ics.endsWith('\r\n')).toBe(true);
    for (const line of ics.split('\r\n')) expect(Buffer.byteLength(line, 'utf8')).toBeLessThanOrEqual(75);
  });

  it('marks cancellations', () => {
    const ics = buildIcs({ ...base, method: 'CANCEL', sequence: 2 });
    expect(ics).toContain('METHOD:CANCEL');
    expect(ics).toContain('STATUS:CANCELLED');
    expect(ics).toContain('SEQUENCE:2');
  });
});
