package com.nabda.admin.controller;

import com.nabda.admin.service.Reports;
import com.nabda.admin.service.RuleChecks;
import com.nabda.clinic.service.ClinicService;
import com.nabda.common.Db;
import com.nabda.common.Req;
import com.nabda.common.exception.GlobalExceptionHandler;
import com.nabda.common.exception.Problem;
import com.nabda.config.Setup;
import com.nabda.user.service.Auth;
import com.nabda.user.service.Auth.Allow;
import com.nabda.user.service.Auth.User;
import jakarta.servlet.http.HttpServletResponse;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Pattern;
import org.springframework.dao.DataAccessException;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;

/** Administrator pages: dashboard, reports, database, rule checks and accounts. */
@RestController
@RequestMapping("/api/admin")
@Allow("admin")
public class AdminController {
    private static final int PAGE = 25;
    private static final Pattern NOT_ALLOWED = Pattern.compile("(?i)\\b(into|for\\s+update|for\\s+share|lock|sleep|benchmark|load_file|get_lock|release_lock|user_account|file_content|password_hash|mysql|performance_schema|information_schema|sys)\\b|@@|;");

    public record Fk(String table, String col) { }
    public record Col(String name, String type, boolean required, boolean pk, boolean unique, String def, boolean auto, Fk fk) { }

    private final Db db;
    private final RuleChecks checks;
    private final Setup setup;
    private final ClinicService clinic;
    private final Auth auth;
    private final PlatformTransactionManager transactions;
    private Map<String, List<Col>> schema;

    public AdminController(Db db, RuleChecks checks, Setup setup, ClinicService clinic, Auth auth, PlatformTransactionManager transactions) {
        this.db = db;
        this.checks = checks;
        this.setup = setup;
        this.clinic = clinic;
        this.auth = auth;
        this.transactions = transactions;
    }

    /* ---------- dashboard ---------- */
    @GetMapping("/dashboard")
    public Map<String, Object> dashboard() {
        LocalDate today = db.clock().toLocalDate();
        String now = db.now();
        var weeks = new ArrayList<Map<String, Object>>();
        for (int i = 8; i > 0; i--) {
            LocalDate from = today.minusDays(7L * i - 1);
            weeks.add(Map.of("from", from.toString(), "n", db.count("select count(*) from appointment where status <> 'cancelled' and start_time >= ? and start_time < ?", from.toString(), from.plusDays(7).toString())));
        }
        return Map.of(
            "visits_today", db.count("select count(*) from appointment where status <> 'cancelled' and start_time >= ? and start_time < ?", today.toString(), today.plusDays(1).toString()),
            "admitted", db.count("select count(*) from admission where discharge_date is null"),
            "approvals", db.count("select count(*) from prescription_approval where status = 'pending'"),
            "refunds", db.count("select count(*) from refund where refund_status = 'requested'"),
            "messages", db.count("select count(*) from contact_request where status = 'new'"),
            "weeks", weeks,
            "beds", db.q("select r.room_no, r.capacity, (select count(*) from room_reservation v where v.room_id = r.room_id and v.status = 'active' and v.start_time <= ? and v.end_time > ?) used from room r where r.room_type in ('ward', 'icu') order by r.room_no", now, now),
            "doctors", db.q("select concat(p.first_name, ' ', p.last_name) k, count(*) v from appointment a join person p on p.ssn = a.doctor_ssn where a.status <> 'cancelled' group by a.doctor_ssn order by v desc"));
    }

    /* ---------- reports ---------- */
    @GetMapping("/reports")
    public List<Reports.Report> reports() { return Reports.ALL; }

    @GetMapping("/reports/{n}")
    public List<Map<String, Object>> report(@PathVariable int n, @RequestParam LocalDate from, @RequestParam LocalDate to) {
        if (n < 0 || n >= Reports.ALL.size()) throw new Problem(404, "This report does not exist.");
        return db.qNamed(Reports.ALL.get(n).sql(), Map.of("from", from.toString(), "to", to.toString()));
    }

