/* The daily work of the hospital, from registration to discharge, through the same API the website uses.
   Every run creates its own people, company, policies and medicines. */
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Client, admin, employee, register, person, signIn, freeTimes, sql, one, addDays, unique, PASSWORD } from './helpers.mjs';

let boss, home, today, company, otherCompany, doctor, otherDoctor, nurse, desk, officer, otherOfficer, medicine, ward, slots;
const CARD = { method: 'card', last4: '4242' }, WALLET = { method: 'wallet', provider: 'Vodafone Cash', wallet_phone: '01012345678' };
const EVERY_DAY = { days: [1, 2, 3, 4, 5, 6, 7].map(week_day => ({ week_day, start: '00:00', end: '23:30' })) };
const nextSlot = () => slots.shift();
const book = (who, pay = { method: 'cash' }, extra = {}) => who.post('/appointments', { doctor: doctor.user.id, ...nextSlot(), ...pay, ...extra });
const count = async (table, where) => (await one(boss, `select count(*) n from ${table} where ${where}`)).n;

/** A registered person with a first visit, so a patient. */
async function patient(first, pay) {
  const c = await register(first), visit = await book(c, pay);
  c.user = visit.user;
  c.visit = visit;
  c.number = (await c.get('/profile')).patient.patient_no;
  return c;
}
const addPolicy = async (who, extra = {}) => {
  const p = { company_id: company, patient_ssn: who.ssn, policy_no: unique('POL'), coverage_percent: 80, valid_from: addDays(today, -30), valid_to: addDays(today, 300), ...extra };
  return { ...p, id: (await boss.post('/admin/policies', p)).policy_id };
};
/** A visit today, which patients cannot always book themselves because the day may be over. */
async function visitToday(who, time) {
  const at = `${today} ${time}`, end = `${today} ${time.slice(0, 3)}${time.endsWith('00') ? '30' : '59'}`;
  await boss.post('/admin/tables/appointment/save', { values: { patient_ssn: who.ssn, doctor_ssn: doctor.ssn, location_id: home.locations[0].location_id, start_time: at, end_time: end, status: 'booked' } });
  return (await one(boss, `select appointment_id id from appointment where doctor_ssn = '${doctor.ssn}' and start_time = '${at}' and status = 'booked'`)).id;
}
const line = (extra = {}) => ({ medicine, dose: 5, unit: 'mg', times_per_day: 2, start_date: today, end_date: addDays(today, 7), ...extra });
const bookings = who => who.get('/patient/appointments');

before(async () => {
  boss = await admin();
  home = await boss.get('/home');
  today = home.today;
  const location_id = home.locations[0].location_id;
  company = (await boss.post('/admin/companies', { company_name: unique('Insurer'), email: 'a@insurer.example', phones: '0201111111, 0202222222' })).company_id;
  otherCompany = (await boss.post('/admin/companies', { company_name: unique('Insurer'), email: 'b@insurer.example' })).company_id;
  medicine = (await boss.post('/admin/medicines', { generic_name: unique('Medicine'), strength: '5 mg', form: 'tablet' })).medication_id;
  await boss.post('/admin/tables/room/save', { values: { location_id, room_no: unique('W'), room_type: 'ward', capacity: 2 } });
  ward = (await one(boss, 'select max(room_id) id from room')).id;
  doctor = await employee(boss, 'doctor', { specialty: unique('Specialty'), degree: 'MD' });
  otherDoctor = await employee(boss, 'doctor', { specialty: unique('Specialty'), degree: 'MD' });
  await doctor.post('/doctor/hours', EVERY_DAY);
  nurse = await employee(boss, 'nurse', { license_no: unique('L'), shift: 'night', location_id });
  desk = await employee(boss, 'receptionist', { desk_no: 'T9', location_id });
  officer = await employee(boss, 'officer', { company_id: company });
  otherOfficer = await employee(boss, 'officer', { company_id: otherCompany });
  slots = await freeTimes(new Client(), doctor.user.id, today);
  assert.ok(slots.length > 100);
});

