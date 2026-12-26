package com.nabda.visit.controller;

import com.nabda.clinic.service.ClinicService;
import com.nabda.common.Db;
import com.nabda.common.Req;
import com.nabda.common.exception.Problem;
import com.nabda.user.service.Auth;
import com.nabda.user.service.Auth.Allow;
import com.nabda.user.service.Auth.User;
import jakarta.servlet.http.HttpServletResponse;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.*;

/** Appointments, payments, refunds, front desk and messages. */
@RestController
@RequestMapping("/api")
public class VisitController {
    private final Db db;
    private final ClinicService clinic;
    private final Auth auth;

    public VisitController(Db db, ClinicService clinic, Auth auth) {
        this.db = db;
        this.clinic = clinic;
        this.auth = auth;
    }

    /* ---------- appointments ---------- */
    @Allow("patient") @GetMapping("/patient/appointments")
    public List<Map<String, Object>> mine(@RequestAttribute User user) {
        var list = db.q(ClinicService.APPOINTMENTS + " where a.patient_ssn = ? order by a.start_time desc", user.ssn());
        var medicines = clinic.prescriptions(" where t.patient_ssn = ? and r.appointment_id is not null", user.ssn());
        var refunds = db.q("select y.appointment_id, if(f.refund_status = 'processed', 'completed', f.refund_status) refund_status from refund f join payment y on y.payment_id = f.payment_id join appointment a on a.appointment_id = y.appointment_id where a.patient_ssn = ? order by f.refund_id", user.ssn());
        for (var a : list) {
            a.put("refundable", a.get("status").equals("booked") && clinic.refundable((String) a.get("start_time")));
            a.put("prescriptions", medicines.stream().filter(r -> r.get("appointment_id").equals(a.get("appointment_id"))).toList());
            for (var f : refunds) if (f.get("appointment_id").equals(a.get("appointment_id"))) a.put("refund_status", f.get("refund_status"));
        }
        return list;
    }

    @Allow("receptionist") @GetMapping("/desk")
    public List<Map<String, Object>> desk(@RequestParam LocalDate day) {
        var list = db.q(ClinicService.APPOINTMENTS + " where a.start_time >= ? and a.start_time < ? order by a.start_time", day.toString(), day.plusDays(1).toString());
        return ClinicService.forDesk(list);
    }

    /** Patients confirm a visit by choosing how to pay, so the record, the visit and the payment are saved together or not at all. */
    @Allow({"user", "patient", "receptionist"}) @PostMapping("/appointments")
    public Map<String, Object> book(@RequestAttribute User user, @RequestBody Map<String, Object> body, HttpServletResponse response) {
        Req f = Req.of(body);
        boolean desk = user.role().equals("receptionist");
        String patient = desk ? clinic.personSsn(f.need("patient")) : user.ssn();
        String doctor = clinic.doctorSsn(f.whole("doctor"));
        LocalDate day = LocalDate.parse(f.date("day"));
        String time = f.need("time"), start = day + " " + time;
        if (!clinic.bookDays().contains(day)) throw new Problem("Choose a day in the next " + ClinicService.DAYS_AHEAD + " days.");
        String method = desk ? null : f.oneOf("method", "card", "cash", "wallet", "insurance");
        var out = db.tx(() -> {
            boolean first = clinic.becomePatient(patient, desk ? Req.of(null) : f); // the desk does not enter medical details
            db.lock("doctor", "ssn", doctor);
            db.lock("patient", "ssn", patient);
            if (!((List<?>) clinic.freeTimes(doctor, patient, List.of(day)).get(0).get("free")).contains(time)) throw new Problem(409, "That time is no longer free. Choose another time.");
            Object place = db.one("select coalesce((select r.location_id from doctor d join room r on r.room_id = d.room_id where d.ssn = ?), (select min(location_id) from department_location)) id", doctor).get("id");
            long id = db.insert("appointment", "patient_ssn", patient, "doctor_ssn", doctor, "location_id", place, "start_time", start, "end_time", ClinicService.plusHalfHour(start), "status", "booked", "reason", desk ? null : f.text("reason"));
            ClinicService.holdRoom(db, id);
            var r = new HashMap<String, Object>(Map.of("first", first, "id", id, "start_time", start));
            if (method != null) r.put("payment", charge(user, id, null, ClinicService.FEE, patient, method, f));
            return r;
        });
        if (user.role().equals("user")) {
            User now = auth.load(user.id(), "patient");
            auth.start(response, now);
            out.put("user", now.show());
        }
        return out;
    }

