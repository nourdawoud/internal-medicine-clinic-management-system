package com.nabda.common.exception;

import com.nabda.common.Req;
import java.sql.SQLException;
import java.util.Map;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

/** Turns database errors into messages people can act on. */
@RestControllerAdvice
public class GlobalExceptionHandler {
    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);
    private static final Pattern CHECK = Pattern.compile("Check constraint '(\\w+)'");
    private static final Pattern KEY = Pattern.compile("for key '([\\w.]+)'");
    private static final Pattern COLUMN = Pattern.compile("(?:Column|column|Field) '(\\w+)'");
    private static final Map<String, String> RULES = Map.ofEntries(
        Map.entry("ssn_14_digits", "The SSN must be exactly 14 digits."),
        Map.entry("first_name_filled", "Enter a first name."),
        Map.entry("last_name_filled", "Enter a last name."),
        Map.entry("chk_person_sex", "Sex must be M or F."),
        Map.entry("phone_format", "Enter a phone number with 7 to 16 digits."),
        Map.entry("username_length", "The username needs at least 3 characters."),
        Map.entry("contact_phone_format", "Enter the emergency phone number with 7 to 16 digits."),
        Map.entry("chk_treatment_self", "Doctors cannot treat themselves."),
        Map.entry("chk_appt_self", "Doctors cannot book a visit with themselves."),
        Map.entry("weekly_hours_range", "Weekly hours must be more than 0 and at most 168."),
        Map.entry("chk_treatment_dates", "The end date cannot be before the start date."),
        Map.entry("chk_vital_systolic", "Systolic pressure must be between 40 and 300."),
        Map.entry("chk_vital_diastolic", "Diastolic pressure must be between 20 and 200."),
        Map.entry("diastolic_lower", "Diastolic pressure must be lower than systolic."),
        Map.entry("chk_vital_heart", "Heart rate must be between 20 and 300."),
        Map.entry("chk_vital_temp", "Temperature must be between 25 and 45 °C."),
        Map.entry("chk_admission_dates", "The discharge date cannot be before the admission date."),
        Map.entry("chk_item_dose", "The dose must be more than 0."),
        Map.entry("chk_item_freq", "Times per day must be between 1 and 24."),
        Map.entry("frequency_range", "Times per day must be between 1 and 24."),
        Map.entry("chk_item_dates", "The medicine end date cannot be before its start date."),
        Map.entry("week_day_range", "Choose a day of the week."),
        Map.entry("hours_in_order", "The end of the day must be after its start."),
        Map.entry("chk_appt_times", "The end time must be after the start time."),
        Map.entry("chk_res_times", "The end time must be after the start time."),
        Map.entry("chk_res_one_target", "Link the reservation to one appointment or one admission."),
        Map.entry("chk_pay_amount", "The amount must be more than 0."),
        Map.entry("chk_refund_amount", "The refund must be more than 0."),
        Map.entry("card_4_digits", "Enter the last 4 digits of the card."),
        Map.entry("size_limit", "Files can be up to 10 MB."),
        Map.entry("email_format", "Enter a full email address with an @ sign."),
        Map.entry("chk_policy_dates", "A policy cannot end before it starts."),
        Map.entry("chk_room_capacity", "Capacity must be more than 0."));
    /** The triggers of internal_medicine_schema_final.sql answer in short technical words. */
    private static final Map<String, String> SIGNALS = Map.ofEntries(
        Map.entry("doctor has an overlapping appointment", "The doctor already has an appointment at this time. Choose another time."),
        Map.entry("patient has an overlapping appointment", "The patient already has an appointment at this time. Choose another time."),
        Map.entry("room has a conflicting reservation", "This room is already reserved at that time. Choose another room or time."),
        Map.entry("room is closed", "This room is closed. Choose another room."),
        Map.entry("room is not at the appointment location", "Choose a room in the building of this visit."),
        Map.entry("reservation must be inside appointment time", "The room can be reserved only for the time of the visit."),
        Map.entry("reservation must be inside admission period", "The room can be reserved only while the patient is staying."),
        Map.entry("cannot reserve a room for a cancelled appointment", "This visit was cancelled, so it needs no room."),
        Map.entry("refunds exceed the payment", "Refunds cannot be more than the amount paid."),
        Map.entry("only a paid payment can be refunded", "This payment has not been paid yet, so it cannot be refunded."),
        Map.entry("refund amount must be positive", "The refund must be more than 0."),
        Map.entry("payment already has another subtype", "This payment already has another type."),
        Map.entry("policy is not valid on the service date", "The insurance policy is not valid on the day of the visit."),
        Map.entry("policy is not active on the event date", "The insurance policy is not valid on that day."),
        Map.entry("policy belongs to another patient", "This insurance policy belongs to another patient."),
        Map.entry("person would be left with no role; use sp_delete_person", "This person has other records, so the role cannot be removed."));
    private static final Map<String, String> UNIQUE = Map.of(
        "person.PRIMARY", "This SSN is already registered.",
        "user_account.uq_user_username", "This username is taken. Choose another one.",
        "prescription_item.uq_item", "This medicine is already in the prescription. Remove one of them.",
        "insurance_policy.uq_policy", "This policy number is already registered for another patient.",
        "person_phone.PRIMARY", "This phone number is already saved.");

    public static String explain(Throwable error) {
        if (error instanceof Problem) return error.getMessage();
        Throwable t = error;
        while (t != null && !(t instanceof SQLException)) t = t.getCause();
        if (!(t instanceof SQLException e)) return null;
        String m = String.valueOf(e.getMessage());
        return switch (e.getErrorCode()) {
            case 1644 -> SIGNALS.getOrDefault(m, m);
            case 3819 -> {
                String rule = find(CHECK, m);
                yield RULES.getOrDefault(rule, "This value breaks the rule “" + rule.replace('_', ' ') + "”.");
            }
            case 1062 -> UNIQUE.getOrDefault(find(KEY, m), "This value is already in use, and it must be unique.");
            case 1048, 1364 -> "Fill in " + Req.label(find(COLUMN, m)) + ".";
            case 1406 -> "The text for " + Req.label(find(COLUMN, m)) + " is too long.";
            case 1264, 1265, 1292, 1366 -> "Check the value for " + Req.label(find(COLUMN, m)) + ".";
            case 1451 -> "Another record depends on this one, so it cannot be changed or deleted.";
            case 1452 -> "The linked record does not exist.";
            case 1205, 1213 -> "Someone else is changing this now. Try again.";
            default -> null;
        };
    }

    private static String find(Pattern p, String text) {
        var m = p.matcher(text);
        return m.find() ? m.group(1) : "this field";
    }

    private static ResponseEntity<Map<String, String>> reply(int status, String message) {
        return ResponseEntity.status(status).body(Map.of("error", message));
    }

    @ExceptionHandler(Problem.class)
    public ResponseEntity<Map<String, String>> problem(Problem e) { return reply(e.status, e.getMessage()); }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String, String>> unreadable(HttpMessageNotReadableException e) { return reply(400, "The request could not be read."); }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<Map<String, String>> tooLarge(MaxUploadSizeExceededException e) { return reply(413, "Files can be up to 10 MB."); }

    @ExceptionHandler(DataAccessException.class)
    public ResponseEntity<Map<String, String>> database(DataAccessException e) {
        String message = explain(e);
        if (message != null) return reply(409, message);
        log.error("Database error", e);
        return reply(500, "The server had a problem. Try again in a moment.");
    }
}