describe('registration, profiles and records', () => {
  test('wrong details are refused with a message', async () => {
    const c = new Client(), bad = (extra, text) => c.refused(extra.status ?? 409, '/auth/register', person('Bad', extra), text);
    await bad({ ssn: '12345' }, /14 digits/);
    await bad({ sex: 'X' }, /M or F/);
    await bad({ phone: 'abc' }, /phone number/);
    await bad({ status: 400, password: 'short' }, /8 to 72/);
    await bad({ status: 400, dob: addDays(today, 5) }, /future/);
    await bad({ status: 400, last_name: ' ' }, /last name/);
  });

  test('an SSN and a username can be registered only once', async () => {
    const a = await register('Once');
    await new Client().refused(409, '/auth/register', person('Twice', { ssn: a.ssn }), /already registered/);
    const b = person('Twice', { username: a.info.username });
    await new Client().refused(409, '/auth/register', b, /username is taken/);
    assert.equal(await count('person', `ssn = '${b.ssn}'`), 0, 'the refused person must not stay in the database');
  });

  test('signing in needs the right password, and signing out ends the session', async () => {
    const a = await register('Login');
    await new Client().refused(401, '/auth/login', { username: a.info.username, password: 'wrong-password' });
    const c = await signIn(a.info.username);
    await c.post('/auth/logout');
    assert.equal((await c.send('GET', '/profile')).status, 401);
  });

  test('a new password ends older sessions', async () => {
    const a = await register('Password'), phone = await signIn(a.info.username);
    await a.refused(400, '/profile/password', { current_password: 'not-this-one', new_password: 'Another-pass-1' });
    await a.post('/profile/password', { current_password: PASSWORD, new_password: 'Another-pass-1' });
    assert.equal((await phone.send('GET', '/profile')).status, 401);
    assert.equal((await a.send('GET', '/profile')).status, 200);
    await signIn(a.info.username, 'Another-pass-1');
  });

  test('a user becomes a patient with the first booking and can edit the profile', async () => {
    const a = await register('First');
    assert.equal(a.user.role, 'user');
    const r = await book(a, CARD, { medical_history: 'Asthma', emergency_name: 'Mona', emergency_phone: '01055555555', emergency_relation: 'Sister' });
    assert.equal(r.user.role, 'patient');
    let p = await a.get('/profile');
    assert.match(p.patient.patient_no, /^P-\d+$/);
    assert.equal(p.patient.medical_history, 'Asthma');
    assert.equal(p.patient.emergency_name, 'Mona');
    await a.post('/profile', { first_name: 'Firsta', last_name: 'Person', email: 'new@test.example', address: 'Cairo', medical_history: 'Asthma, treated', emergency_name: 'Mona', emergency_phone: '01066666666', emergency_relation: 'Sister' });
    await a.post('/profile/phones', { phone: '01077777777' });
    p = await a.get('/profile');
    assert.deepEqual([p.first_name, p.address, p.patient.emergency_phone, p.phones.length], ['Firsta', 'Cairo', '01066666666', 2]);
    await a.refused(400, '/profile', { first_name: 'Firsta', last_name: 'Person', emergency_name: 'Only a name' });
    await a.post('/profile/phones/remove', { phone: '01077777777' });
    assert.equal((await a.get('/profile')).phones.length, 1);
  });

  test('records open only for the care team, and every opening is written down', async () => {
    const a = await patient('Record');
    assert.equal((await otherDoctor.send('GET', `/charts/${a.number}`)).status, 403);
    assert.equal((await doctor.get(`/charts/${a.number}`)).patient_no, a.number);
    await nurse.get(`/charts/${a.number}`);
    const seen = (await a.get('/patient/files')).seen;
    assert.deepEqual(seen.map(x => x.role).sort(), ['doctor', 'nurse']);
    assert.equal((await a.get('/patient/record')).patient_no, a.number);
  });

  test('files keep their contents, and only real PDF, JPG and PNG files are accepted', async () => {
    const a = await patient('Files'), b = await patient('Stranger');
    const send = (who, text, name = 'test.pdf', kind = 'Lab result') => { const f = new FormData(); f.set('file', new Blob([text]), name); f.set('kind', kind); f.set('patient', a.number); return who.send('POST', '/files', { form: f }); };
    for (const c of [a, b, doctor, desk, officer]) assert.equal((await send(c, '%PDF-1.4 hello')).status, 403, c.name);
    assert.equal((await send(nurse, '%PDF-1.4 hello')).status, 200);
    assert.equal((await send(nurse, 'just text')).status, 400);
    assert.equal((await send(nurse, '%PDF-1.4', 'x.pdf', 'Unknown kind')).status, 400);
    const { file_id } = (await a.get('/patient/files')).files[0];
    assert.equal((await a.send('GET', `/files/${file_id}`)).data, '%PDF-1.4 hello');
    assert.equal((await doctor.send('GET', `/files/${file_id}`)).status, 200);
    for (const c of [b, otherDoctor, officer]) assert.equal((await c.send('GET', `/files/${file_id}`)).status, 404, c.name);
    assert.equal((await boss.send('GET', `/files/${file_id}`)).status, 403);
    for (const c of [a, b, doctor]) await c.refused(403, `/files/${file_id}/remove`);
    await nurse.post(`/files/${file_id}/remove`);
    assert.equal(await count('uploaded_file', `file_id = ${file_id}`), 0);
    assert.equal((await send(boss, '%PDF-1.4 admin')).status, 200);
    const mine = (await boss.get('/files')).files.find(x => x.patient_no === a.number);
    await boss.post(`/files/${mine.file_id}/remove`);
    await boss.refused(404, `/files/${mine.file_id}/remove`);
  });

  test('receptionists see names, contact details and emergency contacts, and nothing medical', async () => {
    const a = await patient('Contact');
    await a.post('/profile', { first_name: 'Contact', last_name: 'Person', medical_history: 'Asthma', emergency_name: 'Mona', emergency_phone: '01066666666', emergency_relation: 'Sister' });
    const seen = (await desk.get('/people/options')).find(x => x.ref === a.number);
    assert.equal(seen.emergency_contact, 'Mona (Sister), 01066666666');
    assert.deepEqual(Object.keys(seen).sort(), ['created_at', 'email', 'emergency_contact', 'is_new', 'name', 'phones', 'ref']);
    assert.equal((await desk.send('GET', `/charts/${a.number}`)).status, 403);
  });
});

