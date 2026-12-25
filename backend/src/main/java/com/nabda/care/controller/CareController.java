package com.nabda.care.controller;

import com.nabda.clinic.service.ClinicService;
import com.nabda.common.Db;
import com.nabda.common.Req;
import com.nabda.common.exception.Problem;
import com.nabda.user.service.Auth.Allow;
import com.nabda.user.service.Auth.User;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.*;

/** Medical records, treatment, prescriptions, insurance decisions, admissions and rooms. */
@RestController
@RequestMapping("/api")
public class CareController {
    private static final String NAME = "concat(p.first_name, ' ', p.last_name)";
    private final Db db;
    private final ClinicService clinic;

    public CareController(Db db, ClinicService clinic) {
        this.db = db;
        this.clinic = clinic;
    }

    /* ---------- records ---------- */
    @Allow("patient") @GetMapping("/patient/overview")
    public Map<String, Object> overview(@RequestAttribute User user) {
        var out = new LinkedHashMap<String, Object>();
        out.put("next", db.one(ClinicService.APPOINTMENTS + " where a.patient_ssn = ? and a.status = 'booked' and a.end_time > ? order by a.start_time limit 1", user.ssn(), db.now()));
        out.put("vitals", vitals(user.ssn()));
        out.put("prescriptions", clinic.prescriptions(" where t.patient_ssn = ? order by r.prescribed_date desc, r.prescription_id desc", user.ssn()));
        return out;
    }

    private List<Map<String, Object>> vitals(String ssn) {
        var v = db.q("select v.recorded_at, v.systolic_bp, v.diastolic_bp, v.heart_rate, v.temp_c, " + NAME + " nurse from vital_sign v left join person p on p.ssn = v.nurse_ssn where v.patient_ssn = ? order by v.recorded_at desc, v.vital_id desc limit 12", ssn);
        return v.reversed();
    }

    @Allow("patient") @GetMapping("/patient/record")
    public Map<String, Object> record(@RequestAttribute User user) { return details(user, user.ssn()); }

    @Allow({"doctor", "nurse"}) @GetMapping("/charts/{number}")
    public Map<String, Object> chart(@RequestAttribute User user, @PathVariable String number) {
        String ssn = clinic.patientSsn(number);
        mustBeMine(user, ssn);
        clinic.note(user, ssn, null, "opened record");
        return details(user, ssn);
    }

    private void mustBeMine(User user, String ssn) { clinic.mustOpen(user, ssn); }

    private Map<String, Object> details(User user, String ssn) {
        var out = db.one("select " + NAME + " name, p.sex, p.dob, p.email, pt.patient_no, pt.medical_history, (select group_concat(concat(e.contact_name, ' (', e.relationship, '), ', e.contact_phone) order by e.contact_phone separator '; ') from patient_emergency_contact e where e.patient_ssn = pt.ssn) emergency_contact, c.company_name from patient pt join person p on p.ssn = pt.ssn left join current_policy c on c.patient_ssn = pt.ssn where p.ssn = ?", ssn);
        out.put("phones", db.q("select phone from person_phone where ssn = ? order by phone", ssn).stream().map(x -> x.get("phone")).toList());
        out.put("vitals", vitals(ssn));
        out.put("visits", db.q("select a.start_time, a.status, a.reason, a.diagnosis, d.specialty, " + NAME + " doctor from appointment a join person p on p.ssn = a.doctor_ssn join doctor d on d.ssn = p.ssn where a.patient_ssn = ? order by a.start_time desc", ssn));
        out.put("team", db.q("select t.treatment_id, t.start_date, t.end_date, t.weekly_hours, " + NAME + " doctor, d.specialty, (t.doctor_ssn = ? and t.end_date is null) mine from treatment_relationship t join person p on p.ssn = t.doctor_ssn join doctor d on d.ssn = p.ssn where t.patient_ssn = ? order by t.start_date desc", user.ssn(), ssn));
        var stays = db.q("""
            select m.admission_id, m.admission_date, m.discharge_date, m.reason, concat(p.first_name, ' ', p.last_name) doctor,
              v.approval_id, v.status approval, coalesce(v.rejection_reason, v.approval_note) decision_note, v.decided_at,
              y.payment_id, y.status pay_status, y.method, y.amount, y.ref
            from admission m
            join person p on p.ssn = m.admitting_doctor_ssn
            left join admission_approval v on v.approval_id = (
              select x.approval_id from admission_approval x where x.admission_id = m.admission_id order by x.approval_id desc limit 1)
            left join payment_detail y on y.admission_id = m.admission_id and y.status <> 'failed'
            where m.patient_ssn = ? order by m.admission_date desc""", ssn);
        for (var st : stays) st.put("estimated_amount", clinic.stayFee((String) st.get("admission_date"), (String) st.get("discharge_date")));
        out.put("stays", stays);
        if (!user.role().equals("patient")) {
            out.put("prescriptions", clinic.prescriptions(" where t.patient_ssn = ? order by r.prescribed_date desc, r.prescription_id desc", ssn));
            out.put("files", clinic.files(user, ssn));
        }
        return out;
    }

