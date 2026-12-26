package com.nabda.clinic.service;

import com.nabda.common.Db;
import com.nabda.common.Req;
import com.nabda.common.exception.Problem;
import com.nabda.user.service.Auth;
import com.nabda.user.service.Auth.User;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/** Queries and clinic rules used by several parts of the API. */
@Component
public class ClinicService {
    public static final int FEE = 400; // consultation fee, EGP
    public static final int STAY_DAY_RATE = 1500; // hospital stay rate per day, EGP
    public static final int REFUND_HOURS = 2; // cancel at least this long before the visit to get the money back
    public static final int DAYS_AHEAD = 10;

    public static final String APPOINTMENTS = """
        select a.appointment_id, a.start_time, a.end_time, a.status, a.reason, a.diagnosis, x.reason cancellation_reason, a.location_id,
          concat(pp.first_name, ' ', pp.last_name) patient, pt.patient_no, concat(dp.first_name, ' ', dp.last_name) doctor, d.specialty,
          concat(l.building, ', floor ', l.floor) place, y.payment_id, y.status pay_status, y.method, y.amount,
          (select r.room_no from room_reservation v join room r on r.room_id = v.room_id
           where v.appointment_id = a.appointment_id and v.status = 'active' limit 1) room_no
        from appointment a
        join person pp on pp.ssn = a.patient_ssn
        join patient pt on pt.ssn = a.patient_ssn
        join person dp on dp.ssn = a.doctor_ssn
        join doctor d on d.ssn = a.doctor_ssn
        join department_location l on l.location_id = a.location_id
        left join appointment_cancellation x on x.appointment_id = a.appointment_id
        left join payment_detail y on y.appointment_id = a.appointment_id and y.status <> 'failed'
        """;
    public static final String PRESCRIPTIONS = """
        select r.prescription_id, r.appointment_id, r.prescribed_date, r.notes, concat(pp.first_name, ' ', pp.last_name) patient, pt.patient_no,
          concat(dp.first_name, ' ', dp.last_name) doctor, v.approval_id, v.status approval, coalesce(v.rejection_reason, v.approval_note) decision_note, v.decided_at, v.requested_at
        from prescription r
        join treatment_relationship t on t.treatment_id = r.treatment_id
        join person pp on pp.ssn = t.patient_ssn
        join patient pt on pt.ssn = t.patient_ssn
        join person dp on dp.ssn = t.doctor_ssn
        left join prescription_approval v on v.prescription_id = r.prescription_id
        left join insurance_policy pl on pl.policy_id = v.policy_id
        """;
    public static final String ADMISSION_APPROVALS = """
        select m.admission_id, m.admission_date, m.discharge_date, m.reason,
          concat(pp.first_name, ' ', pp.last_name) patient, pt.patient_no,
          concat(dp.first_name, ' ', dp.last_name) doctor,
          v.approval_id, v.status approval, coalesce(v.rejection_reason, v.approval_note) decision_note, v.decided_at, v.requested_at
        from admission_approval v
        join admission m on m.admission_id = v.admission_id
        join person pp on pp.ssn = m.patient_ssn
        join patient pt on pt.ssn = m.patient_ssn
        join person dp on dp.ssn = m.admitting_doctor_ssn
        join insurance_policy pl on pl.policy_id = v.policy_id
        """;

    public List<Map<String, Object>> admissionApprovals(String where, Object... p) {
        return db.q(ADMISSION_APPROVALS + where, p);
    }

    public int stayDays(String admissionDate, String dischargeDate) {
        var from = java.time.LocalDateTime.parse(admissionDate, Db.MINUTE).toLocalDate();
        var to = dischargeDate != null ? java.time.LocalDateTime.parse(dischargeDate, Db.MINUTE).toLocalDate() : db.clock().toLocalDate();
        return (int) Math.max(1, java.time.temporal.ChronoUnit.DAYS.between(from, to));
    }

    public int stayFee(String admissionDate, String dischargeDate) {
        return stayDays(admissionDate, dischargeDate) * STAY_DAY_RATE;
    }

    private final Db db;

    public ClinicService(Db db) { this.db = db; }

    /** Adds the medicine lines to each prescription. */
    public List<Map<String, Object>> prescriptions(String where, Object... p) {
        var list = db.q(PRESCRIPTIONS + where, p);
        for (var r : list) r.put("items", db.q("""
            select m.generic_name, m.strength, m.form, i.dose_amount, i.dose_unit, i.frequency_per_day, i.start_date, i.end_date
            from prescription_item i join medication m on m.medication_id = i.medication_id
            where i.prescription_id = ? order by i.item_id""", r.get("prescription_id")));
        return list;
    }

