/* Small helpers: escaping, dates, money and text. */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const today = () => isoDate(new Date());
const now = () => { const d = new Date(); return `${isoDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };

const SITE = 'Nabda Hospital'; // nabda means heartbeat
const enc = encodeURIComponent;
const dateOf = t => new Date(String(t).replace(' ', 'T') + (String(t).length === 10 ? 'T00:00' : ''));
const fmtDate = t => t ? dateOf(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '–';
const fmtDay = t => dateOf(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtTime = t => String(t).slice(11, 16);
const fmtWhen = t => t ? `${fmtDay(t)}, ${fmtTime(t)}` : '–';
const money = n => `EGP ${Number(n || 0).toLocaleString('en-GB')}`;
const age = dob => { const a = dateOf(dob), n = new Date(); return n.getFullYear() - a.getFullYear() - ((n.getMonth() - a.getMonth() || n.getDate() - a.getDate()) < 0 ? 1 : 0); };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const cap = s => String(s).charAt(0).toUpperCase() + String(s).slice(1);
