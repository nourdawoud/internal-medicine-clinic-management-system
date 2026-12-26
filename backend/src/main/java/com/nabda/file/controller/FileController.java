package com.nabda.file.controller;

import com.nabda.clinic.service.ClinicService;
import com.nabda.common.Db;
import com.nabda.common.Req;
import com.nabda.common.exception.Problem;
import com.nabda.user.service.Auth.Allow;
import com.nabda.user.service.Auth.User;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

/** Patient files. The contents are stored in MySQL, and every opening by someone else is written down. */
@RestController
@RequestMapping("/api")
public class FileController {
    private static final long ALL_FILES = 50L * 1024 * 1024;
    private final Db db;
    private final ClinicService clinic;

    public FileController(Db db, ClinicService clinic) {
        this.db = db;
        this.clinic = clinic;
    }

    @Allow("patient") @GetMapping("/patient/files")
    public Map<String, Object> mine(@RequestAttribute User user) {
        return Map.of("files", clinic.files(user), "insured", db.count("select count(*) from current_policy where patient_ssn = ?", user.ssn()) > 0,
            "seen", db.q("""
                select x.accessed_at, x.action, concat(p.first_name, ' ', p.last_name) name, r.role, f.original_name
                from record_access x join user_account u on u.user_id = x.user_id join person p on p.ssn = u.ssn join person_role r on r.ssn = u.ssn
                left join uploaded_file f on f.file_id = x.file_id
                where x.patient_ssn = ? order by x.accessed_at desc, x.access_id desc limit 50""", user.ssn()));
    }

    /** Only nurses and administrators add files. Patients and doctors can open them, but not change them. */
    @Allow({"nurse", "admin"}) @PostMapping("/files")
    public void add(@RequestAttribute User user, @RequestParam MultipartFile file, @RequestParam String kind, @RequestParam(required = false) String patient) throws IOException {
        String ssn = clinic.patientSsn(patient == null ? "" : patient);
        if (!List.of("Lab result", "Scan", "Letter").contains(kind)) throw new Problem("Choose a valid kind.");
        byte[] data = file.getBytes();
        String type = typeOf(data);
        String name = file.getOriginalFilename() == null ? "" : file.getOriginalFilename().replaceAll(".*[/\\\\]", "").replaceAll("\\p{Cntrl}", "").trim();
        if (name.isEmpty()) throw new Problem("The file needs a name.");
        db.tx(() -> {
            db.lock("patient", "ssn", ssn);
            if (db.count("select coalesce(sum(size_bytes), 0) from uploaded_file where patient_ssn = ?", ssn) + data.length > ALL_FILES) throw new Problem(409, "A record can hold 50 MB of files. Remove one first.");
            long id = db.insert("uploaded_file", "patient_ssn", ssn, "uploaded_by", user.id(), "file_type", kind, "original_name", name, "storage_path", path(), "mime_type", type, "size_bytes", data.length, "uploaded_at", db.now());
            db.insert("file_content", "file_id", id, "content", data);
            clinic.note(user, ssn, id, "added file");
            return null;
        });
    }

    /** The contents are in the table file_content, so the path only has to be different for every file. */
    public static String path() { return "file_content/" + java.util.UUID.randomUUID(); }

    /** The first bytes say what a file really is. Its name or the browser could be wrong. */
    private static String typeOf(byte[] d) {
        if (starts(d, 0x25, 0x50, 0x44, 0x46, 0x2D)) return "application/pdf";
        if (starts(d, 0xFF, 0xD8, 0xFF)) return "image/jpeg";
        if (starts(d, 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)) return "image/png";
        throw new Problem("Choose a PDF, JPG or PNG file.");
    }

    private static boolean starts(byte[] d, int... first) {
        if (d.length < first.length) return false;
        for (int i = 0; i < first.length; i++) if ((d[i] & 0xFF) != first[i]) return false;
        return true;
    }

