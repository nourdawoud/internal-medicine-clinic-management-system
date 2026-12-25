/* Choosing a doctor, a day and a time. */
/* The small window beside an organ: its doctors, then the calendar of the one you choose */
function organPanel() {
  if (!H.organ) return '';
  const [name, spec, about] = ORGANS[H.organ];
  return `<div class="card"><button class="icon-btn shut" data-act="organ" data-v="" aria-label="Back to the whole body">${icon('close')}</button>
  <p class="spec">${name}</p><h2 tabindex="-1">${spec}</h2><p class="about">${about}</p>
  <div class="picker">${picker()}</div><div class="hop"><button data-act="hop" data-v="-1">Previous part</button><button data-act="hop" data-v="1">Next part</button></div></div><p class="organ-name" aria-hidden="true">${name}</p>`;
}

/* ---------- Choosing a doctor, a day and a time. Used beside an organ and inside the booking window. ---------- */
const P = { doc: null, day: null, slot: null, slots: null, patient: null };
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const workDays = d => d.hours.map(h => WEEK[h.week_day - 1]).join(', ') || 'No hours yet';
const doctorOf = id => doctors().find(d => d.id === +id), roomOf = d => { const l = locations().find(x => x.location_id === d.location_id); return l ? `${l.label}${d.room_no ? `, room ${d.room_no}` : ''}` : 'Ask at the front desk'; };
const initials = d => d.name.split(' ').map(x => x[0]).join('');
async function loadSlots() {
  const want = `${P.doc}|${P.patient}`, days = await api(`/slots?doctor=${P.doc}${P.patient ? `&patient=${enc(P.patient)}` : ''}`);
  if (want !== `${P.doc}|${P.patient}`) return;
  P.slots = days; if (!days.find(x => x.day === P.day)?.free.length) P.day = days.find(x => x.free.length)?.day || null;
  if (!days.find(x => x.day === P.day)?.free.includes(P.slot)) P.slot = null;
}
const redraw = () => $$('.picker').forEach(x => { x.innerHTML = picker(); });
function picker() {
  if (!P.doc) {
    const list = H.organ && !$('#dlg').open ? organDocs(H.organ) : doctors().filter(d => (!H.spec || d.specialty === H.spec) && d.name.toLowerCase().includes(H.text.toLowerCase()));
    return list.length ? `<ul class="pick-doc" aria-label="Doctors">${list.map(d => `<li><button type="button" data-act="pickDoc" data-v="${d.id}"><i aria-hidden="true">${esc(initials(d))}</i><span><b>Dr ${esc(d.name)}</b><small>${H.organ && !$('#dlg').open ? esc(d.degree) : esc(d.specialty)}<br>${esc(workDays(d))}</small></span><em>${d.next_free ? `<small>Next free</small>${fmtDay(d.next_free)}<br>${fmtTime(d.next_free)}` : 'Fully booked'}</em></button></li>`).join('')}</ul>` : '<p class="empty">No doctor matches. Try another name or specialty.</p>';
  }
  const d = doctorOf(P.doc), days = P.slots, on = days?.find(x => x.day === P.day);
  const top = `<div class="picked"><i aria-hidden="true">${esc(initials(d))}</i><p><b>Dr ${esc(d.name)}</b><small>${esc(d.degree)}<br>${esc(roomOf(d)).replace(/room (\S+)/, '<span class="nb">room $1</span>')}</small></p><button type="button" class="link" data-act="pickDoc" data-v="">Other doctors</button></div>`;
  if (!days) return top + '<p class="empty" role="status">Loading the calendar…</p>';
  const cell = x => { const n = x.free.length, t = dateOf(x.day); return `<button type="button" data-act="pickDay" data-v="${x.day}" ${n ? '' : 'disabled'} aria-pressed="${x.day === P.day}" aria-label="${fmtDay(x.day)}, ${n ? plural(n, 'free time') : x.works ? 'full' : 'not working'}"><b>${t.getDate()}</b><small>${n ? `${n} free` : x.works ? 'full' : 'off'}</small></button>`; };
  const month = [...new Set([days[0], days.at(-1)].map(x => dateOf(x.day).toLocaleDateString('en-GB', { month: 'long' })))].join(' and ');
  return `${top}<fieldset><legend>${month}</legend><div class="cal"><div class="cal-h" aria-hidden="true">${WEEK.map(w => `<span>${w}</span>`).join('')}</div>${'<span></span>'.repeat(dateOf(days[0].day).getDay())}${days.map(cell).join('')}</div></fieldset>
  <fieldset><legend>${P.day ? `Times on ${fmtDay(P.day)}` : 'Times'}</legend><div class="chips times">${on ? on.free.map(t => `<button type="button" data-act="pickSlot" data-v="${t}" aria-pressed="${t === P.slot}">${t}</button>`).join('') : '<p>This doctor is fully booked for the next ten days.</p>'}</div></fieldset>
  ${cta(P.slot ? `Confirm ${fmtDay(P.day)}, ${P.slot}` : on ? 'Choose a time' : 'No free times', `type="button" data-act="confirmTime" ${P.slot ? '' : 'disabled'}`)}`;
}
const cta = (label, attrs) => `<button class="cta" ${attrs}>${esc(label)}</button>`;
const ROOM_NAME = { clinic: 'Clinic room', ward: 'Ward room', icu: 'ICU room', operating: 'Operating room' };