    /* ---------- doctor ---------- */
    @Allow("doctor") @GetMapping("/doctor/schedule")
    public Map<String, Object> schedule(@RequestAttribute User user, @RequestParam LocalDate day) {
        String next = day.plusDays(1).toString();
        return Map.of("day", db.q(ClinicService.APPOINTMENTS + " where a.doctor_ssn = ? and a.start_time >= ? and a.start_time < ? order by a.start_time", user.ssn(), day.toString(), next),
            "later", db.q(ClinicService.APPOINTMENTS + " where a.doctor_ssn = ? and a.status = 'booked' and a.start_time >= ? order by a.start_time limit 8", user.ssn(), next));
    }

    @Allow("doctor") @GetMapping("/doctor/patients")
    public List<Map<String, Object>> doctorPatients(@RequestAttribute User user) {
        return db.q("select t.treatment_id, t.start_date, t.end_date, t.weekly_hours, " + NAME + " patient, pt.patient_no, p.dob, (select count(*) from treatment_relationship x where x.patient_ssn = t.patient_ssn and (x.end_date is null or x.end_date >= ?)) team from treatment_relationship t join person p on p.ssn = t.patient_ssn join patient pt on pt.ssn = p.ssn where t.doctor_ssn = ? order by t.end_date is not null, p.last_name", db.today(), user.ssn());
    }

    @Allow({"doctor", "patient"}) @GetMapping("/prescriptions")
    public List<Map<String, Object>> prescriptions(@RequestAttribute User user) {
        return clinic.prescriptions(" where " + (user.role().equals("doctor") ? "t.doctor_ssn" : "t.patient_ssn") + " = ? order by r.prescribed_date desc, r.prescription_id desc", user.ssn());
    }

    @Allow("doctor") @PostMapping("/treatments/{id}")
    public void editTreatment(@RequestAttribute User user, @PathVariable int id, @RequestBody Map<String, Object> body) {
        Req f = Req.of(body);
        db.must("This treatment was not found.", "select 1 from treatment_relationship where treatment_id = ? and doctor_ssn = ?", id, user.ssn());
        db.run("update treatment_relationship set weekly_hours = ?, end_date = ? where treatment_id = ?", f.number("weekly_hours"), f.dateOrNull("end_date"), id);
    }

    /** What the prescription form needs to know about the patient. */
    @Allow("doctor") @GetMapping("/charts/{number}/prescribe")
    public Map<String, Object> prescribeForm(@RequestAttribute User user, @PathVariable String number) {
        String patient = clinic.patientSsn(number);
        mustBeMine(user, patient);
        var t = db.one("select " + NAME + " name, c.company_name from person p left join current_policy c on c.patient_ssn = p.ssn where p.ssn = ?", patient);
        t.put("medicines", medicines());
        return t;
    }

    @Allow("doctor") @PostMapping("/charts/{number}/prescriptions")
    public Map<String, Object> prescribe(@RequestAttribute User user, @PathVariable String number, @RequestBody Map<String, Object> body) {
        if (!(body.get("items") instanceof List<?> items) || items.isEmpty()) throw new Problem("Add at least one medicine.");
        String patient = clinic.patientSsn(number);
        mustBeMine(user, patient);
        return db.tx(() -> Map.of("approval", prescribe(user, treatmentOf(user, patient), null, items, Req.of(body).text("notes"))));
    }

