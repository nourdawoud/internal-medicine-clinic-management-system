/* Where to find us. */
/* ---------- Where to find us: the hospital first, then each clinic inside it ---------- */
const WARDS = { stay: ['Inpatient wards', 'ward', 'Ask the nurse’s desk by the lift before you visit someone.'], icu: ['Intensive care', 'icu', 'Two visitors at a time. Ring the bell at the door.'], surgery: ['Operating room', 'operating', 'Families wait in the lounge on the same floor.'] };
const clinicPlace = () => { // [name, building, its rooms, text, doctors]
  if (!H.clinic) return null;
  const w = WARDS[H.clinic];
  if (w) { const l = locations().find(x => x.rooms.some(r => r.room_type === w[1])); return l && [w[0], l, l.rooms.filter(r => r.room_type === w[1]).map(r => r.room_no), w[2], []]; }
  const ds = organDocs(H.clinic), l = locations().find(x => x.location_id === ds[0]?.location_id); return l && [ORGANS[H.clinic][1], l, [...new Set(ds.map(d => d.room_no))], '', ds];
};
function findView() {
  const p = clinicPlace(), pickOne = `<div class="site-pick" role="group" aria-label="Clinic">${[...Object.entries(ORGANS).filter(([o]) => organDocs(o).length).map(([o, x]) => [o, x[1]]), ...Object.entries(WARDS).map(([k, x]) => [k, x[0]])].map(([k, n]) => `<button data-act="clinicAt" data-v="${k}" aria-pressed="${k === H.clinic}">${n}</button>`).join('')}</div>`;
  if (!p) return `<h1>Where to find us</h1><p class="addr">12 Nabda Street, Cairo</p><p>One main gate, three buildings. The emergency entrance is on the right and is open day and night.</p><ul class="blds">${locations().map(l => `<li><b>${esc(l.building)}</b><span>${[...new Set([...doctors().filter(d => d.location_id === l.location_id).map(d => d.specialty), ...Object.values(WARDS).filter(w => l.rooms.some(r => r.room_type === w[1])).map(w => w[0])])].map(esc).join(', ')}</span></li>`).join('')}</ul><h2>Which clinic are you looking for?</h2>${pickOne}`;
  const [name, l, rooms, note, ds] = p;
  return `<button class="link back" data-act="clinicAt" data-v="">Whole hospital</button><h1>${esc(name)}</h1><p class="addr">${esc(l.building)}, floor ${l.floor}, ${rooms.length > 1 ? 'rooms' : 'room'} ${rooms.map(esc).join(', ')}</p><p>${esc(l.address)}${note ? ` ${esc(note)}` : ''}</p>
  <div class="plan" role="img" aria-label="Floor ${l.floor}: ${l.rooms.map(r => r.room_no).join(', ')}. ${esc(name)} is in ${rooms.join(', ')}."><span class="lift">Lift</span>${l.rooms.map(r => `<span class="${rooms.includes(r.room_no) ? 'on' : ''}"><b>${esc(r.room_no)}</b><small>${ROOM_NAME[r.room_type].replace(' room', '')}</small></span>`).join('')}</div>
  ${ds.length ? `<ul class="hours">${ds.map(d => `<li><div><b>Dr ${esc(d.name)}</b><small>${d.hours.map(h => `<span class="nb">${WEEK[h.week_day - 1]} ${h.start} to ${h.end}</span>`).join(' ')}</small></div>${btn('Book', 'book', { doc: d.id })}</li>`).join('')}</ul>` : ''}<p>Call ${l.phones.map(esc).join(' or ')}</p>${pickOne}`;
}
const findPage = () => `${topbar()}<main id="main" class="act find" tabindex="-1"><div class="act-in" id="find-us" aria-live="polite">${findView()}</div></main>`;
