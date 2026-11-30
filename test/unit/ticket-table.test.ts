import { describe, expect, test } from 'bun:test';
import type { CodeEvent } from '../../src/hievents';
import type { User } from '../../src/local-db';
import { buildTable, eventColorCss, normalizeHex, orderEvents } from '../../src/ticket-table';

const user = (id: number, name: string) => ({ id, name }) as User;
const ana = user(1, 'Ana');
const ben = user(2, 'Ben');
const cy = user(3, 'Cy');
const di = user(4, 'Di');

describe('Tickets by type: the grid', () => {
  const codesOf = new Map([
    [1, ['ana', 'ana2']],
    [2, ['ben']],
    [3, ['cy']],
    [4, ['di']], // no code on this event
  ]);
  const table = buildTable([ana, ben, cy, di], codesOf, ['ana', 'ana2', 'ben', 'cy'], [
    { code: 'ana', type: 'GA', tickets: 2, pending: 0 },
    { code: 'ana2', type: 'GA', tickets: 1, pending: 1 },
    { code: 'ana', type: 'VIP', tickets: 1, pending: 0 },
    { code: 'ben', type: 'VIP', tickets: 5, pending: 0 },
    { code: 'ben', type: '', tickets: 9, pending: 0 },
  ]);

  test('a row per promoter who sold, most tickets first, adding up their codes', () => {
    expect(table.rows.map((r) => r.user.name)).toEqual(['Ben', 'Ana']);
    const anaRow = table.rows[1]!;
    expect(anaRow.cells.get('GA')).toEqual({ tickets: 3, pending: 1 });
    expect(anaRow.total).toEqual({ tickets: 4, pending: 1 });
  });

  test('columns by tickets sold, the unknown type last; totals and the biggest cell', () => {
    expect(table.types).toEqual(['VIP', 'GA', '']);
    expect(table.totals.get('VIP')).toEqual({ tickets: 6, pending: 0 });
    expect(table.total).toEqual({ tickets: 18, pending: 1 });
    expect(table.max).toBe(9);
  });

  test('a code on the event without sales is listed apart; no code on the event, not at all', () => {
    expect(table.idle.map((u) => u.name)).toEqual(['Cy']);
  });

  test('a code two promoters share counts for both', () => {
    const shared = buildTable([ana, ben], new Map([[1, ['x']], [2, ['x']]]), ['x'], [{ code: 'x', type: 'GA', tickets: 2, pending: 0 }]);
    expect(shared.rows.map((r) => r.total.tickets)).toEqual([2, 2]);
  });
});

describe('Tickets by type: the events', () => {
  const day = 86400_000;
  const now = Date.UTC(2026, 10, 30);
  const ev = (id: number, startDays: number | null): CodeEvent => ({
    event_id: id,
    title: `E${id}`,
    start: startDays === null ? null : new Date(now + startDays * day),
    end: startDays === null ? null : new Date(now + startDays * day + 6 * 3600_000),
    timezone: null,
    has_cover: false,
    draft: false,
    accent: null,
    codes: [],
  });

  test('next event first, then the rest upcoming, then past ones from the latest', () => {
    const { upcoming, past } = orderEvents([ev(1, -30), ev(2, 40), ev(3, 5), ev(4, -2), ev(5, null)], now);
    expect(upcoming.map((e) => e.event_id)).toEqual([3, 2, 5]);
    expect(past.map((e) => e.event_id)).toEqual([4, 1]);
  });

  test('an event on tonight is still upcoming', () => {
    expect(orderEvents([ev(1, -0.1)], now).upcoming).toHaveLength(1);
  });
});

describe('Tickets by type: the event colour', () => {
  test('colours from Hi.Events, normalized or refused', () => {
    expect(normalizeHex('#E1306C')).toBe('#e1306c');
    expect(normalizeHex('#f90')).toBe('#ff9900');
    expect(normalizeHex('#11223380')).toBe('#112233');
    expect(normalizeHex('red')).toBeNull();
    expect(normalizeHex('#12;}body{')).toBeNull();
    expect(normalizeHex(null)).toBeNull();
  });

  test('a light and a dark shade, with readable text on each', () => {
    const css = eventColorCss('#e1306c');
    expect(css).toContain('.event-theme { --event: #e1306c; --event-text: #0b0b0a; --event-ink: ');
    expect(css).toContain(':root[data-theme="dark"] .event-theme');
  });

  test('a light accent is darkened for numbers written in it', () => {
    expect(eventColorCss('#ff9900').split('\n')[0]).toContain('--event-ink: #985c00;');
  });
});
