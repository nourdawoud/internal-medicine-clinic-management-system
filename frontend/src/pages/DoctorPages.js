/* Pages for doctors. */
Object.assign(HOMES, {
  doctor(d, u) {
    TWIN = { organ: organOf(d.specialty) }; const n = d.next;
    return head(`${hello()}, Dr ${u.name.split(' ').at(-1)}`, d.degree.includes(d.specialty) ? d.degree : `${d.degree}, ${d.specialty}`) +
      (n ? nextCard('Your next patient', esc(n.patient), `${fmtWhen(n.start_time)}${n.reason ? `, ${esc(n.reason)}` : ''}<br>${esc(n.place)}${n.room_no ? `, room ${esc(n.room_no)}` : ''}`, `<a class="btn light" href="#/app/chart/${esc(n.patient_no)}">Open record</a>`) : nextCard('Your next patient', 'Nobody booked', 'New visits appear here as soon as someone books you.')) +
      facts([['Visits in the next 7 days', d.week, 'schedule'], ['Patients you treat', d.patients, 'patients'], ['Prescriptions waiting for insurers', d.waiting, 'prescriptions'], ['Days a week you see patients', d.hours, 'hours']]) +
      panel('Today', table('Visits today', [['Time', a => fmtTime(a.start_time)], ['Patient', chartLink], ['Reason', a => esc(a.reason || '–')], ['Status', a => tag(a.status)]], d.today, 'No visits today.')) +
      panel('Your admitted patients', table('Admitted patients', [['Room', r => `<b class="nb">${esc(r.room_no || 'Not set yet')}</b>`], ['Patient', chartLink], ['Reason', r => esc(r.reason)], ['Since', r => fmtDate(r.admission_date)]], d.stays, 'None of your patients is admitted.')) +
      panel('Latest files from your patients', filesTable(d.files, 'who', 'No files yet.'));
  },
});

Object.assign(PAGES, {
  /* ----- doctor ----- */
  async schedule(u) {
    const d = S.day ||= today(), { day: list, later } = await api(`/doctor/schedule?day=${d}`);
    const cols = [['Time', a => d === a.start_time.slice(0, 10) ? `${fmtTime(a.start_time)} to ${fmtTime(a.end_time)}` : fmtWhen(a.start_time)], ['Patient', a => a.status === 'cancelled' ? esc(a.patient) : chartLink(a)], ['Reason', a => esc(a.reason || '–')], ['Room', a => a.room_no ? esc(a.room_no) : a.status === 'booked' ? 'Not set yet' : '–'], ['Status', a => tag(a.status)], ['', a => a.status === 'booked' && a.start_time.slice(0, 10) <= today() ? btn('Finish visit', 'complete', { id: a.appointment_id, name: a.patient }, 'primary') : '']];
    return head('Schedule', `Dr ${u.name}`, dayPicker()) + panel(fmtDay(d), table('Appointments on this day', cols, list, 'No appointments on this day.')) + panel('Coming up after this day', table('Later appointments', cols, later, 'Nothing booked.'));
  },
  async hours(u) {
    const mine = await api('/doctor/hours'), list = [...Array(48).keys()].map(i => `${pad(i >> 1)}:${i % 2 ? '30' : '00'}`).slice(12, 45);
    const pickTime = (name, v, off, day) => `<select name="${name}" aria-label="${day}, ${name === 'start' ? 'from' : 'to'}" ${off ? 'disabled' : ''}>${list.map(t => `<option ${t === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
    return head('My hours', 'Patients can book only inside these hours. Visits that are already booked stay as they are.') + panel('Every week', `<form id="hours" novalidate><ul class="week">${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((n, i) => { const h = mine.find(x => x.week_day === i + 1); return `<li data-d="${i + 1}"><label><input type="checkbox" data-input="dayOn" ${h ? 'checked' : ''}><b>${n}</b></label><div>${pickTime('start', h?.start || '09:00', !h, n)}<span>to</span>${pickTime('end', h?.end || '13:00', !h, n)}</div></li>`; }).join('')}</ul><p class="err" role="alert"></p><button class="btn primary">Save hours</button></form>`);
  },
});
