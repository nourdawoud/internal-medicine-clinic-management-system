/* Starts the website: menus, choosing the page for the address, and events. */
const NAV = {
  user: [['start', 'Home', 'heart'], ['profile', 'Profile', 'user']],
  patient: [['overview', 'Overview', 'heart'], ['appointments', 'Visits', 'calendar'], ['prescriptions', 'Prescriptions', 'pill'], ['record', 'Health record', 'file'], ['payments', 'Payments', 'card'], ['files', 'Files', 'file'], ['profile', 'Profile', 'user']],
  doctor: [['home', 'Dashboard', 'chart'], ['schedule', 'Schedule', 'calendar'], ['hours', 'My hours', 'clock'], ['patients', 'My patients', 'users'], ['prescriptions', 'Prescriptions', 'pill'], ['rooms', 'Rooms', 'door'], ['profile', 'Profile', 'user']],
  nurse: [['home', 'Dashboard', 'chart'], ['ward', 'Admitted patients', 'bed'], ['allpatients', 'All patients', 'users'], ['rooms', 'Rooms', 'door'], ['profile', 'Profile', 'user']],
  receptionist: [['home', 'Dashboard', 'chart'], ['desk', 'Front desk', 'calendar'], ['patients', 'Patients', 'users'], ['refunds', 'Refunds', 'card'], ['rooms', 'Rooms', 'door'], ['messages', 'Messages', 'mail'], ['profile', 'Profile', 'user']],
  officer: [['home', 'Dashboard', 'chart'], ['approvals', 'Approvals', 'shield'], ['members', 'Members', 'users'], ['shared', 'Shared files', 'file'], ['profile', 'Profile', 'user']],
  admin: [['dashboard', 'Dashboard', 'chart'], ['stays', 'Stay reviews', 'bed'], ['reports', 'Reports', 'file'], ['medicines', 'Medicines', 'pill'], ['insurance', 'Insurance', 'shield'], ['map', 'Data map', 'map'], ['tables', 'Database', 'table'], ['tests', 'Rule checks', 'check'], ['people', 'Accounts', 'users'], ['messages', 'Messages', 'mail'], ['profile', 'Profile', 'user']]
};
const HIDDEN = { doctor: ['chart'], nurse: ['chart'] };