    /** Runs one reading query inside a read-only transaction with a time limit. */
    @PostMapping("/query")
    public List<Map<String, Object>> query(@RequestBody Map<String, Object> body) {
        String sql = Req.of(body).need("sql").replaceAll(";\\s*$", "");
        if (!sql.matches("(?is)^(select|with)\\b.*")) throw new Problem("Write one query that starts with SELECT or WITH.");
        var bad = NOT_ALLOWED.matcher(sql);
        if (bad.find()) throw new Problem("“" + bad.group() + "” is not allowed here. This box only reads the clinic tables, without the accounts and the contents of files.");
        var t = new TransactionTemplate(transactions);
        t.setReadOnly(true);
        t.setTimeout(5);
        try {
            return t.execute(s -> {
                var rows = db.q("select * from (" + sql + "\n) as result limit 201");
                s.setRollbackOnly();
                return rows;
            });
        } catch (DataAccessException e) {
            Throwable cause = e.getMostSpecificCause();
            throw new Problem(cause instanceof java.sql.SQLTimeoutException ? "This query took too long." : cause.getMessage());
        }
    }

    /* ---------- database browser ---------- */
    private synchronized Map<String, List<Col>> schema() {
        if (schema != null) return schema;
        var out = new LinkedHashMap<String, List<Col>>();
        var fks = db.q("select table_name t, column_name c, referenced_table_name rt, referenced_column_name rc from information_schema.key_column_usage where table_schema = database() and referenced_table_name is not null");
        var uniques = db.q("select table_name t, min(column_name) c from information_schema.statistics where table_schema = database() and non_unique = 0 group by table_name, index_name having count(*) = 1");
        for (var r : db.q("select c.table_name t, c.column_name c, c.data_type type, c.is_nullable n, c.column_key k, c.column_default d, c.extra e from information_schema.columns c join information_schema.tables x on x.table_schema = c.table_schema and x.table_name = c.table_name where c.table_schema = database() and x.table_type = 'BASE TABLE' order by c.table_name, c.ordinal_position")) {
            String t = text(r, "t"), c = text(r, "c"), type = text(r, "type").toLowerCase();
            Fk fk = fks.stream().filter(f -> text(f, "t").equals(t) && text(f, "c").equals(c)).findFirst().map(f -> new Fk(text(f, "rt"), text(f, "rc"))).orElse(null);
            boolean unique = uniques.stream().anyMatch(u -> text(u, "t").equals(t) && text(u, "c").equals(c));
            String kind = switch (type) { case "int", "bigint", "tinyint", "decimal" -> "number"; case "date" -> "date"; case "datetime" -> "datetime"; case "text" -> "long"; case "mediumblob" -> "file"; default -> "text"; };
            out.computeIfAbsent(t, x -> new ArrayList<>()).add(new Col(c, kind, "NO".equals(text(r, "n")), "PRI".equals(text(r, "k")), unique, text(r, "d"), String.valueOf(r.get("e")).contains("auto_increment"), fk));
        }
        return schema = out;
    }

    private static String text(Map<String, Object> r, String key) {
        Object v = r.get(key);
        return v instanceof byte[] b ? new String(b, java.nio.charset.StandardCharsets.UTF_8) : v == null ? null : v.toString();
    }

    @GetMapping("/schema")
    public Map<String, List<Col>> tables() { return schema(); }

    /** Table and column names go into the SQL text, so only names from the database itself are accepted. */
    private List<Col> cols(String table) {
        var c = schema().get(table);
        if (c == null) throw new Problem(404, "This table does not exist.");
        return c;
    }