    /** Locks the appointment, and lets patients touch only their own. */
    private Map<String, Object> appointment(User user, int id) {
        var a = db.must("This visit was not found.", "select * from appointment where appointment_id = ? for update", id);
        if (user.role().equals("patient") && !a.get("patient_ssn").equals(user.ssn())) throw new Problem(404, "This visit was not found.");
        return a;
    }

    @Allow("patient") @PostMapping("/appointments/{id}/reschedule")
    public Map<String, Object> reschedule(@RequestAttribute User user, @PathVariable int id, @RequestBody Map<String, Object> body) {
        Req f = Req.of(body);
        LocalDate day = LocalDate.parse(f.date("day"));
        String time = f.need("time");
        if (!time.matches("(?:[01][0-9]|2[0-3]):[0-5][0-9]")) throw new Problem("Choose a valid appointment time.");
        String start = day + " " + time, end = ClinicService.plusHalfHour(start);
        if (!clinic.bookDays().contains(day) || start.compareTo(db.now()) <= 0)
            throw new Problem("Choose a future time within the next " + ClinicService.DAYS_AHEAD + " days.");
        return db.tx(() -> {
            var a = appointment(user, id);
            if (!"booked".equals(a.get("status")) || ((String) a.get("start_time")).compareTo(db.now()) <= 0)
                throw new Problem(409, "Only a future booked visit can be rescheduled.");
            String doctor = (String) a.get("doctor_ssn"), patient = (String) a.get("patient_ssn");
            db.lock("doctor", "ssn", doctor); db.lock("patient", "ssn", patient);
            var hours = db.one("select start_time, end_time from doctor_availability where doctor_ssn = ? and week_day = ?", doctor, ClinicService.weekDay(day));
            if (hours == null || !ClinicService.halfHours(((String) hours.get("start_time")).substring(0, 5), ((String) hours.get("end_time")).substring(0, 5)).contains(time))
                throw new Problem(409, "The doctor is not available at that time.");
            if (db.one("select 1 from appointment where appointment_id <> ? and status <> 'cancelled' and start_time < ? and end_time > ? and (doctor_ssn = ? or patient_ssn = ?)", id, end, start, doctor, patient) != null)
                throw new Problem(409, "That time conflicts with another visit. Choose another time.");
            db.run("update appointment set start_time = ?, end_time = ? where appointment_id = ?", start, end, id);
            db.run("update room_reservation set start_time = ?, end_time = ? where appointment_id = ? and status = 'active'", start, end, id);
            return Map.of("appointment_id", id, "start_time", start, "end_time", end);
        });
    }

    @Allow({ "patient", "receptionist" }) @PostMapping("/appointments/{id}/cancel")
    public Map<String, Object> cancel(@RequestAttribute User user, @PathVariable int id, @RequestBody Map<String, Object> body) {
        String reason = Req.of(body).need("reason");
        return db.tx(() -> {
            var a = appointment(user, id);
            if (!a.get("status").equals("booked") || ((String) a.get("start_time")).compareTo(db.now()) <= 0) throw new Problem(409, "Only a visit that has not started can be cancelled.");
            // the trigger releases the room and may add the cancellation row; who, when and why are saved here
            db.run("update appointment set status = 'cancelled' where appointment_id = ?", id);
            db.run("insert into appointment_cancellation (appointment_id, cancelled_by, cancelled_at, reason) values (?, ?, ?, ?) on duplicate key update cancelled_by = values(cancelled_by), cancelled_at = values(cancelled_at), reason = values(reason)", id, user.id(), db.now(), reason);
            var y = db.one("select payment_id, amount, method from payment_detail where appointment_id = ? and status = 'paid'", id);
            if (y == null) return Map.of("refund", "none");
            if (!clinic.refundable((String) a.get("start_time"))) return Map.of("refund", "late");
            boolean cash = y.get("method").equals("cash"); // cash is handed back at the desk, everything else goes back at once
            db.insert("refund", "payment_id", y.get("payment_id"), "refund_amount", y.get("amount"), "refund_status", cash ? "requested" : "processed", "requested_at", db.now(), "processed_at", cash ? null : db.now());
            return Map.of("refund", cash ? "desk" : "returned", "amount", y.get("amount"));
        });
    }