describe('booking, rescheduling and cancellation', () => {
  test('a time can be booked once, only inside the doctor hours and the next days', async () => {
    const a = await patient('Book'), b = await patient('Late'), s = nextSlot(), body = { doctor: doctor.user.id, ...s, method: 'cash' };
    await a.post('/appointments', body);
    await b.refused(409, '/appointments', body, /no longer free/);
    await b.refused(409, '/appointments', { ...body, time: '23:30' });
    await b.refused(400, '/appointments', { ...body, day: addDays(today, 30) }, /next 10 days/);
    await b.refused(400, '/appointments', { ...body, day: addDays(today, -1) });
    await b.refused(404, '/appointments', { ...body, doctor: 999999 });
  });

  test('two people asking for the same time together: exactly one gets it', async () => {
    const people = await Promise.all([1, 2, 3, 4, 5].map(i => patient(`Race${i}`))), s = nextSlot();
    const r = await Promise.all(people.map(p => p.send('POST', '/appointments', { body: { doctor: doctor.user.id, ...s, method: 'cash' } })));
    assert.deepEqual(r.map(x => x.status).sort(), [200, 409, 409, 409, 409]);
    assert.equal(await count('appointment', `doctor_ssn = '${doctor.ssn}' and start_time = '${s.day} ${s.time}'`), 1);
  });

  test('rescheduling moves the visit and its room, and frees the old time', async () => {
    const a = await patient('Move'), b = await patient('Other'), old = (await bookings(a))[0], to = nextSlot(), id = old.appointment_id;
    await boss.post('/admin/tables/room_reservation/save', { values: { room_id: ward, appointment_id: id, start_time: old.start_time, end_time: old.end_time } });
    await b.refused(404, `/appointments/${id}/reschedule`, to);
    await a.refused(409, `/appointments/${id}/reschedule`, { day: b.visit.start_time.slice(0, 10), time: b.visit.start_time.slice(11) }, /conflict/);
    await a.refused(400, `/appointments/${id}/reschedule`, { day: to.day, time: '25:00' });
    await a.refused(400, `/appointments/${id}/reschedule`, { day: addDays(today, -2), time: '10:00' });
    await a.refused(400, `/appointments/${id}/reschedule`, { day: addDays(today, 60), time: '10:00' });
    await a.post(`/appointments/${id}/reschedule`, to);
    assert.equal((await bookings(a))[0].start_time, `${to.day} ${to.time}`);
    assert.equal((await one(boss, `select date_format(start_time, '%Y-%m-%d %H:%i') s from room_reservation where appointment_id = ${id} and status = 'active'`)).s, `${to.day} ${to.time}`);
    const [day, time] = old.start_time.split(' ');
    await b.post('/appointments', { doctor: doctor.user.id, day, time, method: 'cash' });
  });

  test('a cancelled visit frees the time, keeps who and why, and cannot be changed again', async () => {
    const a = await patient('Cancel', CARD), b = await patient('Next'), v = (await bookings(a))[0], id = v.appointment_id, path = `/appointments/${id}`;
    await b.refused(404, `${path}/cancel`, { reason: 'Not mine' });
    await a.refused(400, `${path}/cancel`, {}, /reason/);
    assert.deepEqual(await a.post(`${path}/cancel`, { reason: 'Travelling' }), { refund: 'returned', amount: 400 });
    const x = await one(boss, `select cancelled_by, reason from appointment_cancellation where appointment_id = ${id}`);
    assert.deepEqual([x.cancelled_by, x.reason], [a.user.id, 'Travelling']);
    await a.refused(409, `${path}/cancel`, { reason: 'Again' });
    await a.refused(409, `${path}/reschedule`, nextSlot());
    const [day, time] = v.start_time.split(' ');
    await b.post('/appointments', { doctor: doctor.user.id, day, time, method: 'cash' });
  });

  test('the front desk books for a patient and sees no medical details', async () => {
    const { ref } = await desk.post('/patients', person('Walkin')), s = nextSlot();
    const { id } = await desk.post('/appointments', { patient: ref, doctor: doctor.user.id, ...s });
    const v = (await desk.get(`/desk?day=${s.day}`)).find(x => x.appointment_id === id);
    for (const secret of ['reason', 'diagnosis', 'patient_no', 'specialty', 'cancellation_reason']) assert.ok(!(secret in v), secret);
    await desk.post(`/appointments/${id}/pay`, { method: 'cash' });
    assert.equal((await one(boss, `select status, method from payment_detail where appointment_id = ${id}`)).status, 'paid');
  });
});

