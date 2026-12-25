package com.nabda.admin.service;

import com.nabda.clinic.service.ClinicService;
import com.nabda.common.Db;
import com.nabda.common.exception.GlobalExceptionHandler;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/** Each check tries one action on the real database and then undoes it. */
@Component
public class RuleChecks {
    private record Check(String name, boolean blocked, Runnable action) { }

    private final Db db;
    private final List<Check> checks = new ArrayList<>();

    public RuleChecks(Db db) {
        this.db = db;
        String nobody = "99999999999999";
        blocked("Double-book a doctor", () -> {
            var a = row("select * from appointment where status = 'booked' limit 1");
            var p = row("select ssn from patient where ssn <> ? limit 1", a.get("patient_ssn"));
            db.insert("appointment", "patient_ssn", p.get("ssn"), "doctor_ssn", a.get("doctor_ssn"), "location_id", a.get("location_id"), "start_time", a.get("start_time"), "end_time", a.get("end_time"));
        });
        blocked("Reserve a room that is taken", () -> {
            var r = row("select v.* from room_reservation v join room r on r.room_id = v.room_id where v.status = 'active' and r.room_type <> 'ward' limit 1");
            db.insert("room_reservation", "room_id", r.get("room_id"), "appointment_id", r.get("appointment_id"), "admission_id", r.get("admission_id"), "start_time", r.get("start_time"), "end_time", r.get("end_time"));
        });
        blocked("Register the same SSN twice", () -> person((String) row("select ssn from person limit 1").get("ssn"), "Copy", "F"));
        blocked("Use a 5-digit SSN", () -> person("12345", "Person", "F"));
        blocked("Use X as the sex", () -> person(nobody, "Person", "X"));
        blocked("Leave out the last name", () -> person(nobody, null, "F"));
        accepted("Give a person two phone numbers", () -> {
            Object ssn = row("select ssn from patient limit 1").get("ssn");
            db.insert("person_phone", "ssn", ssn, "phone", "0000001");
            db.insert("person_phone", "ssn", ssn, "phone", "0000002");
        });
        blocked("Prescribe without a treatment", () -> db.insert("prescription", "treatment_id", 999999, "prescribed_date", db.today()));
        blocked("Prescribe a dose of 0", () -> {
            var i = row("select r.prescription_id, m.medication_id from prescription r join medication m where not exists (select 1 from prescription_item x where x.prescription_id = r.prescription_id and x.medication_id = m.medication_id) limit 1");
            db.insert("prescription_item", "prescription_id", i.get("prescription_id"), "medication_id", i.get("medication_id"), "dose_amount", 0, "dose_unit", "mg", "frequency_per_day", 1, "start_date", db.today());
        });
        blocked("Set 0 weekly hours", () -> db.insert("treatment_relationship", "patient_ssn", row("select ssn from patient limit 1").get("ssn"), "doctor_ssn", row("select ssn from doctor limit 1").get("ssn"), "start_date", "2001-01-01", "weekly_hours", 0));
        blocked("Discharge before admission", () -> db.run("update admission set discharge_date = '2000-01-01' where admission_id = ?", row("select admission_id id from admission limit 1").get("id")));
        blocked("Refund more than was paid", () -> {
            var y = row("select payment_id, amount + 1 too_much from payment where status = 'paid' limit 1");
            db.insert("refund", "payment_id", y.get("payment_id"), "refund_amount", y.get("too_much"), "requested_at", db.now());
        });
        blocked("Refund a visit cancelled too late", () -> {
            var y = row("select y.payment_id, y.appointment_id from payment y join appointment a on a.appointment_id = y.appointment_id where y.status = 'paid' and a.status <> 'cancelled' limit 1");
            db.run("update appointment set status = 'cancelled' where appointment_id = ?", y.get("appointment_id"));
            db.run("update appointment_cancellation set cancelled_at = (select date_sub(start_time, interval 90 minute) from appointment where appointment_id = ?) where appointment_id = ?", y.get("appointment_id"), y.get("appointment_id"));
            db.insert("refund", "payment_id", y.get("payment_id"), "refund_amount", 1, "requested_at", db.now());
        });
        blocked("Pay twice for one visit", () -> db.insert("payment", "appointment_id", row("select appointment_id id from payment where appointment_id is not null limit 1").get("id"), "amount", 100));
        blocked("Add card details to a cash payment", () -> db.insert("card_payment", "payment_id", row("select payment_id id from cash_payment limit 1").get("id"), "card_type", "card", "card_last4", "0000", "txn_ref", "TXN-test"));
        blocked("Let the wrong insurer approve", () -> {
            var v = row("select v.approval_id, p.company_id from prescription_approval v join insurance_policy p on p.policy_id = v.policy_id limit 1");
            db.run("update prescription_approval set status = 'approved', decided_at = ?, decided_by = ? where approval_id = ?", db.now(), row("select ssn from insurance_officer where company_id <> ? limit 1", v.get("company_id")).get("ssn"), v.get("approval_id"));
        });
        blocked("Change who opened a record", () -> {
            var x = row("select user_id, patient_ssn from record_access limit 1");
            long id = db.insert("record_access", "user_id", x.get("user_id"), "patient_ssn", x.get("patient_ssn"), "action", "opened record", "accessed_at", db.now());
            db.run("update record_access set action = 'opened file' where access_id = ?", id);
        });
        blocked("Delete a doctor who has patients", () -> db.run("delete from doctor where ssn = ?", row("select doctor_ssn ssn from appointment limit 1").get("ssn")));
        blocked("Book outside the doctor's hours", () -> visit("23:00", "23:30"));
        accepted("Book a visit at a free time", () -> visit(null, null));
    }