    /** The open treatment of this doctor and patient. The first prescription starts it. */
    private long treatmentOf(User user, String patient) {
        db.lock("patient", "ssn", patient);
        var t = db.one("select treatment_id from treatment_relationship where patient_ssn = ? and doctor_ssn = ? and end_date is null order by treatment_id desc limit 1", patient, user.ssn());
        return t != null ? ((Number) t.get("treatment_id")).longValue() : db.insert("treatment_relationship", "patient_ssn", patient, "doctor_ssn", user.ssn(), "start_date", db.today(), "weekly_hours", 0.5);
    }

    /** Saves the medicines and asks the insurance company, if there is one. Runs inside the caller's transaction. */
    private boolean prescribe(User user, long id, Integer visit, List<?> items, String notes) {
        if (items.size() > 20) throw new Problem("Add at most 20 medicines.");
            var t = db.must("This treatment was not found.", "select t.patient_ssn from treatment_relationship t where t.treatment_id = ? and t.doctor_ssn = ? and t.end_date is null", id, user.ssn());
            var stay = db.one("select admission_id from admission where patient_ssn = ? and discharge_date is null", t.get("patient_ssn"));
            long rx = db.insert("prescription", "treatment_id", id, "admission_id", stay == null ? null : stay.get("admission_id"), "appointment_id", visit, "prescribed_date", db.today(), "notes", notes);
            for (Object o : items) {
                if (!(o instanceof Map<?, ?> m)) throw new Problem("Check the medicines.");
                var line = new LinkedHashMap<String, Object>();
                m.forEach((k, v) -> line.put(String.valueOf(k), v));
                Req i = Req.of(line);
                db.insert("prescription_item", "prescription_id", rx, "medication_id", i.whole("medicine"), "dose_amount", i.number("dose"), "dose_unit", i.need("unit"), "frequency_per_day", i.whole("times_per_day"), "start_date", i.date("start_date"), "end_date", i.dateOrNull("end_date"));
            }
            var policy = clinic.policyOf((String) t.get("patient_ssn"));
            if (policy != null) db.insert("prescription_approval", "prescription_id", rx, "policy_id", policy.get("policy_id"), "requested_at", db.now());
            return policy != null;
    }

    /** Ends a visit: what the doctor found and, if needed, the medicines. The patient sees both straight away. */
    @Allow("doctor") @PostMapping("/appointments/{id}/complete")
    public Map<String, Object> complete(@RequestAttribute User user, @PathVariable int id, @RequestBody Map<String, Object> body) {
        Req f = Req.of(body);
        String diagnosis = f.need("diagnosis"), tomorrow = db.clock().toLocalDate().plusDays(1).toString();
        List<?> items = body.get("items") instanceof List<?> l ? l : List.of();
        return db.tx(() -> {
            var a = db.one("select patient_ssn from appointment where appointment_id = ? and doctor_ssn = ? and status = 'booked' and start_time < ? for update", id, user.ssn(), tomorrow);
            if (a == null) throw new Problem(409, "This visit cannot be completed now.");
            db.run("update appointment set status = 'completed', diagnosis = ? where appointment_id = ?", diagnosis, id);
            if (items.isEmpty()) return Map.of("prescribed", false);
            return Map.of("prescribed", true, "approval", prescribe(user, treatmentOf(user, (String) a.get("patient_ssn")), id, items, f.text("notes")));
        });
    }

    @Allow("doctor") @GetMapping("/medicines")
    public List<Map<String, Object>> medicines() { return db.q("select medication_id, concat(generic_name, ' ', strength, ' ', form) name from medication order by generic_name"); }

    /* ---------- the doctor's own hours ---------- */
    @Allow("doctor") @GetMapping("/doctor/hours")
    public List<Map<String, Object>> hours(@RequestAttribute User user) { return db.q("select week_day, time_format(start_time, '%H:%i') start, time_format(end_time, '%H:%i') end from doctor_availability where doctor_ssn = ? order by week_day", user.ssn()); }