describe('consultation, diagnosis and prescriptions', () => {
  test('the doctor finishes a visit with a diagnosis and a prescription', async () => {
    const a = await patient('Consult'), id = await visitToday(a, '00:00');
    await otherDoctor.refused(409, `/appointments/${id}/complete`, { diagnosis: 'Not my patient' });
    await doctor.refused(400, `/appointments/${id}/complete`, {}, /diagnosis/);
    const r = await doctor.post(`/appointments/${id}/complete`, { diagnosis: 'Healthy', items: [line()], notes: 'After food' });
    assert.deepEqual(r, { prescribed: true, approval: false });
    const v = (await bookings(a)).find(x => x.appointment_id === id);
    assert.deepEqual([v.status, v.diagnosis, v.prescriptions.length, v.prescriptions[0].items[0].dose_amount], ['completed', 'Healthy', 1, 5]);
    await doctor.refused(409, `/appointments/${id}/complete`, { diagnosis: 'Again' });
    await a.refused(409, `/appointments/${id}/cancel`, { reason: 'Too late' });
  });

  test('a visit on a later day cannot be completed yet', async () => {
    const a = await patient('Future');
    await doctor.refused(409, `/appointments/${a.visit.id}/complete`, { diagnosis: 'Too early' });
  });

  test('wrong prescriptions are refused', async () => {
    const a = await patient('Wrong'), path = `/charts/${a.number}/prescriptions`;
    await doctor.refused(400, path, { items: [] }, /at least one/);
    await doctor.refused(409, path, { items: [line({ dose: 0 })] }, /dose/);
    await doctor.refused(409, path, { items: [line({ times_per_day: 25 })] }, /between 1 and 24/);
    await doctor.refused(409, path, { items: [line({ end_date: addDays(today, -1) })] }, /end date/);
    await doctor.refused(409, path, { items: [line(), line()] }, /already in the prescription/);
    await doctor.refused(409, path, { items: [line({ medicine: 999999 })] });
    await otherDoctor.refused(403, path, { items: [line()] });
    assert.equal(await count('treatment_relationship', `patient_ssn = '${a.ssn}'`), 0, 'nothing of a refused prescription stays');
  });
});

describe('nurse vital signs', () => {
  test('the nurse saves vital signs and impossible values are refused', async () => {
    const a = await patient('Vitals'), path = `/charts/${a.number}/vitals`, ok = { systolic_bp: 120, diastolic_bp: 80, heart_rate: 72, temp_c: 36.8 };
    await nurse.post(path, ok);
    const [v] = (await a.get('/patient/record')).vitals;
    assert.deepEqual([v.systolic_bp, v.diastolic_bp, v.heart_rate, v.temp_c, v.nurse], [120, 80, 72, 36.8, 'nurse Person']);
    for (const [k, x] of [['systolic_bp', 500], ['diastolic_bp', 130], ['heart_rate', 0], ['temp_c', 98.6]]) await nurse.refused(409, path, { ...ok, [k]: x });
    await nurse.refused(400, path, { ...ok, heart_rate: 'fast' });
    await nurse.refused(404, '/charts/P-0/vitals', ok);
  });
});

describe('admission, rooms and discharge', () => {
  test('admit, reserve a bed, review on the ward, discharge', async () => {
    const [a, b, c] = await Promise.all(['StayA', 'StayB', 'StayC'].map(x => patient(x)));
    const admit = async p => (await doctor.post(`/charts/${p.number}/admit`, { reason: 'Observation' })).admission_id;
    await otherDoctor.refused(403, `/charts/${a.number}/admit`, { reason: 'Not mine' });
    await doctor.refused(400, `/charts/${a.number}/admit`, {}, /reason/);
    const id = await admit(a);
    await doctor.refused(409, `/charts/${a.number}/admit`, { reason: 'Twice' }, /already admitted/);
    const stay = (k, extra = {}) => ({ admission_id: k, room: ward, start_time: `${addDays(today, 1)}T10:00`, end_time: `${addDays(today, 3)}T10:00`, ...extra });
    await desk.refused(400, '/reservations', { room: ward, start_time: `${today}T10:00`, end_time: `${today}T11:00` }, /visit or a hospital stay/);
    await desk.refused(409, '/reservations', stay(id, { start_time: `${addDays(today, 3)}T10:00`, end_time: `${addDays(today, 2)}T10:00` }));
    await desk.post('/reservations', stay(id));
    await desk.post('/reservations', stay(await admit(b)));
    await desk.refused(409, '/reservations', stay(await admit(c)), /already reserved/); // the ward has 2 beds
    assert.ok((await nurse.get('/ward')).some(x => x.patient_no === a.number && x.room_no));
    await otherDoctor.refused(403, `/admissions/${id}/discharge`);
    await doctor.post(`/admissions/${id}/discharge`);
    await doctor.refused(409, `/admissions/${id}/discharge`, {}, /already discharged/);
    assert.equal(await count('room_reservation', `admission_id = ${id} and status = 'active'`), 0, 'the bed is free again');
    await desk.refused(404, '/reservations', stay(id));
    await admit(a); // a new stay is possible after the discharge
  });

  test('a closed room cannot be reserved', async () => {
    const a = await patient('Closed'), { admission_id } = await doctor.post(`/charts/${a.number}/admit`, { reason: 'Observation' });
    await boss.post('/admin/tables/room/save', { values: { location_id: home.locations[0].location_id, room_no: unique('X'), room_type: 'ward', capacity: 1, is_active: 0 } });
    const room = (await one(boss, 'select max(room_id) id from room')).id;
    await desk.refused(409, '/reservations', { admission_id, room, start_time: `${addDays(today, 1)}T10:00`, end_time: `${addDays(today, 2)}T10:00` }, /closed/);
  });
});