    @GetMapping("/tables/{t}")
    public Map<String, Object> rows(@PathVariable String t, @RequestParam(defaultValue = "0") int page, @RequestParam(required = false) String col, @RequestParam(required = false) String find) {
        var cols = cols(t);
        String where = "";
        var p = new ArrayList<Object>();
        if (find != null && col != null) {
            if (cols.stream().noneMatch(c -> c.name().equals(col)) || col.equals("password_hash")) throw new Problem("This column does not exist.");
            where = " where " + col + " = ?";
            p.add(find);
        } else if (find != null) {
            var parts = new ArrayList<String>();
            for (Col c : cols) if (!c.name().equals("password_hash") && !c.type().equals("file")) {
                parts.add("lower(cast(" + c.name() + " as char)) like ?");
                p.add("%" + find.toLowerCase() + "%");
            }
            where = " where " + String.join(" or ", parts);
        }
        long total = db.count("select count(*) from " + t + where, p.toArray());
        int at = (int) Math.max(0, Math.min(page, (total - 1) / PAGE));
        String key = String.join(", ", cols.stream().filter(Col::pk).map(Col::name).toList());
        // the administrator sees that a file is stored, never what is in it
        String list = String.join(", ", cols.stream().map(c -> c.type().equals("file") ? "concat(format(length(" + c.name() + "), 0), ' bytes, private') " + c.name() : c.name()).toList());
        var rows = db.q("select " + list + " from " + t + where + " order by " + key + " limit " + PAGE + " offset " + (long) at * PAGE, p.toArray());
        rows.forEach(AdminController::hide);
        return Map.of("total", total, "page", at, "size", PAGE, "rows", rows);
    }

    private static void hide(Map<String, Object> row) { row.computeIfPresent("password_hash", (k, v) -> "hidden"); }

    private String key(List<Col> cols, Map<String, Object> body, List<Object> p) {
        if (!(body.get("key") instanceof Map<?, ?> key)) throw new Problem("Choose a row.");
        var parts = new ArrayList<String>();
        for (Col c : cols) if (c.pk()) {
            parts.add(c.name() + " = ?");
            p.add(Objects.requireNonNullElse(key.get(c.name()), "").toString());
        }
        return " where " + String.join(" and ", parts);
    }

    private static void mayChange(String table) {
        if (table.equals("file_content")) throw new Problem(403, "Files are added by patients, doctors and nurses. They cannot be opened or changed here.");
        if (table.equals("record_access")) throw new Problem(403, "The access history cannot be changed.");
    }

    /** The row to edit (if any) and the choices for each linked column. */
    @PostMapping("/tables/{t}/form")
    public Map<String, Object> form(@PathVariable String t, @RequestBody Map<String, Object> body) {
        mayChange(t);
        var cols = cols(t);
        Map<String, Object> row = Map.of();
        if (body.get("key") != null) {
            var p = new ArrayList<Object>();
            row = db.must("This row no longer exists.", "select * from " + t + key(cols, body, p), p.toArray());
            hide(row);
        }
        var options = new LinkedHashMap<String, Object>();
        for (Col c : cols) if (c.fk() != null) options.put(c.name(), c.fk().col().equals("ssn")
            ? db.q("select x.ssn v, concat(p.first_name, ' ', p.last_name, ' (', x.ssn, ')') n from " + c.fk().table() + " x join person p on p.ssn = x.ssn order by p.first_name limit 1000")
            : db.q("select " + c.fk().col() + " v, " + c.fk().col() + " n from " + c.fk().table() + " order by 1 desc limit 1000"));
        return Map.of("row", row, "options", options);
    }

    @PostMapping("/tables/{t}/save")
    public void save(@PathVariable String t, @RequestBody Map<String, Object> body) {
        var cols = cols(t);
        mayChange(t);
        boolean edit = body.get("key") != null;
        if (!(body.get("values") instanceof Map<?, ?> values)) throw new Problem("Fill in the row.");
        var names = new ArrayList<String>();
        var p = new ArrayList<Object>();
        for (Col c : cols) {
            if (!values.containsKey(c.name()) || c.auto() || edit && c.name().equals("password_hash")) continue;
            Object v = value(c, values.get(c.name()));
            if (!edit && v == null && c.def() != null) continue;
            names.add(c.name());
            p.add(v);
        }
        if (names.isEmpty()) throw new Problem("There is nothing to save.");
        if (edit) {
            String where = key(cols, body, p);
            db.run("update " + t + " set " + String.join(" = ?, ", names) + " = ?" + where, p.toArray());
        } else db.run("insert into " + t + " (" + String.join(", ", names) + ") values (" + "?, ".repeat(names.size() - 1) + "?)", p.toArray());
    }

