package com.nabda.user.controller;

import com.nabda.clinic.service.ClinicService;
import com.nabda.common.Db;
import com.nabda.common.Req;
import com.nabda.common.exception.Problem;
import com.nabda.user.service.Auth;
import com.nabda.user.service.Auth.Allow;
import com.nabda.user.service.Auth.Open;
import com.nabda.user.service.Auth.User;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.*;

/** Visitor pages, sign-in, registration and the user's own profile. */
@RestController
@RequestMapping("/api")
public class PublicController {
    private static final Map<String, String> SAMPLE = Map.of("user", "user", "patient", "patient", "doctor", "doctor", "nurse", "nurse", "receptionist", "reception", "officer", "insurance");
    private final Db db;
    private final ClinicService clinic;
    private final Auth auth;
    private final boolean demo;

    public PublicController(Db db, ClinicService clinic, Auth auth, @Value("${clinic.demo}") boolean demo) {
        this.db = db;
        this.clinic = clinic;
        this.auth = auth;
        this.demo = demo;
    }

    @Open @GetMapping("/health")
    public Map<String, Object> health() {
        // Railway sends visitors only after this answers 200, so the first start can finish loading the data.
        if (db.count("select count(*) from department") == 0) throw new Problem(503, "The data is still loading.");
        return Map.of("ok", true);
    }

    @Open @GetMapping("/home")
    public Map<String, Object> home() {
        var doctors = clinic.doctors();
        var days = clinic.bookDays();
        for (var d : doctors) {
            var next = clinic.freeTimes(clinic.doctorSsn(((Number) d.get("id")).intValue()), null, days).stream().filter(x -> !((List<?>) x.get("free")).isEmpty()).findFirst();
            d.put("next_free", next.map(x -> x.get("day") + " " + ((List<?>) x.get("free")).get(0)).orElse(null));
        }
        var places = db.q("select location_id, building, floor, address, concat(building, ', floor ', floor) label from department_location order by location_id");
        for (var p : places) {
            p.put("phones", db.q("select phone from department_location where location_id = ? and phone is not null union select phone from location_phone where location_id = ?", p.get("location_id"), p.get("location_id")).stream().map(x -> x.get("phone")).toList());
            p.put("rooms", db.q("select room_no, room_type, capacity from room where location_id = ? order by room_no", p.get("location_id")));
        }
        return Map.of("doctors", doctors, "locations", places, "companies", db.q("select company_id, company_name from insurance_company order by company_name"), "fee", ClinicService.FEE, "today", db.today(), "demo", demo);
    }

    @Open @GetMapping("/slots")
    public List<Map<String, Object>> slots(@RequestAttribute(required = false) User user, @RequestParam int doctor, @RequestParam(required = false) String patient) {
        String busy = user == null ? null : user.role().equals("patient") ? user.ssn() : user.role().equals("receptionist") && patient != null ? clinic.personSsn(patient) : null;
        return clinic.freeTimes(clinic.doctorSsn(doctor), busy, clinic.bookDays());
    }

    @Open @PostMapping("/contact")
    public void contact(@RequestBody Map<String, Object> body) {
        Req f = Req.of(body);
        String message = f.need("message");
        if (message.length() > 4000) throw new Problem("Use at most 4000 characters in the message.");
        db.insert("contact_request", "visitor_name", f.need("visitor_name"), "email", f.need("email"), "phone", f.text("phone"), "subject", f.need("subject"), "message", message, "submitted_at", db.now());
    }

    @Open @GetMapping("/auth/me")
    public Map<String, Object> me(@RequestAttribute(required = false) User user) {
        var out = new LinkedHashMap<String, Object>();
        out.put("user", user == null ? null : user.show());
        return out;
    }

    @Open @PostMapping("/auth/login")
    public Map<String, Object> login(@RequestBody Map<String, Object> body, HttpServletRequest request, HttpServletResponse response) {
        Req f = Req.of(body);
        User u = auth.login(f.need("username"), f.need("password"), request.getRemoteAddr());
        auth.start(response, u);
        return u.show();
    }

    @Open @PostMapping("/auth/demo")
    public Map<String, Object> demo(@RequestBody Map<String, Object> body, HttpServletResponse response) {
        String username = demo ? SAMPLE.get(Req.of(body).need("role")) : null;
        if (username == null) throw new Problem(403, "This account needs a password.");
        var row = db.must("This account does not exist.", "select user_id from user_account where username = ?", username);
        User u = auth.load(((Number) row.get("user_id")).longValue(), null);
        if (u == null) throw new Problem(403, "This account is switched off.");
        auth.start(response, u);
        return u.show();
    }

    @Open @PostMapping("/auth/register")
    public Map<String, Object> register(@RequestBody Map<String, Object> body, HttpServletResponse response) {
        User u = auth.load(clinic.register(Req.of(body)), "user");
        auth.start(response, u);
        return u.show();
    }

    @Open @PostMapping("/auth/logout")
    public void logout(HttpServletResponse response) { auth.end(response); }

    /* ---------- profile ---------- */
    @Allow("any") @GetMapping("/profile")
    public Map<String, Object> profile(@RequestAttribute User user) {
        var out = db.one("select first_name, last_name, email, address, right(ssn, 4) ssn_end from person where ssn = ?", user.ssn());
        out.put("phones", db.q("select phone from person_phone where ssn = ? order by phone", user.ssn()).stream().map(x -> x.get("phone")).toList());
        out.put("patient", db.one("select p.patient_no, e.contact_name emergency_name, e.contact_phone emergency_phone, e.relationship emergency_relation, p.medical_history, c.company_id, c.policy_no, c.company_name from patient p left join patient_emergency_contact e on e.patient_ssn = p.ssn left join current_policy c on c.patient_ssn = p.ssn where p.ssn = ? order by e.contact_phone limit 1", user.ssn()));
        return out;
    }

    @Allow("any") @PostMapping("/profile")
    public void saveProfile(@RequestAttribute User user, @RequestBody Map<String, Object> body) {
        Req f = Req.of(body);
        db.tx(() -> {
            db.run("update person set first_name = ?, last_name = ?, email = ?, address = ? where ssn = ?", f.need("first_name"), f.need("last_name"), f.text("email"), f.text("address"), user.ssn());
            if (user.role().equals("patient")) {
                db.run("update patient set medical_history = ? where ssn = ?", f.text("medical_history"), user.ssn());
                clinic.emergency(user.ssn(), f);
                clinic.policy(user.ssn(), f.wholeOrNull("company_id"), f.text("policy_no"));
            }
            return null;
        });
    }

    @Allow("any") @PostMapping("/profile/password")
    public void password(@RequestAttribute User user, @RequestBody Map<String, Object> body, HttpServletRequest request, HttpServletResponse response) {
        Req f = Req.of(body);
        String hash = Auth.hash(f.need("new_password"));
        auth.check(user, f.need("current_password"), request.getRemoteAddr());
        db.run("update user_account set password_hash = ? where user_id = ?", hash, user.id());
        auth.start(response, user);
    }

    @Allow("any") @PostMapping("/profile/phones")
    public void addPhone(@RequestAttribute User user, @RequestBody Map<String, Object> body) { db.insert("person_phone", "ssn", user.ssn(), "phone", Req.of(body).need("phone")); }

    @Allow("any") @PostMapping("/profile/phones/remove")
    public void removePhone(@RequestAttribute User user, @RequestBody Map<String, Object> body) { db.run("delete from person_phone where ssn = ? and phone = ?", user.ssn(), Req.of(body).need("phone")); }
}
