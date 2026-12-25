-- Nabda Hospital: what the website needs on top of internal_medicine_schema_final.sql.
-- Run that file first, then this one, in the same database.

-- ---------- new tables ----------
-- The hours each doctor sees patients. week_day is 1 for Sunday to 7 for Saturday, the same as DAYOFWEEK().
CREATE TABLE doctor_availability (
  doctor_ssn VARCHAR(20) NOT NULL,
  week_day INT NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  PRIMARY KEY (doctor_ssn, week_day),
  CONSTRAINT week_day_range CHECK (week_day BETWEEN 1 AND 7),
  CONSTRAINT hours_in_order CHECK (end_time > start_time),
  CONSTRAINT fk_availability_doctor_ssn FOREIGN KEY (doctor_ssn) REFERENCES doctor (ssn) ON DELETE CASCADE
) ENGINE=InnoDB;

-- The person at an insurance company who approves or rejects prescriptions.
CREATE TABLE insurance_officer (
  ssn VARCHAR(20) NOT NULL PRIMARY KEY,
  company_id INT NOT NULL,
  CONSTRAINT fk_officer_ssn FOREIGN KEY (ssn) REFERENCES person (ssn),
  CONSTRAINT fk_officer_company_id FOREIGN KEY (company_id) REFERENCES insurance_company (company_id)
) ENGINE=InnoDB;