    @Allow("doctor") @PostMapping("/doctor/hours")
    public void saveHours(@RequestAttribute User user, @RequestBody Map<String, Object> body) {
        if (!(body.get("days") instanceof List<?> days) || days.size() > 7) throw new Problem("Check the days.");
        db.tx(() -> {
            db.lock("doctor", "ssn", user.ssn());
            db.run("delete from doctor_availability where doctor_ssn = ?", user.ssn());
            for (Object o : days) {
                if (!(o instanceof Map<?, ?> m)) throw new Problem("Check the days.");
                var line = new LinkedHashMap<String, Object>();
                m.forEach((k, v) -> line.put(String.valueOf(k), v));
                Req d = Req.of(line);
                String from = d.need("start"), to = d.need("end");
                if (!from.matches("([01][0-9]|2[0-3]):[03]0") || !to.matches("([01][0-9]|2[0-3]):[03]0")) throw new Problem("Use full or half hours.");
                db.insert("doctor_availability", "doctor_ssn", user.ssn(), "week_day", d.whole("week_day"), "start_time", from, "end_time", to);
            }
            return null;
        });
    }

    /* ---------- insurance officer ---------- */
    private Map<String, Object> company(User user) { return db.one("select c.company_id, c.company_name from insurance_officer o join insurance_company c on c.company_id = o.company_id where o.ssn = ?", user.ssn()); }

    @Allow("officer") @GetMapping("/approvals")
    public Map<String, Object> approvals(@RequestAttribute User user) {
        var c = company(user);
        return Map.of("company", c.get("company_name"), "list", clinic.prescriptions(" where pl.company_id = ? order by v.status = 'pending' desc, v.requested_at desc", c.get("company_id")));
    }

    @Allow("officer") @PostMapping("/approvals/{id}/decide")
    void decide(@RequestAttribute User user, @PathVariable int id, @RequestBody Map<String, Object> body) {
        Req f = Req.of(body);
        String to = f.oneOf("status", "approved", "rejected"), note = to.equals("rejected") ? f.need("reason") : f.text("reason");
        boolean mine = db.one("select 1 from prescription_approval v join insurance_policy pl on pl.policy_id = v.policy_id where v.approval_id = ? and pl.company_id = ?", id, company(user).get("company_id")) != null, no = to.equals("rejected");
        int n = mine ? db.run("update prescription_approval set status = ?, decided_by = ?, decided_at = ?, rejection_reason = ?, approval_note = ? where approval_id = ? and status = 'pending'", to, user.ssn(), db.now(), no ? note : null, no ? null : note, id) : 0;
        if (n == 0) throw new Problem(409, "This prescription is not waiting for your decision.");
    }

    @Allow("officer") @GetMapping("/admission-approvals")
    public Map<String, Object> admissionApprovals(@RequestAttribute User user) {
        var c = company(user);
        return Map.of("company", c.get("company_name"), "list", clinic.admissionApprovals(" where pl.company_id = ? order by v.status = 'pending' desc, v.requested_at desc", c.get("company_id")));
    }

    @Allow("officer") @PostMapping("/admission-approvals/{id}/decide")
    void decideAdmission(@RequestAttribute User user, @PathVariable int id, @RequestBody Map<String, Object> body) {
        Req f = Req.of(body);
        String to = f.oneOf("status", "approved", "rejected"), note = to.equals("rejected") ? f.need("reason") : f.text("reason");
        boolean mine = db.one("select 1 from admission_approval v join insurance_policy pl on pl.policy_id = v.policy_id where v.approval_id = ? and pl.company_id = ?", id, company(user).get("company_id")) != null, no = to.equals("rejected");
        int n = mine ? db.run("update admission_approval set status = ?, decided_by = ?, decided_at = ?, rejection_reason = ?, approval_note = ? where approval_id = ? and status = 'pending'", to, user.ssn(), db.now(), no ? note : null, no ? null : note, id) : 0;
        if (n == 0) throw new Problem(409, "This hospital stay is not waiting for your decision.");
    }

    @Allow("officer") @GetMapping("/members")
    public Map<String, Object> members(@RequestAttribute User user) {
        var c = company(user);
        return Map.of("company", c.get("company_name"), "list", db.q("select pt.patient_no, c.policy_no, " + NAME + " patient, count(v.approval_id) total, coalesce(sum(v.status = 'approved'), 0) approved, coalesce(sum(v.status = 'rejected'), 0) rejected from current_policy c join patient pt on pt.ssn = c.patient_ssn join person p on p.ssn = pt.ssn left join treatment_relationship t on t.patient_ssn = pt.ssn left join prescription r on r.treatment_id = t.treatment_id left join prescription_approval v on v.prescription_id = r.prescription_id where c.company_id = ? group by pt.ssn, c.policy_no order by p.last_name", c.get("company_id")));
    }

