/* Every endpoint is called by a visitor and by each of the seven roles.
   The expected roles are written here by hand. The last test reads the Java files, so a new endpoint without a line here fails. */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client, admin, employee, register, freeTimes } from './helpers.mjs';

const ROLES = ['user', 'patient', 'doctor', 'nurse', 'receptionist', 'officer', 'admin'];
const OPEN = 'open', ANY = 'any';
const RULES = [
  // visitors
  ['GET /health', OPEN], ['GET /home', OPEN], ['GET /slots', OPEN], ['POST /contact', OPEN], ['GET /auth/me', OPEN],
  ['POST /auth/login', OPEN], ['POST /auth/demo', OPEN], ['POST /auth/register', OPEN], ['POST /auth/logout', OPEN],
  // own profile
  ['GET /profile', ANY], ['POST /profile', ANY], ['POST /profile/password', ANY], ['POST /profile/phones', ANY], ['POST /profile/phones/remove', ANY],
  // visits, payments and the front desk
  ['GET /patient/appointments', 'patient'], ['GET /desk', 'receptionist'], ['POST /appointments', 'user patient receptionist'],
  ['POST /appointments/{id}/reschedule', 'patient'], ['POST /appointments/{id}/cancel', 'patient receptionist'],
  ['POST /appointments/{id}/pay', 'patient receptionist'], ['GET /appointments/{id}/insurer', 'patient receptionist'],
  ['GET /stays/billing', 'receptionist'], ['GET /admissions/{id}/insurer', 'patient receptionist'], ['POST /admissions/{id}/pay', 'patient receptionist'],
  ['POST /payments/{id}/received', 'receptionist'], ['GET /patient/payments', 'patient'],
  ['GET /refunds', 'receptionist'], ['POST /refunds/{id}/decide', 'receptionist'],
  ['GET /patients', 'receptionist'], ['POST /patients', 'receptionist'], ['GET /people/options', 'receptionist'],
  ['GET /messages', 'receptionist admin'], ['POST /messages/{id}/answered', 'receptionist admin'],
  // medical care
  ['GET /patient/overview', 'patient'], ['GET /patient/record', 'patient'], ['GET /charts/{number}', 'doctor nurse'],
  ['GET /doctor/schedule', 'doctor'], ['GET /doctor/patients', 'doctor'], ['GET /prescriptions', 'patient doctor'],
  ['POST /treatments/{id}', 'doctor'], ['GET /charts/{number}/prescribe', 'doctor'], ['POST /charts/{number}/prescriptions', 'doctor'],
  ['POST /appointments/{id}/complete', 'doctor'], ['GET /medicines', 'doctor'], ['GET /doctor/hours', 'doctor'], ['POST /doctor/hours', 'doctor'],
  ['GET /ward', 'nurse'], ['GET /nurse/patients', 'nurse'], ['POST /charts/{number}/vitals', 'nurse'],
  ['POST /charts/{number}/admit', 'doctor'], ['POST /admissions/{id}/request-approval', 'doctor'], ['POST /admissions/{id}/discharge', 'doctor'],
  ['GET /rooms', 'doctor nurse receptionist'], ['GET /reservations/options', 'receptionist'], ['POST /reservations', 'receptionist'], ['POST /reservations/{id}/cancel', 'receptionist'],
  // insurance officer
  ['GET /approvals', 'officer'], ['POST /approvals/{id}/decide', 'officer'], ['GET /admission-approvals', 'officer'], ['POST /admission-approvals/{id}/decide', 'officer'],
  ['GET /members', 'officer'], ['GET /insurer/files', 'officer'],
  // files and dashboards
  ['GET /patient/files', 'patient'], ['GET /files', 'admin'], ['POST /files', 'nurse admin'], ['GET /files/{id}', 'patient doctor nurse officer'],
  ['POST /files/{id}/share', 'patient'], ['POST /files/{id}/remove', 'nurse admin'], ['GET /dashboard', 'doctor nurse receptionist officer'],
  // administrator
  ...['GET /dashboard', 'GET /reports', 'GET /reports/{n}', 'POST /query', 'GET /schema', 'GET /tables/{t}', 'POST /tables/{t}/form', 'POST /tables/{t}/save', 'POST /tables/{t}/delete',
    'GET /stays/reviews', 'POST /stays/{id}/review', 'GET /medicines', 'POST /medicines', 'POST /medicines/{id}', 'POST /medicines/{id}/delete',
    'GET /companies', 'POST /companies', 'POST /companies/{id}', 'POST /companies/{id}/delete', 'GET /policies', 'POST /policies', 'POST /policies/{id}', 'POST /policies/{id}/delete',
    'GET /checks', 'POST /checks', 'GET /accounts', 'POST /accounts', 'POST /accounts/{id}/toggle', 'POST /reset'].map(x => [x.replace(' /', ' /admin/'), 'admin'])
];
const NO_ROLE = 'Your account cannot do this.', NO_SESSION = 'Sign in to continue.';
const url = path => path.replace('{number}', 'P-0').replace('{t}', 'medication').replace('{n}', '0').replace(/\{\w+\}/, '999999')
  + ({ '/slots': '?doctor=999999', '/desk': '?day=2030-01-01', '/rooms': '?day=2030-01-01', '/doctor/schedule': '?day=2030-01-01', '/admin/reports/{n}': '?from=2030-01-01&to=2030-01-02' }[path] ?? '');
