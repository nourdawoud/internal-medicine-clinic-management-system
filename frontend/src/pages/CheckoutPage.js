/* Confirming and paying for a visit. */
/* ---------- Confirming a visit: details on the first visit, then payment. The visit exists only after this. ---------- */
const CO = { info: null, visit: null, method: 'card' }; // visit: an unpaid visit that was already booked
const pending = v => { try { if (v === undefined) return JSON.parse(sessionStorage.getItem('booking')); v ? sessionStorage.setItem('booking', JSON.stringify(v)) : sessionStorage.removeItem('booking'); } catch { } return v || null; };
const PAYS = { card: ['Card', 'You pay now.', 'Pay'], cash: ['Cash', 'Pay at the front desk before your visit. Your time is kept for you.', 'Confirm, pay at the desk'], insurance: ['Insurance', 'We send the claim to your insurance company. You pay nothing now.', 'Send claim and confirm'] };
const deadline = start => { const t = dateOf(start); t.setHours(t.getHours() - 2); return `${isoDate(t)} ${pad(t.getHours())}:${pad(t.getMinutes())}`; };
const visitNow = () => { const b = CO.visit || pending(); if (!b) return null; if (CO.visit) return { doctor: b.doctor, specialty: b.specialty, start: b.start_time, place: b.place + (b.room_no ? `, room ${b.room_no}` : '') }; const d = doctorOf(b.doc); return d && { doctor: d.name, specialty: d.specialty, start: `${b.day} ${b.slot}`, place: roomOf(d) }; };
const slip = rows => `<dl class="slip">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const visitRows = v => [['Doctor', `Dr ${esc(v.doctor)}<br><small>${esc(v.specialty)}</small>`], ['When', fmtWhen(v.start)], ['Where', esc(v.place)]];
const refundRow = v => ['Money back', deadline(v.start) > now() ? `if you cancel before ${fmtWhen(deadline(v.start))}` : 'not possible, it starts in under 2 hours'];
function checkoutPage() {
  const v = visitNow(), top = `<header class="bar plainbar"><a class="brand" href="#">${SITE}</a><span class="who"><b>${esc(me().name)}</b></span></header>`;
  if (me().role === 'user' && !CO.info) return `${top}<main id="main" class="auth" tabindex="-1"><div class="auth-in"><section><h1>Your details</h1><form id="info" novalidate class="grid"><p class="note wide">This is your first visit. We open your health record with these details. Only you, your doctors and the nurses can read them.</p>${field('reason', 'What is the visit about?', { wide: true, required: false })}${recordFields()}<p class="err wide" role="alert"></p>${`<div class="wide">${cta('Continue to payment', 'type="submit"')}</div>`}</form></section><section>${slip([...visitRows(v), ['Fee', money(DATA.fee)]])}<p><a href="#">Choose another time</a></p></section></div></main>`;
  return `${top}<main id="main" class="pay" tabindex="-1"><div class="pay-top"><h1>Pay to confirm <br>your visit</h1><div class="beats" role="group" aria-label="How to pay">${Object.entries(PAYS).map(([k, x]) => `<button type="button" data-act="payType" data-v="${k}" aria-pressed="${k === CO.method}">${x[0]}</button>`).join('')}</div></div>
  <div class="beat"><form id="pay" novalidate>${payForm()}</form>${slip([...visitRows(v), ['Amount', money(DATA.fee)], refundRow(v)])}</div></main>`;
}
const emergencyFields = (p = {}) => field('emergency_name', 'Emergency contact', { value: p.emergency_name, required: false, hint: 'Someone we can call for you' }) + field('emergency_relation', 'Relationship', { value: p.emergency_relation, required: false, hint: 'Such as mother or husband' }) + field('emergency_phone', 'Their phone number', { type: 'tel', value: p.emergency_phone, required: false, wide: true });
const recordFields = () => `${emergencyFields()}${field('medical_history', 'Conditions, allergies or medicines you take', { type: 'textarea', required: false, wide: true })}${field('company_id', 'Insurance company', { required: false, blank: 'No insurance', options: DATA.companies.map(c => [c.company_id, c.company_name]) })}${field('policy_no', 'Policy number', { required: false })}`;
function payForm() {
  const [, text, label] = PAYS[CO.method], i = CO.info || {}, own = CO.insurer || (i.company_id && i.policy_no && DATA.companies.find(c => c.company_id === +i.company_id)?.company_name);
  const extra = CO.method === 'card' ? field('last4', 'Last 4 digits of your card', { attrs: 'inputmode="numeric" maxlength="4" pattern="[0-9]{4}" autocomplete="off"', hint: 'We never ask for the full number.' })
    : CO.method === 'insurance' ? (own ? `<p class="note">Your company: ${esc(own)}</p>` : `<div class="grid">${field('company_id', 'Insurance company', { blank: 'Choose', options: DATA.companies.map(c => [c.company_id, c.company_name]), value: i.company_id })}${field('policy_no', 'Policy number', { value: i.policy_no })}</div>`) : '';
  return `<p>${text}</p>${extra}${!CO.visit && !CO.info ? field('reason', 'What is the visit about?', { required: false, value: CO.reason }) : ''}<p class="err" role="alert"></p><div class="acts">${cta(CO.method === 'card' ? `${label} ${money(DATA.fee)}` : label, 'type="submit"')}${CO.visit ? '' : '<a href="#">Choose another time</a>'}</div>`;
}
/* The small window at the end */
function confirmed(v, id, pay) {
  const say = { card: `${money(pay.amount)} paid by card.`, cash: `Please pay ${money(pay.amount)} at the front desk before your visit.`, insurance: 'The claim is with your insurance company.' }[pay.method];
  openDialog(pay.pending ? 'Visit confirmed' : 'Payment confirmed', `<div class="done"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29"/><path d="m20 33 9 9 16-19"/></svg><p><b>See you on ${fmtWhen(v.start)}</b><br>${say}</p></div>${slip([...visitRows(v), [{ card: 'Transaction', cash: 'Receipt', insurance: 'Claim' }[pay.method], esc(pay.ref)], refundRow(v)])}<div class="acts">${btn('Add to my calendar', 'ics', { id, start: v.start, doctor: v.doctor, place: v.place })}${btn('See my visits', 'closeDialog', {}, 'primary')}</div>`);
  $('#dlg').addEventListener('close', () => { location.hash = '#/app/appointments'; }, { once: true });
}
