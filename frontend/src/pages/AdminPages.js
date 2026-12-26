/* Pages for the administrator: dashboard, reports, database, medicines, insurance, patient files and accounts. */
const LOCKED = { file_content: 'Patient files are stored here. Administrators can see that a file exists, but cannot open or change it.', record_access: 'Written by the system each time a record or file is opened. It cannot be changed.' };
const nice = t => t.replace(/_/g, ' ');
let SCHEMA; // tables, columns and keys, read by the server from MySQL
const loadSchema = async () => { SCHEMA ||= await api('/admin/schema'); };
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
      panel(title, `<p>${text}</p>${sql.includes(':from') ? `<div class="filters">${field('from', 'From', { type: 'date', value: S.from, attrs: 'data-input="from"' })}${field('to', 'To', { type: 'date', value: S.to, attrs: 'data-input="to"' })}</div>` : ''}${k && rows.length ? barChart(rows.map(r => ({ k: cap(r[k]), v: r[v] || 0 })), title, v === 'kept' ? 'EGP ' : '') : ''}${grid(rows, title)}<details class="sql"><summary>SQL query</summary><pre>${esc(sql)}</pre></details>`, btn('Download CSV', 'csv')) + '</div></div>';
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
        `<div class="pager"><span>${n ? `${S.pg * size + 1} to ${Math.min(n, (S.pg + 1) * size)} of ${n}` : ''}</span>${pages > 1 ? `<button class="btn" data-act="page" data-v="-1" ${S.pg ? '' : 'disabled'}>Previous</button><button class="btn" data-act="page" data-v="1" ${S.pg < pages - 1 ? '' : 'disabled'}>Next</button>` : ''}</div>`);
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
  async patientfiles() {
    const { files, patients } = await api('/files'); S.filePatients = patients;
    return head('Patient files', 'You can add and remove files. Only the patient, their doctors and the nurses can open them.', btn('Add a file', 'addFile', {}, 'primary')) +
      panel(plural(files.length, 'file'), table('Patient files', [
        ['File', f => esc(f.original_name)],
        ['Patient', f => `${esc(f.patient)}<br><small>${esc(f.patient_no)}</small>`],
        ['Kind', f => esc(f.file_type)],
        ['Added by', f => esc(f.added_by)],
        ['Added', f => fmtDate(f.uploaded_at)],
        ['', f => btn('Remove', 'delFile', { id: f.file_id, name: f.original_name }, 'ghost')]
      ], files, 'No files yet.'));
  },
  async people(u) {
    const r = await api('/admin/accounts');
    return head('Accounts', 'The role comes from the kind of person, so there is no separate role table. Users become patients when they book.', btn('Add an employee', 'addEmployee', {}, 'primary') + btn('Reset data', 'reset', {}, 'ghost')) + panel(plural(r.length, 'account'), table('Accounts', [['Name', x => esc(x.name)], ['Role', x => ROLE_NAME[x.role]], ['Username', x => esc(x.username)], ['Status', x => tag(x.is_active ? 'active' : 'inactive')], ['', x => x.user_id === u.id ? 'You' : btn(x.is_active ? 'Switch off' : 'Switch on', 'toggleUser', { id: x.user_id })]], r));
  }
});
