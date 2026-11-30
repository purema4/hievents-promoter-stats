import { t, plural } from './i18n';
import type { CodeEvent } from './hievents';
import type { User } from './local-db';
import type { Count, TicketTypesView } from './ticket-table';
import { Avatar, formatDate, Layout } from './views';

// Shading steps for a cell, by its share of the biggest cell: 1 (a few) to 5 (the most).
const heat = (n: number, max: number) => (n <= 0 || max <= 0 ? '' : ` heat-${Math.max(1, Math.ceil((n / max) * 5))}`);

function Cell(props: { count: Count | undefined; max: number }) {
  const { tickets = 0, pending = 0 } = props.count ?? {};
  if (tickets === 0 && pending === 0) {
    return (
      <td class="num type-cell empty" aria-label="0">
        ·
      </td>
    );
  }
  return (
    <td class={`num type-cell${heat(tickets, props.max)}`}>
      {tickets}
      {pending > 0 && (
        <span class="type-pending" title={t(`${pending} awaiting payment`, `${pending} en attente de paiement`)}>
          +{pending}
        </span>
      )}
    </td>
  );
}

function EventOption(props: { event: CodeEvent; selected: boolean }) {
  const e = props.event;
  const date = e.start ? formatDate(e.start, e.timezone) : t('No date', 'Pas de date');
  return (
    <option value={String(e.event_id)} selected={props.selected}>
      {`${e.title} · ${date}${e.draft ? ` (${t('draft', 'brouillon')})` : ''}`}
    </option>
  );
}

/**
 * Tickets by type for one event: a row per promoter, a column per ticket type, coloured with the
 * event's own accent from Hi.Events. Admins see every promoter (/admin/tickets), team leads their
 * team (/team/tickets). Nothing to act on.
 */
export function TicketTypesPage(props: {
  user: User;
  view: TicketTypesView;
  basePath: string;
  href: (u: User) => string;
  scope: 'admin' | 'team';
}) {
  const { view } = props;
  const title = t('Tickets by type', 'Billets par type');
  return (
    <Layout title={title} user={props.user} stylesheets={view.accent ? [`/event-color/${view.accent.slice(1)}.css`] : undefined}>
      <h1>{title}</h1>
      <p class="muted">
        {props.scope === 'admin'
          ? 'Tickets each promoter sold, by type. +n: awaiting payment.'
          : t('Tickets each promoter on your team sold, by type. +n: awaiting payment.', 'Billets vendus par chaque promoteur de ton équipe, par type. +n : en attente de paiement.')}
      </p>
      <TicketTypesBoard view={view} action={props.basePath} href={props.href} scope={props.scope} />
    </Layout>
  );
}