describe('insurance policies and officers', () => {
  test('a patient can use only a registered policy of their own that is valid today', async () => {
    const a = await patient('Insured'), b = await patient('Mismatch'), save = p => ({ first_name: 'Insured', last_name: 'Person', company_id: p.company_id, policy_no: p.policy_no });
    const refused = p => a.refused(409, '/profile', save(p));
    const mine = await addPolicy(a), other = await addPolicy(b);
    // two days ago, because MySQL may still be on yesterday's date (see docs/decisions-and-known-issues.md, issue 4)
    const expired = await addPolicy(a, { valid_from: addDays(today, -60), valid_to: addDays(today, -2) }), future = await addPolicy(a, { valid_from: addDays(today, 5) });
    await refused({ company_id: company, policy_no: 'INVENTED-1' });
    await refused(expired);
    await refused(future);
    await refused(other);
    await refused({ ...mine, company_id: otherCompany });
    await a.refused(409, '/profile', { first_name: 'Insured', last_name: 'Person', policy_no: mine.policy_no }, /both/);
    assert.equal(await count('insurance_policy', `policy_no = 'INVENTED-1'`), 0, 'patients cannot create policies');
    await a.post('/profile', save(mine));
    assert.equal((await a.get('/profile')).patient.policy_no, mine.policy_no);
  });

  test('changing to another registered policy uses the new one', async () => {
    const a = await patient('Switch'), first = await addPolicy(a), second = await addPolicy(a, { company_id: otherCompany });
    assert.equal((await a.get('/profile')).patient.policy_no, second.policy_no, 'the newest one is used first');
    await a.post('/profile', { first_name: 'Switch', last_name: 'Person', company_id: first.company_id, policy_no: first.policy_no });
    assert.equal((await a.get('/profile')).patient.policy_no, first.policy_no);
    const row = await one(boss, `select date_format(valid_to, '%Y-%m-%d') d from insurance_policy where policy_id = ${first.id}`);
    assert.equal(row.d, first.valid_to, 'the chosen policy keeps its own end date');
  });

  test('a removed policy is not used any more', async () => {
    const a = await patient('Remove');
    await addPolicy(a);
    await a.post('/profile', { first_name: 'Remove', last_name: 'Person' });
    assert.equal((await a.get('/profile')).patient.policy_no, null);
    await a.refused(400, '/appointments', { doctor: doctor.user.id, ...nextSlot(), method: 'insurance' });
  });

  test('officers decide prescriptions of their own company, once, and give a reason to reject', async () => {
    const a = await patient('Approval');
    await addPolicy(a);
    const send = async () => { assert.deepEqual(await doctor.post(`/charts/${a.number}/prescriptions`, { items: [line()] }), { approval: true }); return (await officer.get('/approvals')).list.find(x => x.patient_no === a.number && x.approval === 'pending').approval_id; };
    let id = await send();
    assert.ok(!(await otherOfficer.get('/approvals')).list.some(x => x.approval_id === id));
    await otherOfficer.refused(409, `/approvals/${id}/decide`, { status: 'approved' });
    await officer.refused(400, `/approvals/${id}/decide`, { status: 'rejected' }, /reason/);
    await officer.refused(400, `/approvals/${id}/decide`, { status: 'maybe' });
    await officer.post(`/approvals/${id}/decide`, { status: 'approved', reason: 'Covered' });
    await officer.refused(409, `/approvals/${id}/decide`, { status: 'rejected', reason: 'Changed my mind' });
    id = await send();
    await officer.post(`/approvals/${id}/decide`, { status: 'rejected', reason: 'Send test results' });
    assert.deepEqual((await a.get('/prescriptions')).map(x => [x.approval, x.decision_note]).sort(), [['approved', 'Covered'], ['rejected', 'Send test results']]);
    assert.ok((await officer.get('/members')).list.some(x => x.patient_no === a.number));
    assert.ok(!(await otherOfficer.get('/members')).list.some(x => x.patient_no === a.number));
  });

  test('officers open only files that the patient shares with their company', async () => {
    const a = await patient('Share');
    await addPolicy(a);
    const f = new FormData(); f.set('file', new Blob(['%PDF-1.4 share']), 'share.pdf'); f.set('kind', 'Letter'); f.set('patient', a.number);
    assert.equal((await nurse.send('POST', '/files', { form: f })).status, 200);
    const { file_id } = (await a.get('/patient/files')).files[0], open = c => c.send('GET', `/files/${file_id}`).then(r => r.status);
    assert.equal(await open(officer), 404);
    await a.post(`/files/${file_id}/share`, { shared: 'yes' });
    assert.deepEqual([await open(officer), await open(otherOfficer)], [200, 404]);
    await a.post(`/files/${file_id}/share`, { shared: 'no' });
    assert.equal(await open(officer), 404);
  });
});

