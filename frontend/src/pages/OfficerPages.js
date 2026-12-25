/* Pages for insurance officers. */
Object.assign(HOMES, {
  officer(d, u, files) {
    const totalWaiting = (d.waiting || 0) + (d.adm_waiting || 0);
    const waitingText = d.adm_waiting ? `${plural(d.waiting, 'prescription')} and ${plural(d.adm_waiting, 'stay')}` : plural(d.waiting, 'prescription');
    return head(`${hello()}, ${u.first_name}`, d.company) +
      (totalWaiting ? nextCard('Waiting for your decision', waitingText, `The oldest was sent on ${fmtWhen(d.oldest)}.`, '<a class="btn light" href="#/app/approvals">Review them</a>') : nextCard('Waiting for your decision', 'Nothing', 'New prescriptions and hospital stays for your members appear here.')) +
      facts([['Members', d.members, 'members'], ['Approved by you', d.approved, 'approvals'], ['Rejected by you', d.rejected, 'approvals']]) +
      panel('Your latest decisions', table('Decisions', [['Patient', x => esc(x.patient)], ['Decision', approvalCell], ['Decided', x => fmtWhen(x.decided_at)]], d.recent, 'You have not decided anything yet.')) +
      panel('Files shared by members', filesTable(files, 'who', 'No member has shared a file.'));
  }
});

Object.assign(PAGES, {
  async shared() { return head('Shared files', 'Members choose which files you can open. They can stop sharing at any time.') + panel('Files', filesTable(await api('/insurer/files'), 'who', 'No member has shared a file.')); },

  /* ----- insurance officer ----- */
  async approvals() {
    const [{ company, list: r }, { list: stays }] = await Promise.all([api('/approvals'), api('/admission-approvals')]);
    const wait = r.filter(x => x.approval === 'pending'), stayWait = stays.filter(x => x.approval === 'pending');
    return head('Approvals', `${company}: ${wait.length} prescription${wait.length === 1 ? '' : 's'}, ${stayWait.length} stay${stayWait.length === 1 ? '' : 's'} waiting`) +
      panel('Hospital stay approvals waiting', `<div class="msgs">${stayWait.map(x => `<article class="panel"><header><h2>${esc(x.patient)}</h2>${tag(x.approval)}</header><p>${esc(x.reason)}</p><p class="muted">Admitted by Dr ${esc(x.doctor)} on ${fmtDate(x.admission_date)}${x.discharge_date ? ` to ${fmtDate(x.discharge_date)}` : ' (ongoing)'}</p><div class="acts">${btn('Approve', 'decideAdmission', { id: x.approval_id, to: 'approved' }, 'primary')}${btn('Reject', 'decideAdmission', { id: x.approval_id, to: 'rejected' }, 'ghost')}</div></article>`).join('') || '<p class="empty">No hospital stays waiting for you.</p>'}</div>`) +
      panel('Prescription approvals waiting', `<div class="msgs">${wait.map(x => `<article class="panel"><header><h2>${esc(x.patient)}</h2>${tag(x.approval)}</header>${items(x.items)}<p class="muted">Prescribed by Dr ${esc(x.doctor)} on ${fmtDate(x.prescribed_date)}${x.notes ? `. ${esc(x.notes)}` : ''}</p><div class="acts">${btn('Approve', 'decide', { id: x.approval_id, to: 'approved' }, 'primary')}${btn('Reject', 'decide', { id: x.approval_id, to: 'rejected' }, 'ghost')}</div></article>`).join('') || '<p class="empty">No prescriptions waiting for you.</p>'}</div>`) +
      panel('Decided hospital stays', table('Decided stay approvals', [['Patient', x => esc(x.patient)], ['Reason', x => esc(x.reason)], ['Admitted', x => fmtDate(x.admission_date)], ['Decision', approvalCell], ['Decided', x => fmtDate(x.decided_at)]], stays.filter(x => x.approval !== 'pending'))) +
      panel('Decided prescriptions', table('Decided approvals', [['Patient', x => esc(x.patient)], ['Medicines', x => items(x.items)], ['Decision', approvalCell], ['Decided', x => fmtDate(x.decided_at)]], r.filter(x => x.approval !== 'pending')));
  },
  async members() {
    const { company, list: r } = await api('/members');
    return head('Members', `${plural(r.length, 'patient')} insured by ${company}`) + panel('Members', table('Members', [['Policy', x => esc(x.policy_no)], ['Patient', x => esc(x.patient)], ['Requests', x => x.total, 'num'], ['Approved', x => x.approved, 'num'], ['Rejected', x => x.rejected, 'num']], r));
  }
});