    private void blocked(String name, Runnable action) { checks.add(new Check(name, true, action)); }
    private void accepted(String name, Runnable action) { checks.add(new Check(name, false, action)); }

    /** A visit in 2099 with a real doctor, on a day this doctor works. Without a time it uses the start of their day. */
    private void visit(String from, String to) {
        var h = row("select doctor_ssn, week_day, time_format(start_time, '%H:%i') s from doctor_availability limit 1");
        String day = java.time.LocalDate.of(2099, 1, 4).plusDays(((Number) h.get("week_day")).longValue() - 1) + " ", start = day + (from == null ? h.get("s") : from);
        db.insert("appointment", "patient_ssn", row("select ssn from patient limit 1").get("ssn"), "doctor_ssn", h.get("doctor_ssn"), "location_id", row("select min(location_id) id from department_location").get("id"), "start_time", start, "end_time", to == null ? ClinicService.plusHalfHour(start) : day + to);
    }

    /** A check without a row to work on must not look like a pass. */
    private Map<String, Object> row(String sql, Object... p) {
        var r = db.one(sql, p);
        if (r == null) throw new IllegalStateException("There is no row to test with.");
        return r;
    }

    private void person(String ssn, String last, String sex) { db.insert("person", "ssn", ssn, "first_name", "Test", "last_name", last, "sex", sex, "dob", "1990-01-01"); }

    public List<Map<String, Object>> list() {
        return checks.stream().map(c -> Map.<String, Object>of("name", c.name(), "want", c.blocked() ? "blocked" : "accepted")).toList();
    }

    public List<Map<String, Object>> run() {
        var out = new ArrayList<Map<String, Object>>();
        for (Check c : checks) {
            String got = "accepted", why = "";
            try {
                db.dryRun(c.action());
            } catch (IllegalStateException e) {
                got = "not run";
                why = e.getMessage();
            } catch (RuntimeException e) {
                String text = GlobalExceptionHandler.explain(e);
                got = text == null ? "not run" : "blocked";
                why = text == null ? "This check failed for another reason." : text;
            }
            var r = new LinkedHashMap<String, Object>();
            r.put("name", c.name());
            r.put("want", c.blocked() ? "blocked" : "accepted");
            r.put("got", got);
            r.put("why", why);
            r.put("ok", got.equals(r.get("want")));
            out.add(r);
        }
        return out;
    }
}
