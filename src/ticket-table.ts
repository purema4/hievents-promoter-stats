import { darkAccent, lightInk, textOn } from './brand';
import { eventsForCodes, ticketTypesByCode, type CodeEvent, type CodeTypeSales } from './hievents';
import { codesFor, type User } from './local-db';

/*
 * Tickets by type: for one event, what each promoter sold of each ticket type. Admins see every
 * promoter, team leads their team (themselves included). Two queries per page, both cached briefly,
 * so moving between events in the drop-down stays quick.
 */

export type Count = { tickets: number; pending: number };

export type TypeRow = { user: User; cells: Map<string, Count>; total: Count };

export type TypeTable = {
  /** Ticket types, best-selling first ('' is a ticket whose type is unknown). */
  types: string[];
  /** Promoters who sold or have tickets awaiting payment, most tickets first. */
  rows: TypeRow[];
  totals: Map<string, Count>;
  total: Count;
  /** Promoters with a code on the event who have sold nothing on it yet. */
  idle: User[];
  /** The biggest number in a cell, for the shading. */
  max: number;
};

const zero = (): Count => ({ tickets: 0, pending: 0 });
const add = (a: Count, b: Count) => {
  a.tickets += b.tickets;
  a.pending += b.pending;
};

/** The grid: a promoter's row adds up their codes; a code two promoters share counts for both. */
export function buildTable(people: User[], codesOf: Map<number, string[]>, eventCodes: string[], sales: CodeTypeSales[]): TypeTable {
  const byCode = new Map<string, CodeTypeSales[]>();
  for (const s of sales) byCode.set(s.code, [...(byCode.get(s.code) ?? []), s]);
  const onEvent = new Set(eventCodes);
  const rows: TypeRow[] = [];
  const idle: User[] = [];
  const totals = new Map<string, Count>();
  const total = zero();
  let max = 0;
  for (const user of people) {
    const codes = codesOf.get(user.id) ?? [];
    if (!codes.some((c) => onEvent.has(c))) continue;
    const cells = new Map<string, Count>();
    const sum = zero();
    for (const s of codes.flatMap((c) => byCode.get(c) ?? [])) {
      const cell = cells.get(s.type) ?? zero();
      add(cell, s);
      cells.set(s.type, cell);
      add(sum, s);
    }
    if (sum.tickets + sum.pending === 0) {
      idle.push(user);
      continue;
    }
    for (const [type, cell] of cells) {
      add(totals.get(type) ?? totals.set(type, zero()).get(type)!, cell);
      max = Math.max(max, cell.tickets);
    }
    add(total, sum);
    rows.push({ user, cells, total: sum });
  }
  rows.sort((a, b) => b.total.tickets - a.total.tickets || b.total.pending - a.total.pending || a.user.name.localeCompare(b.user.name));
  const types = [...totals.keys()].sort(
    (a, b) => (a === '' ? 1 : 0) - (b === '' ? 1 : 0) || totals.get(b)!.tickets - totals.get(a)!.tickets || a.localeCompare(b),
  );
  return { types, rows, totals, total, idle, max };
}

/** Upcoming events first, the soonest on top (no date counts as upcoming), then past ones, the latest on top. */
export function orderEvents(events: CodeEvent[], now = Date.now()): { upcoming: CodeEvent[]; past: CodeEvent[] } {
  const isPast = (e: CodeEvent) => !!e.end && e.end.getTime() < now;
  const time = (e: CodeEvent) => e.start?.getTime() ?? Infinity;
  return {
    upcoming: events.filter((e) => !isPast(e)).sort((a, b) => time(a) - time(b) || a.event_id - b.event_id),
    past: events.filter(isPast).sort((a, b) => time(b) - time(a) || b.event_id - a.event_id),
  };
}

/** A colour from Hi.Events as #rrggbb (lower case), or null: #rgb is widened, an alpha channel dropped. */
export function normalizeHex(value: string | null | undefined): string | null {
  const m = /^#?([0-9a-f]{3,8})$/i.exec((value ?? '').trim());
  if (!m) return null;
  const hex = m[1]!.toLowerCase();
  if (hex.length === 3 || hex.length === 4) return `#${[...hex.slice(0, 3)].map((ch) => ch + ch).join('')}`;
  if (hex.length === 6 || hex.length === 8) return `#${hex.slice(0, 6)}`;
  return null;
}

/** The event's colours, served as a stylesheet (the CSP allows no inline styles). */
export function eventColorCss(hex: string): string {
  const dark = darkAccent(hex);
  // --event-ink is the colour as text (numbers), readable on the page; --event fills and borders.
  const light = `--event: ${hex}; --event-text: ${textOn(hex)}; --event-ink: ${lightInk(hex)};`;
  const darkTokens = `--event: ${dark}; --event-text: ${textOn(dark)}; --event-ink: ${dark};`;
  return `.event-theme { ${light} }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) .event-theme { ${darkTokens} } }
:root[data-theme="dark"] .event-theme { ${darkTokens} }
`;
}

// Numbers a few seconds old are fine here; the drop-down then switches events without waiting on Hi.Events.
const TTL = 30_000;
const cache = new Map<string, { at: number; value: Promise<unknown> }>();

function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.value as Promise<T>;
  if (cache.size > 500) cache.clear();
  const value = load();
  cache.set(key, { at: Date.now(), value });
  // A failed query is not kept.
  value.catch(() => cache.delete(key));
  return value;
}

export type TicketTypesView = {
  upcoming: CodeEvent[];
  past: CodeEvent[];
  event: CodeEvent | null;
  accent: string | null;
  table: TypeTable | null;
};

/** The events these promoters have codes on, and the grid for the one picked (by default the next one). */
export async function ticketTypesView(people: User[], eventId: number | null): Promise<TicketTypesView> {
  const codesOf = new Map(people.map((u) => [u.id, codesFor(u.id)]));
  const codes = [...new Set([...codesOf.values()].flat())].sort();
  const key = codes.join(',');
  const events = await cached(`events:${key}`, () => eventsForCodes(codes));
  const { upcoming, past } = orderEvents(events);
  const event = (eventId !== null && events.find((e) => e.event_id === eventId)) || upcoming[0] || past[0] || null;
  if (!event) return { upcoming, past, event: null, accent: null, table: null };
  const eventCodes = event.codes.filter((c) => codes.includes(c));
  const sales = await cached(`types:${event.event_id}:${eventCodes.join(',')}`, () => ticketTypesByCode(event.event_id, eventCodes));
  return { upcoming, past, event, accent: normalizeHex(event.accent), table: buildTable(people, codesOf, eventCodes, sales) };
}
