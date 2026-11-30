import { afterAll, beforeAll, expect, test } from 'bun:test';
import { Client, describeIntegration, newPromoter, signInAdmin, startServer, text, uid, type Server } from './harness';

/*
 * Tickets by type, from dev/seed.sql. Warehouse Night (event 1, in 17 days, accent #E1306C): DJMAX sold
 * 2 "GA – Early bird", 1 "GA – Regular" and 1 VIP, with 1 more awaiting payment; LUNA 1 "GA – Regular";
 * NOVA nothing. Summer Rooftop (event 4) is past, with 3 GA by DJMAX and only an old primary colour (#f90).
 */
describeIntegration('tickets by type', () => {
  let server: Server;
  let admin: Client;
  let lead: Awaited<ReturnType<typeof newPromoter>>;
  let ana: Awaited<ReturnType<typeof newPromoter>>;
  let ben: Awaited<ReturnType<typeof newPromoter>>;
  let outsider: Awaited<ReturnType<typeof newPromoter>>;

  beforeAll(async () => {
    server = await startServer();
    admin = await signInAdmin(server);
    lead = await newPromoter(server, admin, { name: `Lea ${uid()}`, codes: 'NOVA' });
    ana = await newPromoter(server, admin, { name: `Ana ${uid()}`, codes: 'DJMAX' });
    ben = await newPromoter(server, admin, { name: `Ben ${uid()}`, codes: 'LUNA' });
    outsider = await newPromoter(server, admin, { name: `Oz ${uid()}`, codes: 'GHOST' });
    await admin.post('/admin/teams/lead', { user_id: String(lead.id), lead: '1' });
    await admin.post('/admin/teams/add', { user_id: String(ana.id), team_lead_id: String(lead.id) });
  }, 60_000);
  afterAll(async () => {
    await server?.stop();
  });

  test('admins: the next event first, a column per type, a row per promoter, in the event colour', async () => {
    const html = await admin.page('/admin/tickets');
    expect(html).toContain('href="/admin/tickets"');
    expect(html).toMatch(/<option value="1" selected="">Warehouse Night/);
    // Upcoming first, past after.
    expect(html.indexOf('label="Upcoming"')).toBeLessThan(html.indexOf('label="Past"'));
    expect(html).toContain('href="/event-color/e1306c.css"');
    const page = text(html);
    expect(page).toContain('GA – Early bird');
    expect(page).toContain('GA – Regular');
    expect(page).toContain('VIP');
    expect(page).toMatch(new RegExp(`${ana.name} 2 1 \\+1 1 4 \\+1`));
    expect(page).toMatch(new RegExp(`${ben.name} · 1 · 1`));
    expect(page).toMatch(/Total 2 2 \+1 1 5 \+1/);
    expect(page).toContain(`Nothing sold yet (1 promoter): ${lead.name}`);
    expect(page).not.toContain(outsider.name);
  });

  test('another event from the drop-down, and an old primary colour', async () => {
    const html = await admin.page('/admin/tickets?event=4');
    expect(html).toMatch(/<option value="4" selected="">Summer Rooftop/);
    expect(html).toContain('href="/event-color/ff9900.css"');
    expect(text(html)).toMatch(new RegExp(`${ana.name} 3 3`));
    // Not one of the promoters' events: the next one instead.
    expect(await admin.page('/admin/tickets?event=9999')).toMatch(/<option value="1" selected="">/);
  });

  test('the colour stylesheet', async () => {
    const res = await admin.get('/event-color/e1306c.css');
    expect(res.headers.get('content-type')).toContain('text/css');
    expect(await res.text()).toContain('--event: #e1306c');
    expect((await admin.get('/event-color/zz}body.css')).status).toBe(404);
  });

  test('team leads see it at the bottom of My team: their team, themselves included, and no one else', async () => {
    const html = await lead.client.page('/team');
    expect(html).toContain('id="tickets"');
    expect(html).toContain('action="/team#tickets"');
    expect(html).toContain('name="range" value="all"');
    expect(html).toContain('href="/event-color/e1306c.css"');
    expect(html).not.toContain('href="/team/tickets"');
    const board = text(html.slice(html.indexOf('id="tickets"')));
    expect(board).toContain(ana.name);
    expect(board).not.toContain(ben.name);
    expect(board).toMatch(/Total 2 1 \+1 1 4 \+1/);
    expect(html).toContain(`href="/team/${ana.id}"`);
    expect(await lead.client.page('/team?event=4')).toMatch(/<option value="4" selected="">Summer Rooftop/);
    // The old address leads there.
    expect((await lead.client.get('/team/tickets?event=4')).headers.get('location')).toBe('/team?event=4#tickets');
  });

  test('promoters on a team do not get it, and the admin page stays closed to them', async () => {
    expect(await ana.client.page('/team')).not.toContain('id="tickets"');
    expect((await ana.client.get('/team/tickets')).status).toBe(403);
    expect((await ana.client.get('/admin/tickets')).status).not.toBe(200);
  });
});