    private static Object value(Col c, Object v) {
        String s = v == null ? "" : v.toString().trim();
        if (s.isEmpty()) return null;
        if (c.name().equals("password_hash")) {
            if (s.length() < 8) throw new Problem("Use a password with at least 8 characters.");
            return Auth.PASSWORDS.encode(s);
        }
        if (c.type().equals("datetime")) return s.replace('T', ' ');
        if (!c.type().equals("number")) return s;
        try {
            return new BigDecimal(s);
        } catch (NumberFormatException e) {
            throw new Problem("Enter a number for " + Req.label(c.name()) + ".");
        }
    }

    @PostMapping("/tables/{t}/delete")
    public void delete(@PathVariable String t, @RequestBody Map<String, Object> body) {
        var p = new ArrayList<Object>();
        mayChange(t);
        String where = key(cols(t), body, p);
        if (db.run("delete from " + t + where, p.toArray()) == 0) throw new Problem(404, "This row no longer exists.");
    }

    /* ---------- administrator review of hospital stays ---------- */
    @GetMapping("/stays/reviews")
    public List<Map<String, Object>> stayReviews() {
        return db.q("""
            select m.admission_id, m.admission_date, m.discharge_date, m.reason,
              concat(pp.first_name, ' ', pp.last_name) patient, pt.patient_no,
              concat(dp.first_name, ' ', dp.last_name) doctor,
              co.company_name, pl.policy_no, ia.status insurer_status,
              ar.status admin_status, ar.note admin_note, ar.reviewed_at
            from admission m
            join patient pt on pt.ssn = m.patient_ssn
            join person pp on pp.ssn = m.patient_ssn
            join person dp on dp.ssn = m.admitting_doctor_ssn
            left join admission_approval ia on ia.approval_id = (
              select max(x.approval_id) from admission_approval x where x.admission_id = m.admission_id)
            left join insurance_policy pl on pl.policy_id = ia.policy_id
            left join insurance_company co on co.company_id = pl.company_id
            left join admission_admin_review ar on ar.admission_id = m.admission_id
            order by (ar.admission_id is null) desc, (ia.status = 'pending') desc, m.admission_date desc
            """);
    }

    @PostMapping("/stays/{id}/review")
    public void reviewStay(@PathVariable int id, @RequestBody Map<String, Object> body, @RequestAttribute User user) {
        Req f = Req.of(body);
        String status = f.oneOf("status", "approved", "rejected");
        String note = f.text("note");
        if (status.equals("rejected") && (note == null || note.isBlank()))
            throw new Problem("Add a reason when rejecting a hospital stay.");
        db.tx(() -> {
            db.must("This hospital stay was not found.", "select admission_id from admission where admission_id = ? for update", id);
            if (db.one("select 1 from admission_admin_review where admission_id = ?", id) != null)
                throw new Problem(409, "An administrator has already reviewed this stay.");
            db.insert("admission_admin_review", "admission_id", id, "admin_ssn", user.ssn(),
                "status", status, "reviewed_at", db.now(), "note", note);
            return null;
        });
    }

    /* ---------- medicines ---------- */
    @GetMapping("/medicines")
    public List<Map<String, Object>> medicines() {
        return db.q("""
            select m.medication_id, m.generic_name, m.strength, m.form,
              (select count(*) from prescription_item i where i.medication_id = m.medication_id) used
            from medication m order by m.generic_name, m.strength, m.form""");
    }

    @PostMapping("/medicines")
    public Map<String, Object> addMedicine(@RequestBody Map<String, Object> body) {
        Req f = Req.of(body);
        return Map.of("medication_id", db.insert("medication", "generic_name", f.need("generic_name"), "strength", f.need("strength"), "form", f.need("form")));
    }

    @PostMapping("/medicines/{id}")
    public void editMedicine(@PathVariable int id, @RequestBody Map<String, Object> body) {
        Req f = Req.of(body);
        if (db.run("update medication set generic_name = ?, strength = ?, form = ? where medication_id = ?", f.need("generic_name"), f.need("strength"), f.need("form"), id) == 0)
            throw new Problem(404, "This medicine was not found.");
    }

