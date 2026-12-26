/* Medical work, rooms, approvals, files and messages. */
const rxRow = meds => `<fieldset class="rx grid"><legend>Medicine</legend>${field('medicine', 'Name', { options: meds, blank: 'Choose', wide: true })}${field('dose', 'Dose', { type: 'number', attrs: 'step="any" min="0.01"' })}${field('unit', 'Unit', { options: [['mg', 'mg'], ['mcg', 'mcg'], ['ml', 'ml'], ['puffs', 'puffs']] })}${field('times_per_day', 'Times per day', { type: 'number', value: 1, attrs: 'min="1" max="24"' })}${field('start_date', 'Start', { type: 'date', value: today() })}${field('end_date', 'End', { type: 'date', required: false })}<div class="wide"><button type="button" class="btn ghost" data-rm>Remove medicine</button></div></fieldset>`;
const rxItems = form => $$('.rx', form).map(r => Object.fromEntries($$('input,select', r).map(i => [i.name, i.value])));
const rxWire = meds => { $('#rx-add').onclick = () => { $('#rx-rows').insertAdjacentHTML('beforeend', rxRow(meds)); $('#rx-rows').lastElementChild.querySelector('select').focus(); }; $('#rx-rows').onclick = e => { if (e.target.closest('[data-rm]')) e.target.closest('.rx').remove(); }; };
const roomLabel = r => [r.room_id, `${r.room_no}, ${ROOM_NAME[r.room_type]}, ${r.building}`];