-- More phone numbers of a clinic location. The main one is department_location.phone.
CREATE TABLE location_phone (
  location_id INT NOT NULL,
  phone VARCHAR(20) NOT NULL,
  PRIMARY KEY (location_id, phone),
  CONSTRAINT fk_location_phone_location_id FOREIGN KEY (location_id) REFERENCES department_location (location_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- The file itself. It is kept apart so lists of files stay fast and never carry the contents.
CREATE TABLE file_content (
  file_id INT NOT NULL PRIMARY KEY,
  content MEDIUMBLOB NOT NULL,
  CONSTRAINT fk_content_file_id FOREIGN KEY (file_id) REFERENCES uploaded_file (file_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Who opened which patient's record or file, and when. Rows cannot be changed or deleted.
CREATE TABLE record_access (
  access_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  patient_ssn VARCHAR(20) NOT NULL,
  file_id INT,
  action VARCHAR(20) NOT NULL,
  accessed_at DATETIME NOT NULL,
  KEY ix_access_patient (patient_ssn, accessed_at),
  CONSTRAINT access_action_known CHECK (action IN ('opened record','opened file','added file')),
  CONSTRAINT fk_access_user_id FOREIGN KEY (user_id) REFERENCES user_account (user_id),
  CONSTRAINT fk_access_patient_ssn FOREIGN KEY (patient_ssn) REFERENCES patient (ssn),
  CONSTRAINT fk_access_file_id FOREIGN KEY (file_id) REFERENCES uploaded_file (file_id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- Internal administrator review is separate from insurer authorization.
-- An administrator's decision must not satisfy the insurer approval required for insurance payment.
CREATE TABLE admission_admin_review (
  admission_id INT NOT NULL PRIMARY KEY,
  admin_ssn VARCHAR(20) NOT NULL,
  status VARCHAR(10) NOT NULL,
  reviewed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  note VARCHAR(500),
  CONSTRAINT chk_admin_stay_review_status CHECK (status IN ('approved','rejected')),
  CONSTRAINT fk_admin_stay_review_admission FOREIGN KEY (admission_id) REFERENCES admission (admission_id),
  CONSTRAINT fk_admin_stay_review_admin FOREIGN KEY (admin_ssn) REFERENCES admin (ssn)
) ENGINE=InnoDB;

-- ---------- new columns ----------
ALTER TABLE doctor ADD COLUMN room_id INT, ADD CONSTRAINT fk_doctor_room_id FOREIGN KEY (room_id) REFERENCES room (room_id);
ALTER TABLE nurse ADD COLUMN shift VARCHAR(10) NOT NULL DEFAULT 'day', ADD CONSTRAINT shift_known CHECK (shift IN ('day','evening','night'));
ALTER TABLE appointment ADD COLUMN diagnosis VARCHAR(500);
ALTER TABLE prescription ADD COLUMN appointment_id INT, ADD CONSTRAINT fk_prescription_appointment_id FOREIGN KEY (appointment_id) REFERENCES appointment (appointment_id);
ALTER TABLE prescription_approval ADD COLUMN decided_by VARCHAR(20), ADD COLUMN approval_note VARCHAR(255), ADD CONSTRAINT fk_prx_appr_decided_by FOREIGN KEY (decided_by) REFERENCES insurance_officer (ssn);
ALTER TABLE admission_approval ADD COLUMN decided_by VARCHAR(20), ADD COLUMN approval_note VARCHAR(255), ADD CONSTRAINT fk_adm_appr_decided_by FOREIGN KEY (decided_by) REFERENCES insurance_officer (ssn);
ALTER TABLE uploaded_file ADD COLUMN shared_with_insurer BOOLEAN NOT NULL DEFAULT FALSE;

-- Receptionists answer messages too, not only administrators.
ALTER TABLE contact_request DROP FOREIGN KEY fk_contact_handled_by_ssn;
ALTER TABLE contact_request ADD CONSTRAINT fk_contact_handled_by_staff FOREIGN KEY (handled_by_ssn) REFERENCES staff (ssn);

-- ---------- checks on what people type ----------
ALTER TABLE person ADD CONSTRAINT ssn_14_digits CHECK (REGEXP_LIKE(ssn, '^[0-9]{14}$')),
  ADD CONSTRAINT first_name_filled CHECK (LENGTH(TRIM(first_name)) > 0), ADD CONSTRAINT last_name_filled CHECK (LENGTH(TRIM(last_name)) > 0);
ALTER TABLE person_phone ADD CONSTRAINT phone_format CHECK (REGEXP_LIKE(phone, '^[0-9+ ]{7,16}$'));
ALTER TABLE patient_emergency_contact ADD CONSTRAINT contact_phone_format CHECK (REGEXP_LIKE(contact_phone, '^[0-9+ ]{7,16}$'));
ALTER TABLE user_account ADD CONSTRAINT username_length CHECK (LENGTH(username) >= 3);
ALTER TABLE room ADD CONSTRAINT room_type_known CHECK (room_type IN ('clinic','ward','icu','operating'));
ALTER TABLE treatment_relationship ADD CONSTRAINT weekly_hours_range CHECK (weekly_hours > 0 AND weekly_hours <= 168);
ALTER TABLE vital_sign ADD CONSTRAINT diastolic_lower CHECK (diastolic_bp < systolic_bp);
ALTER TABLE prescription_item ADD CONSTRAINT frequency_range CHECK (frequency_per_day <= 24);
ALTER TABLE card_payment ADD CONSTRAINT card_4_digits CHECK (REGEXP_LIKE(card_last4, '^[0-9]{4}$'));
ALTER TABLE uploaded_file ADD CONSTRAINT size_limit CHECK (size_bytes <= 10485760);
ALTER TABLE contact_request ADD CONSTRAINT email_format CHECK (email LIKE '%_@_%._%'), ADD CONSTRAINT request_status_known CHECK (status IN ('new','answered'));

-- ---------- views ----------
-- The role comes from the kind of person. Someone with an account who has not booked yet is a plain user.
CREATE VIEW person_role AS
SELECT ssn, 'patient' AS role FROM patient
UNION ALL SELECT ssn, 'doctor' FROM doctor
UNION ALL SELECT ssn, 'nurse' FROM nurse
UNION ALL SELECT ssn, 'receptionist' FROM receptionist
UNION ALL SELECT ssn, 'admin' FROM admin
UNION ALL SELECT ssn, 'officer' FROM insurance_officer
UNION ALL SELECT u.ssn, 'user' FROM user_account u
 WHERE NOT EXISTS (SELECT 1 FROM patient x WHERE x.ssn = u.ssn) AND NOT EXISTS (SELECT 1 FROM doctor x WHERE x.ssn = u.ssn)
   AND NOT EXISTS (SELECT 1 FROM staff x WHERE x.ssn = u.ssn) AND NOT EXISTS (SELECT 1 FROM insurance_officer x WHERE x.ssn = u.ssn);

-- Each payment with its type and reference. A pending payment without a type is cash that the front desk still has to receive.
CREATE VIEW payment_detail AS
SELECT y.payment_id, y.appointment_id, y.admission_id, y.amount, y.paid_at,
  CASE WHEN y.status = 'paid' AND (SELECT COALESCE(SUM(f.refund_amount), 0) FROM refund f WHERE f.payment_id = y.payment_id AND f.refund_status = 'processed') >= y.amount
       THEN 'refunded' ELSE y.status END AS status,
  CASE WHEN k.payment_id IS NOT NULL THEN 'card' WHEN w.payment_id IS NOT NULL THEN 'wallet' WHEN i.payment_id IS NOT NULL THEN 'insurance' ELSE 'cash' END AS method,
  COALESCE(c.receipt_no, k.txn_ref, w.txn_ref, i.claim_no, CONCAT('R-', 20000 + y.payment_id)) AS ref
FROM payment y
LEFT JOIN cash_payment c ON c.payment_id = y.payment_id
LEFT JOIN card_payment k ON k.payment_id = y.payment_id
LEFT JOIN wallet_payment w ON w.payment_id = y.payment_id
LEFT JOIN insurance_payment i ON i.payment_id = y.payment_id;

-- The newest policy of each patient that has not ended.
CREATE VIEW current_policy AS
SELECT p.policy_id, p.patient_ssn, p.policy_no, p.coverage_percent, p.valid_to, c.company_id, c.company_name
FROM insurance_policy p JOIN insurance_company c ON c.company_id = p.company_id
WHERE p.policy_id = (SELECT MAX(x.policy_id) FROM insurance_policy x WHERE x.patient_ssn = p.patient_ssn AND x.valid_to > CURDATE());

-- ---------- changed procedures ----------
DROP PROCEDURE sp_check_reservation;
DROP PROCEDURE sp_check_insurance_payment;
DELIMITER $$
CREATE PROCEDURE sp_check_reservation(IN p_id INT, IN p_room INT, IN p_appt INT, IN p_admission INT,
  IN p_start DATETIME, IN p_end DATETIME, IN p_status VARCHAR(10))
BEGIN
  DECLARE v_room_loc, v_target_loc, v_n, v_room_dept, v_doctor_dept INT;
  DECLARE v_appt_status VARCHAR(10);
  DECLARE v_target_start, v_target_end DATETIME;
  IF p_status <> 'cancelled' THEN
    SELECT location_id INTO v_room_loc FROM room WHERE room_id = p_room FOR UPDATE;
    IF p_appt IS NOT NULL THEN
      SELECT location_id, status, start_time, end_time
        INTO v_target_loc, v_appt_status, v_target_start, v_target_end
        FROM appointment WHERE appointment_id = p_appt FOR SHARE;
      IF v_appt_status = 'cancelled' THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'cannot reserve a room for a cancelled appointment';
      END IF;
      IF v_room_loc <> v_target_loc THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'room is not at the appointment location';
      END IF;
      IF p_start < v_target_start OR p_end > v_target_end THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'reservation must be inside appointment time';
      END IF;
    ELSE
      SELECT admission_date, COALESCE(discharge_date, '9999-12-31 23:59:59')
        INTO v_target_start, v_target_end FROM admission WHERE admission_id = p_admission FOR SHARE;
      SELECT dl.dept_id INTO v_room_dept FROM room r
        JOIN department_location dl ON dl.location_id = r.location_id WHERE r.room_id = p_room;
      SELECT d.dept_id INTO v_doctor_dept FROM admission a
        JOIN doctor d ON d.ssn = a.admitting_doctor_ssn WHERE a.admission_id = p_admission;
      IF v_room_dept <> v_doctor_dept THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'room is not in the admitting doctor department';
      END IF;
      IF p_start < v_target_start OR p_end > v_target_end THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'reservation must be inside admission period';
      END IF;
    END IF;
    SELECT COUNT(*) INTO v_n FROM room_reservation
     WHERE room_id = p_room AND status <> 'cancelled' AND NOT (reservation_id <=> p_id)
       AND start_time < p_end AND end_time > p_start;
    -- a ward has several beds, every other room takes one reservation at a time
    IF v_n >= (SELECT IF(room_type = 'ward', capacity, 1) FROM room WHERE room_id = p_room) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'room has a conflicting reservation';
    END IF;
    IF (SELECT is_active FROM room WHERE room_id = p_room) = 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'room is closed';
    END IF;
  END IF;
END$$

-- Visits are paid when they are booked, before the doctor can prescribe anything,
-- so only a hospital stay needs an approval before insurance pays for it.
CREATE PROCEDURE sp_check_insurance_payment(IN p_payment INT, IN p_policy INT)
BEGIN
  DECLARE v_appt, v_adm, v_n INT;
  DECLARE v_patient, v_owner VARCHAR(20);
  DECLARE v_service_date DATE;
  SELECT appointment_id, admission_id INTO v_appt, v_adm FROM payment WHERE payment_id = p_payment;
  IF v_appt IS NOT NULL THEN
    SELECT patient_ssn, DATE(start_time) INTO v_patient, v_service_date
      FROM appointment WHERE appointment_id = v_appt FOR SHARE;
  ELSE
    SELECT patient_ssn, DATE(admission_date) INTO v_patient, v_service_date
      FROM admission WHERE admission_id = v_adm FOR SHARE;
  END IF;
  SELECT patient_ssn INTO v_owner FROM insurance_policy WHERE policy_id = p_policy FOR SHARE;
  IF v_patient <> v_owner THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'policy belongs to another patient';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM insurance_policy
                  WHERE policy_id = p_policy AND v_service_date BETWEEN valid_from AND valid_to FOR SHARE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'policy is not valid on the service date';
  END IF;
  IF v_adm IS NOT NULL THEN
    SELECT COUNT(*) INTO v_n FROM admission_approval
     WHERE admission_id = v_adm AND policy_id = p_policy AND status = 'approved' FOR SHARE;
    IF v_n = 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'admission has no approval under this policy'; END IF;
  END IF;
END$$

-- ---------- rules ----------
CREATE TRIGGER access_log_no_update BEFORE UPDATE ON record_access FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'The access history cannot be changed.';
END$$

CREATE TRIGGER access_log_no_delete BEFORE DELETE ON record_access FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'The access history cannot be deleted.';
END$$

CREATE TRIGGER birth_date_insert BEFORE INSERT ON person FOR EACH ROW
BEGIN
  IF NEW.dob > DATE_ADD(UTC_DATE(), INTERVAL 1 DAY) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'The birth date cannot be in the future.';
  END IF;
END$$

CREATE TRIGGER birth_date_update BEFORE UPDATE ON person FOR EACH ROW
BEGIN
  IF NEW.dob > DATE_ADD(UTC_DATE(), INTERVAL 1 DAY) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'The birth date cannot be in the future.';
  END IF;
END$$

-- Applies to new bookings. When a doctor changes their hours, visits that are already booked stay.
CREATE TRIGGER doctor_hours_insert BEFORE INSERT ON appointment FOR EACH ROW
BEGIN
  IF NEW.status = 'booked' AND NOT EXISTS (
       SELECT 1 FROM doctor_availability h
        WHERE h.doctor_ssn = NEW.doctor_ssn AND h.week_day = DAYOFWEEK(NEW.start_time)
          AND TIME(NEW.start_time) >= h.start_time AND TIME(NEW.end_time) <= h.end_time) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'The doctor does not see patients at this time. Choose another time.';
  END IF;
END$$

CREATE TRIGGER one_open_stay_insert BEFORE INSERT ON admission FOR EACH ROW
BEGIN
  IF NEW.discharge_date IS NULL AND EXISTS (
       SELECT 1 FROM admission a WHERE a.admission_id <> NEW.admission_id AND a.patient_ssn = NEW.patient_ssn AND a.discharge_date IS NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This patient is already admitted. Discharge them first.';
  END IF;
END$$

CREATE TRIGGER one_open_stay_update BEFORE UPDATE ON admission FOR EACH ROW
BEGIN
  IF NEW.discharge_date IS NULL AND EXISTS (
       SELECT 1 FROM admission a WHERE a.admission_id <> NEW.admission_id AND a.patient_ssn = NEW.patient_ssn AND a.discharge_date IS NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This patient is already admitted. Discharge them first.';
  END IF;
END$$

CREATE TRIGGER one_payment_per_visit BEFORE INSERT ON payment FOR EACH ROW
BEGIN
  IF NEW.appointment_id IS NOT NULL AND EXISTS (SELECT 1 FROM payment y WHERE y.appointment_id = NEW.appointment_id AND y.status <> 'failed') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This visit already has a payment.';
  END IF;
  IF NEW.admission_id IS NOT NULL AND EXISTS (SELECT 1 FROM payment y WHERE y.admission_id = NEW.admission_id AND y.status <> 'failed') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This hospital stay already has a payment.';
  END IF;
END$$

CREATE TRIGGER refund_in_time_insert BEFORE INSERT ON refund FOR EACH ROW
BEGIN
  IF (SELECT appointment_id FROM payment WHERE payment_id = NEW.payment_id) IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM payment y JOIN appointment a ON a.appointment_id = y.appointment_id
         JOIN appointment_cancellation x ON x.appointment_id = a.appointment_id
        WHERE y.payment_id = NEW.payment_id AND a.status = 'cancelled' AND x.cancelled_at <= DATE_SUB(a.start_time, INTERVAL 2 HOUR)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A refund needs a visit that was cancelled at least 2 hours before it starts.';
  END IF;
END$$

CREATE TRIGGER officer_company_insert BEFORE INSERT ON prescription_approval FOR EACH ROW
BEGIN
  IF NEW.decided_by IS NOT NULL AND NOT ((SELECT company_id FROM insurance_officer WHERE ssn = NEW.decided_by)
       <=> (SELECT company_id FROM insurance_policy WHERE policy_id = NEW.policy_id)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only an officer of the patient''s insurance company can decide this.';
  END IF;
END$$

CREATE TRIGGER officer_company_update BEFORE UPDATE ON prescription_approval FOR EACH ROW
BEGIN
  IF NEW.decided_by IS NOT NULL AND NOT ((SELECT company_id FROM insurance_officer WHERE ssn = NEW.decided_by)
       <=> (SELECT company_id FROM insurance_policy WHERE policy_id = NEW.policy_id)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only an officer of the patient''s insurance company can decide this.';
  END IF;
END$$

CREATE TRIGGER adm_officer_company_insert BEFORE INSERT ON admission_approval FOR EACH ROW
BEGIN
  IF NEW.decided_by IS NOT NULL AND NOT ((SELECT company_id FROM insurance_officer WHERE ssn = NEW.decided_by)
       <=> (SELECT company_id FROM insurance_policy WHERE policy_id = NEW.policy_id)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only an officer of the patient''s insurance company can decide this.';
  END IF;
END$$

CREATE TRIGGER adm_officer_company_update BEFORE UPDATE ON admission_approval FOR EACH ROW
BEGIN
  IF NEW.decided_by IS NOT NULL AND NOT ((SELECT company_id FROM insurance_officer WHERE ssn = NEW.decided_by)
       <=> (SELECT company_id FROM insurance_policy WHERE policy_id = NEW.policy_id)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only an officer of the patient''s insurance company can decide this.';
  END IF;
END$$

DELIMITER ;
