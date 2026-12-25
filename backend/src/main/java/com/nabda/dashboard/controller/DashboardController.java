package com.nabda.dashboard.controller;

import com.nabda.care.controller.CareController;
import com.nabda.clinic.service.ClinicService;
import com.nabda.common.Db;
import com.nabda.user.service.Auth.Allow;
import com.nabda.user.service.Auth.User;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.web.bind.annotation.*;

/** The first page after sign-in for each employee. Everything here belongs to the person who is signed in. */
@RestController
@RequestMapping("/api")
public class DashboardController {
    private final Db db;
    private final ClinicService clinic;

    public DashboardController(Db db, ClinicService clinic) { this.db = db; this.clinic = clinic; }

    @Allow({"doctor", "nurse", "receptionist", "officer"}) @GetMapping("/dashboard")
    public Map<String, Object> dashboard(@RequestAttribute User user) {
        return switch (user.role()) {
            case "doctor" -> doctor(user);
            case "nurse" -> nurse(user);
            case "receptionist" -> desk(user);
            default -> officer(user);
        };
    }

    private Map<String, Object> doctor(User u) {
        LocalDate today = db.clock().toLocalDate();
        String me = u.ssn(), day = today.toString(), next = today.plusDays(1).toString();
        var out = new LinkedHashMap<String, Object>(db.one("select d.specialty, d.degree, c.dept_name from doctor d join department c on c.dept_id = d.dept_id where d.ssn = ?", me));
        out.put("next", db.one(ClinicService.APPOINTMENTS + " where a.doctor_ssn = ? and a.status = 'booked' and a.end_time > ? order by a.start_time limit 1", me, db.now()));
        out.put("today", db.q(ClinicService.APPOINTMENTS + " where a.doctor_ssn = ? and a.status <> 'cancelled' and a.start_time >= ? and a.start_time < ? order by a.start_time", me, day, next));
        out.put("week", db.count("select count(*) from appointment where doctor_ssn = ? and status = 'booked' and start_time >= ? and start_time < ?", me, day, today.plusDays(7).toString()));
        out.put("patients", db.count("select count(distinct patient_ssn) from treatment_relationship where doctor_ssn = ? and (end_date is null or end_date >= ?)", me, day));
        out.put("waiting", db.count("select count(*) from prescription_approval v join prescription r on r.prescription_id = v.prescription_id join treatment_relationship t on t.treatment_id = r.treatment_id where t.doctor_ssn = ? and v.status = 'pending'", me));
        out.put("hours", db.count("select count(*) from doctor_availability where doctor_ssn = ?", me));
        out.put("stays", db.q("""
            select pt.patient_no, concat(p.first_name, ' ', p.last_name) patient, m.reason, m.admission_date,
              (select r.room_no from room_reservation v join room r on r.room_id = v.room_id where v.admission_id = m.admission_id and v.status = 'active' order by v.start_time desc limit 1) room_no
            from admission m join person p on p.ssn = m.patient_ssn join patient pt on pt.ssn = p.ssn where m.admitting_doctor_ssn = ? and m.discharge_date is null order by m.admission_date""", me));
        out.put("files", db.q("""
            select f.file_id, f.file_type, f.original_name, f.size_bytes, f.uploaded_at, 1 is_stored, pt.patient_no, concat(p.first_name, ' ', p.last_name) patient
            from uploaded_file f join patient pt on pt.ssn = f.patient_ssn join person p on p.ssn = pt.ssn
            where exists (select 1 from file_content c where c.file_id = f.file_id) and f.uploaded_by <> ?
              and (exists (select 1 from treatment_relationship t where t.patient_ssn = f.patient_ssn and t.doctor_ssn = ?)
                or exists (select 1 from appointment a where a.patient_ssn = f.patient_ssn and a.doctor_ssn = ? and a.status <> 'cancelled'))
            order by f.uploaded_at desc, f.file_id desc limit 5""", u.id(), me, me));
        return out;
    }