    /* ---------- payments ---------- */
    @Allow({"patient", "receptionist"}) @PostMapping("/appointments/{id}/pay")
    public Map<String, Object> pay(@RequestAttribute User user, @PathVariable int id, @RequestBody Map<String, Object> body) {
        Req f = Req.of(body);
        String method = f.oneOf("method", "card", "cash", "wallet", "insurance");
        return db.tx(() -> {
            var a = appointment(user, id);
            if (!a.get("status").equals("booked")) throw new Problem(409, "Only a booked visit can be paid.");
            return charge(user, (long) id, null, ClinicService.FEE, (String) a.get("patient_ssn"), method, f);
        });
    }

    /** Hospital stays waiting for payment or with payment details, without medical reason or insurer name. */
    @Allow("receptionist") @GetMapping("/stays/billing")
    public List<Map<String, Object>> stayBilling() {
        var list = db.q("""
            select m.admission_id, m.admission_date, m.discharge_date,
              concat(pp.first_name, ' ', pp.last_name) patient,
              concat(dp.first_name, ' ', dp.last_name) doctor,
              y.payment_id, y.status pay_status, y.method, y.amount, y.ref,
              exists (select 1 from admission_approval a join current_policy c on c.policy_id = a.policy_id
                      where a.admission_id = m.admission_id and a.status = 'approved') approval_ready
            from admission m
            join person pp on pp.ssn = m.patient_ssn
            join person dp on dp.ssn = m.admitting_doctor_ssn
            left join payment_detail y on y.admission_id = m.admission_id and y.status <> 'failed'
            order by y.payment_id is not null, y.status = 'pending' desc, m.admission_date desc""");
        for (var st : list) {
            st.put("days", clinic.stayDays((String) st.get("admission_date"), (String) st.get("discharge_date")));
            if (st.get("amount") == null) st.put("amount", clinic.stayFee((String) st.get("admission_date"), (String) st.get("discharge_date")));
        }
        return list;
    }

    @Allow({"patient", "receptionist"}) @GetMapping("/admissions/{id}/insurer")
    public Map<String, Object> stayInsurer(@RequestAttribute User user, @PathVariable int id) {
        var r = db.must("This stay was not found.", """
            select m.admission_id, c.policy_id, c.company_name,
              exists (select 1 from admission_approval a where a.admission_id = m.admission_id and a.policy_id = c.policy_id and a.status = 'approved') approved
            from admission m left join current_policy c on c.patient_ssn = m.patient_ssn
            where m.admission_id = ? and (? <> 'patient' or m.patient_ssn = ?)""", id, user.role(), user.ssn());
        boolean insured = r.get("company_name") != null;
        boolean approved = insured && ((Number) r.get("approved")).intValue() > 0;
        var out = new HashMap<String, Object>();
        out.put("insured", insured);
        out.put("approved", approved);
        if (!user.role().equals("receptionist")) out.put("company_name", r.get("company_name"));
        return out;
    }

    @Allow({"patient", "receptionist"}) @PostMapping("/admissions/{id}/pay")
    public Map<String, Object> payStay(@RequestAttribute User user, @PathVariable int id, @RequestBody Map<String, Object> body) {
        Req f = Req.of(body);
        String method = f.oneOf("method", "card", "cash", "wallet", "insurance");
        return db.tx(() -> {
            var m = db.must("This stay was not found.", "select patient_ssn, admission_date, discharge_date from admission where admission_id = ? for update", id);
            if (user.role().equals("patient") && !m.get("patient_ssn").equals(user.ssn())) throw new Problem(404, "This stay was not found.");
            int amount = clinic.stayFee((String) m.get("admission_date"), (String) m.get("discharge_date"));
            return charge(user, null, (long) id, amount, (String) m.get("patient_ssn"), method, f);
        });
    }

