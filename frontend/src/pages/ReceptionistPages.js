/* Pages for receptionists. */
Object.assign(HOMES, {
  receptionist(d, u) {
    return head(`${hello()}, ${u.first_name}`, `Desk ${d.desk_no}, ${d.place || ''}`, btn('Book a visit', 'book', {}, 'primary') + btn('Create an account', 'newPatient')) +
      facts([['Visits today', d.today, 'desk'], ['Coming visits to be paid', d.unpaid, 'desk'], ['Refunds to decide', d.refunds, 'refunds'], ['New messages', d.messages, 'messages'], ['Users without a visit', d.new_users, 'patients']]) +
      (d.stays.length + d.roomless.length ? panel('Waiting for a room', table('Waiting for a room', [['Patient', r => esc(r.patient)], ['For', r => r.admission_id ? `Stay since ${fmtDate(r.admission_date)}` : `Visit, ${fmtWhen(r.start_time)}`], ['Doctor', r => `Dr ${esc(r.doctor)}`], ['', r => btn('Reserve room', 'reserve', { for: r.admission_id ? `m${r.admission_id}` : `a${r.appointment_id}` })]], [...d.stays, ...d.roomless.slice(0, 6)], '')) : '') +
      panel('Next to arrive', table('Next visits', [['When', a => fmtWhen(a.start_time)], ['Patient', a => esc(a.patient)], ['Doctor', a => `Dr ${esc(a.doctor)}`], ['Where', a => esc(a.place) + (a.room_no ? `, ${esc(a.room_no)}` : '')], ['Payment', payCell], ['', a => a.payment_id ? '' : btn('Take payment', 'pay', visitData(a))]], d.coming, 'Nobody is booked.')) + `<p class="muted">You have answered ${plural(d.handled, 'message')} so far.</p>`;
  },
});

Object.assign(PAGES, {
  /* ----- receptionist ----- */
  async desk() {
    const d = S.day ||= today(), [list, stays] = await Promise.all([api(`/desk?day=${d}`), api('/stays/billing')]), due = list.filter(a => !a.payment_id && a.status !== 'cancelled').length;
    return head('Front desk', `${plural(list.length, 'appointment')}, ${due} not paid`, dayPicker() + btn('Book a visit', 'book', {}, 'primary')) +
      panel(fmtDay(d), table('Appointments', [['Time', a => fmtTime(a.start_time)], ['Patient', a => esc(a.patient)], ['Doctor', a => `Dr ${esc(a.doctor)}`], ['Where', a => esc(a.place) + (a.room_no ? `, ${esc(a.room_no)}` : '')], ['Status', a => tag(a.status)], ['Payment', payCell], ['', a => `${!a.payment_id && a.status !== 'cancelled' ? btn('Take payment', 'pay', visitData(a)) : a.pay_status === 'pending' && a.status !== 'cancelled' ? btn('Cash received', 'gotCash', { id: a.payment_id }) : ''}${cancelable(a) ? btn('Cancel visit', 'cancelAppt', visitData(a), 'ghost') : ''}`]], list, 'No appointments on this day.')) +
      panel('Hospital stay billing', table('Stay billing', [['Admitted', s => fmtDate(s.admission_date)], ['Patient', s => esc(s.patient)], ['Doctor', s => `Dr ${esc(s.doctor)}`], ['Days', s => s.days, 'num'], ['Amount', s => money(s.amount), 'num'], ['Payment', s => s.payment_id ? `${tag(s.pay_status)}<br><small>${cap(s.method)}</small>` : tag('unpaid')], ['', s => !s.payment_id ? btn('Take payment', 'payStay', { id: s.admission_id, when: s.admission_date, doctor: s.doctor, amount: s.amount }) : s.pay_status === 'pending' ? btn('Cash received', 'gotCash', { id: s.payment_id }) : '']], stays, 'No hospital stays.'));
  },
  async refunds() {
    const r = await api('/refunds');
    return head('Refunds', `${r.filter(x => x.refund_status === 'requested').length} waiting for a decision`) + panel('Refund requests', table('Refunds', [['Requested', x => fmtDate(x.requested_at)], ['Patient', x => esc(x.patient)], ['Paid', x => `${money(x.amount)}<br><small>${cap(x.method)}</small>`, 'num'], ['Refund', x => money(x.refund_amount), 'num'], ['Status', x => tag(x.refund_status)], ['', x => x.refund_status === 'requested' ? btn('Approve refund', 'refundDone', { id: x.refund_id, to: 'completed', amount: x.refund_amount }) + btn('Reject', 'refundDone', { id: x.refund_id, to: 'rejected', amount: x.refund_amount }, 'ghost') : '']], r));
  },
  async messages() {
    const r = await api('/messages');
    return head('Messages', `${r.filter(x => x.status === 'new').length} new`) + `<div class="msgs">${r.map(m => `<article class="panel"><header><h2>${esc(m.subject)}</h2>${tag(m.status)}</header><p>${esc(m.message)}</p><p class="muted">${esc(m.visitor_name)}, ${esc(m.email)}${m.phone ? `, ${esc(m.phone)}` : ''}<br>${fmtWhen(m.submitted_at)}${m.username ? `. Handled by ${esc(m.username)}` : ''}</p>${m.status === 'new' ? btn('Mark as answered', 'answer', { id: m.request_id }) : ''}</article>`).join('') || '<p class="empty">No messages.</p>'}</div>`;
  },
});