    @Allow({"patient", "doctor", "nurse", "officer"}) @GetMapping("/files/{id}")
    public ResponseEntity<byte[]> open(@RequestAttribute User user, @PathVariable int id) {
        String missing = "This file was not found.";
        var f = db.must(missing, "select patient_ssn, original_name, mime_type, shared_with_insurer from uploaded_file where file_id = ?", id);
        String ssn = (String) f.get("patient_ssn");
        boolean ok = user.role().equals("officer")
            ? ((Number) f.get("shared_with_insurer")).intValue() == 1 && db.one("select 1 from current_policy p join insurance_officer o on o.company_id = p.company_id where p.patient_ssn = ? and o.ssn = ?", ssn, user.ssn()) != null
            : clinic.mayOpen(user, ssn);
        if (!ok) throw new Problem(404, missing); // the same answer as for a file that does not exist
        byte[] data = (byte[]) db.must("Only the details of this file were saved. Add the file again.", "select content from file_content where file_id = ?", id).get("content");
        clinic.note(user, ssn, (long) id, "opened file");
        return ResponseEntity.ok().contentType(MediaType.parseMediaType((String) f.get("mime_type")))
            .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline().filename((String) f.get("original_name"), StandardCharsets.UTF_8).build().toString())
            .header(HttpHeaders.CACHE_CONTROL, "private, no-store").header("X-Content-Type-Options", "nosniff").body(data);
    }

    @Allow("patient") @PostMapping("/files/{id}/share")
    public void share(@RequestAttribute User user, @PathVariable int id, @RequestBody Map<String, Object> body) {
        boolean on = Req.of(body).oneOf("shared", "yes", "no").equals("yes");
        if (on && db.one("select 1 from current_policy where patient_ssn = ?", user.ssn()) == null) throw new Problem("You have no insurance company to share with.");
        db.must("This file was not found.", "select 1 from uploaded_file where file_id = ? and patient_ssn = ?", id, user.ssn());
        db.run("update uploaded_file set shared_with_insurer = ? where file_id = ?", on ? 1 : 0, id);
    }

    /** Nurses and administrators can remove any file, whoever added it. */
    @Allow({"nurse", "admin"}) @PostMapping("/files/{id}/remove")
    public void remove(@PathVariable int id) {
        if (db.run("delete from uploaded_file where file_id = ?", id) == 0) throw new Problem(404, "This file was not found.");
    }

    /** The administrator manages the files but cannot open them, so only the details are sent. */
    @Allow("admin") @GetMapping("/files")
    public Map<String, Object> all() {
        return Map.of("files", db.q("""
                select f.file_id, f.file_type, f.original_name, f.size_bytes, f.uploaded_at, pt.patient_no,
                  concat(p.first_name, ' ', p.last_name) patient, concat(b.first_name, ' ', b.last_name) added_by
                from uploaded_file f join patient pt on pt.ssn = f.patient_ssn join person p on p.ssn = pt.ssn
                join user_account u on u.user_id = f.uploaded_by join person b on b.ssn = u.ssn
                order by f.uploaded_at desc, f.file_id desc"""),
            "patients", db.q("select pt.patient_no, concat(p.first_name, ' ', p.last_name) name from patient pt join person p on p.ssn = pt.ssn order by p.first_name, p.last_name"));
    }

    @Allow("officer") @GetMapping("/insurer/files")
    public List<Map<String, Object>> shared(@RequestAttribute User user) {
        return db.q("""
            select f.file_id, f.file_type, f.original_name, f.size_bytes, f.uploaded_at, 1 is_stored, concat(p.first_name, ' ', p.last_name) patient
            from uploaded_file f join current_policy c on c.patient_ssn = f.patient_ssn join person p on p.ssn = f.patient_ssn join insurance_officer o on o.company_id = c.company_id
            where o.ssn = ? and f.shared_with_insurer = 1 and exists (select 1 from file_content c where c.file_id = f.file_id) order by f.uploaded_at desc""", user.ssn());
    }
}