describe('payments and refunds', () => {
  const paid = async id => one(boss, `select status, method, amount from payment_detail where appointment_id = ${id}`);

  test('card, wallet, cash and insurance each save one payment of the right type', async () => {
    const card = await patient('Card', CARD), wallet = await patient('Wallet', WALLET), cash = await patient('Cash');
    assert.deepEqual(await paid(card.visit.id), { status: 'paid', method: 'card', amount: 400 });
    assert.deepEqual(await paid(wallet.visit.id), { status: 'paid', method: 'wallet', amount: 400 });
    assert.deepEqual(await paid(cash.visit.id), { status: 'pending', method: 'cash', amount: 400 });
    const { payment_id } = (await cash.get('/patient/payments'))[0];
    await desk.post(`/payments/${payment_id}/received`);
    await desk.refused(409, `/payments/${payment_id}/received`);
    assert.equal((await paid(cash.visit.id)).status, 'paid');
    await addPolicy(cash);
    const v = await book(cash, { method: 'insurance' });
    assert.deepEqual(await paid(v.id), { status: 'paid', method: 'insurance', amount: 400 });
  });

  test('wrong payment details and second payments are refused', async () => {
    const a = await patient('Pay', CARD), b = await patient('Unpaid'), path = `/appointments/${a.visit.id}/pay`;
    await a.refused(409, path, CARD, /already has a payment/);
    await b.refused(404, path, CARD);
    const s = nextSlot(), bad = extra => a.refused(400, '/appointments', { doctor: doctor.user.id, ...s, ...extra });
    await bad({ method: 'card', last4: '42' });
    await bad({ method: 'card' });
    await bad({ ...WALLET, wallet_phone: '12345' });
    await bad({ ...WALLET, provider: 'Unknown' });
    await bad({ method: 'cheque' });
    await bad({ method: 'insurance' });
  });

  test('card money goes back at once, and cash waits for one decision at the desk', async () => {
    const cash = await patient('Refund'), { payment_id } = (await cash.get('/patient/payments'))[0];
    await desk.post(`/payments/${payment_id}/received`);
    assert.equal((await cash.post(`/appointments/${cash.visit.id}/cancel`, { reason: 'Busy' })).refund, 'desk');
    const { refund_id } = await one(boss, `select refund_id from refund where payment_id = ${payment_id}`);
    assert.ok((await desk.get('/refunds')).some(x => x.refund_id === refund_id && x.refund_status === 'requested'));
    await desk.refused(400, `/refunds/${refund_id}/decide`, { status: 'later' });
    await desk.post(`/refunds/${refund_id}/decide`, { status: 'completed' });
    await desk.refused(409, `/refunds/${refund_id}/decide`, { status: 'rejected' }, /already has a decision/);
    assert.equal((await paid(cash.visit.id)).status, 'refunded');
    const card = await patient('RefundCard', CARD);
    await card.post(`/appointments/${card.visit.id}/cancel`, { reason: 'Busy' });
    assert.equal((await paid(card.visit.id)).status, 'refunded');
  });

  test('an unpaid visit that is cancelled needs no refund, and its cash can no longer be received', async () => {
    const a = await patient('NoRefund'), { payment_id } = (await a.get('/patient/payments'))[0];
    assert.equal((await a.post(`/appointments/${a.visit.id}/cancel`, { reason: 'Busy' })).refund, 'none');
    await desk.refused(409, `/payments/${payment_id}/received`);
  });

  test('insurance pays for a stay only after the company approves it', async () => {
    const a = await patient('StayPay');
    await addPolicy(a);
    const { admission_id: id } = await doctor.post(`/charts/${a.number}/admit`, { reason: 'Observation' }), pay = `/admissions/${id}/pay`;
    await a.refused(409, pay, { method: 'insurance' }, /approval is required/);
    const { approval_id } = (await officer.get('/admission-approvals')).list.find(x => x.admission_id === id), decide = `/admission-approvals/${approval_id}/decide`;
    await otherOfficer.refused(409, decide, { status: 'approved' });
    await officer.refused(400, decide, { status: 'rejected' }, /reason/);
    await officer.post(decide, { status: 'rejected', reason: 'More details needed' });
    await a.refused(409, pay, { method: 'insurance' }, /approval is required/);
    await doctor.post(`/admissions/${id}/request-approval`);
    await doctor.refused(409, `/admissions/${id}/request-approval`, {}, /already has a pending/);
    const again = (await officer.get('/admission-approvals')).list.find(x => x.admission_id === id && x.approval === 'pending').approval_id;
    await officer.post(`/admission-approvals/${again}/decide`, { status: 'approved' });
    await (await patient('Curious')).refused(404, pay, { method: 'insurance' });
    assert.equal((await a.post(pay, { method: 'insurance' })).amount, 1500);
    await a.refused(409, pay, CARD, /already has a payment/);
    const bill = (await desk.get('/stays/billing')).find(x => x.admission_id === id);
    assert.equal(bill.pay_status, 'paid');
    assert.ok(!('reason' in bill) && !('company_name' in bill));
  });
});

