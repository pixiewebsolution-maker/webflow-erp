import { DEFAULT_WEEKLY_HOURS, type WeeklyHours } from '@wtflo/shared';
import { computeSlots, dateRangeToInstants, groupSlotsByDay, type HostAvailability, type SlotRules } from './slots.js';

const rules: SlotRules = {
  durationMin: 30,
  bufferBeforeMin: 0,
  bufferAfterMin: 0,
  minNoticeMin: 0,
  maxDaysAhead: 60,
  slotStepMin: 30,
};

function host(over: Partial<HostAvailability> = {}): HostAvailability {
  return {
    userId: 'h1',
    timezone: 'Asia/Kolkata',
    weeklyHours: DEFAULT_WEEKLY_HOURS,
    overrides: new Map(),
    busy: [],
    ...over,
  };
}

// Monday 16 Nov 2026, 00:00 IST
const monday = dateRangeToInstants('2026-11-16', '2026-11-16', 'Asia/Kolkata');
const now = new Date('2026-11-10T00:00:00Z');
const iso = (d: Date) => d.toISOString();

describe('computeSlots', () => {
  it('offers slots inside working hours in the host timezone', () => {
    const slots = computeSlots(rules, [host()], monday.start, monday.end, now);
    expect(slots).toHaveLength(16); // 09:00-17:00 IST, every 30 min
    expect(iso(slots[0]!.start)).toBe('2026-11-16T03:30:00.000Z'); // 09:00 IST
    expect(iso(slots.at(-1)!.start)).toBe('2026-11-16T11:00:00.000Z'); // 16:30 IST
  });

  it('skips weekends and honours date overrides', () => {
    const sunday = dateRangeToInstants('2026-11-15', '2026-11-15', 'Asia/Kolkata');
    expect(computeSlots(rules, [host()], sunday.start, sunday.end, now)).toHaveLength(0);

    const dayOff = host({ overrides: new Map([['2026-11-16', []]]) });
    expect(computeSlots(rules, [dayOff], monday.start, monday.end, now)).toHaveLength(0);

    const shortDay = host({ overrides: new Map([['2026-11-16', [{ start: '10:00', end: '11:00' }]]]) });
    expect(computeSlots(rules, [shortDay], monday.start, monday.end, now).map((s) => iso(s.start))).toEqual([
      '2026-11-16T04:30:00.000Z',
      '2026-11-16T05:00:00.000Z',
    ]);
  });

  it('removes slots that overlap busy times, including buffers', () => {
    // Busy 10:00-10:30 IST
    const busy = [{ start: new Date('2026-11-16T04:30:00Z'), end: new Date('2026-11-16T05:00:00Z') }];
    const plain = computeSlots(rules, [host({ busy })], monday.start, monday.end, now).map((s) => iso(s.start));
    expect(plain).not.toContain('2026-11-16T04:30:00.000Z');
    expect(plain).toContain('2026-11-16T04:00:00.000Z'); // 09:30 still fine without buffers

    const buffered = computeSlots(
      { ...rules, bufferAfterMin: 15, bufferBeforeMin: 15 },
      [host({ busy })],
      monday.start,
      monday.end,
      now,
    ).map((s) => iso(s.start));
    expect(buffered).not.toContain('2026-11-16T04:00:00.000Z'); // 09:30-10:00 + 15 min after hits 10:00
    expect(buffered).not.toContain('2026-11-16T05:00:00.000Z'); // 10:30 - 15 min before hits busy
    expect(buffered).toContain('2026-11-16T05:30:00.000Z');
  });

  it('respects minimum notice and booking window', () => {
    const at1130 = new Date('2026-11-16T06:00:00Z'); // 11:30 IST
    const slots = computeSlots({ ...rules, minNoticeMin: 60 }, [host()], monday.start, monday.end, at1130);
    expect(iso(slots[0]!.start)).toBe('2026-11-16T07:00:00.000Z'); // 12:30 IST
    expect(computeSlots({ ...rules, maxDaysAhead: 1 }, [host()], monday.start, monday.end, now)).toHaveLength(0);
  });

  it('merges several hosts and reports who is free', () => {
    const nyHours: WeeklyHours = { ...DEFAULT_WEEKLY_HOURS, mon: [{ start: '08:00', end: '09:00' }] };
    const ny = host({ userId: 'h2', timezone: 'America/New_York', weeklyHours: nyHours });
    // Mon 08:00-09:00 New York = 18:30-19:30 IST, outside h1's hours
    const range = { start: new Date('2026-11-16T00:00:00Z'), end: new Date('2026-11-17T00:00:00Z') };
    const slots = computeSlots(rules, [host(), ny], range.start, range.end, now);
    const nySlot = slots.find((s) => iso(s.start) === '2026-11-16T13:00:00.000Z');
    expect(nySlot?.hostIds).toEqual(['h2']);
    expect(slots.find((s) => iso(s.start) === '2026-11-16T03:30:00.000Z')?.hostIds).toEqual(['h1']);
  });

  it('handles daylight saving changes', () => {
    // US clocks go back on Sun 1 Nov 2026; 09:00 New York is 13:00Z before and 14:00Z after.
    const ny = host({ timezone: 'America/New_York' });
    const before = dateRangeToInstants('2026-10-30', '2026-10-30', 'America/New_York');
    const after = dateRangeToInstants('2026-11-02', '2026-11-02', 'America/New_York');
    const past = new Date('2026-10-01T00:00:00Z');
    expect(iso(computeSlots(rules, [ny], before.start, before.end, past)[0]!.start)).toBe('2026-10-30T13:00:00.000Z');
    expect(iso(computeSlots(rules, [ny], after.start, after.end, past)[0]!.start)).toBe('2026-11-02T14:00:00.000Z');
  });

  it('groups by day in the visitor timezone', () => {
    const slots = computeSlots(rules, [host()], monday.start, monday.end, now);
    // For a visitor in Los Angeles, 09:00 IST Monday is 19:30 on Sunday the 15th,
    // and 16:30 IST is 03:00 on Monday the 16th: the same host day spans two visitor days.
    const days = groupSlotsByDay(slots, 'America/Los_Angeles');
    expect(days.map((d) => d.date)).toEqual(['2026-11-15', '2026-11-16']);
    expect(days[0]!.slots[0]).toBe('2026-11-16T03:30:00.000Z');
    expect(days[0]!.slots.length + days[1]!.slots.length).toBe(16);
  });
});