    private Map<String, Object> nurse(User u) {
        LocalDate today = db.clock().toLocalDate();
        var out = new LinkedHashMap<String, Object>(db.one("select n.shift, concat(l.building, ', floor ', l.floor) place from nurse n join staff s on s.ssn = n.ssn left join department_location l on l.location_id = s.location_id where n.ssn = ?", u.ssn()));
        out.put("ward", db.q(CareController.WARD));
        out.put("visits", db.count("select count(*) from appointment where status = 'booked' and start_time >= ? and start_time < ?", today.toString(), today.plusDays(1).toString()));
        out.put("beds", db.count("select coalesce(sum(capacity), 0) from room where room_type in ('ward', 'icu') and is_active = 1"));
        return out;
    }

    private Map<String, Object> desk(User u) {
        LocalDate today = db.clock().toLocalDate();
        String day = today.toString(), next = today.plusDays(1).toString();
        var out = new LinkedHashMap<String, Object>(db.one("select r.desk_no, concat(l.building, ', floor ', l.floor) place from receptionist r join staff s on s.ssn = r.ssn left join department_location l on l.location_id = s.location_id where r.ssn = ?", u.ssn()));
        var list = db.q(ClinicService.APPOINTMENTS + " where a.status = 'booked' and a.end_time > ? order by a.start_time limit 6", db.now());
        out.put("coming", ClinicService.forDesk(list));
        out.put("stays", clinic.stays(true));
        out.put("roomless", clinic.visitsWithoutRoom());
        out.put("today", db.count("select count(*) from appointment where status <> 'cancelled' and start_time >= ? and start_time < ?", day, next));
        out.put("unpaid", db.count("select count(*) from appointment a where a.status = 'booked' and a.end_time > ? and not exists (select 1 from payment y where y.appointment_id = a.appointment_id and y.status = 'paid')", db.now()));
        out.put("refunds", db.count("select count(*) from refund where refund_status = 'requested'"));
        out.put("messages", db.count("select count(*) from contact_request where status = 'new'"));
        out.put("handled", db.count("select count(*) from contact_request where handled_by_ssn = ?", u.ssn()));
        out.put("new_users", db.count("select count(*) from person_role where role = 'user'"));
        return out;
    }

    private Map<String, Object> officer(User u) {
        var out = new LinkedHashMap<String, Object>(db.one("select c.company_id, c.company_name company from insurance_officer o join insurance_company c on c.company_id = o.company_id where o.ssn = ?", u.ssn()));
        Object c = out.get("company_id");
        out.put("waiting", db.count("select count(*) from prescription_approval v join insurance_policy pl on pl.policy_id = v.policy_id where pl.company_id = ? and v.status = 'pending'", c));
        out.put("adm_waiting", db.count("select count(*) from admission_approval v join insurance_policy pl on pl.policy_id = v.policy_id where pl.company_id = ? and v.status = 'pending'", c));
        out.put("oldest", db.one("select min(t) t from (select v.requested_at t from prescription_approval v join insurance_policy pl on pl.policy_id = v.policy_id where pl.company_id = ? and v.status = 'pending' union all select v.requested_at t from admission_approval v join insurance_policy pl on pl.policy_id = v.policy_id where pl.company_id = ? and v.status = 'pending') q", c, c).get("t"));
        out.put("members", db.count("select count(*) from current_policy where company_id = ?", c));
        out.put("approved", db.count("select count(*) from prescription_approval where decided_by = ? and status = 'approved'", u.ssn()) + db.count("select count(*) from admission_approval where decided_by = ? and status = 'approved'", u.ssn()));
        out.put("rejected", db.count("select count(*) from prescription_approval where decided_by = ? and status = 'rejected'", u.ssn()) + db.count("select count(*) from admission_approval where decided_by = ? and status = 'rejected'", u.ssn()));
        out.put("recent", db.q("select concat(p.first_name, ' ', p.last_name) patient, v.status approval, coalesce(v.rejection_reason, v.approval_note) decision_note, v.decided_at from prescription_approval v join prescription r on r.prescription_id = v.prescription_id join treatment_relationship t on t.treatment_id = r.treatment_id join person p on p.ssn = t.patient_ssn where v.decided_by = ? order by v.decided_at desc, v.approval_id desc limit 5", u.ssn()));
        return out;
    }
}
