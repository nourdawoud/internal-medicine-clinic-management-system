/* Pages for patients and new users. */
Object.assign(PAGES, {
  /* ----- signed up, not a patient yet ----- */
  async start(u) {
    DATA ||= await api('/home');
    return head(`Welcome, ${u.first_name}`, 'You have an account, and no patient record yet.') +
      nextCard('Your first visit', 'Book it to become a patient', 'You get a patient number and a record that only you and your care team can open.', btn('Book your first visit', 'book', {}, 'light')) +
      panel('Earliest free times', `<ul class="docs">${soonest().map(d => `<li><div><h3>Dr ${esc(d.name)}</h3><p>${esc(d.specialty)}<br><small>${esc(workDays(d))}</small></p></div><p class="meta">Next free time<br><b>${d.next_free ? fmtWhen(d.next_free) : 'None soon'}</b></p>${btn('Book a visit', 'book', { doc: d.id })}</li>`).join('')}</ul>`, btn('All doctors', 'book'));
  },

  /* ----- patient ----- */
  async overview(u) {
    const { next, vitals: v, prescriptions: rx } = await api('/patient/overview'), last = v[v.length - 1]; TWIN = { bpm: last?.heart_rate, organ: next && organOf(next.specialty) };
    return head(`Hello, ${u.first_name}`, 'Your next visit, latest measurements and medicines.', btn('Book a visit', 'book', {}, 'primary')) +
      `<section class="next">${next ? `<div><p>Your next visit</p><h2>${fmtWhen(next.start_time)}</h2><p>Dr ${esc(next.doctor)}, ${esc(next.specialty)}<br>${esc(next.place)}${next.room_no ? `, room ${esc(next.room_no)}` : ''}</p></div><div class="acts">${next.payment_id ? '' : `<a class="btn light" href="#/checkout/${next.appointment_id}">Pay for visit</a>`}<a class="btn line" href="#/app/appointments">See my visits</a></div>` : `<div><h2>No visit booked</h2><p>Choose a doctor and a time that suits you.</p></div>`}</section>` +
      panel('Vitals', last ? `<ul class="nums"><li><b>${last.heart_rate}</b><span>beats a minute</span></li><li><b>${last.systolic_bp}/${last.diastolic_bp}</b><span>mmHg blood pressure</span></li><li><b>${last.temp_c}</b><span>°C temperature</span></li></ul><p class="muted">Measured ${fmtWhen(last.recorded_at)}. The heart on this page beats at this rate.</p>${vitalsChart(v)}` : '<p class="empty">No measurements yet.</p>') +
      panel('Recent prescriptions', rxTable(rx, false));
  },
  async appointments() {
    const all = await api('/patient/appointments'), soon = all.filter(a => a.status === 'booked' && a.end_time > now()).reverse(), past = all.filter(a => !soon.includes(a));
    const paid = a => a.refund_status ? { completed: `${money(a.amount)} returned`, requested: `${money(a.amount)} waiting at the front desk`, rejected: 'Refund rejected' }[a.refund_status] : !a.payment_id ? (a.status === 'cancelled' ? 'Nothing paid' : 'Not paid yet') : a.pay_status === 'pending' ? (a.status === 'cancelled' ? 'Nothing paid' : `Pay ${money(a.amount)} at the front desk`) : a.method === 'insurance' ? 'Covered by your insurance' : `${money(a.amount)} paid ${a.method === 'cash' ? 'in cash' : a.method === 'wallet' ? 'by mobile wallet' : 'by card'}`;
    const when = a => `<div class="trip-d"><b>${dateOf(a.start_time).getDate()}</b><span>${dateOf(a.start_time).toLocaleDateString('en-GB', { month: 'short' })}<br>${dateOf(a.start_time).toLocaleDateString('en-GB', { weekday: 'short' })}</span></div>`;
    const place = a => esc(a.place) + (a.room_no ? `, room ${esc(a.room_no)}` : '');
    const ahead = a => `<li class="trip">${when(a)}<div><h3>${fmtTime(a.start_time)}, Dr ${esc(a.doctor)}</h3><p>${esc(a.specialty)}. ${place(a)}<br>${paid(a)}</p>${cancelable(a) && a.pay_status === 'paid' ? `<p class="muted">${a.refundable ? `Cancel before ${fmtWhen(deadline(a.start_time))} to get your money back.` : 'It starts in less than 2 hours, so a payment is no longer returned.'}</p>` : ''}</div><div class="acts">${a.payment_id ? '' : `<a class="btn primary" href="#/checkout/${a.appointment_id}">Pay</a>`}${btn('Add to calendar', 'ics', { id: a.appointment_id, start: a.start_time, doctor: a.doctor, place: a.place + (a.room_no ? `, room ${a.room_no}` : '') })}${cancelable(a) ? btn('Change time', 'reschedule', { id: a.appointment_id, doctor: a.doctor }, 'ghost') + btn('Cancel visit', 'cancelAppt', visitData(a), 'ghost') : ''}</div></li>`;
    const done = a => `<li class="trip ${a.status === 'cancelled' ? 'gone' : ''}">${when(a)}<div><h3>Dr ${esc(a.doctor)} ${tag(a.status)}</h3><p>${esc(a.specialty)}. ${paid(a)}</p>${a.diagnosis ? `<p class="found"><b>Result</b> ${esc(a.diagnosis)}</p>` : ''}${a.prescriptions.map(r => `<div class="found"><b>Prescription</b> ${r.approval ? tag(r.approval) : ''}${items(r.items)}${r.notes ? `<small>${esc(r.notes)}</small>` : ''}</div>`).join('')}</div><div class="acts">${a.status === 'cancelled' ? '' : btn('Book again', 'book', { doc: doctorIds[a.doctor] || '' }, 'ghost')}</div></li>`;
    DATA ||= await api('/home'); const doctorIds = Object.fromEntries(doctors().map(d => [d.name, d.id]));
    return head('Your visits', '', btn('Book a visit', 'book', {}, 'primary')) + panel(`Upcoming (${soon.length})`, soon.length ? `<ul class="trips">${soon.map(ahead).join('')}</ul>` : '<p class="empty">No visits booked.</p>') + panel(`Past (${past.length})`, past.length ? `<ul class="trips">${past.map(done).join('')}</ul>` : '<p class="empty">Results and prescriptions appear here after your first visit.</p>');
  },
  record: async u => head('Health record') + chartBody(await api('/patient/record'), u),
  async payments() {
    const all = await api('/patient/payments'), back = all.filter(r => r.refund_status === 'completed'), rows = (caption, list) => table(caption, [['For', r => `${r.kind === 'stay' ? 'Hospital stay' : 'Visit'} · ${fmtDate(r.start_time)}<br><small>Dr ${esc(r.doctor)}</small>`], ['Type', r => cap(r.method)], ['Reference', r => esc(r.ref)], ['Amount', r => money(r.amount), 'num'], ['Status', r => tag(r.status)], ['Refund', r => r.refund_status ? `${tag(r.refund_status)}<br><small>${r.refunded ? money(r.refunded) : ''}</small>` : '–']], list, 'No payments yet.');
    return head('Payments', 'Cancel at least 2 hours before a visit to get your money back.') + panel('Your payments', rows('Payments', all.filter(r => r.refund_status !== 'completed')) + (back.length ? `<details class="sql"><summary>Refunded payments (${back.length})</summary>${rows('Refunded payments', back)}</details>` : ''));
  },
  async files() {
    const { files, seen, insured } = await api('/patient/files');
    return head('Files', 'Added by the hospital. Only you, your doctors and the nurses can open them. Your insurer sees only what you share.') + panel('Your files', filesTable(files, insured ? 'share' : 'own')) +
      panel('Who opened your record', table('Access history', [['When', r => fmtWhen(r.accessed_at)], ['Who', r => `${esc((r.role === 'doctor' ? 'Dr ' : '') + r.name)}<br><small>${ROLE_NAME[r.role]}</small>`], ['What', r => cap(r.action) + (r.original_name ? `<br><small>${esc(r.original_name)}</small>` : '')]], seen, 'Nobody else has opened your record.'));
  },
});