    /* ---------- nurse ---------- */
    public static final String WARD = """
        select pt.patient_no, concat(p.first_name, ' ', p.last_name) patient, p.dob, m.reason, concat(d.first_name, ' ', d.last_name) doctor,
          (select r.room_no from room_reservation v join room r on r.room_id = v.room_id where v.admission_id = m.admission_id and v.status = 'active' order by v.start_time desc limit 1) room_no,
          v.systolic_bp, v.diastolic_bp, v.heart_rate, v.temp_c, v.recorded_at
        from admission m join person p on p.ssn = m.patient_ssn join patient pt on pt.ssn = p.ssn join person d on d.ssn = m.admitting_doctor_ssn
        left join vital_sign v on v.vital_id = (select x.vital_id from vital_sign x where x.patient_ssn = m.patient_ssn order by x.recorded_at desc, x.vital_id desc limit 1)
        where m.discharge_date is null order by room_no""";

    @Allow("nurse") @GetMapping("/ward")
    public List<Map<String, Object>> ward() { return db.q(WARD); }

    /** Every patient. The ones staying now or visiting today come first. */
    @Allow("nurse") @GetMapping("/nurse/patients")
    public List<Map<String, Object>> nursePatients() {
        return db.q("select x.*, (select max(v.recorded_at) from vital_sign v where v.patient_ssn = x.ssn) last from (select pt.ssn, pt.patient_no, " + NAME + " patient, p.dob, p.last_name, "
            + "exists (select 1 from admission m where m.patient_ssn = pt.ssn and m.discharge_date is null) staying, (select min(a.start_time) from appointment a where a.patient_ssn = pt.ssn and a.status <> 'cancelled' and a.start_time >= ? and a.start_time < ?) visit "
            + "from patient pt join person p on p.ssn = pt.ssn) x order by x.visit is null, x.visit, not x.staying, x.last_name", db.today(), db.clock().toLocalDate().plusDays(1).toString()).stream().peek(r -> r.remove("ssn")).toList();
    }

    @Allow("nurse") @PostMapping("/charts/{number}/vitals")
    public void addVitals(@RequestAttribute User user, @PathVariable String number, @RequestBody Map<String, Object> body) {
        Req f = Req.of(body);
        String patient = clinic.patientSsn(number);
        mustBeMine(user, patient);
        db.insert("vital_sign", "patient_ssn", patient, "nurse_ssn", user.ssn(), "recorded_at", db.now(), "systolic_bp", f.whole("systolic_bp"), "diastolic_bp", f.whole("diastolic_bp"), "heart_rate", f.whole("heart_rate"), "temp_c", f.number("temp_c"));
    }

    /* ---------- admissions: the doctor admits, then the front desk reserves the room ---------- */
    @Allow("doctor") @PostMapping("/charts/{number}/admit")
    public Map<String, Object> admit(@RequestAttribute User user, @PathVariable String number, @RequestBody Map<String, Object> body) {
        Req f = Req.of(body);
        String patient = clinic.patientSsn(number);
        mustBeMine(user, patient);
        return db.tx(() -> {
            db.lock("patient", "ssn", patient);
            long id = db.insert("admission", "patient_ssn", patient, "admitting_doctor_ssn", user.ssn(), "admission_date", db.now(), "reason", f.need("reason"));
            var policy = clinic.policyOf(patient);
            if (policy != null) db.insert("admission_approval", "admission_id", id, "policy_id", policy.get("policy_id"), "requested_at", db.now());
            return Map.of("admission_id", id, "approval", policy != null);
        });
    }

    @Allow("doctor") @PostMapping("/admissions/{id}/request-approval")
    public void requestStayApproval(@RequestAttribute User user, @PathVariable int id) {
        db.tx(() -> {
            var m = db.must("This stay was not found.", "select patient_ssn from admission where admission_id = ? for update", id);
            String patient = (String) m.get("patient_ssn");
            mustBeMine(user, patient);
            if (db.one("select 1 from admission_approval where admission_id = ? and status in ('pending', 'approved')", id) != null)
                throw new Problem(409, "This stay already has a pending or approved insurance request.");
            var policy = clinic.policyOf(patient);
            if (policy == null) throw new Problem(409, "This patient has no active insurance policy.");
            return db.insert("admission_approval", "admission_id", id, "policy_id", policy.get("policy_id"), "requested_at", db.now());
        });
    }

