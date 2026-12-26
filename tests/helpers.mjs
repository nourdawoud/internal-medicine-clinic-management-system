/* Small helpers shared by the API tests. No packages are needed: only Node 22 or later. */
import { randomInt } from 'node:crypto';
import assert from 'node:assert/strict';

export const BASE = process.env.BASE_URL || 'http://localhost:8080';
export const PASSWORD = 'Test-pass-2026';
const ADMIN = { username: process.env.ADMIN_USERNAME || 'admin', password: process.env.ADMIN_PASSWORD || '' };

/** One signed-in person. Keeps the session cookie like a browser does. */
export class Client {
  constructor(name = 'visitor') { this.name = name; this.cookie = ''; }

  async send(method, path, { body, form, clinic = true } = {}) {
    const headers = {};
    if (this.cookie) headers.Cookie = this.cookie;
    if (method !== 'GET' && clinic) headers['X-Clinic'] = '1';
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const r = await fetch(`${BASE}/api${path}`, { method, headers, body: form ?? (body === undefined ? undefined : JSON.stringify(body)) });
    for (const c of r.headers.getSetCookie()) if (c.startsWith('clinic_session=')) this.cookie = c.split(';')[0];
    const text = await r.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return { status: r.status, data, error: data?.error };
  }

  /** Expects success and returns the data. */
  async get(path) { return this.#ok('GET', path, await this.send('GET', path)); }
  async post(path, body = {}) { return this.#ok('POST', path, await this.send('POST', path, { body })); }
  #ok(method, path, r) { assert.equal(r.status, 200, `${this.name}: ${method} ${path} answered ${r.status}: ${JSON.stringify(r.data)}`); return r.data; }

  /** Expects a refusal with this status and, if given, this text in the message. */
  async refused(status, path, body = {}, text) {
    const r = await this.send('POST', path, { body });
    assert.equal(r.status, status, `${this.name}: POST ${path} should answer ${status}, but answered ${r.status}: ${JSON.stringify(r.data)}`);
    if (text) assert.match(r.error ?? '', text);
    return r;
  }
}

export async function signIn(username, password = PASSWORD) {
  const c = new Client(username);
  c.user = await c.post('/auth/login', { username, password });
  return c;
}

export async function admin() {
  assert.ok(ADMIN.password, 'Set ADMIN_PASSWORD to the administrator password the backend was started with.');
  return signIn(ADMIN.username, ADMIN.password);
}

/* ---------- new people for every run, so the sample data is never needed or changed ---------- */
const run = String(randomInt(10 ** 8)).padStart(8, '0'); // different in every run, so a run can be repeated on the same database
let n = 0;
export const nextSsn = () => `9${run}${String(++n).padStart(5, '0')}`;
export const unique = word => `${word}-${run}-${++n}`;

export function person(first = 'Test', extra = {}) {
  const ssn = extra.ssn ?? nextSsn();
  return { ssn, first_name: first, last_name: 'Person', sex: 'F', dob: '1990-05-05', phone: '01000000000', email: `t${ssn}@test.example`, username: `t${ssn}`, password: PASSWORD, ...extra };
}

export async function register(first, extra) {
  const p = person(first, extra), c = new Client(first);
  c.user = await c.post('/auth/register', p);
  return Object.assign(c, { ssn: p.ssn, info: p });
}

export async function employee(boss, role, extra = {}) {
  const p = person(role, { role, ...extra });
  await boss.post('/admin/accounts', p);
  return Object.assign(await signIn(p.username), { ssn: p.ssn, info: p });
}

/** Reads the database through the administrator's read-only query box. */
export const sql = (boss, text) => boss.post('/admin/query', { sql: text });
export const one = async (boss, text) => (await sql(boss, text))[0];

export const addDays = (day, k) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10); };

/** Free times of a doctor, as [{ day, time }], starting tomorrow so that a cancellation is always early enough for a refund. */
export async function freeTimes(client, doctorId, today) {
  const days = await client.get(`/slots?doctor=${doctorId}`);
  return days.filter(d => d.day > addDays(today, 0)).flatMap(d => d.free.map(time => ({ day: d.day, time })));
}
