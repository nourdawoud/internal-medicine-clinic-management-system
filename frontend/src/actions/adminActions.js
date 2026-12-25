/* Actions for the administrator. */
/* Scroll the map just enough to show the selected entity. */
function showNode() {
  const c = $('.map-c'); if (!c) return; const [, x, y] = NODES[S.node];
  if (x < c.scrollLeft || x + 180 > c.scrollLeft + c.clientWidth) c.scrollLeft = x - c.clientWidth / 2 + 82;
  if (y < c.scrollTop || y + 70 > c.scrollTop + c.clientHeight) c.scrollTop = y - c.clientHeight / 2 + 25;
}

Object.assign(A, {
  /* admin */
  stayReview(d) {
    const approve = d.status === 'approved';
    openDialog(approve ? 'Approve hospital stay' : 'Reject hospital stay',
      `<p>${approve ? 'Confirm the administrator review approval for this admission.' : 'Provide a reason for rejecting this admission.'}</p>${field('note', 'Review note', { required: !approve, type: 'textarea', hint: 'This is an internal administrator decision, separate from insurer authorization.' })}`,
      approve ? 'Approve stay' : 'Reject stay',
      async f => { await api(`/admin/stays/${d.id}/review`, { status: d.status, note: f.note || null }); return approve ? 'Hospital stay approved by the administrator.' : 'Hospital stay rejected by the administrator.'; });
  },
  async report(d) { S.rep = +d.v; await render(); $('.rep-list [aria-pressed=true]')?.focus(); },
  csv() { const t = S.reports[S.rep].title, r = S.rows; if (!r.length) return toast('There are no rows to download.'); const cell = v => `"${String(v ?? '').replace(/^[=+@-]/, "'$&").replace(/"/g, '""')}"`; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + [Object.keys(r[0]), ...r.map(Object.values)].map(x => x.map(cell).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = t.toLowerCase().replace(/ /g, '-') + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); },
  async node(d) { S.node = d.v; await render(); $('.node.sel')?.focus({ preventScroll: true }); },
  seeMap(d) { S.node = d.v; },
  follow(d) { S.find = { t: d.t, col: d.col, v: d.v }; S.pg = 0; if (location.hash === `#/app/tables/${d.t}`) return render(); location.hash = `#/app/tables/${d.t}`; },
  clearFind() { S.find = null; S.pg = 0; return render(); }, page(d) { S.pg = (S.pg || 0) + +d.v; return render(); },
  async rowEdit(d) {
    const key = d.key ? JSON.parse(d.key) : null, cols = SCHEMA[d.t].filter(c => (key || !c.auto) && !(key && c.name === 'password_hash')), { row, options } = await api(`/admin/tables/${d.t}/form`, { key });
    openDialog(key ? `Edit ${nice(d.t)}` : `Add ${nice(d.t)}`, `<div class="grid">${cols.map(c => {
      const o = { required: c.required && c.def === null, value: row[c.name] ?? (key ? '' : c.def ?? ''), hint: [c.pk && 'Primary key', c.fk && `Links to ${nice(c.fk.table)}`, c.unique && !c.pk && 'Must be unique'].filter(Boolean).join('. ') };
      if (c.type === 'number') { o.type = 'number'; o.attrs = 'step="any"'; } if (c.auto) o.attrs = 'readonly';
      if (c.type === 'date') o.type = 'date'; if (c.type === 'datetime') { o.type = 'datetime-local'; o.value = String(o.value).replace(' ', 'T'); } if (c.type === 'long') o.type = 'textarea';
      if (c.name === 'password_hash') { o.type = 'password'; o.hint = 'Stored as a hash. At least 8 characters.'; o.attrs = 'minlength="8" autocomplete="new-password"'; }
      if (c.fk) { o.options = options[c.name].map(x => [x.v, x.n]); o.blank = 'None'; }
      return field(c.name, c.name === 'password_hash' ? 'Password' : cap(nice(c.name)), o);
    }).join('')}</div>`, key ? 'Save changes' : 'Add row', async f => { await api(`/admin/tables/${d.t}/save`, { key, values: f }); return key ? 'Row saved.' : 'Row added.'; });
  },
  rowDel(d) { confirmDialog(`Delete this ${nice(d.t)} row?`, 'Rows that belong to it may be deleted too. If other records depend on it, the database will refuse. This cannot be undone.', 'Delete row', async () => { await api(`/admin/tables/${d.t}/delete`, { key: JSON.parse(d.key) }); return 'Row deleted.'; }); },
  async runChecks(d, el) { if (el) el.disabled = true; try { S.checks = await api('/admin/checks', {}); } finally { if (el) el.disabled = false; } await render(); },
  async addEmployee() {
    DATA ||= await api('/home');
    const job = { doctor: () => field('specialty', 'Specialty', { options: Object.values(ORGANS).map(o => o[1]) }) + field('degree', 'Degree'), nurse: () => place() + field('license_no', 'License number') + field('shift', 'Shift', { options: ['day', 'evening', 'night'] }), receptionist: () => place() + field('desk_no', 'Desk number'), officer: () => field('company_id', 'Insurance company', { options: DATA.companies.map(c => [c.company_id, c.company_name]) }) };
    const place = () => field('location_id', 'Works in', { options: locations().map(l => [l.location_id, l.label]) });
    openDialog('Add an employee', `<div class="grid">${field('role', 'Job', { options: Object.keys(job).map(r => [r, ROLE_NAME[r]]), wide: true })}<div class="wide grid" id="job">${job.doctor()}</div>${personFields('First password')}</div>`, 'Add employee', async f => { await api('/admin/accounts', f); return 'Employee added. They can sign in now.'; }, dlg => { $('[name=role]', dlg).onchange = e => { $('#job').innerHTML = job[e.target.value](); }; });
  },
  medEdit(d) {
    const m = d.id ? S.meds.find(x => x.medication_id === +d.id) : {};
    openDialog(d.id ? 'Edit medicine' : 'Add medicine', `<div class="grid">${field('generic_name', 'Generic name', { value: m.generic_name || '', wide: true })}${field('strength', 'Strength', { value: m.strength || '', hint: 'For example 500 mg or 20 mcg' })}${field('form', 'Form', { value: m.form || '', hint: 'For example tablet, capsule or inhaler' })}</div>`, d.id ? 'Save medicine' : 'Add medicine', async f => {
      await api(d.id ? `/admin/medicines/${d.id}` : '/admin/medicines', f); return d.id ? 'Medicine saved.' : 'Medicine added.';
    });
  },
  medDel(d) { confirmDialog('Delete this medicine?', `${d.name} will be removed. If a prescription uses it, this action cannot be done.`, 'Delete medicine', async () => { await api(`/admin/medicines/${d.id}/delete`, {}); return 'Medicine deleted.'; }); },
  compEdit(d) {
    const c = d.id ? S.companies.find(x => x.company_id === +d.id) : {};
    openDialog(d.id ? 'Edit insurance company' : 'Add insurance company', `<div class="grid">${field('company_name', 'Company name', { value: c.company_name || '', wide: true })}${field('email', 'Email', { type: 'email', value: c.email || '', wide: true })}${field('phones', 'Phone numbers', { required: false, value: c.phones || '', wide: true, hint: 'Separate multiple numbers with commas.' })}</div>`, d.id ? 'Save company' : 'Add company', async f => {
      await api(d.id ? `/admin/companies/${d.id}` : '/admin/companies', f); DATA = null; return d.id ? 'Company saved.' : 'Company added.';
    });
  },
  compDel(d) { confirmDialog('Delete this company?', `${d.name} will be removed. If it has policies or officers, this action cannot be done.`, 'Delete company', async () => { await api(`/admin/companies/${d.id}/delete`, {}); DATA = null; return 'Company deleted.'; }); },
  polEdit(d) {
    const p = d.id ? S.policies.find(x => x.policy_id === +d.id) : {};
    if (!S.compOpts.length || !S.patOpts.length) return toast('Add at least one insurance company and patient first.');
    const companies = S.compOpts.map(c => [c.company_id, c.company_name]), patients = S.patOpts.map(x => [x.ssn, `${x.name} (${x.patient_no})`]);
    openDialog(d.id ? 'Edit insurance policy' : 'Add insurance policy', `<div class="grid">${field('company_id', 'Company', { options: companies, value: p.company_id || companies[0][0], wide: true })}${d.id ? '' : field('patient_ssn', 'Patient', { options: patients, value: patients[0][0], wide: true })}${field('policy_no', 'Policy number', { value: p.policy_no || '' })}${field('coverage_percent', 'Coverage (%)', { type: 'number', value: p.coverage_percent ?? 80, attrs: 'step="0.01" min="0" max="100"' })}${field('valid_from', 'Valid from', { type: 'date', value: p.valid_from || today() })}${field('valid_to', 'Valid to', { type: 'date', value: p.valid_to || isoDate(addDays(new Date(), 365)) })}</div>`, d.id ? 'Save policy' : 'Add policy', async f => {
      await api(d.id ? `/admin/policies/${d.id}` : '/admin/policies', f); return d.id ? 'Policy saved.' : 'Policy added.';
    });
  },
  polDel(d) { confirmDialog('Delete this policy?', `Policy ${d.name} will be removed. If approvals or payments use it, this action cannot be done.`, 'Delete policy', async () => { await api(`/admin/policies/${d.id}/delete`, {}); return 'Policy deleted.'; }); },
  async toggleUser(d) { await api(`/admin/accounts/${d.id}/toggle`, {}); await render(); },
  reset() { confirmDialog('Reset all data?', 'Everything anyone added or changed on this site will be deleted, including new accounts. This cannot be undone.', 'Reset data', async () => { await api('/admin/reset', {}); S.checks = null; return 'Data restored.'; }); }
});