const who = {};

before(async () => {
  const boss = await admin(), home = await boss.get('/home');
  who.visitor = new Client();
  who.admin = boss;
  who.user = await register('User');
  who.doctor = await employee(boss, 'doctor', { specialty: 'Access test', degree: 'MD' });
  await who.doctor.post('/doctor/hours', { days: [1, 2, 3, 4, 5, 6, 7].map(week_day => ({ week_day, start: '09:00', end: '12:00' })) });
  who.nurse = await employee(boss, 'nurse', { license_no: `L${who.doctor.ssn}`, shift: 'day', location_id: home.locations[0].location_id });
  who.receptionist = await employee(boss, 'receptionist', { desk_no: 'T1', location_id: home.locations[0].location_id });
  who.officer = await employee(boss, 'officer', { company_id: home.companies[0].company_id });
  who.patient = await register('Patient');
  const [slot] = await freeTimes(who.patient, who.doctor.user.id, home.today);
  who.patient.user = (await who.patient.post('/appointments', { doctor: who.doctor.user.id, ...slot, method: 'cash' })).user;
});

test('each test account has the role it should have', async () => {
  for (const role of ROLES) assert.equal((await who[role].get('/auth/me')).user.role, role);
});

for (const [route, allowed] of RULES) {
  const [method, path] = route.split(' ');
  test(`${route} is for ${allowed}`, async () => {
    const call = c => c.send(method, url(path), route === 'POST /files' ? { form: new FormData() } : method === 'POST' ? { body: {} } : {});
    if (allowed === OPEN) {
      const r = await call(new Client());
      assert.notEqual(r.error, NO_SESSION);
      assert.notEqual(r.error, NO_ROLE);
      return;
    }
    const visitor = await call(who.visitor);
    assert.equal(visitor.status, 401, 'a visitor must sign in');
    for (const role of ROLES) {
      const may = allowed === ANY || allowed.split(' ').includes(role);
      if (may && path === '/admin/reset') continue; // it would empty the database
      const r = await call(who[role]);
      if (may) assert.ok(r.status !== 401 && r.error !== NO_ROLE && r.status < 500, `${role} should be allowed, but got ${r.status} ${JSON.stringify(r.data)}`);
      else assert.deepEqual([r.status, r.error], [403, NO_ROLE], `${role} should be refused`);
    }
  });
}

test('a request without the X-Clinic header is refused, so other websites cannot use the cookie', async () => {
  const r = await who.patient.send('POST', '/profile/phones', { body: { phone: '01011111111' }, clinic: false });
  assert.equal(r.status, 403);
});

test('a changed cookie is not accepted', async () => {
  const c = new Client('forger'), [name, value] = who.patient.cookie.split('='), parts = value.split('.');
  parts[1] = 'admin';
  c.cookie = `${name}=${parts.join('.')}`;
  assert.equal((await c.get('/auth/me')).user, null);
  assert.equal((await c.send('GET', '/admin/accounts')).status, 401);
});

test('an account that is switched off stops working at once', async () => {
  const u = await register('Off');
  await who.admin.post(`/admin/accounts/${u.user.id}/toggle`);
  assert.equal((await u.send('GET', '/profile')).status, 401);
  assert.equal((await new Client().send('POST', '/auth/login', { body: { username: u.info.username, password: u.info.password } })).status, 403);
  assert.equal((await who.admin.send('POST', `/admin/accounts/${who.admin.user.id}/toggle`, { body: {} })).status, 400, 'administrators cannot lock themselves out');
});

test('the query box cannot change data or read passwords and files', async () => {
  for (const sql of ['delete from medication', 'update person set sex = "F"', 'select * from user_account', 'select content from file_content', 'select password_hash from person', 'select 1; drop table refund', 'select * from medication for update'])
    assert.equal((await who.admin.send('POST', '/admin/query', { body: { sql } })).status, 400, sql);
});

test('every endpoint in the Java files is in the list above', () => {
  const root = fileURLToPath(new URL('../backend/src/main/java', import.meta.url)), found = [];
  for (const f of readdirSync(root, { recursive: true }).filter(f => f.endsWith('Controller.java'))) {
    const code = readFileSync(join(root, f), 'utf8'), base = code.match(/@RequestMapping\("\/api([^"]*)"\)/)[1];
    for (const m of code.matchAll(/@(Get|Post|Put|Delete|Patch)Mapping\("([^"]+)"\)/g)) found.push(`${m[1].toUpperCase()} ${base}${m[2]}`);
  }
  assert.ok(found.length > 90);
  assert.deepEqual(found.sort(), RULES.map(r => r[0]).sort());
});

test('every endpoint is described in docs/api-reference.md, and nothing else', () => {
  const doc = readFileSync(new URL('../docs/api-reference.md', import.meta.url), 'utf8');
  assert.deepEqual([...doc.matchAll(/^\| `((?:GET|POST) \/[^`]+)`/gm)].map(m => m[1]).sort(), RULES.map(r => r[0]).sort());
});