    @PostMapping("/medicines/{id}/delete")
    public void deleteMedicine(@PathVariable int id) {
        if (db.run("delete from medication where medication_id = ?", id) == 0)
            throw new Problem(404, "This medicine was not found.");
    }

    /* ---------- insurance companies and policies ---------- */
    @GetMapping("/companies")
    public List<Map<String, Object>> companies() {
        return db.q("""
            select c.company_id, c.company_name, c.email,
              (select group_concat(p.phone order by p.phone separator ', ') from insurance_company_phone p where p.company_id = c.company_id) phones,
              (select count(*) from insurance_policy pl where pl.company_id = c.company_id) policies,
              (select count(*) from insurance_officer o where o.company_id = c.company_id) officers
            from insurance_company c order by c.company_name""");
    }

    private void saveCompanyPhones(long companyId, String phonesText) {
        db.run("delete from insurance_company_phone where company_id = ?", companyId);
        if (phonesText == null) return;
        // no "insert ignore" here: it would cut a number that is too long without telling anyone
        for (String phone : java.util.Arrays.stream(phonesText.split(",")).map(String::trim).distinct().toList())
            if (!phone.isEmpty()) db.insert("insurance_company_phone", "company_id", companyId, "phone", phone);
    }

    @PostMapping("/companies")
    public Map<String, Object> addCompany(@RequestBody Map<String, Object> body) {
        Req f = Req.of(body);
        return db.tx(() -> {
            long id = db.insert("insurance_company", "company_name", f.need("company_name"), "email", f.need("email"));
            saveCompanyPhones(id, f.text("phones"));
            return Map.of("company_id", id);
        });
    }

    @PostMapping("/companies/{id}")
    public void editCompany(@PathVariable int id, @RequestBody Map<String, Object> body) {
        Req f = Req.of(body);
        db.tx(() -> {
            if (db.run("update insurance_company set company_name = ?, email = ? where company_id = ?", f.need("company_name"), f.need("email"), id) == 0)
                throw new Problem(404, "This insurance company was not found.");
            saveCompanyPhones(id, f.text("phones"));
            return null;
        });
    }

    @PostMapping("/companies/{id}/delete")
    public void deleteCompany(@PathVariable int id) {
        if (db.run("delete from insurance_company where company_id = ?", id) == 0)
            throw new Problem(404, "This insurance company was not found.");
    }

    @GetMapping("/policies")
    public Map<String, Object> policies() {
        var list = db.q("""
            select pl.policy_id, pl.company_id, c.company_name, pl.patient_ssn, pt.patient_no,
              concat(p.first_name, ' ', p.last_name) patient, pl.policy_no, pl.coverage_percent,
              pl.valid_from, pl.valid_to, (curdate() between pl.valid_from and pl.valid_to) active
            from insurance_policy pl
            join insurance_company c on c.company_id = pl.company_id
            join patient pt on pt.ssn = pl.patient_ssn
            join person p on p.ssn = pt.ssn
            order by active desc, c.company_name, p.last_name""");
        var companies = db.q("select company_id, company_name from insurance_company order by company_name");
        var patients = db.q("select pt.ssn, pt.patient_no, concat(p.first_name, ' ', p.last_name) name from patient pt join person p on p.ssn = pt.ssn order by p.first_name, p.last_name");
        return Map.of("list", list, "companies", companies, "patients", patients);
    }

    private BigDecimal coverage(Req f) {
        BigDecimal cov = f.number("coverage_percent");
        if (cov.compareTo(BigDecimal.ZERO) < 0 || cov.compareTo(BigDecimal.valueOf(100)) > 0)
            throw new Problem("Coverage must be between 0 and 100.");
        return cov;
    }