    /** One payment for one visit or hospital stay. Runs inside the caller's transaction. */
    private Map<String, Object> charge(User user, Long visit, Long admission, int amount, String patient, String method, Req f) {
        boolean wait = method.equals("cash") && !user.role().equals("receptionist"); // the desk confirms cash
        Map<String, Object> policy = null;
        if (method.equals("insurance")) {
            if (user.ssn().equals(patient) && f.text("company_id") != null) clinic.policy(patient, f.whole("company_id"), f.text("policy_no"));
            policy = clinic.policyOf(patient);
            if (policy == null) throw new Problem("Choose the insurance company and enter the policy number.");
            if (admission != null && db.one("select 1 from admission_approval where admission_id = ? and policy_id = ? and status = 'approved'", admission, policy.get("policy_id")) == null)
                throw new Problem(409, "Insurance approval is required before paying for a hospital stay with insurance.");
        }
        String last4 = method.equals("card") ? f.need("last4") : "";
        if (method.equals("card") && !last4.matches("[0-9]{4}")) throw new Problem("Enter the last 4 digits of the card.");
        String provider = method.equals("wallet") ? f.oneOf("provider", "Vodafone Cash", "Orange Cash", "Etisalat Cash", "WE Pay") : null;
        String walletPhone = method.equals("wallet") ? f.need("wallet_phone") : null;
        if (method.equals("wallet") && !walletPhone.matches("01[0125][0-9]{8}")) throw new Problem("Enter a valid Egyptian mobile wallet number.");
        if (visit != null && db.one("select 1 from payment where appointment_id = ? and status <> 'failed'", visit) != null) throw new Problem(409, "This visit already has a payment.");
        if (admission != null && db.one("select 1 from payment where admission_id = ? and status <> 'failed'", admission) != null) throw new Problem(409, "This hospital stay already has a payment.");
        String ref = switch (method) { case "cash" -> "R-"; case "card" -> "TXN-"; case "wallet" -> "WAL-"; default -> "CL-"; } + System.currentTimeMillis();
        int pay;
        if (wait) {
            // Patient cash remains pending until the receptionist records receipt; no cash subtype exists yet.
            pay = (int) db.insert("payment", visit != null ? "appointment_id" : "admission_id", visit != null ? visit : admission, "amount", amount);
        } else {
            final String receipt = method.equals("cash") ? ref : null;
            final String claim = method.equals("insurance") ? ref : null;
            final String txn = method.equals("card") || method.equals("wallet") ? ref : null;
            final String receivedBy = method.equals("cash") ? user.ssn() : null;
            final String cardType = method.equals("card") ? "card" : null;
            final String providerValue = provider;
            final String phoneValue = walletPhone;
            final Integer policyId = policy == null ? null : ((Number) policy.get("policy_id")).intValue();
            db.run("SET @clinic_transaction_owned = 1");
            try {
                pay = db.jdbc.execute("{call sp_create_payment(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)}", (org.springframework.jdbc.core.CallableStatementCallback<Integer>) cs -> {
                    cs.setObject(1, visit); cs.setObject(2, admission); cs.setBigDecimal(3, java.math.BigDecimal.valueOf(amount));
                    cs.setString(4, "paid"); cs.setString(5, method); cs.setString(6, receipt); cs.setString(7, receivedBy);
                    cs.setString(8, cardType); cs.setString(9, last4.isEmpty() ? null : last4); cs.setString(10, providerValue);
                    cs.setString(11, phoneValue); cs.setString(12, txn); cs.setObject(13, policyId); cs.setString(14, claim);
                    cs.registerOutParameter(15, java.sql.Types.INTEGER); cs.execute(); return cs.getInt(15);
                });
            } finally {
                db.run("SET @clinic_transaction_owned = NULL");
            }
        }
        var result = new HashMap<String, Object>(); result.put("pending", wait); result.put("ref", ref); result.put("method", method); result.put("amount", amount); if (provider != null) result.put("provider", provider); return result;
    }

    @Allow("receptionist") @PostMapping("/payments/{id}/received")
    public void received(@RequestAttribute User user, @PathVariable int id) {
        db.tx(() -> {
            if (db.one("select 1 from payment y left join appointment a on a.appointment_id = y.appointment_id where y.payment_id = ? and y.status = 'pending' and (y.admission_id is not null or a.status <> 'cancelled') for update", id) == null) throw new Problem(409, "This payment is not waiting for cash.");
            db.insert("cash_payment", "payment_id", id, "receipt_no", "R-" + (20000 + id), "received_by_ssn", user.ssn());
            return db.run("update payment set status = 'paid', paid_at = ? where payment_id = ?", db.now(), id);
        });
    }

    @Allow("patient") @GetMapping("/patient/payments")
    public List<Map<String, Object>> payments(@RequestAttribute User user) {
        return db.q("""
            select y.payment_id, y.amount, y.method, y.status,
              if(y.admission_id is not null, 'stay', 'visit') kind,
              coalesce(a.start_time, m.admission_date) start_time, a.status appt_status,
              concat(dp.first_name, ' ', dp.last_name) doctor,
              y.ref,
              (select sum(f.refund_amount) from refund f where f.payment_id = y.payment_id and f.refund_status <> 'rejected') refunded,
              (select if(f.refund_status = 'processed', 'completed', f.refund_status) from refund f where f.payment_id = y.payment_id order by f.refund_id desc limit 1) refund_status
            from payment_detail y
            left join appointment a on a.appointment_id = y.appointment_id
            left join admission m on m.admission_id = y.admission_id
            join person dp on dp.ssn = coalesce(a.doctor_ssn, m.admitting_doctor_ssn)
            where coalesce(a.patient_ssn, m.patient_ssn) = ? order by start_time desc""", user.ssn());
    }