describe('administrator review of hospital stays', () => {
  const admitted = async name => { const p = await patient(name); return (await doctor.post(`/charts/${p.number}/admit`, { reason: 'Observation' })).admission_id; };
  const row = async id => (await boss.get('/admin/stays/reviews')).find(x => x.admission_id === id);

  test('only an administrator reviews, a rejection needs a reason, and a review is final', async () => {
    const [a, b] = [await admitted('ReviewA'), await admitted('ReviewB')];
    for (const c of [doctor, nurse, desk, officer]) await c.refused(403, `/admin/stays/${a}/review`, { status: 'approved' });
    await boss.refused(400, `/admin/stays/${a}/review`, { status: 'rejected' }, /reason/);
    await boss.refused(400, `/admin/stays/${a}/review`, { status: 'pending' });
    await boss.refused(404, '/admin/stays/999999/review', { status: 'approved' });
    assert.equal((await row(a)).admin_status, null);
    await boss.post(`/admin/stays/${a}/review`, { status: 'approved', note: 'Fine' });
    await boss.refused(409, `/admin/stays/${a}/review`, { status: 'rejected', note: 'Changed' }, /already reviewed/);
    await boss.post(`/admin/stays/${b}/review`, { status: 'rejected', note: 'Can go home' });
    assert.deepEqual([(await row(a)).admin_status, (await row(b)).admin_status, (await row(b)).admin_note], ['approved', 'rejected', 'Can go home']);
  });

  test('two reviews at the same moment save only one', async () => {
    const id = await admitted('ReviewRace');
    const r = await Promise.all([1, 2, 3, 4].map(i => boss.send('POST', `/admin/stays/${id}/review`, { body: { status: 'approved', note: `n${i}` } })));
    assert.deepEqual(r.map(x => x.status).sort(), [200, 409, 409, 409]);
    assert.equal(await count('admission_admin_review', `admission_id = ${id}`), 1);
  });

  test('the review does not replace the approval of the insurance company', async () => {
    const p = await patient('ReviewPay');
    await addPolicy(p);
    const { admission_id: id } = await doctor.post(`/charts/${p.number}/admit`, { reason: 'Observation' });
    await boss.post(`/admin/stays/${id}/review`, { status: 'approved' });
    await p.refused(409, `/admissions/${id}/pay`, { method: 'insurance' }, /approval is required/);
  });
});

describe('administrator medicines and insurance', () => {
  test('medicines can be added, changed and deleted until a prescription uses them', async () => {
    const m = { generic_name: unique('Drug'), strength: '10 mg', form: 'capsule' }, { medication_id: id } = await boss.post('/admin/medicines', m);
    await boss.refused(409, '/admin/medicines', m);
    await boss.refused(400, '/admin/medicines', { generic_name: 'No strength' }, /strength/);
    await boss.post(`/admin/medicines/${id}`, { ...m, strength: '20 mg' });
    assert.equal((await boss.get('/admin/medicines')).find(x => x.medication_id === id).strength, '20 mg');
    await boss.post(`/admin/medicines/${id}/delete`);
    await boss.refused(404, `/admin/medicines/${id}/delete`);
    const a = await patient('Uses');
    await doctor.post(`/charts/${a.number}/prescriptions`, { items: [line()] });
    await boss.refused(409, `/admin/medicines/${medicine}/delete`, {}, /depends on this/);
  });

  test('companies keep unique names and several phones', async () => {
    const name = unique('Company'), { company_id: id } = await boss.post('/admin/companies', { company_name: name, email: 'c@c.example', phones: '0201, 0202,0201' });
    const get = async () => (await boss.get('/admin/companies')).find(x => x.company_id === id);
    assert.equal((await get()).phones, '0201, 0202');
    await boss.refused(409, '/admin/companies', { company_name: name, email: 'd@d.example' });
    await boss.post(`/admin/companies/${id}`, { company_name: `${name}-2`, email: 'c@c.example', phones: '0203' });
    assert.deepEqual([(await get()).company_name, (await get()).phones], [`${name}-2`, '0203']);
    await boss.post(`/admin/companies/${id}/delete`);
    await boss.refused(409, `/admin/companies/${company}/delete`, {}, /depends on this/);
  });

  test('policies need a real coverage, dates in order and a new number', async () => {
    const a = await patient('Policy'), p = await addPolicy(a), body = { ...p, policy_no: unique('POL') };
    await boss.refused(400, '/admin/policies', { ...body, coverage_percent: 101 }, /between 0 and 100/);
    await boss.refused(400, '/admin/policies', { ...body, valid_to: addDays(p.valid_from, -1) }, /before start/);
    await boss.refused(409, '/admin/policies', { ...body, policy_no: p.policy_no });
    await boss.refused(409, '/admin/policies', { ...body, patient_ssn: '1' });
    await boss.post(`/admin/policies/${p.id}`, { ...p, coverage_percent: 50 });
    const get = async id => (await boss.get('/admin/policies')).list.find(x => x.policy_id === id);
    assert.deepEqual([(await get(p.id)).coverage_percent, (await get(p.id)).active], [50, 1]);
    const future = await addPolicy(a, { valid_from: addDays(today, 10) });
    assert.equal((await get(future.id)).active, 0, 'a policy that has not started is not active');
    await boss.post(`/admin/policies/${future.id}/delete`);
  });

  test('a policy that paid for something cannot be deleted', async () => {
    const a = await patient('PolicyUsed'), p = await addPolicy(a);
    await book(a, { method: 'insurance' });
    await boss.refused(409, `/admin/policies/${p.id}/delete`, {}, /depends on this/);
  });

  test('the other administrator pages answer', async () => {
    const schema = await boss.get('/admin/schema'), reports = await boss.get('/admin/reports');
    assert.ok(schema.admission_admin_review && schema.record_access);
    assert.equal(reports.length, 8);
    for (let i = 0; i < reports.length; i++) await boss.get(`/admin/reports/${i}?from=${addDays(today, -90)}&to=${addDays(today, 10)}`);
    for (const t of Object.keys(schema)) await boss.get(`/admin/tables/${t}`);
    await boss.refused(403, '/admin/tables/record_access/delete', { key: { access_id: 1 } });
    const checks = await boss.post('/admin/checks');
    assert.deepEqual(checks.filter(c => !c.ok && c.got !== 'not run').map(c => `${c.name}: ${c.why}`), []);
  });
});

