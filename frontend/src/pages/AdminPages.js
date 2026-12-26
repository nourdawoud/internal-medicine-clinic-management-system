/* Pages for the administrator: dashboard, reports, data map, database, rule checks, medicines, insurance and accounts. */
const GROUPS = { people: ['People', '#2A6486'], hospital: ['Department and rooms', '#2F7F79'], care: ['Medical care', '#37728F'], visits: ['Visits and payments', '#A5662B'], insurance: ['Insurance', '#76609B'], contact: ['Contact', '#5B6873'] };
const NODES = { // table: [group, x, y]
  user_account: ['people', 20, 30], person: ['people', 250, 30], person_phone: ['people', 480, 30], insurance_officer: ['insurance', 1170, 150], patient: ['people', 20, 150], patient_emergency_contact: ['people', 10, 270], doctor: ['people', 250, 150], doctor_availability: ['people', 205, 270], staff: ['people', 480, 150], nurse: ['people', 400, 270], receptionist: ['people', 580, 270], admin: ['people', 760, 270],
  department: ['hospital', 710, 30], department_chair: ['hospital', 940, 270], department_location: ['hospital', 710, 150], location_phone: ['hospital', 940, 30], room: ['hospital', 940, 150], room_reservation: ['hospital', 940, 390],
  treatment_relationship: ['care', 130, 390], vital_sign: ['care', 20, 510], uploaded_file: ['care', 20, 630], file_content: ['care', 20, 740], record_access: ['care', 480, 740], admission: ['care', 360, 390], prescription: ['care', 250, 510], prescription_item: ['care', 250, 630], medication: ['care', 250, 740],
  appointment: ['visits', 650, 390], appointment_cancellation: ['visits', 440, 510], payment: ['visits', 650, 510], refund: ['visits', 880, 510], cash_payment: ['visits', 480, 630], card_payment: ['visits', 680, 630], insurance_payment: ['visits', 880, 630], wallet_payment: ['visits', 1070, 630],
  insurance_company: ['insurance', 1170, 390], insurance_company_phone: ['insurance', 1365, 390], insurance_policy: ['insurance', 1170, 510], prescription_approval: ['insurance', 1365, 510], admission_approval: ['insurance', 1365, 630], admission_admin_review: ['insurance', 1170, 740], contact_request: ['contact', 1170, 30]
};
const LOCKED = { file_content: 'Patient files are stored here. Administrators can see that a file exists, but cannot open or change it.', record_access: 'Written by the system each time a record or file is opened. It cannot be changed.' };
const ISA = ['patient', 'doctor', 'staff', 'insurance_officer', 'nurse', 'receptionist', 'admin', 'cash_payment', 'card_payment', 'wallet_payment', 'insurance_payment'];
const PARENT = { nurse: 'staff', receptionist: 'staff', admin: 'staff', cash_payment: 'payment', card_payment: 'payment', wallet_payment: 'payment', insurance_payment: 'payment' };
const isA = (child, parent) => ISA.includes(child) && (PARENT[child] || 'person') === parent;
const nice = t => t.replace(/_/g, ' ');
let SCHEMA; // tables, columns and keys, read by the server from MySQL
const loadSchema = async () => { SCHEMA ||= await api('/admin/schema'); };
const links = () => Object.keys(SCHEMA).flatMap(t => SCHEMA[t].filter(c => c.fk).map(c => ({ child: t, col: c.name, parent: c.fk.table, optional: !c.required, one: c.unique, isa: c.pk && isA(t, c.fk.table) })));
const grid = (rows, caption) => table(caption, rows.length ? Object.keys(rows[0]).map(k => [cap(nice(k)), r => r[k] === null ? '<i class="muted">null</i>' : typeof r[k] === 'number' ? r[k].toLocaleString('en-GB') : esc(r[k]), typeof rows[0][k] === 'number' ? 'num' : '']) : [], rows, 'No rows match.');