    public List<Map<String, Object>> files(User user) { return files(user, user.ssn()); }

    public List<Map<String, Object>> files(User user, String ssn) {
        return db.q("""
            select f.file_id, f.file_type, f.original_name, f.size_bytes, f.uploaded_at, f.shared_with_insurer shared, (f.uploaded_by = ?) mine,
              exists (select 1 from file_content c where c.file_id = f.file_id) is_stored, concat(p.first_name, ' ', p.last_name) added_by
            from uploaded_file f join user_account u on u.user_id = f.uploaded_by join person p on p.ssn = u.ssn
            where f.patient_ssn = ? order by f.uploaded_at desc, f.file_id desc""", user.id(), ssn);
    }

    /* ---------- who may open a patient's record ---------- */
    /** Patients: their own. Doctors: people they treat or have a visit with. Nurses: every patient. Nobody else. */
    public boolean mayOpen(User user, String ssn) {
        return switch (user.role()) {
            case "patient" -> user.ssn().equals(ssn);
            case "doctor" -> isMyPatient(user.ssn(), ssn);
            case "nurse" -> true;
            default -> false;
        };
    }

    public void mustOpen(User user, String ssn) {
        if (!mayOpen(user, ssn)) throw new Problem(403, "You can open records only for your own patients.");
    }

    /** Writes down who opened a record. Patients opening their own are left out, and so is the same record within half an hour. */
    public void note(User user, String ssn, Long file, String action) {
        if (user.ssn().equals(ssn)) return;
        if (!action.equals("added file") && db.one("select 1 from record_access where user_id = ? and patient_ssn = ? and action = ? and file_id <=> ? and accessed_at > ?", user.id(), ssn, action, file, db.clock().minusMinutes(30).format(Db.MINUTE)) != null) return;
        db.insert("record_access", "user_id", user.id(), "patient_ssn", ssn, "file_id", file, "action", action, "accessed_at", db.now());
    }

    /** Every doctor with their clinic room and weekly hours. */
    public List<Map<String, Object>> doctors() {
        var hours = db.q("select u.user_id id, h.week_day, time_format(h.start_time, '%H:%i') start, time_format(h.end_time, '%H:%i') end from doctor_availability h join user_account u on u.ssn = h.doctor_ssn order by h.week_day");
        var list = db.q("""
            select u.user_id id, concat(p.first_name, ' ', p.last_name) name, d.specialty, d.degree, r.room_no, r.location_id
            from doctor d join person p on p.ssn = d.ssn join user_account u on u.ssn = d.ssn left join room r on r.room_id = d.room_id
            where u.is_active = 1 order by p.last_name""");
        for (var d : list) d.put("hours", hours.stream().filter(h -> h.get("id").equals(d.get("id"))).toList());
        return list;
    }

    /** The front desk sees who comes, when and to whom. Medical details stay with the patient, the doctor and the nurse. */
    public static List<Map<String, Object>> forDesk(List<Map<String, Object>> visits) {
        visits.forEach(a -> a.keySet().removeAll(List.of("reason", "diagnosis", "patient_no", "specialty", "cancellation_reason")));
        return visits;
    }

    /** Reserves the doctor's own clinic room for a visit. If something else is in that room, the front desk picks one later. */
    public static void holdRoom(Db db, long appointment) {
        var a = db.one("select a.start_time, a.end_time, d.room_id from appointment a join doctor d on d.ssn = a.doctor_ssn join room r on r.room_id = d.room_id and r.is_active = 1 where a.appointment_id = ?", appointment);
        if (a == null) return;
        db.lock("room", "room_id", a.get("room_id"));
        if (db.one("select 1 from room_reservation where room_id = ? and status = 'active' and start_time < ? and end_time > ?", a.get("room_id"), a.get("end_time"), a.get("start_time")) != null) return;
        db.insert("room_reservation", "room_id", a.get("room_id"), "appointment_id", appointment, "start_time", a.get("start_time"), "end_time", a.get("end_time"));
    }

    /** Coming visits that have no room, without medical details. */
    public List<Map<String, Object>> visitsWithoutRoom() {
        return forDesk(db.q(APPOINTMENTS + " where a.status = 'booked' and a.end_time > ? and not exists (select 1 from room_reservation v where v.appointment_id = a.appointment_id and v.status = 'active') order by a.start_time", db.now()));
    }