describe('transactions: everything is saved together or not at all', () => {
  test('a first booking whose payment fails leaves no patient, visit, room or payment', async () => {
    for (const bad of [{ method: 'card', last4: 'abcd' }, { ...WALLET, wallet_phone: '1' }, { method: 'insurance' }]) {
      const a = await register('Rollback');
      await a.refused(400, '/appointments', { doctor: doctor.user.id, ...slots[0], ...bad });
      assert.equal(await count('patient', `ssn = '${a.ssn}'`), 0);
      assert.equal(await count('appointment', `patient_ssn = '${a.ssn}'`), 0);
      assert.equal((await a.get('/auth/me')).user.role, 'user');
    }
    await book(await register('Free')); // the same time is still free for the next person
  });

  test('a visit stays open when one of its medicines is wrong', async () => {
    const a = await patient('RollbackVisit'), id = await visitToday(a, '01:00');
    await doctor.refused(409, `/appointments/${id}/complete`, { diagnosis: 'Healthy', items: [line(), line({ medicine: 999999 })] });
    const v = (await bookings(a)).find(x => x.appointment_id === id);
    assert.deepEqual([v.status, v.diagnosis], ['booked', null]);
    assert.equal((await a.get('/prescriptions')).length, 0);
  });

  test('an employee with missing details is not half created', async () => {
    const p = person('Half', { role: 'nurse', shift: 'day', location_id: home.locations[0].location_id });
    await boss.refused(400, '/admin/accounts', p, /license/);
    assert.equal(await count('person', `ssn = '${p.ssn}'`), 0);
  });

  test('wrong working hours keep the old ones', async () => {
    const good = { days: [{ week_day: 2, start: '09:00', end: '12:00' }] };
    await otherDoctor.post('/doctor/hours', good);
    await otherDoctor.refused(409, '/doctor/hours', { days: [{ week_day: 3, start: '09:00', end: '12:00' }, { week_day: 4, start: '12:00', end: '09:00' }] });
    assert.deepEqual(await otherDoctor.get('/doctor/hours'), good.days);
  });

  test('a company whose phones cannot be saved is not created', async () => {
    const name = unique('BadPhones');
    await boss.refused(409, '/admin/companies', { company_name: name, email: 'x@x.example', phones: '1'.repeat(60) });
    assert.equal(await count('insurance_company', `company_name = '${name}'`), 0);
  });
});

after(async () => { for (const id of [doctor, otherDoctor]) if (id) await boss.post(`/admin/accounts/${id.user.id}/toggle`); }); // test doctors disappear from the public list

test('at the end the database is still consistent', async () => {
  const none = async (what, text) => assert.deepEqual(await sql(boss, text), [], what);
  await none('two visits of one doctor or patient at the same time', `select a.appointment_id from appointment a join appointment b on b.appointment_id > a.appointment_id and (a.doctor_ssn = b.doctor_ssn or a.patient_ssn = b.patient_ssn)
    and a.start_time < b.end_time and b.start_time < a.end_time where a.status <> 'cancelled' and b.status <> 'cancelled'`);
  await none('a room with more reservations than places', `select v.reservation_id from room_reservation v join room r on r.room_id = v.room_id join room_reservation w on w.room_id = v.room_id and w.status = 'active' and w.start_time < v.end_time and v.start_time < w.end_time
    where v.status = 'active' and r.room_type <> 'ward' and w.reservation_id <> v.reservation_id`);
  await none('a paid payment without exactly one type', `select y.payment_id from payment y where y.status = 'paid' and (select count(*) from cash_payment x where x.payment_id = y.payment_id) + (select count(*) from card_payment x where x.payment_id = y.payment_id)
    + (select count(*) from wallet_payment x where x.payment_id = y.payment_id) + (select count(*) from insurance_payment x where x.payment_id = y.payment_id) <> 1`);
  await none('refunds above the payment', `select y.payment_id from payment y join refund f on f.payment_id = y.payment_id and f.refund_status <> 'rejected' group by y.payment_id, y.amount having sum(f.refund_amount) > y.amount`);
  await none('a cancelled visit without a cancellation record or with a room', `select a.appointment_id from appointment a where a.status = 'cancelled' and (not exists (select 1 from appointment_cancellation x where x.appointment_id = a.appointment_id)
    or exists (select 1 from room_reservation v where v.appointment_id = a.appointment_id and v.status = 'active'))`);
  await none('a decision by an officer of another company', `select v.approval_id from admission_approval v join insurance_policy p on p.policy_id = v.policy_id join insurance_officer o on o.ssn = v.decided_by where o.company_id <> p.company_id`);
  await none('a role problem that the view did not have before', `select record_key from v_integrity_violations where problem not like '%role%' and record_key not in (select cast(payment_id as char) from payment where status = 'pending')`);
});