Object.assign(PAGES, {
  async stays() {
    const rows = await api('/admin/stays/reviews');
    return head('Hospital stay reviews', 'Review each admission separately from the insurance company decision. Insurance payments still require insurer approval.') +
      panel('Admissions', table('Hospital stay reviews', [
        ['Patient', x => `${esc(x.patient)}<br><small>${esc(x.patient_no)}</small>`],
        ['Admitting doctor', x => esc(x.doctor)],
        ['Admitted', x => fmtDate(x.admission_date)],
        ['Discharged', x => x.discharge_date ? fmtDate(x.discharge_date) : tag('currently admitted')],
        ['Reason', x => esc(x.reason || '–')],
        ['Insurance', x => x.company_name ? `${esc(x.company_name)} · ${esc(x.policy_no)}<br><small>${tag(x.insurer_status || 'not requested')}</small>` : 'No policy request'],
        ['Admin decision', x => x.admin_status ? `${tag(x.admin_status)}<br><small>${esc(x.admin_note || 'No note')}</small>` : tag('not reviewed')],
        ['', x => x.admin_status ? '' : btn('Approve', 'stayReview', { id: x.admission_id, status: 'approved' }, 'primary') + btn('Reject', 'stayReview', { id: x.admission_id, status: 'rejected' }, 'ghost')]
      ], rows, 'No hospital admissions yet.'));
  },
  async dashboard() {
    const d = await api('/admin/dashboard'), weeks = d.weeks.map(w => ({ k: fmtDate(w.from).slice(0, -5), v: w.n })), beds = d.beds;
    const used = beds.reduce((s, b) => s + b.used, 0), all = beds.reduce((s, b) => s + b.capacity, 0);
    const facts = [['Visits today', d.visits_today, 'reports'], ['Admitted now', d.admitted, 'tables/admission'], ['Prescriptions waiting for insurers', d.approvals, 'tables/prescription_approval'], ['Refunds waiting', d.refunds, 'tables/refund'], ['New messages', d.messages, 'messages']];
    return head('Dashboard', fmtDay(today())) + `<ul class="facts">${facts.map(([l, v, to]) => `<li><a href="#/app/${to}"><b>${v}</b><span>${l}</span></a></li>`).join('')}</ul>` +
      `<div class="two">${panel('Visits in the last 8 weeks', columnChart(weeks, 'Visits per week') + '<p class="muted">Weeks are named by their first day. Cancelled visits are left out.</p>')}${panel(`${used} of ${all} beds in use`, barChart(beds.map(b => ({ k: `${b.room_no} (${b.capacity})`, v: b.used })), 'Beds in use by room') + '<p class="muted">The number of beds is in brackets.</p>')}</div>` +
      panel('Visits by doctor, all time', barChart(d.doctors, 'Visits by doctor'));
  },
  async reports() {
    S.rep ??= 0; S.from ||= isoDate(addDays(new Date(), -90)); S.to ||= isoDate(addDays(new Date(), 14)); S.reports ||= await api('/admin/reports');
    const REPORTS = S.reports, { title, text, sql, label: k, value: v } = REPORTS[S.rep], rows = S.rows = await api(`/admin/reports/${S.rep}?from=${S.from}&to=${S.to}`);
    return head('Reports', 'Choose a report and a period. Every number comes from the SQL query shown.') +
      `<div class="rep"><div class="rep-list" role="group" aria-label="Reports">${REPORTS.map((r, i) => `<button data-act="report" data-v="${i}" aria-pressed="${i === S.rep}">${r.title}</button>`).join('')}</div><div>` +
      panel(title, `<p>${text}</p>${sql.includes(':from') ? `<div class="filters">${field('from', 'From', { type: 'date', value: S.from, attrs: 'data-input="from"' })}${field('to', 'To', { type: 'date', value: S.to, attrs: 'data-input="to"' })}</div>` : ''}${k && rows.length ? barChart(rows.map(r => ({ k: cap(r[k]), v: r[v] || 0 })), title, v === 'kept' ? 'EGP ' : '') : ''}${grid(rows, title)}<details class="sql"><summary>SQL query</summary><pre>${esc(sql)}</pre></details>`, btn('Download CSV', 'csv')) +
      panel('Write your own query', `<form id="console" novalidate>${field('sql', 'SELECT query', { type: 'textarea', value: S.sql || 'select job_title, count(*) as people\nfrom staff\ngroup by job_title', hint: 'Reading only: nothing you run here changes the data. Account rows are left out.' })}<p class="err" role="alert"></p><button class="btn primary">Run query</button></form><div id="console-out"></div>`) + '</div></div>';
  },
  async map() {
    await loadSchema(); const sel = S.node ||= 'person', { total } = await api(`/admin/tables/${sel}`), L = links(), near = new Set([sel]); L.forEach(l => { if (l.child === sel) near.add(l.parent); if (l.parent === sel) near.add(l.child); });
    const W = 172, Hh = 50, mid = t => { const [, x, y] = NODES[t]; return [x + W / 2, y + Hh / 2]; };
    const edge = l => { const [x1, y1] = mid(l.parent), [x2, y2] = mid(l.child), on = l.child === sel || l.parent === sel, c = GROUPS[NODES[l.parent][0]][1]; const v = Math.abs(y2 - y1) > 30, my = (y1 + y2) / 2, mx = (x1 + x2) / 2; return `<path class="${on ? 'on' : ''} ${l.isa ? 'isa' : ''}" stroke="${c}" d="${v ? `M${x1} ${y1}C${x1} ${my} ${x2} ${my} ${x2} ${y2}` : `M${x1} ${y1}Q${mx} ${y1 - 44} ${x2} ${y2}`}"/>`; };
    const cols = SCHEMA[sel], rel = L.filter(l => l.child === sel || l.parent === sel);
    const say = l => { const other = l.child === sel ? l.parent : l.child, go = `<button class="link" data-act="node" data-v="${other}">${nice(other)}</button>`; if (l.isa) return l.child === sel ? `Is a kind of ${go}` : `Can be a ${go}`; return l.child === sel ? `Belongs to ${l.optional ? '0 or 1' : 'exactly 1'} ${go} <small>through ${l.col}</small>` : `Has ${l.one ? '0 or 1' : '0 to many'} ${go} <small>through ${l.col}</small>`; };
    return head('Data map', 'Select an entity to see its attributes and relationships. Line colors match the parent entity.') +
      `<ul class="legend">${Object.values(GROUPS).map(([n, c]) => `<li><i style="background:${c}"></i>${n}</li>`).join('')}<li><i class="thick"></i>Thick line: is a kind of</li></ul>
      <div class="map"><div class="map-c" tabindex="0" role="region" aria-label="Entity map, scrollable"><svg viewBox="0 0 1550 810" width="1550" height="810" role="group" aria-label="Entities"><g fill="none">${L.filter(l => !(l.child === sel || l.parent === sel)).map(edge).join('')}${rel.map(edge).join('')}</g>${Object.entries(NODES).map(([t, [g, x, y]]) => `<g class="node ${t === sel ? 'sel' : near.has(t) ? 'near' : ''}" role="button" tabindex="0" aria-pressed="${t === sel}" aria-label="${nice(t)}" data-act="node" data-v="${t}" transform="translate(${x} ${y})"><rect width="${W}" height="${Hh}" rx="12" fill="${GROUPS[g][1]}"/><text x="${W / 2}" y="30" text-anchor="middle"${t.length > 22 ? ' style="font-size:13px"' : ''}>${nice(t)}</text></g>`).join('')}</svg></div>
      <aside class="panel" aria-live="polite"><header><h2>${cap(nice(sel))}</h2></header><p class="muted">${GROUPS[NODES[sel][0]][0]}, ${plural(total, 'row')}</p><h3>Relationships</h3><ul class="plain">${rel.map(l => `<li>${say(l)}</li>`).join('') || '<li>None. Visitors can write without an account.</li>'}</ul><h3>Attributes</h3><ul class="attrs">${cols.map(c => `<li class="${c.pk ? 'pk' : ''}"><span>${c.name}</span><small>${[c.pk && 'primary key', c.fk && `links to ${nice(c.fk.table)}`, c.unique && !c.pk && 'unique', !c.required && 'optional'].filter(Boolean).join(', ')}</small></li>`).join('')}</ul><a class="btn" href="#/app/tables/${sel}">Open table</a></aside></div>`;
  },
  async tables(u, t) {
    await loadSchema(); const all = Object.keys(SCHEMA); if (!all.includes(t)) t = S.tbl || 'person'; S.tbl = t;
    const cols = SCHEMA[t], f = S.find && S.find.t === t ? S.find : null;
    const { total: n, page, size, rows } = await api(`/admin/tables/${t}?page=${S.pg || 0}${f ? `&find=${enc(f.v)}${f.col ? `&col=${f.col}` : ''}` : ''}`); S.pg = page;
    const pages = Math.max(1, Math.ceil(n / size)), keyOf = r => JSON.stringify(Object.fromEntries(cols.filter(c => c.pk).map(c => [c.name, r[c.name]])));
    const cell = c => r => r[c.name] === null ? '<i class="muted">null</i>' : c.name === 'password_hash' ? 'hidden' : c.fk ? `<button class="link" data-act="follow" data-t="${c.fk.table}" data-col="${c.fk.col}" data-v="${esc(r[c.name])}">${esc(r[c.name])}</button>` : esc(r[c.name]);
    return head('Database', 'Add, edit or delete rows. The database refuses anything that breaks a rule.', LOCKED[t] ? '' : btn('Add row', 'rowEdit', { t }, 'primary')) +
      `<div class="filters">${field('tbl', 'Table', { options: all.slice().sort().map(x => [x, nice(x)]), value: t, attrs: 'data-input="tbl"' })}<form id="find" class="inline" novalidate>${field('v', 'Search this table', { required: false, type: 'search', value: f ? f.v : '' })}<button class="btn">Search</button><p class="err" role="alert"></p></form></div>` +
      panel(cap(nice(t)), (LOCKED[t] ? `<p class="note">${LOCKED[t]}</p>` : '') + (f && f.col ? `<p class="note">Showing the row where ${nice(f.col)} is ${esc(f.v)}. ${btn('Show all rows', 'clearFind', {}, 'ghost')}</p>` : '') + table(nice(t), [...cols.map(c => [c.name, cell(c), c.type === 'number' && !c.fk ? 'num' : '']), ['', r => LOCKED[t] ? '' : btn('Edit', 'rowEdit', { t, key: keyOf(r) }) + btn('Delete', 'rowDel', { t, key: keyOf(r) }, 'ghost')]], rows, 'No rows match.') +
        `<div class="pager"><span>${n ? `${S.pg * size + 1} to ${Math.min(n, (S.pg + 1) * size)} of ${n}` : ''}</span>${pages > 1 ? `<button class="btn" data-act="page" data-v="-1" ${S.pg ? '' : 'disabled'}>Previous</button><button class="btn" data-act="page" data-v="1" ${S.pg < pages - 1 ? '' : 'disabled'}>Next</button>` : ''}</div>`, `<a href="#/app/map" data-act="seeMap" data-v="${t}">See on data map</a>`);
  },
  async tests() {
    const c = S.checks, CHECKS = c || await api('/admin/checks');
    return head('Rule checks', `${CHECKS.length} attempts to do something right or wrong. Each one runs on the database, then is undone.`, btn(c ? 'Run again' : 'Run all checks', 'runChecks', {}, 'primary')) +
      (c ? `<p class="result ${c.every(x => x.ok) ? 'ok' : 'bad'}" role="status">${c.filter(x => x.ok).length} of ${c.length} behaved as expected</p>` : '') +
      panel('Test cases', table('Rule checks', [['Attempt', x => esc(x.name)], ['Expected', x => cap(x.want)], ['Result', x => x.got ? cap(x.got) : 'Not run'], ['Message', x => esc(x.why || '–')], ['Passed', x => x.got ? `<span class="tag ${x.ok ? 'ok' : 'bad'}">${x.ok ? 'Yes' : 'No'}</span>` : '–']], CHECKS));
  },
  async medicines() {
    const list = S.meds = await api('/admin/medicines');
    return head('Medicines', `${plural(list.length, 'medicine')} in the catalog`, btn('Add medicine', 'medEdit', {}, 'primary')) +
      panel('Catalog', table('Medicines', [
        ['Generic name', m => esc(m.generic_name)],
        ['Strength', m => esc(m.strength)],
        ['Form', m => esc(m.form)],
        ['Prescribed', m => `${m.used}×`, 'num'],
        ['', m => btn('Edit', 'medEdit', { id: m.medication_id }) + btn('Delete', 'medDel', { id: m.medication_id, name: `${m.generic_name} ${m.strength}` }, 'ghost')]
      ], list, 'No medicines yet.'));
  },
  async insurance() {
    const [companies, { list: policies, companies: compOpts, patients }] = await Promise.all([api('/admin/companies'), api('/admin/policies')]);
    S.companies = companies; S.policies = policies; S.compOpts = compOpts; S.patOpts = patients;
    return head('Insurance', `${plural(companies.length, 'company')}, ${plural(policies.length, 'policy')}`, btn('Add company', 'compEdit', {}, 'primary') + btn('Add policy', 'polEdit', {})) +
      panel('Insurance companies', table('Insurance companies', [
        ['Company', c => esc(c.company_name)],
        ['Email', c => esc(c.email)],
        ['Phones', c => esc(c.phones || '–')],
        ['Policies', c => c.policies, 'num'],
        ['Officers', c => c.officers, 'num'],
        ['', c => btn('Edit', 'compEdit', { id: c.company_id }) + btn('Delete', 'compDel', { id: c.company_id, name: c.company_name }, 'ghost')]
      ], companies, 'No insurance companies yet.')) +
      panel('Insurance policies', table('Insurance policies', [
        ['Policy #', p => esc(p.policy_no)],
        ['Company', p => esc(p.company_name)],
        ['Patient', p => `${esc(p.patient)}<br><small>${esc(p.patient_no)}</small>`],
        ['Coverage', p => `${p.coverage_percent}%`, 'num'],
        ['Valid', p => `${fmtDate(p.valid_from)} to ${fmtDate(p.valid_to)}`],
        ['Status', p => tag(p.active ? 'active' : 'expired')],
        ['', p => btn('Edit', 'polEdit', { id: p.policy_id }) + btn('Delete', 'polDel', { id: p.policy_id, name: p.policy_no }, 'ghost')]
      ], policies, 'No policies yet.'), btn('Add policy', 'polEdit', {}));
  },
  async people(u) {
    const r = await api('/admin/accounts');
    return head('Accounts', 'The role comes from the kind of person, so there is no separate role table. Users become patients when they book.', btn('Add an employee', 'addEmployee', {}, 'primary') + btn('Reset data', 'reset', {}, 'ghost')) + panel(plural(r.length, 'account'), table('Accounts', [['Name', x => esc(x.name)], ['Role', x => ROLE_NAME[x.role]], ['Username', x => esc(x.username)], ['Status', x => tag(x.is_active ? 'active' : 'inactive')], ['', x => x.user_id === u.id ? 'You' : btn(x.is_active ? 'Switch off' : 'Switch on', 'toggleUser', { id: x.user_id })]], r));
  }
});
