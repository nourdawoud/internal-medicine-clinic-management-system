package com.nabda.config;

import com.nabda.clinic.service.ClinicService;
import com.nabda.common.Db;
import com.nabda.file.controller.FileController;
import com.nabda.user.service.Auth;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.stereotype.Component;

/** Creates the tables that are missing and fills an empty database with invented data. */
@Component
public class Setup implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(Setup.class);
    /** Used on your own computer. Online, SAMPLE_PASSWORD replaces it. */
    private static final String SAMPLE_PASSWORD = "demo1234";
    private final Db db;
    private final String adminPassword;
    private final String samplePassword;
    private final boolean online;
    private long random;

    public Setup(Db db, @Value("${clinic.admin-password}") String adminPassword, @Value("${clinic.sample-password}") String samplePassword, @Value("${clinic.cookie-secure}") boolean online) {
        this.db = db;
        this.adminPassword = adminPassword;
        this.samplePassword = samplePassword.isEmpty() ? SAMPLE_PASSWORD : samplePassword;
        this.online = online;
    }

    @Override
    public void run(ApplicationArguments args) throws Exception {
        createTables();
        // Refresh the two procedures used by booking and payment on both fresh and existing databases.
        runFile("db/procedure_migration.sql");
        if (db.count("select count(*) from department") == 0) {
            db.tx(() -> { fill(); return null; });
            log.info("Sample data added");
        }
        savedPasswords();
    }

    /** An empty database gets the hospital's own SQL file first and then the additions the website needs. */
    private void createTables() throws Exception {
        if (db.count("select count(*) from information_schema.tables where table_schema = database() and table_name = 'department'") == 0) {
            // the same settings the SQL file gives a new database, whatever the server's default is
            db.jdbc.execute("alter database character set utf8mb4 collate utf8mb4_0900_as_cs");
            runFile("db/internal_medicine_schema_final.sql");
            runFile("db/website_additions.sql");
            log.info("Tables created");
        }
        // the last thing in website_additions.sql; without it this is an unfinished or a different database
        if (db.count("select count(*) from information_schema.triggers where trigger_schema = database() and trigger_name = 'officer_company_update'") == 0)
            throw new IllegalStateException("This database does not have the tables of this website. Use an empty database.");
    }

    /** Runs a file written for the mysql program, where DELIMITER changes what ends a statement. */
    private void runFile(String name) throws Exception {
        String end = ";";
        var sql = new StringBuilder();
        for (String line : new ClassPathResource(name).getContentAsString(StandardCharsets.UTF_8).split("\\R")) {
            String t = line.strip(), up = t.toUpperCase();
            if (sql.isEmpty() && (t.isEmpty() || t.startsWith("--"))) continue;
            if (up.startsWith("DELIMITER ")) { end = t.substring(10).strip(); continue; }
            sql.append(line).append('\n');
            if (!t.endsWith(end)) continue;
            String one = sql.substring(0, sql.lastIndexOf(end));
            sql.setLength(0);
            // the connection already chose the database and the characters
            if (!one.strip().toUpperCase().matches("(?s)(CREATE DATABASE|USE|SET NAMES)\\b.*")) db.jdbc.execute(one);
        }
        if (!sql.isEmpty()) throw new IllegalStateException("The last statement in " + name + " does not end.");
    }

    /** The saved accounts always have the password in SAMPLE_PASSWORD. The administrator and people who signed up keep their own. */
    private void savedPasswords() {
        if (samplePassword.equals(SAMPLE_PASSWORD)) return;
        String hash = Auth.PASSWORDS.encode(samplePassword);
        for (var u : db.q("select user_id, password_hash from user_account where ssn < '00000000001000' and username <> 'admin'"))
            if (!Auth.PASSWORDS.matches(samplePassword, (String) u.get("password_hash"))) db.run("update user_account set password_hash = ? where user_id = ?", hash, u.get("user_id"));
    }

    /** What the doctor found in past visits, and which visit each prescription came from. */
    private void results() {
        String[][] found = {{"Cardiology", "Blood pressure is above target. Continue treatment and check again in a month."}, {"Gastroenterology", "Acid reflux. Avoid late meals and finish the medicine course."}, {"Endocrinology", "Blood sugar is improving. Keep the same dose."},
            {"Nephrology", "Kidney function is stable. Drink more water and repeat the blood test."}, {"Pulmonology", "Mild asthma. Use the inhaler before exercise."}, {"Rheumatology", "Joint inflammation. Rest, gentle exercise and the prescribed medicine."}};
        // one doctor at a time, because the trigger on appointment locks the doctor
        for (var f : found) for (var d : db.q("select ssn from doctor where specialty = ?", f[0]))
            db.run("update appointment set diagnosis = ? where doctor_ssn = ? and status = 'completed' and diagnosis is null", f[1], d.get("ssn"));
        db.run("update prescription r join treatment_relationship t on t.treatment_id = r.treatment_id set r.appointment_id = (select max(a.appointment_id) from appointment a where a.patient_ssn = t.patient_ssn and a.doctor_ssn = t.doctor_ssn and a.status = 'completed' and date(a.start_time) <= r.prescribed_date) where r.appointment_id is null");
    }

    private Object userId(String ssn) {
        var u = db.one("select user_id from user_account where ssn = ?", ssn);
        return u == null ? null : u.get("user_id");
    }

    /** Real documents for the first patient. */
    private void sampleFiles() {
        String ssn = "00000000000401";
        Object hana = userId("00000000000101"), nurse = userId("00000000000201");
        if (hana == null || nurse == null) return;
        long blood = file(ssn, nurse, "Lab result", "blood-test.pdf", "application/pdf", -12, 1);
        long scan = file(ssn, nurse, "Scan", "chest-xray.jpg", "image/jpeg", -11, 0);
        long letter = file(ssn, nurse, "Letter", "discharge-letter.pdf", "application/pdf", -10, 0);
        Object[][] seen = {{nurse, blood, "added file", -12, "15:00"}, {nurse, scan, "added file", -11, "15:00"}, {nurse, letter, "added file", -10, "15:00"}, {hana, null, "opened record", -9, "09:05"}, {hana, blood, "opened file", -9, "09:07"}, {hana, scan, "opened file", -9, "09:09"}, {nurse, null, "opened record", -6, "10:15"}};
        for (var x : seen) db.insert("record_access", "user_id", x[0], "patient_ssn", ssn, "file_id", x[1], "action", x[2], "accessed_at", day((int) x[3]) + " " + x[4]);
    }

    private long file(String ssn, Object by, String kind, String name, String type, int ago, int shared) {
        byte[] data;
        try {
            data = new ClassPathResource("samples/" + name).getContentAsByteArray();
        } catch (java.io.IOException e) {
            throw new java.io.UncheckedIOException(e);
        }
        long id = db.insert("uploaded_file", "patient_ssn", ssn, "uploaded_by", by, "file_type", kind, "original_name", name, "storage_path", FileController.path(), "mime_type", type, "size_bytes", data.length, "uploaded_at", day(ago) + " 15:00", "shared_with_insurer", shared);
        db.insert("file_content", "file_id", id, "content", data);
        return id;
    }

    /** One account that has not booked yet, so it is a user and not a patient. */
    private void sampleUser() {
        person(501, "Nour", "Salem", "F", "1996-03-19", "user");
    }

    /** Empties every table, then adds the sample data again. */
    public synchronized void reset() {
        var tables = db.q("select table_name name from information_schema.tables where table_schema = database() and table_type = 'BASE TABLE'");
        db.jdbc.execute((ConnectionCallback<Void>) c -> {
            try (var st = c.createStatement()) {
                st.execute("set foreign_key_checks = 0");
                try {
                    for (var t : tables) st.execute("truncate table " + t.get("name"));
                } finally {
                    st.execute("set foreign_key_checks = 1");
                }
            }
            return null;
        });
        db.tx(() -> { fill(); return null; });
    }

    /* ---------- sample data ---------- */
    private double next() {
        random = random * 16807 % 2147483647;
        return random / 2147483647.0;
    }
    private <T> T pick(List<T> list) { return list.get((int) (next() * list.size())); }
    private static String two(int n) { return String.format("%02d", n); }

    private static final Object[][] PLACES = {{"Building A", 1, "12 Nabda Street, Cairo. First building on the left after the main gate."}, {"Building B", 3, "12 Nabda Street, Cairo. Straight ahead from the main gate, then the lift to floor 3."}, {"Building C", 2, "12 Nabda Street, Cairo. On the right, behind the emergency entrance."}};
    private static final Object[][] ROOMS = {{1, "A-101", "clinic", 2}, {1, "A-102", "clinic", 2}, {1, "A-103", "clinic", 2}, {2, "B-301", "ward", 4}, {2, "B-302", "ward", 4}, {2, "B-310", "clinic", 2}, {3, "C-201", "icu", 1}, {3, "C-202", "icu", 1}, {3, "C-210", "operating", 1}, {1, "A-104", "clinic", 2}, {2, "B-311", "clinic", 2}};
    /** number, name, sex, birth date, specialty, degree, clinic room, hours (1 is Sunday). Two doctors share a room at different times. */
    private static final Object[][] DOCTORS = {
        {101, "Hana", "Farouk", "F", "1978-04-12", "Cardiology", "MD, Cardiology", "A-101", "1 09:00 13:00,3 09:00 13:00,5 09:00 12:00"},
        {102, "Omar", "Selim", "M", "1972-09-30", "Gastroenterology", "MD, Internal Medicine", "A-102", "1 10:00 14:00,2 10:00 14:00,4 09:00 12:00"},
        {103, "Nadia", "Rashad", "F", "1984-01-22", "Endocrinology", "MSc, Endocrinology", "A-103", "2 09:00 13:00,4 09:00 13:00,5 09:00 13:00"},
        {104, "Karim", "Adel", "M", "1980-06-05", "Nephrology", "MD, Nephrology", "B-310", "3 09:00 14:00,5 09:00 14:00"},
        {105, "Salma", "Hegazy", "F", "1987-11-17", "Pulmonology", "MSc, Chest Medicine", "B-311", "1 09:00 13:00,2 09:00 13:00,4 09:00 13:00"},
        {106, "Tarek", "Mansour", "M", "1975-03-08", "Rheumatology", "MD, Rheumatology", "A-104", "1 09:00 12:00,4 13:00 17:00"},
        {107, "Yara", "Mostafa", "F", "1985-08-19", "Cardiology", "MSc, Cardiology", "A-101", "2 10:00 15:00,4 10:00 15:00,7 10:00 13:00"},
        {108, "Sameh", "Fahmy", "M", "1981-12-02", "Gastroenterology", "MD, Gastroenterology", "A-102", "3 12:00 17:00,5 12:00 17:00,7 09:00 12:00"},
        {109, "Dalia", "Shukry", "F", "1976-05-27", "Endocrinology", "MD, Endocrinology", "A-103", "1 14:00 18:00,3 14:00 18:00,7 11:00 14:00"},
        {110, "Amr", "Helmy", "M", "1988-02-14", "Nephrology", "MSc, Nephrology", "B-310", "1 12:00 16:00,2 12:00 16:00,4 10:00 13:00"},
        {111, "Rana", "Sherif", "F", "1983-10-08", "Pulmonology", "MD, Chest Medicine", "B-311", "3 13:00 17:00,5 13:00 17:00,7 10:00 14:00"},
        {112, "Khaled", "Naguib", "M", "1979-07-23", "Rheumatology", "MSc, Rheumatology", "A-104", "2 13:00 17:00,5 10:00 14:00"}};

    private static String username(Object[] x) { return (int) x[0] == 101 ? "doctor" : ((String) x[1]).toLowerCase(); }

    private Doc doctor(Object[] x) {
        int n = (int) x[0];
        String ssn = person(n, (String) x[1], (String) x[2], (String) x[3], (String) x[4], username(x));
        var room = db.one("select room_id, location_id from room where room_no = ?", x[7]);
        db.insert("doctor", "ssn", ssn, "dept_id", 1, "room_id", room.get("room_id"), "specialty", x[5], "degree", x[6], "dept_start_date", (2010 + n % 7) + "-09-01");
        return new Doc(ssn, ((Number) room.get("location_id")).intValue(), (String) x[8]);
    }

    private void hours(String ssn, String week) {
        for (String day : week.split(",")) {
            String[] h = day.split(" ");
            db.insert("doctor_availability", "doctor_ssn", ssn, "week_day", Integer.parseInt(h[0]), "start_time", h[1], "end_time", h[2]);
        }
    }

    private record Doc(String ssn, int place, String week) {
        /** The half hours this doctor works on a date. */
        List<String> times(LocalDate date) {
            for (String day : week.split(",")) {
                String[] h = day.split(" ");
                if (Integer.parseInt(h[0]) == ClinicService.weekDay(date)) return ClinicService.halfHours(h[1], h[2]);
            }
            return List.of();
        }
    }
    private record Pat(String ssn, Integer company, Long policy) { }
    private record Treat(long id, Pat patient, int doctor) { }

    private LocalDate base;
    private Map<String, Long> users;
    private String sampleHash;

    private String day(int n) { return base.plusDays(n).toString(); }
    /** The fourth half hour on one of this doctor's next working days. */
    private String soon(Doc d, int skip) {
        for (int n = 1; ; n++) {
            var t = d.times(base.plusDays(n));
            if (!t.isEmpty() && skip-- == 0) return day(n) + " " + t.get(3);
        }
    }

    private String person(int n, String first, String last, String sex, String dob, String user) {
        String ssn = String.format("%014d", n);
        db.insert("person", "ssn", ssn, "first_name", first, "last_name", last, "sex", sex, "dob", dob, "email", user + "@nabda.test", "address", n + " Nile Street");
        db.insert("person_phone", "ssn", ssn, "phone", String.format("000 100 %04d", n));
        if (n % 3 == 0) db.insert("person_phone", "ssn", ssn, "phone", String.format("000 200 %04d", n));
        String hash = sampleHash;
        // online, the administrator never gets the sample password
        if (user.equals("admin") && (online || !adminPassword.isEmpty())) hash = Auth.PASSWORDS.encode(adminPassword.isEmpty() ? UUID.randomUUID().toString() : adminPassword);
        users.put(ssn, db.insert("user_account", "ssn", ssn, "username", user, "password_hash", hash, "created_at", day(-200) + " 09:00"));
        return ssn;
    }

    private void fill() {
        random = 7;
        base = db.clock().toLocalDate();
        users = new HashMap<>();
        sampleHash = Auth.PASSWORDS.encode(samplePassword);

        db.insert("department", "dept_code", "IM", "dept_name", "Internal Medicine");
        for (int i = 0; i < PLACES.length; i++) {
            long id = db.insert("department_location", "dept_id", 1, "building", PLACES[i][0], "floor", PLACES[i][1], "address", PLACES[i][2], "phone", "000 0000 1" + i + "0");
            if (i < 2) db.insert("location_phone", "location_id", id, "phone", "000 0000 1" + i + "1");
        }
        db.insert("insurance_company", "company_name", "Lotus Health Cover", "email", "claims@lotus.test");
        db.insert("insurance_company", "company_name", "Papyrus Mutual", "email", "approvals@papyrus.test");
        for (int i = 1; i < 3; i++) db.insert("insurance_company_phone", "company_id", i, "phone", "000 0000 2" + i + "0");

        for (var r : ROOMS) db.insert("room", "location_id", r[0], "room_no", r[1], "room_type", r[2], "capacity", r[3]);
        var docs = new ArrayList<Doc>();
        for (var x : DOCTORS) {
            Doc doc = doctor(x);
            hours(doc.ssn(), doc.week());
            docs.add(doc);
        }
        db.insert("department_chair", "dept_id", 1, "doctor_ssn", docs.get(1).ssn(), "start_date", "2021-01-01");

        Object[][] s = {
            {201, "Mona", "Sabry", "F", "1992-02-14", "nurse", "nurse", "shift", "day", 2}, {202, "Youssef", "Nabil", "M", "1990-08-03", "youssef", "nurse", "shift", "night", 3},
            {203, "Dina", "Kamal", "F", "1995-05-26", "reception", "receptionist", "desk_no", "A1", 1}, {204, "Hassan", "Zaki", "M", "1988-12-19", "hassan", "receptionist", "desk_no", "B1", 2},
            {205, "Rania", "Fathy", "F", "1983-07-07", "admin", "admin", "access_level", 1, 1}};
        for (var x : s) {
            String ssn = person((int) x[0], (String) x[1], (String) x[2], (String) x[3], (String) x[4], (String) x[5]);
            db.insert("staff", "ssn", ssn, "location_id", x[9], "job_title", x[6].equals("nurse") ? "Nurse" : x[6].equals("admin") ? "Administrator" : "Receptionist");
            if (x[6].equals("nurse")) db.insert("nurse", "ssn", ssn, "license_no", "N-" + (4000 + (int) x[0]), x[7], x[8]);
            else db.insert((String) x[6], "ssn", ssn, x[7], x[8]);
        }
        String[] officers = {person(301, "Laila", "Aziz", "F", "1986-10-10", "insurance"), person(302, "Sherif", "Gamal", "M", "1981-04-28", "sherif")};
        for (int i = 0; i < 2; i++) db.insert("insurance_officer", "ssn", officers[i], "company_id", i + 1);

        String[] history = {"High blood pressure since 2018", "Type 2 diabetes", "Penicillin allergy", "Asthma since childhood", null, "Previous kidney stones", "Thyroid treatment", null};
        String[][] p = {{"Amal", "Fouad", "F", "1969-03-15"}, {"Mahmoud", "Eid", "M", "1958-07-21"}, {"Farida", "Nour", "F", "1994-12-02"}, {"Ziad", "Hamdy", "M", "1987-05-18"}, {"Samira", "Lotfy", "F", "1951-01-09"}, {"Adham", "Reda", "M", "2001-08-25"},
            {"Noha", "Shawky", "F", "1979-10-31"}, {"Ibrahim", "Saad", "M", "1965-02-11"}, {"Jana", "Ezzat", "F", "1998-06-06"}, {"Walid", "Tawfik", "M", "1974-09-14"}, {"Heba", "Anwar", "F", "1983-04-04"}, {"Mostafa", "Galal", "M", "1990-11-23"}};
        String[][] family = {{"Sara", "Sister"}, {"Ahmed", "Brother"}, {"Leila", "Mother"}, {"Hossam", "Father"}};
        var pats = new ArrayList<Pat>();
        for (int i = 0; i < p.length; i++) {
            String ssn = person(401 + i, p[i][0], p[i][1], p[i][2], p[i][3], i == 0 ? "patient" : p[i][0].toLowerCase());
            Integer company = i % 3 == 2 ? null : (Integer) (i % 3 + 1);
            db.insert("patient", "ssn", ssn, "patient_no", "P-" + (1001 + i), "medical_history", history[i % 8]);
            db.insert("patient_emergency_contact", "patient_ssn", ssn, "contact_phone", "000 300 0" + (401 + i), "contact_name", family[i % 4][0] + " " + p[i][1], "relationship", family[i % 4][1]);
            Long policy = company == null ? null : db.insert("insurance_policy", "company_id", company, "patient_ssn", ssn, "policy_no", "POL-" + company + two(i) + "7", "coverage_percent", 100, "valid_from", day(-400), "valid_to", day(365));
            pats.add(new Pat(ssn, company, policy));
        }
        String[][] medicines = {{"Amlodipine", "5 mg", "tablet"}, {"Metformin", "500 mg", "tablet"}, {"Omeprazole", "20 mg", "capsule"}, {"Salbutamol", "100 mcg", "inhaler"}, {"Levothyroxine", "50 mcg", "tablet"}, {"Paracetamol", "500 mg", "tablet"}, {"Atorvastatin", "20 mg", "tablet"}, {"Allopurinol", "100 mg", "tablet"}};
        for (var m : medicines) db.insert("medication", "generic_name", m[0], "strength", m[1], "form", m[2]);

        // every patient has a main doctor, some have two
        var treats = new ArrayList<Treat>();
        for (int i = 0; i < pats.size(); i++)
            for (int k = 0; k < (i % 2 == 0 ? 2 : 1); k++) {
                int doc = k == 0 ? i % 6 : 6 + (i / 2) % 6;
                long id = db.insert("treatment_relationship", "patient_ssn", pats.get(i).ssn(), "doctor_ssn", docs.get(doc).ssn(), "start_date", day(-150 + i * 7 + k * 20), "end_date", i == 7 ? day(-20) : null, "weekly_hours", 1 + ((i + k) % 5) * .5);
                treats.add(new Treat(id, pats.get(i), doc));
            }

        // appointments, payments and refunds
        var taken = new HashSet<String>();
        var ahead = new ArrayList<Long>();
        ahead.add(visit(pats.get(0), docs.get(0), soon(docs.get(0), 0), "booked", true, taken));
        ahead.add(visit(pats.get(4), docs.get(0), soon(docs.get(0), 1), "booked", true, taken));
        ahead.add(0L);
        ahead.add(visit(pats.get(0), docs.get(2), soon(docs.get(2), 1), "booked", false, taken));
        for (int n = -84; n <= ClinicService.DAYS_AHEAD; n++) {
            LocalDate date = base.plusDays(n);
            var working = treats.stream().filter(t -> !docs.get(t.doctor()).times(date).isEmpty()).toList();
            if (working.isEmpty()) continue;
            for (int k = 0, m = 2 + (int) (next() * 3); k < m; k++) {
                Treat t = pick(working);
                String start = date + " " + pick(docs.get(t.doctor()).times(date));
                if (n < 0) visit(t.patient(), docs.get(t.doctor()), start, next() < .12 ? "cancelled" : "completed", true, taken);
                else ahead.add(visit(t.patient(), docs.get(t.doctor()), start, "booked", next() < .7, taken));
            }
        }

        for (int i = 0; i < pats.size(); i++) for (int k = 7; k >= 0; k--)
            db.insert("vital_sign", "patient_ssn", pats.get(i).ssn(), "nurse_ssn", (i + k) % 2 == 0 ? "00000000000201" : "00000000000202", "recorded_at", day(-k * 9 - 1) + " 10:" + two(i * 4), "systolic_bp", 114 + (i * 5) % 30 + Math.round(next() * 12),
                "diastolic_bp", 70 + (i * 3) % 16 + Math.round(next() * 8), "heart_rate", 64 + Math.round(next() * 26), "temp_c", Math.round((36.4 + next() * 1.1) * 10) / 10.0);

        // hospital stays: patient, doctor, from, to, reason, room
        Object[][] stays = {{1, 1, -72, -68, "Stomach bleeding, observation", 4}, {4, 4, -55, -47, "Pneumonia", 5}, {7, 1, -40, -38, "Severe dehydration", 4}, {9, 3, -26, -21, "Kidney infection", 5}, {0, 0, -100, -96, "Chest pain, observation", 7},
            {4, 4, -2, null, "Breathing difficulty", 7}, {9, 3, -3, null, "Kidney function monitoring", 4}, {10, 4, -1, null, "Fever, tests in progress", 4}};
        for (var x : stays) {
            String doc = docs.get((int) x[1]).ssn();
            long id = db.insert("admission", "patient_ssn", pats.get((int) x[0]).ssn(), "admitting_doctor_ssn", doc, "admission_date", day((int) x[2]) + " 12:00", "discharge_date", x[3] == null ? null : day((int) x[3]) + " 12:00", "reason", x[4]);
            db.insert("room_reservation", "room_id", x[5], "admission_id", id, "start_time", day((int) x[2]) + " 12:00", "end_time", day(x[3] == null ? 3 : (int) x[3]) + " 12:00");
            // the insurer approves a stay before it pays for it
            Pat pat = pats.get((int) x[0]);
            if (pat.policy() == null) continue;
            boolean over = x[3] != null;
            db.insert("admission_approval", "admission_id", id, "policy_id", pat.policy(), "status", over ? "approved" : "pending", "requested_at", day((int) x[2]) + " 13:00", "decided_at", over ? day((int) x[2]) + " 16:00" : null);
            if (!over) continue;
            long y = db.insert("payment", "admission_id", id, "amount", 1500 * ((int) x[3] - (int) x[2]));
            db.insert("insurance_payment", "payment_id", y, "policy_id", pat.policy(), "claim_no", "CL-" + (9000 + y));
            db.run("update payment set status = 'paid', paid_at = ? where payment_id = ?", day((int) x[3]) + " 12:00", y);
        }

        // most coming visits have the doctor's clinic room; the doctor still picks one for the others
        for (int i = 0; i < ahead.size(); i++) if (ahead.get(i) != 0 && i % 5 != 2) ClinicService.holdRoom(db, ahead.get(i));

        // prescriptions; insured patients need a decision from their company
        Object[][] medicine = {{1, 5, "mg", 1}, {3, 20, "mg", 1}, {2, 500, "mg", 2}, {8, 100, "mg", 1}, {4, 100, "mcg", 4}, {6, 500, "mg", 3}};
        for (int k = 0; k < treats.size(); k++) for (int j = 0; j < 2; j++) {
            if (j == 1 && k % 2 == 1) continue;
            int ago = j == 0 ? -60 : -5;
            Treat t = treats.get(k);
            long id = db.insert("prescription", "treatment_id", t.id(), "prescribed_date", day(ago - k % 4), "notes", k % 3 == 0 ? "Take after food" : null);
            item(id, medicine[t.doctor() % 6], ago, k);
            if (k % 2 == 0) item(id, new Object[] {7, 20, "mg", 1}, ago, k);
            if (t.patient().company() == null) continue;
            String status = j == 1 ? "pending" : k % 5 == 4 ? "rejected" : "approved";
            boolean decided = j == 0;
            db.insert("prescription_approval", "prescription_id", id, "policy_id", t.patient().policy(), "status", status, "requested_at", day(ago - k % 4) + " 11:00",
                "decided_by", decided ? officers[t.patient().company() - 1] : null, "decided_at", decided ? day(ago + 1) + " 09:00" : null, "rejection_reason", status.equals("rejected") ? "Please send the latest test results" : null);
        }

        results();
        sampleFiles();
        sampleUser();
        String[][] messages = {{"Maha Lotfy", "Opening hours", "Are the clinics open on Saturday?", "new"}, {"Ali Naguib", "Insurance", "Can I add my insurance after I register?", "new"}, {"Rania Adel", "Directions", "Which entrance is closest to Building B?", "answered"}};
        for (int i = 0; i < 3; i++)
            db.insert("contact_request", "visitor_name", messages[i][0], "email", "visitor" + (i + 1) + "@mail.test", "subject", messages[i][1], "message", messages[i][2], "status", messages[i][3], "handled_by_ssn", i == 2 ? "00000000000203" : null, "submitted_at", day(-i - 1) + " 13:20");
    }

    private void item(long prescription, Object[] m, int ago, int k) {
        db.insert("prescription_item", "prescription_id", prescription, "medication_id", m[0], "dose_amount", m[1], "dose_unit", m[2], "frequency_per_day", m[3], "start_date", day(ago - k % 4), "end_date", day(ago + 30));
    }

    /** Returns 0 when the doctor or the patient is busy. */
    private long visit(Pat p, Doc doc, String start, String status, boolean pay, Set<String> taken) {
        if (taken.contains(doc.ssn() + start) || taken.contains(p.ssn() + start)) return 0;
        taken.add(doc.ssn() + start);
        taken.add(p.ssn() + start);
        LocalDate before = LocalDate.parse(start.substring(0, 10)).minusDays(1), paid = before.isBefore(base) ? before : base.minusDays(1);
        String at = paid + " 10:00", off = paid + " 18:00";
        boolean cancelled = status.equals("cancelled");
        long id = db.insert("appointment", "patient_ssn", p.ssn(), "doctor_ssn", doc.ssn(), "location_id", doc.place(), "start_time", start, "end_time", ClinicService.plusHalfHour(start), "status", cancelled ? "booked" : status,
            "reason", pick(List.of("Follow-up visit", "Blood pressure review", "Stomach pain", "Test results", "Shortness of breath", "Joint pain", "Medicine review")));
        if (!pay) return id;
        String method = p.company() != null && next() < .45 ? "insurance" : next() < .5 ? "cash" : "card";
        // a payment is saved as pending, gets its type, and is then marked as paid
        long y = db.insert("payment", "appointment_id", id, "amount", ClinicService.FEE);
        switch (method) {
            case "cash" -> db.insert("cash_payment", "payment_id", y, "receipt_no", "R-" + (5000 + y), "received_by_ssn", "00000000000203");
            case "card" -> db.insert("card_payment", "payment_id", y, "card_type", "card", "card_last4", String.format("%04d", 1000 + y * 37 % 9000), "txn_ref", "TXN-" + (7000 + y));
            default -> db.insert("insurance_payment", "payment_id", y, "policy_id", p.policy(), "claim_no", "CL-" + (9000 + y));
        }
        db.run("update payment set status = 'paid', paid_at = ? where payment_id = ?", at, y);
        if (cancelled) {
            // the trigger may add the cancellation row; who, when and why are saved here
            db.run("update appointment set status = 'cancelled' where appointment_id = ?", id);
            db.run("insert into appointment_cancellation (appointment_id, cancelled_by, cancelled_at, reason) values (?, ?, ?, 'Could not attend') on duplicate key update cancelled_by = values(cancelled_by), cancelled_at = values(cancelled_at), reason = values(reason)", id, users.get(p.ssn()), off);
            boolean done = !method.equals("cash"); // cash waits for the desk
            db.insert("refund", "payment_id", y, "refund_amount", ClinicService.FEE, "refund_status", done ? "processed" : "requested", "requested_at", off, "processed_at", done ? off : null);
        }
        return id;
    }
}