    /** Patients staying now, for the front desk: no reason, only who and which doctor. */
    public List<Map<String, Object>> stays(boolean withoutRoom) {
        return db.q("select m.admission_id, m.admission_date, concat(p.first_name, ' ', p.last_name) patient, concat(d.first_name, ' ', d.last_name) doctor from admission m join person p on p.ssn = m.patient_ssn join person d on d.ssn = m.admitting_doctor_ssn where m.discharge_date is null"
            + (withoutRoom ? " and not exists (select 1 from room_reservation v where v.admission_id = m.admission_id and v.status = 'active' and v.end_time > ?)" : " and ? is not null") + " order by m.admission_date, m.admission_id", db.now());
    }

    public boolean refundable(String start) { return !db.clock().isAfter(java.time.LocalDateTime.parse(start, Db.MINUTE).minusHours(REFUND_HOURS)); }

    public String doctorSsn(int id) {
        return (String) db.must("This doctor was not found.", "select d.ssn from doctor d join user_account u on u.ssn = d.ssn where u.user_id = ?", id).get("ssn");
    }

    public String patientSsn(String number) {
        return (String) db.must("This patient was not found.", "select ssn from patient where patient_no = ?", number).get("ssn");
    }

    /** P-1001 is a patient. U-25 is an account that may not have booked yet. */
    public String personSsn(String ref) {
        if (!ref.matches("U-[0-9]{1,9}")) return patientSsn(ref);
        return (String) db.must("This person was not found.", "select u.ssn from user_account u join person_role r on r.ssn = u.ssn where u.user_id = ? and r.role in ('user', 'patient')", Integer.parseInt(ref.substring(2))).get("ssn");
    }

    /** The first booking turns a user into a patient. It runs in the booking's transaction, so a failed booking changes nothing. */
    public boolean becomePatient(String ssn, Req f) {
        db.lock("person", "ssn", ssn);
        if (db.one("select 1 from patient where ssn = ?", ssn) != null) return false;
        db.q("select dept_id from department order by dept_id limit 1 for update"); // one new patient at a time gets the next number
        long number = db.count("select coalesce(max(cast(substring(patient_no, 3) as unsigned)), 1000) + 1 from patient");
        var person = db.must("This person was not found.", "select first_name, last_name, dob, sex, address, email from person where ssn = ?", ssn);
        db.run("SET @clinic_transaction_owned = 1");
        try {
            db.jdbc.update("CALL sp_create_patient(?,?,?,?,?,?,?,?,?)", ssn, person.get("first_name"), person.get("last_name"), person.get("dob"), person.get("sex"), person.get("address"), person.get("email"), "P-" + number, f.text("medical_history"));
        } finally {
            db.run("SET @clinic_transaction_owned = NULL");
        }
        emergency(ssn, f);
        policy(ssn, f.wholeOrNull("company_id"), f.text("policy_no"));
        return true;
    }

    /** Saves the first emergency contact from a form. An empty form removes it. */
    public void emergency(String ssn, Req f) {
        String name = f.text("emergency_name"), phone = f.text("emergency_phone"), relation = f.text("emergency_relation");
        if (name == null && phone == null && relation == null) phone = null;
        else if (name == null || phone == null || relation == null) throw new Problem("Fill in the name, phone and relationship of the emergency contact, or leave all three empty.");
        db.run("delete from patient_emergency_contact where patient_ssn = ? order by contact_phone limit 1", ssn);
        if (phone != null) db.insert("patient_emergency_contact", "patient_ssn", ssn, "contact_phone", phone, "contact_name", name, "relationship", relation);
    }

    /** The insurance that pays now, or null. */
    public Map<String, Object> policyOf(String ssn) { return db.one("select policy_id, company_id, company_name, policy_no from current_policy where patient_ssn = ?", ssn); }

    /** Changes the patient's insurance only to a policy already registered by an administrator.
     * Patient-entered policy numbers must never create or extend coverage records.
     * The old policy remains in history for claims that already reference it. */
    public void policy(String ssn, Integer company, String number) {
        if ((company == null) != (number == null)) throw new Problem(409, "Enter both the insurance company and the policy number, or neither.");
        var current = policyOf(ssn);
        if (company == null) {
            endPolicies(ssn, null);
            return;
        }
        var registered = db.one("""
            select policy_id from insurance_policy
            where patient_ssn = ? and company_id = ? and policy_no = ?
              and curdate() between valid_from and valid_to
            order by policy_id desc limit 1
            """, ssn, company, number);
        if (registered == null) throw new Problem(409, "This policy is not registered for this patient or is not currently valid. Ask the administrator to add or verify it.");
        if (current != null && ((Number) current.get("company_id")).intValue() == company && current.get("policy_no").equals(number)) return;

        endPolicies(ssn, ((Number) registered.get("policy_id")).intValue());
    }