Object.assign(A, {
  /* medical */
  /* The result and the medicines are saved together, and the patient sees them at once. */
  async complete(d) {
    const meds = (await api('/medicines')).map(m => [m.medication_id, m.name]);
    openDialog(`Finish ${d.name}’s visit`, `${field('diagnosis', 'What you found', { type: 'textarea', hint: 'The patient and the care team can read this.' })}<div id="rx-rows"></div><button type="button" class="btn" id="rx-add">Add a medicine</button>${field('notes', 'How to take the medicines', { required: false })}`, 'Finish visit', async (f, form) => {
      const r = await api(`/appointments/${d.id}/complete`, { diagnosis: f.diagnosis, notes: f.notes, items: rxItems(form) }); return r.approval ? 'Visit finished. The insurer was asked to approve the medicines.' : r.prescribed ? 'Visit finished and prescription sent to the patient.' : 'Visit finished.';
    }, () => rxWire(meds));
  },
  editTreat(d) {
    openDialog('Edit treatment', `<div class="grid">${field('hours', 'Weekly hours', { type: 'number', value: d.hours, attrs: 'step="0.5" min="0.5" max="168"' })}${field('end', 'End date', { type: 'date', required: false, hint: 'Leave empty while it is ongoing.' })}</div>`, 'Save treatment', async f => { await api(`/treatments/${d.id}`, { weekly_hours: f.hours, end_date: f.end }); return 'Treatment saved.'; });
  },
  async prescribe(d) {
    const t = await api(`/charts/${enc(d.no)}/prescribe`), meds = t.medicines.map(m => [m.medication_id, m.name]);
    openDialog(`Prescription for ${t.name}`, `<div id="rx-rows">${rxRow(meds)}</div><button type="button" class="btn" id="rx-add">Add another medicine</button>${field('notes', 'Notes', { required: false })}<p class="note">${t.company_name ? `${esc(t.company_name)} will be asked to approve it.` : 'This patient has no insurance, so no approval is needed.'}</p>`, 'Save prescription', async (f, form) => {
      const items = rxItems(form);
      return (await api(`/charts/${enc(d.no)}/prescriptions`, { notes: f.notes, items })).approval ? 'Prescription saved and sent for approval.' : 'Prescription saved.';
    }, () => rxWire(meds));
  },
  admit(d) {
    openDialog(`Admit ${d.name}`, field('reason', 'Reason') + '<p class="note">The front desk will reserve the room. If the patient has active insurance, approval will be requested automatically.</p>', 'Admit patient', async f => { const r = await api(`/charts/${enc(d.no)}/admit`, { reason: f.reason }); return r?.approval ? 'Patient admitted. Insurance approval requested and the front desk will reserve a room.' : 'Patient admitted. The front desk will reserve a room.'; });
  },
  async requestStayApproval(d) { await api(`/admissions/${d.id}/request-approval`, {}); toast('Insurance approval requested for this hospital stay.'); await render(); },
  discharge(d) { confirmDialog(`Discharge ${d.name}?`, `Admitted on ${fmtDate(d.since)}. The room becomes free now.`, 'Discharge patient', async () => { await api(`/admissions/${d.id}/discharge`, {}); return 'Patient discharged.'; }); },
  vitals(d) {
    openDialog(`Vitals for ${d.name}`, `<div class="grid">${field('systolic_bp', 'Systolic (mmHg)', { type: 'number' })}${field('diastolic_bp', 'Diastolic (mmHg)', { type: 'number' })}${field('heart_rate', 'Heart rate (bpm)', { type: 'number' })}${field('temp_c', 'Temperature (°C)', { type: 'number', attrs: 'step="0.1"' })}</div>`, 'Save vitals', async f => { await api(`/charts/${enc(d.no)}/vitals`, f); return 'Vitals saved.'; });
  },
  async reserve(d) {
    const { visits: ap, stays: st, rooms } = await api('/reservations/options');
    if (!ap.length && !st.length) return toast('Every visit has a room and nobody is admitted.');
    const opts = [...st.map(s => [`m${s.admission_id}`, `Stay: ${s.patient}, Dr ${s.doctor}`]), ...ap.map(a => [`a${a.appointment_id}`, `Visit: ${a.patient}, Dr ${a.doctor}, ${fmtWhen(a.start_time)}`])];
    const first = opts.some(o => o[0] === d.for) ? d.for : opts[0][0], now = new Date();
    const plan = v => { // the usual room and times for this visit or stay
      const a = ap.find(x => `a${x.appointment_id}` === v), room = a ? rooms.find(r => r.location_id === a.location_id && r.room_type === 'clinic') : rooms.find(r => r.room_type === 'ward');
      return { room: room?.room_id, start: a ? a.start_time.replace(' ', 'T') : `${today()}T${pad(now.getHours())}:${pad(now.getMinutes())}`, end: a ? a.end_time.replace(' ', 'T') : `${isoDate(addDays(now, 3))}T12:00` };
    }, p = plan(first);
    openDialog('Reserve a room', `<div class="grid">${field('purpose', 'For', { options: opts, value: first, wide: true })}${field('room', 'Room', { options: rooms.map(roomLabel), value: p.room, wide: true })}${field('start', 'Start', { type: 'datetime-local', value: p.start })}${field('end', 'End', { type: 'datetime-local', value: p.end })}</div>`, 'Reserve room', async f => {
      await api('/reservations', { room: f.room, [f.purpose[0] === 'a' ? 'appointment_id' : 'admission_id']: f.purpose.slice(1), start_time: f.start, end_time: f.end });
      S.day = f.start.slice(0, 10); return 'Room reserved.';
    }, dlg => { $('[name=purpose]', dlg).onchange = e => { const n = plan(e.target.value); for (const k of ['room', 'start', 'end']) if (n[k]) $(`[name=${k}]`, dlg).value = n[k]; }; });
  },
  resInfo(d) {
    const r = S.res.find(x => x.reservation_id === +d.id), room = S.rooms.find(x => x.room_id === r.room_id);
    openDialog(`Room ${room.room_no}`, `<p>${fmtWhen(r.start_time)} to ${fmtWhen(r.end_time)}<br>${esc(r.patient)}, ${r.admission_id ? 'hospital stay' : 'visit'} with Dr ${esc(r.doctor)}.</p>`, me().role === 'receptionist' && r.current ? 'Cancel reservation' : '', async () => { await api(`/reservations/${d.id}/cancel`, {}); return 'Reservation cancelled.'; });
  },
  decide(d) {
    const ok = d.to === 'approved';
    openDialog(ok ? 'Approve this prescription?' : 'Reject this prescription?', field('note', ok ? 'Note for the patient' : 'Reason', { required: !ok }), ok ? 'Approve prescription' : 'Reject prescription', async f => { await api(`/approvals/${d.id}/decide`, { status: d.to, reason: f.note }); return ok ? 'Prescription approved.' : 'Prescription rejected.'; });
  },
  decideAdmission(d) {
    const ok = d.to === 'approved';
    openDialog(ok ? 'Approve this hospital stay?' : 'Reject this hospital stay?', field('note', ok ? 'Note for the patient' : 'Reason', { required: !ok }), ok ? 'Approve stay' : 'Reject stay', async f => { await api(`/admission-approvals/${d.id}/decide`, { status: d.to, reason: f.note }); return ok ? 'Hospital stay approved.' : 'Hospital stay rejected.'; });
  },
  newPatient() {
    openDialog('Create an account', `<p class="note">They become a patient when you book their first visit. They add their medical details themselves.</p><div class="grid">${personFields('First password')}</div>`, 'Create account', async f => { H.next = (await api('/patients', f)).ref; return 'Account created. Now book the first visit.'; });
    $('#dlg').addEventListener('close', () => { const p = H.next; H.next = null; if (p) attempt(() => A.book({ patient: p })); }, { once: true });
  },
  async answer(d) { await api(`/messages/${d.id}/answered`, {}); toast('Message marked as answered.'); await render(); },
  addFile(d) {
    openDialog(d.no ? `Add a file for ${d.name}` : 'Add a file', (d.no ? '' : field('patient', 'Patient', { options: S.filePatients.map(p => [p.patient_no, `${p.name}, ${p.patient_no}`]), blank: 'Choose' })) + field('file', 'File', { type: 'file', attrs: 'accept=".pdf,.jpg,.jpeg,.png"', hint: 'PDF, JPG or PNG, up to 10 MB.' }) + field('kind', 'Kind', { options: ['Lab result', 'Scan', 'Letter'] }), 'Save file', async f => {
      if (f.file.size > 10485760) throw Error('This file is larger than 10 MB.');
      const b = new FormData(); b.append('kind', f.kind); b.append('patient', d.no || f.patient); b.append('file', f.file);
      await api('/files', b); return 'File saved.';
    });
  },
  async share(d) { await api(`/files/${d.id}/share`, { shared: d.to }); toast(d.to === 'yes' ? 'Your insurer can open this file now.' : 'Your insurer can no longer open this file.'); await render(); },
  delFile(d) { confirmDialog('Remove this file?', `${d.name} will be deleted from the record. This cannot be undone.`, 'Remove file', async () => { await api(`/files/${d.id}/remove`, {}); return 'File removed.'; }); },
  delPhone(d) { confirmDialog('Remove this number?', d.phone, 'Remove number', async () => { await api('/profile/phones/remove', { phone: d.phone }); return 'Number removed.'; }); },
});