    @PostMapping("/policies")
    public Map<String, Object> addPolicy(@RequestBody Map<String, Object> body) {
        Req f = Req.of(body);
        BigDecimal cov = coverage(f);
        String from = f.date("valid_from"), to = f.date("valid_to");
        if (to.compareTo(from) < 0) throw new Problem("End date cannot be before start date.");
        return Map.of("policy_id", db.insert("insurance_policy",
            "company_id", f.whole("company_id"), "patient_ssn", f.need("patient_ssn"),
            "policy_no", f.need("policy_no"), "coverage_percent", cov, "valid_from", from, "valid_to", to));
    }

    @PostMapping("/policies/{id}")
    public void editPolicy(@PathVariable int id, @RequestBody Map<String, Object> body) {
        Req f = Req.of(body);
        BigDecimal cov = coverage(f);
        String from = f.date("valid_from"), to = f.date("valid_to");
        if (to.compareTo(from) < 0) throw new Problem("End date cannot be before start date.");
        if (db.run("update insurance_policy set company_id = ?, policy_no = ?, coverage_percent = ?, valid_from = ?, valid_to = ? where policy_id = ?",
            f.whole("company_id"), f.need("policy_no"), cov, from, to, id) == 0)
            throw new Problem(404, "This policy was not found.");
    }

    @PostMapping("/policies/{id}/delete")
    public void deletePolicy(@PathVariable int id) {
        if (db.run("delete from insurance_policy where policy_id = ?", id) == 0)
            throw new Problem(404, "This policy was not found.");
    }

    /* ---------- rule checks, accounts, reset ---------- */
    @GetMapping("/checks") List<Map<String, Object>> checkList() { return checks.list(); }
    @PostMapping("/checks") List<Map<String, Object>> runChecks() { return checks.run(); }

    @GetMapping("/accounts")
    public List<Map<String, Object>> accounts() {
        return db.q("select u.user_id, u.username, u.is_active, concat(p.first_name, ' ', p.last_name) name, r.role from user_account u join person p on p.ssn = u.ssn join person_role r on r.ssn = u.ssn order by r.role, p.last_name");
    }

    /** Employees do not sign up themselves. The administrator creates the person, the job and the account together. */
    @PostMapping("/accounts")
    public void addEmployee(@RequestBody Map<String, Object> body) {
        Req f = Req.of(body);
        String role = f.oneOf("role", "doctor", "nurse", "receptionist", "officer"), ssn = f.need("ssn"), today = db.today();
        db.tx(() -> {
            clinic.register(f);
            switch (role) {
                case "doctor" -> db.insert("doctor", "ssn", ssn, "dept_id", db.one("select min(dept_id) id from department").get("id"), "specialty", f.need("specialty"), "degree", f.need("degree"), "dept_start_date", today,
                    "room_id", db.one("select (select max(room_id) from doctor where specialty = ?) id", f.need("specialty")).get("id")); // the same clinic as colleagues
                case "officer" -> db.insert("insurance_officer", "ssn", ssn, "company_id", f.whole("company_id"));
                default -> {
                    db.insert("staff", "ssn", ssn, "location_id", f.whole("location_id"), "job_title", role.equals("nurse") ? "Nurse" : "Receptionist");
                    if (role.equals("nurse")) db.insert("nurse", "ssn", ssn, "license_no", f.need("license_no"), "shift", f.oneOf("shift", "day", "evening", "night"));
                    else db.insert("receptionist", "ssn", ssn, "desk_no", f.need("desk_no"));
                }
            }
            return null;
        });
    }

    @PostMapping("/accounts/{id}/toggle")
    public void toggle(@RequestAttribute User user, @PathVariable int id) {
        if (user.id() == id) throw new Problem("You cannot switch off your own account.");
        db.run("update user_account set is_active = 1 - is_active where user_id = ?", id);
    }

    @PostMapping("/reset")
    public void reset(@RequestAttribute User user, HttpServletResponse response) {
        setup.reset();
        // accounts and passwords were made again, so the old cookie no longer fits
        var again = db.one("select user_id from user_account where username = ?", user.username());
        User now = again == null ? null : auth.load(((Number) again.get("user_id")).longValue(), "admin");
        if (now == null) auth.end(response); else auth.start(response, now);
    }
}