    @Allow("doctor") @PostMapping("/admissions/{id}/discharge")
    public void discharge(@RequestAttribute User user, @PathVariable int id) {
        db.tx(() -> {
            var m = db.must("This stay was not found.", "select patient_ssn, discharge_date from admission where admission_id = ? for update", id);
            mustBeMine(user, (String) m.get("patient_ssn"));
            if (m.get("discharge_date") != null) throw new Problem(409, "This patient is already discharged.");
            String now = db.now();
            db.run("update admission set discharge_date = ? where admission_id = ?", now, id);
            db.run("update room_reservation set status = 'cancelled' where admission_id = ? and start_time >= ?", id, now);
            db.run("update room_reservation set end_time = ? where admission_id = ? and status = 'active' and end_time > ?", now, id, now);
            return null;
        });
    }

    /* ---------- rooms: only the receptionist reserves and cancels ---------- */
    @Allow({"doctor", "nurse", "receptionist"}) @GetMapping("/rooms")
    public Map<String, Object> rooms(@RequestAttribute User user, @RequestParam LocalDate day) {
        return Map.of("rooms", db.q("select r.room_id, r.room_no, r.room_type, r.capacity, r.is_active, r.location_id, l.building from room r join department_location l on l.location_id = r.location_id order by l.location_id, r.room_no"),
            "reservations", db.q("""
                select v.reservation_id, v.room_id, v.admission_id, v.start_time, v.end_time, concat(d.first_name, ' ', d.last_name) doctor, (v.end_time > ?) current,
                  concat(p.first_name, ' ', p.last_name) patient
                from room_reservation v
                left join appointment a on a.appointment_id = v.appointment_id left join admission m on m.admission_id = v.admission_id
                join person d on d.ssn = coalesce(a.doctor_ssn, m.admitting_doctor_ssn)
                join person p on p.ssn = coalesce(a.patient_ssn, m.patient_ssn)
                where v.status = 'active' and v.start_time < ? and v.end_time > ? order by v.start_time""", db.now(), day + " 20:00", day + " 08:00"));
    }

    /** Visits that still need a room, and patients who are staying. */
    @Allow("receptionist") @GetMapping("/reservations/options")
    public Map<String, Object> reserveOptions() {
        return Map.of("visits", clinic.visitsWithoutRoom(), "stays", clinic.stays(false),
            "rooms", db.q("select r.room_id, r.room_no, r.room_type, r.location_id, l.building from room r join department_location l on l.location_id = r.location_id where r.is_active = 1 order by r.location_id, r.room_no"));
    }

    @Allow("receptionist") @PostMapping("/reservations")
    public void reserve(@RequestBody Map<String, Object> body) {
        Req f = Req.of(body);
        Integer visit = f.wholeOrNull("appointment_id"), stay = f.wholeOrNull("admission_id");
        if ((visit == null) == (stay == null)) throw new Problem("Choose a visit or a hospital stay.");
        int room = f.whole("room");
        String start = f.time("start_time"), end = f.time("end_time");
        if (end.compareTo(db.now()) <= 0) throw new Problem("Choose a time in the future.");
        db.tx(() -> {
            var of = visit != null ? db.must("Choose a booked visit.", "select start_time from appointment where appointment_id = ? and status = 'booked' for update", visit)
                : db.must("Choose a patient who is staying.", "select admission_date start_time from admission where admission_id = ? and discharge_date is null for update", stay);
            if (visit != null && db.one("select 1 from room_reservation where appointment_id = ? and status = 'active'", visit) != null) throw new Problem(409, "This visit already has a room. Cancel that reservation first.");
            db.lock("room", "room_id", room);
            // a room for a stay cannot start before the patient came in
            String came = (String) of.get("start_time"), from = stay != null && came.compareTo(start) > 0 ? came : start;
            return db.insert("room_reservation", "room_id", room, "appointment_id", visit, "admission_id", stay, "start_time", from, "end_time", end);
        });
    }

    @Allow("receptionist") @PostMapping("/reservations/{id}/cancel")
    public void cancelReservation(@PathVariable int id) {
        if (db.run("update room_reservation set status = 'cancelled' where reservation_id = ? and status = 'active' and end_time > ?", id, db.now()) == 0) throw new Problem(409, "This reservation is already over or cancelled.");
    }
}