    @Allow("receptionist") @GetMapping("/refunds")
    public List<Map<String, Object>> refunds() {
        return db.q("""
            select f.refund_id, f.refund_amount, if(f.refund_status = 'processed', 'completed', f.refund_status) refund_status, f.requested_at, y.amount, y.method, concat(p.first_name, ' ', p.last_name) patient
            from refund f join payment_detail y on y.payment_id = f.payment_id
            left join appointment a on a.appointment_id = y.appointment_id
            left join admission m on m.admission_id = y.admission_id
            join person p on p.ssn = coalesce(a.patient_ssn, m.patient_ssn)
            order by f.refund_status = 'requested' desc, f.requested_at desc""");
    }

    @Allow("receptionist") @PostMapping("/refunds/{id}/decide")
    public void decideRefund(@PathVariable int id, @RequestBody Map<String, Object> body) {
        String to = Req.of(body).oneOf("status", "completed", "rejected");
        db.tx(() -> {
            var f = db.must("This refund was not found.", "select refund_status from refund where refund_id = ? for update", id);
            if (!f.get("refund_status").equals("requested")) throw new Problem(409, "This refund already has a decision.");
            db.run("update refund set refund_status = ?, processed_at = ? where refund_id = ?", to.equals("completed") ? "processed" : to, db.now(), id);
            return null;
        });
    }

    /* ---------- patients and messages ---------- */
    /** The front desk knows patients only by name, email and phone. ref is what the booking form sends back. */
    @Allow("receptionist") @GetMapping("/patients")
    public List<Map<String, Object>> patients() { return db.q(PEOPLE + " where r.role = 'patient' order by p.last_name, p.first_name"); }

    private static final String PEOPLE = """
        select coalesce(pt.patient_no, concat('U-', u.user_id)) ref, concat(p.first_name, ' ', p.last_name) name, p.email,
          (select group_concat(f.phone separator ', ') from person_phone f where f.ssn = p.ssn) phones,
          (select group_concat(concat(e.contact_name, ' (', e.relationship, '), ', e.contact_phone) order by e.contact_phone separator '; ') from patient_emergency_contact e where e.patient_ssn = p.ssn) emergency_contact,
          pt.ssn is null is_new, u.created_at
        from user_account u join person p on p.ssn = u.ssn join person_role r on r.ssn = u.ssn left join patient pt on pt.ssn = u.ssn""";

    /** Everyone the front desk can book for: patients, and users who have not booked yet. */
    @Allow("receptionist") @GetMapping("/people/options")
    public List<Map<String, Object>> people() { return db.q(PEOPLE + " where r.role in ('user', 'patient') order by p.last_name, p.first_name"); }

    @Allow("receptionist") @PostMapping("/patients")
    public Map<String, Object> register(@RequestBody Map<String, Object> body) { return Map.of("ref", "U-" + clinic.register(Req.of(body))); }

    /** Tells the payment dialog whether insurance is possible. */
    @Allow({"patient", "receptionist"}) @GetMapping("/appointments/{id}/insurer")
    public Map<String, Object> insurer(@RequestAttribute User user, @PathVariable int id) {
        var r = db.must("This visit was not found.", "select c.company_name from appointment a left join current_policy c on c.patient_ssn = a.patient_ssn where a.appointment_id = ? and (? <> 'patient' or a.patient_ssn = ?)", id, user.role(), user.ssn());
        r.put("insured", r.get("company_name") != null);
        if (user.role().equals("receptionist")) r.remove("company_name");
        return r;
    }

    @Allow({"receptionist", "admin"}) @GetMapping("/messages")
    public List<Map<String, Object>> messages() {
        return db.q("select c.request_id, c.visitor_name, c.email, c.phone, c.subject, c.message, c.status, c.submitted_at, u.username from contact_request c left join user_account u on u.ssn = c.handled_by_ssn order by c.status = 'new' desc, c.submitted_at desc limit 200");
    }

    @Allow({"receptionist", "admin"}) @PostMapping("/messages/{id}/answered")
    public void answered(@RequestAttribute User user, @PathVariable int id) { db.run("update contact_request set status = 'answered', handled_by_ssn = ? where request_id = ? and status = 'new'", user.ssn(), id); }
}