/** The event drop-down and its table, on Tickets by type and at the bottom of a team lead's My team. */
export function TicketTypesBoard(props: {
  view: TicketTypesView;
  /** Where the drop-down sends to, and what it keeps of that page's query (range, sort). */
  action: string;
  keep?: Record<string, string>;
  href: (u: User) => string;
  scope: 'admin' | 'team';
}) {
  const { view } = props;
  const { event, table } = view;
  const sold = table?.rows.length ?? 0;
  const empty = view.upcoming.length + view.past.length === 0;
  return (
    <div id="tickets">
    {empty ? (
      <p class="muted">
        {props.scope === 'admin'
          ? 'No event has a promoter’s code yet.'
          : t('No event has a code from your team yet.', 'Aucun événement n’a encore de code de ton équipe.')}
      </p>
    ) : (
      <>
        <form class="event-pick" method="get" action={`${props.action}#tickets`}>
          {Object.entries(props.keep ?? {}).map(([name, value]) => (
            <input type="hidden" name={name} value={value} />
          ))}
          <label>
            {t('Event', 'Événement')}
            <select name="event" data-submit-on-change>
              {view.upcoming.length > 0 && (
                <optgroup label={t('Upcoming', 'À venir')}>
                  {view.upcoming.map((e) => (
                    <EventOption event={e} selected={e.event_id === event?.event_id} />
                  ))}
                </optgroup>
              )}
              {view.past.length > 0 && (
                <optgroup label={t('Past', 'Passés')}>
                  {view.past.map((e) => (
                    <EventOption event={e} selected={e.event_id === event?.event_id} />
                  ))}
                </optgroup>
              )}
            </select>
          </label>
          {/* /app.js submits on change and hides this; it stays for browsers without scripts. */}
          <button class="secondary" type="submit" data-hide-with-js>
            {t('Show', 'Afficher')}
          </button>
        </form>

        {event && table && (
          <section class="card event-theme type-board" aria-label={event.title}>
            <div class="type-board-head">
              {event.has_cover && <img class="cover-thumb" src={`/event-image/${event.event_id}`} alt="" />}
              <div class="type-board-title">
                <h2>
                  {event.title}
                  {event.draft && <span class="badge">{t('Draft', 'Brouillon')}</span>}
                </h2>
                <div class="muted">{formatDate(event.start, event.timezone)}</div>
              </div>
              <div class="type-board-stats">
                <div>
                  <strong>{table.total.tickets}</strong>
                  <span>{t(table.total.tickets === 1 ? 'ticket sold' : 'tickets sold', table.total.tickets < 2 ? 'billet vendu' : 'billets vendus')}</span>
                </div>
                <div>
                  <strong>{sold}</strong>
                  <span>{t(sold === 1 ? 'promoter' : 'promoters', sold < 2 ? 'promoteur' : 'promoteurs')}</span>
                </div>
                {table.total.pending > 0 && (
                  <div>
                    <strong>+{table.total.pending}</strong>
                    <span>{t('awaiting payment', 'en attente')}</span>
                  </div>
                )}
              </div>
            </div>

            {table.rows.length === 0 ? (
              <p class="muted">{t('No tickets sold with these codes on this event yet.', 'Aucun billet vendu avec ces codes pour cet événement pour l’instant.')}</p>
            ) : (
              <div class="table-wrap">
                <table class="type-table">
                  <thead>
                    <tr>
                      <th scope="col" class="who-col">
                        <span class="who-label">{t('Promoter', 'Promoteur')}</span>
                      </th>
                      {table.types.map((type) => (
                        <th scope="col" class="num">
                          {type || t('Other', 'Autre')}
                        </th>
                      ))}
                      <th scope="col" class="num total-col">
                        Total
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {table.rows.map((row) => (
                      <tr>
                        <th scope="row" class="who-col">
                          {/* On phones only the photo or initials show; the name stays for hover and screen readers. */}
                          <a class="who" href={props.href(row.user)} title={row.user.name}>
                            <Avatar user={row.user} size="small" />
                            <span class="who-name">
                              {row.user.name}
                            </span>
                          </a>
                        </th>
                        {table.types.map((type) => (
                          <Cell count={row.cells.get(type)} max={table.max} />
                        ))}
                        <td class="num total-col">
                          {row.total.tickets}
                          {row.total.pending > 0 && <span class="type-pending">+{row.total.pending}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th scope="row" class="who-col">
                        Total
                      </th>
                      {table.types.map((type) => {
                        const c = table.totals.get(type)!;
                        return (
                          <td class="num">
                            {c.tickets}
                            {c.pending > 0 && <span class="type-pending">+{c.pending}</span>}
                          </td>
                        );
                      })}
                      <td class="num total-col">
                        {table.total.tickets}
                        {table.total.pending > 0 && <span class="type-pending">+{table.total.pending}</span>}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
            {table.idle.length > 0 && (
              <p class="muted type-idle">
                {t('Nothing sold yet', 'Rien de vendu encore')} ({plural(table.idle.length, ['promoter', 'promoteur'], ['promoters', 'promoteurs'])}){t(': ', ' : ')}
                {table.idle.map((u, i) => (
                  <>
                    {i > 0 && ', '}
                    <a href={props.href(u)}>{u.name}</a>
                  </>
                ))}
              </p>
            )}
          </section>
        )}
      </>
    )}
    </div>
  );
}
