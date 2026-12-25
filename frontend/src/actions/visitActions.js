/* Booking, changing, cancelling and paying. */
Object.assign(A, {
  /* choosing a doctor and a time */
  async pickDoc(d) { Object.assign(P, { doc: d.v || null, day: null, slot: null, slots: null }); redraw(); $('.card, .dlg-body')?.scrollTo(0, 0); if (P.doc) { await loadSlots(); redraw(); } $(P.doc ? '.cal [aria-pressed=true]' : '.pick-doc button')?.focus({ preventScroll: true }); },
  pickDay(d) { P.day = d.v; P.slot = null; redraw(); $('.cal [aria-pressed=true]')?.focus({ preventScroll: true }); $$('.times').at(-1)?.scrollIntoView({ block: 'nearest' }); },
  pickSlot(d) { P.slot = d.v; redraw(); $('.times [aria-pressed=true]')?.focus({ preventScroll: true }); $$('.picker .cta').at(-1)?.scrollIntoView({ block: 'nearest' }); },
  /* Patients go on to sign in, details and payment. The front desk books at once. */
  async confirmTime() {
    const u = me(), b = { doc: P.doc, day: P.day, slot: P.slot };
    if (P.rescheduleId) {
      const id = P.rescheduleId;
      const r = await api(`/appointments/${id}/reschedule`, { day: b.day, time: b.slot });
      P.rescheduleId = null; $('#dlg').close(); toast(`Visit moved to ${fmtWhen(r.start_time)}.`);
      DATA = null; return render();
    }
    if (u?.role === 'receptionist') {
      if (!P.patient) return A.book(b);
      const r = await api('/appointments', { patient: P.patient, doctor: b.doc, day: b.day, time: b.slot });
      S.day = b.day; $('#dlg').close(); toast(`Visit booked for ${fmtWhen(r.start_time)}.`); DATA = null; if (lastRoute === 'home') { lastRoute = ''; } return render();
    }
    if (u && !['user', 'patient'].includes(u.role)) return toast('Employees book through the front desk.');
    pending(b); CO.info = CO.visit = null; CO.method = 'card'; CO.reason = ''; if ($('#dlg').open) $('#dlg').close();
    location.hash = u ? '#/checkout' : '#/signin/visit';
  },
  async book(d) {
    const u = me(), desk = u?.role === 'receptionist';
    DATA = await api('/home'); const people = desk ? await peopleOptions() : [];
    Object.assign(P, { doc: d.doc || null, day: d.day || null, slot: d.slot || null, slots: null, patient: desk ? d.patient || people[0]?.[0] : null, rescheduleId: d.rescheduleId || null }); H.spec = H.text = '';
    const specs = [...new Set(doctors().map(x => x.specialty))].sort();
    openDialog(desk ? 'Book a visit' : 'Choose a doctor and a time', `${desk ? field('patient', 'Patient', { options: people, value: P.patient, attrs: 'data-input="pkPatient"' }) : ''}${d.doc ? '' : `<div class="filters">${field('text', 'Name', { required: false, type: 'search', attrs: 'data-input="docText"' })}${field('spec', 'Specialty', { required: false, options: specs, blank: 'All specialties', attrs: 'data-input="docSpec"' })}</div>`}<div class="picker"></div>`);
    redraw(); if (P.doc) { await loadSlots(); redraw(); }
  },
  async reschedule(d) {
    DATA ||= await api('/home');
    const doctor = doctors().find(x => x.name === d.doctor);
    if (!doctor) return toast('The doctor could not be found. Please refresh and try again.');
    return A.book({ doc: doctor.id, rescheduleId: d.id });
  },
  payType(d) { CO.reason = $('#pay [name=reason]')?.value || ''; CO.method = d.v; rerun('#pay', payForm()); $$('.beats button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === d.v)); scene('pay'); },
  ics(d) {
    const t = x => x.replace(/[-: ]/g, '').replace(/^(.{8})/, '$1T') + '00', end = dateOf(d.start); end.setMinutes(end.getMinutes() + 30); const safe = x => x.replace(/([,;\\])/g, '\\$1');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Nabda Hospital//Visits//EN', 'BEGIN:VEVENT', `UID:visit-${d.id}@nabda-hospital`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART;TZID=Africa/Cairo:${t(d.start)}`, `DTEND;TZID=Africa/Cairo:${t(`${isoDate(end)} ${pad(end.getHours())}:${pad(end.getMinutes())}`)}`, `SUMMARY:Visit with Dr ${safe(d.doctor)}`, `LOCATION:${safe(`${SITE}, ${d.place}`)}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')], { type: 'text/calendar' }));
    a.download = 'nabda-visit.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
  cancelAppt(d) {
    const desk = me().role === 'receptionist', back = d.refundable === 'true', text = !d.paid ? 'Nothing was paid, so there is nothing to return.' : back ? `You cancel in time, so ${money(d.paid)} ${d.method === 'cash' ? 'is returned at the front desk' : 'goes back the way it was paid'}.` : 'The visit starts in less than 2 hours, so the payment is not returned.';
    openDialog('Cancel this visit?', `<p>${fmtWhen(d.when)} with Dr ${esc(d.doctor)}.</p><p class="note ${d.paid && !back ? 'warn' : ''}">${text}</p>${field('why', 'Reason', { value: desk ? 'Asked by phone' : 'Could not attend' })}`, 'Cancel visit', async f => { const r = await api(`/appointments/${d.id}/cancel`, { reason: f.why }); return { returned: `Visit cancelled. ${money(r.amount)} was returned.`, desk: `Visit cancelled. ${money(r.amount)} is waiting at the front desk.`, late: 'Visit cancelled. The payment is not returned.' }[r.refund] || 'Visit cancelled.'; });
  },
  /* the front desk takes a payment */
  async pay(d) {
    const { insured } = await api(`/appointments/${d.id}/insurer`); DATA ||= await api('/home');
    const extra = m => m === 'card' ? field('last4', 'Last 4 digits of the card', { attrs: 'inputmode="numeric" maxlength="4"' }) : m === 'wallet' ? `<div class="grid">${field('provider', 'Wallet provider', { options: ['Vodafone Cash', 'Orange Cash', 'Etisalat Cash', 'WE Pay'] })}${field('wallet_phone', 'Wallet mobile number', { type: 'tel', attrs: 'inputmode="tel" pattern="01[0125][0-9]{8}"' })}</div>` : `<p class="note">${m === 'insurance' ? 'The claim goes to the patient’s insurance company.' : 'A receipt number is created.'}</p>`;
    openDialog('Take payment', `<p>${fmtWhen(d.when)}, Dr ${esc(d.doctor)}</p><p class="lead-num">${money(DATA.fee)}</p>${field('method', 'Payment type', { options: ['cash', 'card', 'wallet', ...(insured ? ['insurance'] : [])] })}<div id="pay-x">${extra('cash')}</div>`, 'Confirm payment', async f => `Payment confirmed: ${(await api(`/appointments/${d.id}/pay`, { method: f.method, last4: f.last4, provider: f.provider, wallet_phone: f.wallet_phone })).ref}.`, dlg => { $('[name=method]', dlg).onchange = e => { $('#pay-x').innerHTML = extra(e.target.value); }; });
  },
  async payStay(d) {
    const { insured, approved } = await api(`/admissions/${d.id}/insurer`);
    const methods = me().role === 'receptionist'
      ? ['cash', 'card', 'wallet', ...(insured && approved ? ['insurance'] : [])]
      : ['card', 'wallet', 'cash', ...(insured && approved ? ['insurance'] : [])];
    const extra = m => m === 'card' ? field('last4', 'Last 4 digits of the card', { attrs: 'inputmode="numeric" maxlength="4"' }) : m === 'wallet' ? `<div class="grid">${field('provider', 'Wallet provider', { options: ['Vodafone Cash', 'Orange Cash', 'Etisalat Cash', 'WE Pay'] })}${field('wallet_phone', 'Wallet mobile number', { type: 'tel', attrs: 'inputmode="tel" pattern="01[0125][0-9]{8}"' })}</div>` : `<p class="note">${m === 'insurance' ? 'The approved hospital stay will be claimed from insurance.' : me().role === 'receptionist' ? 'A receipt number is created.' : 'Pay this amount at the front desk to complete the payment.'}</p>`;
    const insNote = insured && !approved ? '<p class="note warn">Insurance approval is still pending or required before paying this stay with insurance.</p>' : '';
    openDialog('Pay hospital stay', `<p>Admitted ${fmtDate(d.when)}, Dr ${esc(d.doctor)}</p><p class="lead-num">${money(d.amount)}</p>${insNote}${field('method', 'Payment type', { options: methods })}<div id="pay-x">${extra(methods[0])}</div>`, 'Confirm payment', async f => {
      const r = await api(`/admissions/${d.id}/pay`, { method: f.method, last4: f.last4, provider: f.provider, wallet_phone: f.wallet_phone });
      return r.pending ? `Cash payment requested (${r.ref}). Complete it at the front desk.` : `Payment confirmed: ${r.ref}.`;
    }, dlg => { $('[name=method]', dlg).onchange = e => { $('#pay-x').innerHTML = extra(e.target.value); }; });
  },
  async gotCash(d) { await api(`/payments/${d.id}/received`, {}); toast('Cash received.'); await render(); },
  refundDone(d) {
    const ok = d.to === 'completed';
    confirmDialog(ok ? 'Approve this refund?' : 'Reject this refund?', ok ? `${money(d.amount)} will be marked as returned.` : 'The patient keeps the payment as paid.', ok ? 'Approve refund' : 'Reject refund', async () => { await api(`/refunds/${d.id}/decide`, { status: d.to }); return ok ? 'Refund completed.' : 'Refund rejected.'; });
  },
});