let lastRoute, turn = 0;
/* Draws the page for the current address. If the user moves on while data is loading, the older result is dropped. */
async function render() {
  const mine = ++turn, h = location.hash, root = $('#root'), late = () => mine !== turn, moved = lastRoute !== h;
  const fail = e => `<div class="panel"><h1>This page could not load</h1><p>${esc(e.message)}</p>${btn('Try again', 'retry', {}, 'primary')}</div>`;
  if (!h.startsWith('#/')) {
    const jump = lastRoute !== 'home';
    if (jump) {
      try { await loadHome(); } catch (e) { if (!late()) { document.body.className = ''; root.innerHTML = `<main id="main" class="auth">${fail(e)}</main>`; lastRoute = null; } return; }
      if (late()) return;
      document.body.className = ''; root.innerHTML = homePage();
    }
    lastRoute = 'home'; document.title = SITE; if (jump) { sceneNow = ''; scene('hero'); }
    const t = h.length > 1 && document.getElementById(h.slice(1));
    if (t) t.scrollIntoView(); else if (jump) scrollTo(0, 0); onScroll();
    $('#topnav')?.classList.remove('open'); $('.menu-btn')?.setAttribute('aria-expanded', 'false');
    return;
  }
  if ($('#dlg').open) $('#dlg').close();
  const [, area, page, param] = h.split('/').map(x => { try { return decodeURIComponent(x); } catch { return ''; } }), u = me();
  if (area !== 'app' || !u) {
    try { DATA ||= await api('/home'); } catch (e) { if (!late()) { document.body.className = ''; root.innerHTML = `<main id="main" class="auth">${fail(e)}</main>`; lastRoute = null; } return; }
    if (late()) return;
    document.body.className = '';
    const seeker = u && ['user', 'patient'].includes(u.role);
    if (area === 'find-us') { root.innerHTML = findPage(); document.title = `Where to find us | ${SITE}`; scene('places'); }
    else if (area === 'checkout' && seeker) {
      try { CO.visit = page ? (await api('/patient/appointments')).find(a => a.appointment_id === +page && a.status === 'booked' && !a.payment_id) : null; if (u.role === 'patient') CO.insurer = (await api('/profile')).patient?.company_name || null; } catch (e) { if (!late()) root.innerHTML = `<main id="main" class="auth">${fail(e)}</main>`; return; }
      if (late()) return; if (!visitNow()) { location.replace(page ? '#/app/appointments' : '#'); return; }
      root.innerHTML = checkoutPage(); const paying = !!$('#pay'); document.title = `${paying ? 'Payment' : 'Your details'} | ${SITE}`; scene(paying ? 'pay' : 'auth');
    } else {
      // only someone who just confirmed a time signs in for that visit; every other sign-in is a plain one
      if (page !== 'visit' && area !== 'checkout') pending(null);
      root.innerHTML = area === 'register' ? registerPage() : signinPage(); document.title = `${area === 'register' ? 'Create account' : 'Sign in'} | ${SITE}`; scene('auth'); }
  } else {
    const nav = NAV[u.role], ok = nav.some(n => n[0] === page) || (HIDDEN[u.role] || []).includes(page);
    if (!ok) { history.replaceState(null, '', `#/app/${nav[0][0]}`); return render(); }
    if (moved || !$('.work')) {
      document.body.className = 'app';
      root.innerHTML = `<header class="bar"><a class="brand" href="#">${SITE}</a><div class="who"><b>${esc(u.name)}</b><span>${ROLE_NAME[u.role]}</span></div><button class="btn" data-act="signOut">Sign out</button></header><main id="main" class="work" tabindex="-1"><p class="loading" role="status">Loading…</p></main><nav class="dock" aria-label="Account">${nav.map(([k, l, i]) => `<a href="#/app/${k}" ${k === page || (page === 'chart' && ['patients', 'ward', 'allpatients'].includes(k) && k === (u.role === 'nurse' ? 'allpatients' : 'patients')) ? 'aria-current="page"' : ''}>${icon(i)}<span>${l}</span></a>`).join('')}</nav>`;
      $('.dock [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    }
    let html;
    TWIN = {}; const twin = ['overview', 'record', 'chart', 'start'].includes(page) || (page === 'home' && ['doctor', 'nurse'].includes(u.role));
    try { html = await PAGES[page](u, param); } catch (e) { html = fail(e); }
    if (late() || !me()) return;
    const x = $('.tl-wrap')?.scrollLeft, m = $('.map-c'), ms = m && [m.scrollLeft, m.scrollTop];
    document.body.classList.toggle('twin', twin); scene(twin ? 'twin' : 'off');
    $('#main').innerHTML = (twin ? '<div class="twin-hit" aria-hidden="true"></div>' : '') + html;
    document.title = `${$('h1')?.textContent || 'Account'} | ${SITE}`;
    if (!moved) { if (x !== undefined && $('.tl-wrap')) $('.tl-wrap').scrollLeft = x; if (ms && $('.map-c')) $('.map-c').scrollTo(...ms); }
    if (page === 'map') showNode();
  }
  if (moved) { scrollTo(0, 0); if (lastRoute) $('#main')?.focus({ preventScroll: true }); }
  lastRoute = h;
}


const INPUT = {
  docText(v) { H.text = v; redraw(); }, docSpec(v) { H.spec = v; P.doc = null; redraw(); },
  async pkPatient(v) { P.patient = v; if (P.doc) { P.slots = null; redraw(); await loadSlots(); redraw(); } },
  who(v) { const q = v.toLowerCase(); $$('#people tbody tr').forEach(r => { r.hidden = !r.textContent.toLowerCase().includes(q); }); },
  dayOn(v, el) { $$('select', el.closest('li')).forEach(x => { x.disabled = !el.checked; }); }
};
const CHANGE = { async day(v) { if (v) { S.day = v; await render(); $('#day')?.focus(); } }, from(v) { if (v) { S.from = v; return render(); } }, to(v) { if (v) { S.to = v; return render(); } }, tbl(v) { S.find = null; S.pg = 0; location.hash = `#/app/tables/${v}`; } };
const attempt = async fn => { try { await fn(); } catch (e) { toast(e.message); } };

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
  if (el.matches('a.skip')) e.preventDefault();
  attempt(() => A[el.dataset.act]?.(el.dataset, el));
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && lastRoute === 'home' && H.organ && !$('#dlg').open) attempt(() => A.organ({ v: '' })); const n = e.target.closest?.('.node'); if (n && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); attempt(() => A.node(n.dataset)); } });
document.addEventListener('input', e => { attempt(() => INPUT[e.target.dataset.input]?.(e.target.value, e.target)); });
document.addEventListener('change', e => { attempt(() => CHANGE[e.target.dataset.input]?.(e.target.value)); });
document.addEventListener('submit', e => {
  const f = e.target, go = (fn, done) => { e.preventDefault(); submitForm(f, fn, done || render); };
  if (f.id === 'signin') go(async d => { const u = await api('/auth/login', d); for (const k in S) delete S[k]; startSession(u); }, () => { });
  if (f.id === 'register') go(async d => { startSession(await api('/auth/register', d)); return 'Account created.'; }, () => { });
  if (f.id === 'info') go(d => { CO.info = d; if (d.company_id && !d.policy_no) { CO.info = null; throw Error('Enter the policy number too, or choose No insurance.'); } if (d.company_id) CO.method = 'insurance'; else if (d.policy_no) { CO.info = null; throw Error('Choose the insurance company of this policy.'); } });
  if (f.id === 'pay') go(async d => {
    const v = visitNow(), b = pending(), sent = { ...CO.info, ...d, method: CO.method };
    const r = CO.visit ? { id: CO.visit.appointment_id, payment: await api(`/appointments/${CO.visit.appointment_id}/pay`, sent) } : await api('/appointments', { ...sent, doctor: b.doc, day: b.day, time: b.slot });
    if (r.user) ME = r.user; if (!CO.visit) pending(null); CO.info = CO.visit = null; DATA = null; H.organ = null; confirmed(v, r.id, r.payment);
  }, () => { });
  if (f.id === 'hours') go(async () => { const days = $$('li', f).filter(li => $('[type=checkbox]', li).checked).map(li => ({ week_day: +li.dataset.d, start: $('[name=start]', li).value, end: $('[name=end]', li).value })); await api('/doctor/hours', { days }); return 'Hours saved. Patients see them now.'; });
  if (f.id === 'contact-form') go(async d => { await api('/contact', d); return 'Message sent. The front desk will answer you by email.'; }, () => f.reset());
  if (f.id === 'profile') go(async d => { await api('/profile', d); ME = (await api('/auth/me')).user; const n = $('.who b'); if (n && ME) n.textContent = ME.name; return 'Details saved.'; });
  if (f.id === 'new-pass') go(async d => { await api('/profile/password', d); return 'Password changed. Other devices are signed out.'; });
  if (f.id === 'add-phone') go(async d => { await api('/profile/phones', d); return 'Number added.'; });
  if (f.id === 'find') go(d => { S.find = d.v ? { t: S.tbl, v: d.v } : null; S.pg = 0; });
  if (f.id === 'console') go(async d => {
    S.sql = d.sql; $('#console-out').innerHTML = '';
    const rows = await api('/admin/query', { sql: d.sql });
    $('#console-out').innerHTML = `<p class="muted">${rows.length > 200 ? 'First 200 rows' : plural(rows.length, 'row')}</p>` + grid(rows.slice(0, 200), 'Query result');
  }, () => { });
});
$('#dlg').addEventListener('close', () => { $('#dlg').oninput = null; });
addEventListener('hashchange', render);
api('/auth/me').then(r => { ME = r.user; }, () => { }).then(render);