    /** Ends the patient's policies that are valid today, except the one to keep. valid_to is the last day of a policy, so yesterday means it is over now. */
    private void endPolicies(String ssn, Integer keep) {
        String stuck = "The old policy started or was used today, so it can be changed from tomorrow.";
        try {
            db.run("update insurance_policy set valid_to = greatest(valid_from, curdate() - interval 1 day) where patient_ssn = ? and not (policy_id <=> ?) and curdate() between valid_from and valid_to", ssn, keep);
        } catch (org.springframework.dao.DataAccessException e) {
            // trg_policy_bu keeps the days that an approval depends on
            if (String.valueOf(e.getMostSpecificCause().getMessage()).contains("invalidate an existing approval")) throw new Problem(409, stuck);
            throw e;
        }
        var now = policyOf(ssn);
        if (!java.util.Objects.equals(now == null ? null : ((Number) now.get("policy_id")).intValue(), keep)) throw new Problem(409, stuck);
    }

    /** Today and the next ten days. */
    public List<LocalDate> bookDays() { return db.clock().toLocalDate().datesUntil(db.clock().toLocalDate().plusDays(DAYS_AHEAD + 1)).toList(); }

    /** Free half hours inside the doctor's own hours, leaving out times when the patient is busy too. */
    public List<Map<String, Object>> freeTimes(String doctorSsn, String patientSsn, List<LocalDate> days) {
        var busy = db.q("select start_time s, end_time e from appointment where status <> 'cancelled' and start_time >= ? and start_time < ? and (doctor_ssn = ? or patient_ssn = ?)",
            days.get(0).toString(), days.get(days.size() - 1).plusDays(1).toString(), doctorSsn, patientSsn == null ? "" : patientSsn);
        var hours = db.q("select week_day, time_format(start_time, '%H:%i') s, time_format(end_time, '%H:%i') e from doctor_availability where doctor_ssn = ?", doctorSsn);
        String now = db.now();
        var out = new ArrayList<Map<String, Object>>();
        for (LocalDate d : days) {
            var h = hours.stream().filter(x -> ((Number) x.get("week_day")).intValue() == weekDay(d)).findFirst().orElse(null);
            var free = h == null ? List.<String>of() : halfHours((String) h.get("s"), (String) h.get("e")).stream().filter(s -> {
                String start = d + " " + s, end = plusHalfHour(start);
                return start.compareTo(now) > 0 && busy.stream().noneMatch(b -> ((String) b.get("s")).compareTo(end) < 0 && ((String) b.get("e")).compareTo(start) > 0);
            }).toList();
            out.add(Map.of("day", d.toString(), "works", h != null, "free", free));
        }
        return out;
    }

    /** 1 for Sunday to 7 for Saturday, like MySQL. */
    public static int weekDay(LocalDate d) { return d.getDayOfWeek().getValue() % 7 + 1; }

    public static List<String> halfHours(String from, String to) {
        var out = new ArrayList<String>();
        // counted in minutes, because a LocalTime starts again at 00:00 after 23:30
        int end = java.time.LocalTime.parse(to).toSecondOfDay() / 60;
        for (int t = java.time.LocalTime.parse(from).toSecondOfDay() / 60; t + 30 <= end; t += 30) out.add(java.time.LocalTime.of(t / 60, t % 60).toString());
        return out;
    }

    public static String plusHalfHour(String t) { return java.time.LocalDateTime.parse(t, Db.MINUTE).plusMinutes(30).format(Db.MINUTE); }

    public boolean isMyPatient(String doctorSsn, String patientSsn) {
        return db.one("select 1 from treatment_relationship where doctor_ssn = ? and patient_ssn = ? union select 1 from appointment where doctor_ssn = ? and patient_ssn = ? and status <> 'cancelled'", doctorSsn, patientSsn, doctorSsn, patientSsn) != null;
    }

    /** Creates the person, phone numbers and account together. The account is a plain user until the first booking. */
    public long register(Req f) {
        String hash = Auth.hash(f.need("password")), ssn = f.need("ssn"), born = f.date("dob");
        if (born.compareTo(db.today()) > 0) throw new Problem("The birth date cannot be in the future.");
        return db.tx(() -> {
            db.insert("person", "ssn", ssn, "first_name", f.need("first_name"), "last_name", f.need("last_name"), "sex", f.need("sex"), "dob", born, "email", f.text("email"));
            db.insert("person_phone", "ssn", ssn, "phone", f.need("phone"));
            if (f.text("phone2") != null && !f.text("phone2").equals(f.text("phone"))) db.insert("person_phone", "ssn", ssn, "phone", f.text("phone2"));
            return db.insert("user_account", "ssn", ssn, "username", f.need("username").toLowerCase(), "password_hash", hash, "created_at", db.now());
        });
    }
}
