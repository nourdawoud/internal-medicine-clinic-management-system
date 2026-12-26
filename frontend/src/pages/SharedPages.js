/* Pages that more than one role uses. */
Object.assign(PAGES, {
  async home(u) {
    const [d, files] = await Promise.all([api('/dashboard'), u.role === 'officer' ? api('/insurer/files') : []]);
    return HOMES[u.role](d, u, files);
  },
  async prescriptions(u) {
    const doc = u.role === 'doctor', rx = await api('/prescriptions');
    return head('Prescriptions', doc ? 'Prescriptions you wrote. Insured patients need a decision from their company.' : 'Your medicines and your insurance company’s decisions.') + panel('All prescriptions', rxTable(rx, doc));
  },
  async profile(u) {
    const p = await api('/profile'), pt = p.patient; if (pt) DATA ||= await api('/home');
    return head('Profile', `${ROLE_NAME[u.role]} account: ${u.username}`) + panel('Your details', `<form id="profile" class="grid" novalidate>${field('first_name', 'First name', { value: p.first_name })}${field('last_name', 'Last name', { value: p.last_name })}${field('email', 'Email', { type: 'email', value: p.email, required: false })}${field('address', 'Address', { value: p.address, required: false })}${pt ? emergencyFields(pt) + field('medical_history', 'Conditions, allergies or medicines you take', { type: 'textarea', value: pt.medical_history, required: false, wide: true }) + field('company_id', 'Insurance company', { required: false, blank: 'No insurance', options: DATA.companies.map(c => [c.company_id, c.company_name]), value: pt.company_id }) + field('policy_no', 'Policy number', { value: pt.policy_no, required: false }) : ''}<p class="err wide" role="alert"></p><div class="wide"><button class="btn primary">Save details</button></div></form><p class="muted">SSN ending ${esc(p.ssn_end)}${pt ? `. Patient number ${esc(pt.patient_no)}. ` : u.role === 'user' ? '. You are not a patient yet. That changes with your first booking.' : ''}</p>`) +
      panel('Password', `<form id="new-pass" class="grid" novalidate>${field('current_password', 'Current password', { type: 'password', attrs: 'autocomplete="current-password"' })}${field('new_password', 'New password', { type: 'password', attrs: 'autocomplete="new-password" minlength="8"', hint: 'At least 8 characters' })}<p class="err wide" role="alert"></p><div class="wide"><button class="btn">Change password</button></div></form>`) +
      panel('Phone numbers', `<ul class="phones">${p.phones.map(x => `<li>${esc(x)} ${btn('Remove', 'delPhone', { phone: x }, 'ghost')}</li>`).join('')}</ul>${p.phones.length ? '' : '<p class="empty">No phone number yet.</p>'}<form id="add-phone" class="inline" novalidate>${field('phone', 'New phone number', { type: 'tel' })}<button class="btn">Add number</button><p class="err" role="alert"></p></form>`);
  },
  async patients(u) {
    if (u.role === 'receptionist') {
      const all = await api('/people/options'), known = all.filter(x => !x.is_new), fresh = all.filter(x => x.is_new);
      const people = (caption, rows, label, none) => table(caption, [['Name', r => esc(r.name)], ['Email', r => r.email ? `<a href="mailto:${esc(r.email)}">${esc(r.email)}</a>` : '–'], ['Phone', r => esc(r.phones || '–')], ['Emergency contact', r => esc(r.emergency_contact || '–')], ['', r => btn(label, 'book', { patient: r.ref })]], rows, none);
      return head('Patients', plural(known.length, 'patient'), btn('Create an account', 'newPatient', {}, 'primary')) + (fresh.length ? panel('Signed up, no visit yet', people('New people', fresh, 'Book first visit')) : '') + panel('All patients', `${findPeople}<div id="people">${people('Patients', known, 'Book visit', 'No patients yet.')}</div>`);
    }
    const p = await api('/doctor/patients'), open = p.filter(r => !r.end_date), hours = open.reduce((s, r) => s + r.weekly_hours, 0);
    return head('My patients', `${hours} hours a week across ${plural(open.length, 'open treatment')}`) + panel('Treatment relationships', table('Treatment relationships', [['Patient', r => `${chartLink(r)}<br><small>${esc(r.patient_no)}, age ${age(r.dob)}</small>`], ['Since', r => fmtDate(r.start_date)], ['Until', r => r.end_date ? fmtDate(r.end_date) : 'Ongoing'], ['Weekly hours', r => r.weekly_hours, 'num'], ['Doctors now', r => r.team, 'num'], ['', r => r.end_date ? '' : btn('Prescribe', 'prescribe', { no: r.patient_no }) + btn('Edit', 'editTreat', { id: r.treatment_id, hours: r.weekly_hours }, 'ghost')]], p));
  },
  async chart(u, no) {
    return `<a class="back" href="#/app/${u.role === 'nurse' ? 'allpatients' : 'patients'}">Back to patients</a>` + chartBody(await api(`/charts/${enc(no || '')}`), u);
  },
  async rooms(u) {
    const d = S.day ||= today(), { rooms, reservations: res } = await api(`/rooms?day=${d}`); S.res = res; S.rooms = rooms;
    const pos = t => { const x = t < d + ' 08:00' ? 0 : t > d + ' 20:00' ? 12 : +t.slice(11, 13) + t.slice(14, 16) / 60 - 8; return Math.max(0, Math.min(12, x)) / 12 * 100; };
    return head('Rooms', 'Each bar is a reservation. A single room cannot be reserved twice for the same time.', dayPicker() + (u.role === 'receptionist' ? btn('Reserve a room', 'reserve', {}, 'primary') : '')) + panel(fmtDay(d), `<div class="tl-wrap"><div class="tl"><div class="tl-h"><span></span><div>${[8, 10, 12, 14, 16, 18, 20].map(h => `<i style="left:${(h - 8) / 12 * 100}%">${pad(h)}:00</i>`).join('')}</div></div>${rooms.map(r => { const rr = res.filter(x => x.room_id === r.room_id); return `<div class="tl-r"><span><b>${esc(r.room_no)}</b> <small>${ROOM_NAME[r.room_type]}${r.capacity > 2 ? `, ${r.capacity} beds` : ''}</small></span><div style="height:${Math.max(1, r.room_type === 'ward' ? rr.length : 1) * 38 + 6}px">${rr.map((x, i) => `<button class="blk ${x.admission_id ? 'stay' : ''}" style="left:${pos(x.start_time)}%;width:${Math.max(3.6, pos(x.end_time) - pos(x.start_time))}%;top:${(r.room_type === 'ward' ? i : 0) * 38 + 4}px" data-act="resInfo" data-id="${x.reservation_id}" aria-label="${esc(`Room ${r.room_no}, ${x.patient}, ${fmtWhen(x.start_time)} to ${fmtWhen(x.end_time)}`)}">${esc(x.patient)}</button>`).join('')}</div></div>`; }).join('')}</div></div><p class="muted"><span class="dot a"></span>Appointment <span class="dot b"></span>Hospital stay. Select a bar for details.</p>`);
  },
});
