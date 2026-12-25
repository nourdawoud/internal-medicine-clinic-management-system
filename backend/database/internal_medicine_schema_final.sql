SET NAMES utf8mb4 COLLATE utf8mb4_0900_as_cs;
CREATE DATABASE im_clinic CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_cs;
USE im_clinic;
CREATE TABLE person (
  ssn VARCHAR(20) NOT NULL PRIMARY KEY,
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  dob DATE NOT NULL,
  sex CHAR(1) NOT NULL,
  address VARCHAR(255),
  email VARCHAR(254),
  CONSTRAINT chk_person_sex CHECK (sex IN ('M','F'))
) ENGINE=InnoDB;
CREATE TABLE person_phone (
  ssn VARCHAR(20) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  PRIMARY KEY (ssn, phone),
  CONSTRAINT fk_person_phone_ssn FOREIGN KEY (ssn) REFERENCES person (ssn) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE user_account (
  user_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  ssn VARCHAR(20) NOT NULL,
  username VARCHAR(100) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_user_ssn UNIQUE (ssn),
  CONSTRAINT uq_user_username UNIQUE (username),
  CONSTRAINT chk_user_active CHECK (is_active IN (0,1)),
  CONSTRAINT fk_user_account_ssn FOREIGN KEY (ssn) REFERENCES person (ssn)
) ENGINE=InnoDB;
CREATE TABLE patient (
  ssn VARCHAR(20) NOT NULL PRIMARY KEY,
  patient_no VARCHAR(30) NOT NULL,
  medical_history TEXT,
  CONSTRAINT uq_patient_no UNIQUE (patient_no),
  CONSTRAINT fk_patient_ssn FOREIGN KEY (ssn) REFERENCES person (ssn)
) ENGINE=InnoDB;
CREATE TABLE patient_emergency_contact (
  patient_ssn VARCHAR(20) NOT NULL,
  contact_phone VARCHAR(20) NOT NULL,
  contact_name VARCHAR(200) NOT NULL,
  relationship VARCHAR(50) NOT NULL,
  PRIMARY KEY (patient_ssn, contact_phone),
  CONSTRAINT fk_pec_patient_ssn FOREIGN KEY (patient_ssn) REFERENCES patient (ssn) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE department (
  dept_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  dept_code VARCHAR(20) NOT NULL,
  dept_name VARCHAR(100) NOT NULL,
  CONSTRAINT uq_dept_code UNIQUE (dept_code),
  CONSTRAINT uq_dept_name UNIQUE (dept_name)
) ENGINE=InnoDB;
CREATE TABLE department_location (
  location_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  dept_id INT NOT NULL,
  building VARCHAR(100) NOT NULL,
  floor INT NOT NULL,
  address VARCHAR(255),
  phone VARCHAR(20),
  CONSTRAINT fk_location_dept_id FOREIGN KEY (dept_id) REFERENCES department (dept_id)
) ENGINE=InnoDB;
CREATE TABLE room (
  room_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  location_id INT NOT NULL,
  room_no VARCHAR(20) NOT NULL,
  room_type VARCHAR(50) NOT NULL,
  capacity INT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT uq_room UNIQUE (location_id, room_no),
  CONSTRAINT chk_room_capacity CHECK (capacity > 0),
  CONSTRAINT chk_room_active CHECK (is_active IN (0,1)),
  CONSTRAINT fk_room_location_id FOREIGN KEY (location_id) REFERENCES department_location (location_id)
) ENGINE=InnoDB;
CREATE TABLE doctor (
  ssn VARCHAR(20) NOT NULL PRIMARY KEY,
  dept_id INT NOT NULL,
  dept_start_date DATE NOT NULL,
  specialty VARCHAR(100) NOT NULL,
  degree VARCHAR(100) NOT NULL,
  CONSTRAINT uq_doctor_dept UNIQUE (ssn, dept_id),
  CONSTRAINT fk_doctor_ssn FOREIGN KEY (ssn) REFERENCES person (ssn),
  CONSTRAINT fk_doctor_dept_id FOREIGN KEY (dept_id) REFERENCES department (dept_id)
) ENGINE=InnoDB;
CREATE TABLE department_chair (
  dept_id INT NOT NULL PRIMARY KEY,
  doctor_ssn VARCHAR(20) NOT NULL,
  start_date DATE NOT NULL,
  CONSTRAINT uq_chair_doctor UNIQUE (doctor_ssn),
  CONSTRAINT fk_chair_dept_id FOREIGN KEY (dept_id) REFERENCES department (dept_id),
  CONSTRAINT fk_chair_doctor_dept FOREIGN KEY (doctor_ssn, dept_id) REFERENCES doctor (ssn, dept_id)
) ENGINE=InnoDB;
CREATE TABLE staff (
  ssn VARCHAR(20) NOT NULL PRIMARY KEY,
  location_id INT,
  job_title VARCHAR(100),
  CONSTRAINT fk_staff_ssn FOREIGN KEY (ssn) REFERENCES person (ssn),
  CONSTRAINT fk_staff_location_id FOREIGN KEY (location_id) REFERENCES department_location (location_id)
) ENGINE=InnoDB;
CREATE TABLE nurse (
  ssn VARCHAR(20) NOT NULL PRIMARY KEY,
  license_no VARCHAR(50) NOT NULL,
  CONSTRAINT uq_nurse_license UNIQUE (license_no),
  CONSTRAINT fk_nurse_ssn FOREIGN KEY (ssn) REFERENCES staff (ssn)
) ENGINE=InnoDB;
CREATE TABLE receptionist (
  ssn VARCHAR(20) NOT NULL PRIMARY KEY,
  desk_no VARCHAR(20) NOT NULL,
  CONSTRAINT fk_receptionist_ssn FOREIGN KEY (ssn) REFERENCES staff (ssn)
) ENGINE=InnoDB;
CREATE TABLE admin (
  ssn VARCHAR(20) NOT NULL PRIMARY KEY,
  access_level INT NOT NULL,
  CONSTRAINT fk_admin_ssn FOREIGN KEY (ssn) REFERENCES staff (ssn)
) ENGINE=InnoDB;
CREATE TABLE contact_request (
  request_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  handled_by_ssn VARCHAR(20),
  visitor_name VARCHAR(200) NOT NULL,
  email VARCHAR(254) NOT NULL,
  phone VARCHAR(20),
  subject VARCHAR(200) NOT NULL,
  message TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'new',
  submitted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_contact_handled_by_ssn FOREIGN KEY (handled_by_ssn) REFERENCES admin (ssn)
) ENGINE=InnoDB;
CREATE TABLE treatment_relationship (
  treatment_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  patient_ssn VARCHAR(20) NOT NULL,
  doctor_ssn VARCHAR(20) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE,
  weekly_hours DECIMAL(4,1) NOT NULL,
  CONSTRAINT uq_treatment UNIQUE (patient_ssn, doctor_ssn, start_date),
  CONSTRAINT chk_treatment_dates CHECK (end_date >= start_date),
  CONSTRAINT chk_treatment_hours CHECK (weekly_hours >= 0),
  CONSTRAINT chk_treatment_self CHECK (patient_ssn <> doctor_ssn),
  CONSTRAINT fk_treatment_patient_ssn FOREIGN KEY (patient_ssn) REFERENCES patient (ssn),
  CONSTRAINT fk_treatment_doctor_ssn FOREIGN KEY (doctor_ssn) REFERENCES doctor (ssn)
) ENGINE=InnoDB;
CREATE TABLE admission (
  admission_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  patient_ssn VARCHAR(20) NOT NULL,
  admitting_doctor_ssn VARCHAR(20) NOT NULL,
  admission_date DATETIME NOT NULL,
  discharge_date DATETIME,
  reason TEXT NOT NULL,
  CONSTRAINT chk_admission_dates CHECK (discharge_date >= admission_date),
  CONSTRAINT fk_admission_patient_ssn FOREIGN KEY (patient_ssn) REFERENCES patient (ssn),
  CONSTRAINT fk_admission_admitting_doctor_ssn FOREIGN KEY (admitting_doctor_ssn) REFERENCES doctor (ssn)
) ENGINE=InnoDB;
CREATE TABLE vital_sign (
  vital_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  patient_ssn VARCHAR(20) NOT NULL,
  nurse_ssn VARCHAR(20),
  recorded_at DATETIME NOT NULL,
  systolic_bp INT NOT NULL,
  diastolic_bp INT NOT NULL,
  heart_rate INT NOT NULL,
  temp_c DECIMAL(4,1) NOT NULL,
  CONSTRAINT chk_vital_systolic CHECK (systolic_bp BETWEEN 40 AND 300),
  CONSTRAINT chk_vital_diastolic CHECK (diastolic_bp BETWEEN 20 AND 200),
  CONSTRAINT chk_vital_heart CHECK (heart_rate BETWEEN 20 AND 300),
  CONSTRAINT chk_vital_temp CHECK (temp_c BETWEEN 25.0 AND 45.0),
  CONSTRAINT fk_vital_patient_ssn FOREIGN KEY (patient_ssn) REFERENCES patient (ssn),
  CONSTRAINT fk_vital_nurse_ssn FOREIGN KEY (nurse_ssn) REFERENCES nurse (ssn)
) ENGINE=InnoDB;
CREATE TABLE uploaded_file (
  file_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  patient_ssn VARCHAR(20) NOT NULL,
  uploaded_by INT NOT NULL,
  file_type VARCHAR(50) NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  storage_path VARCHAR(500) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  size_bytes BIGINT NOT NULL,
  uploaded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_file_path UNIQUE (storage_path),
  CONSTRAINT chk_file_size CHECK (size_bytes > 0),
  CONSTRAINT fk_file_patient_ssn FOREIGN KEY (patient_ssn) REFERENCES patient (ssn),
  CONSTRAINT fk_file_uploaded_by FOREIGN KEY (uploaded_by) REFERENCES user_account (user_id)
) ENGINE=InnoDB;
CREATE TABLE prescription (
  prescription_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  treatment_id INT NOT NULL,
  admission_id INT,
  prescribed_date DATE NOT NULL,
  notes TEXT,
  CONSTRAINT fk_prescription_treatment_id FOREIGN KEY (treatment_id) REFERENCES treatment_relationship (treatment_id),
  CONSTRAINT fk_prescription_admission_id FOREIGN KEY (admission_id) REFERENCES admission (admission_id)
) ENGINE=InnoDB;
CREATE TABLE medication (
  medication_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  generic_name VARCHAR(150) NOT NULL,
  strength VARCHAR(50) NOT NULL,
  form VARCHAR(50) NOT NULL,
  CONSTRAINT uq_medication UNIQUE (generic_name, strength, form)
) ENGINE=InnoDB;
CREATE TABLE prescription_item (
  item_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  prescription_id INT NOT NULL,
  medication_id INT NOT NULL,
  dose_amount DECIMAL(12,4) NOT NULL,
  dose_unit VARCHAR(30) NOT NULL,
  frequency_per_day INT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE,
  CONSTRAINT uq_item UNIQUE (prescription_id, medication_id),
  CONSTRAINT chk_item_dose CHECK (dose_amount > 0),
  CONSTRAINT chk_item_freq CHECK (frequency_per_day > 0),
  CONSTRAINT chk_item_dates CHECK (end_date >= start_date),
  CONSTRAINT fk_item_prescription_id FOREIGN KEY (prescription_id) REFERENCES prescription (prescription_id),
  CONSTRAINT fk_item_medication_id FOREIGN KEY (medication_id) REFERENCES medication (medication_id)
) ENGINE=InnoDB;
CREATE TABLE insurance_company (
  company_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  company_name VARCHAR(150) NOT NULL,
  email VARCHAR(254) NOT NULL,
  CONSTRAINT uq_company_name UNIQUE (company_name)
) ENGINE=InnoDB;
CREATE TABLE insurance_company_phone (
  company_id INT NOT NULL,
  phone VARCHAR(20) NOT NULL,
  PRIMARY KEY (company_id, phone),
  CONSTRAINT fk_company_phone_company_id FOREIGN KEY (company_id) REFERENCES insurance_company (company_id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE insurance_policy (
  policy_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  company_id INT NOT NULL,
  patient_ssn VARCHAR(20) NOT NULL,
  policy_no VARCHAR(50) NOT NULL,
  coverage_percent DECIMAL(5,2) NOT NULL,
  valid_from DATE NOT NULL,
  valid_to DATE NOT NULL,
  CONSTRAINT uq_policy UNIQUE (company_id, policy_no),
  CONSTRAINT chk_policy_coverage CHECK (coverage_percent BETWEEN 0 AND 100),
  CONSTRAINT chk_policy_dates CHECK (valid_to >= valid_from),
  CONSTRAINT fk_policy_company_id FOREIGN KEY (company_id) REFERENCES insurance_company (company_id),
  CONSTRAINT fk_policy_patient_ssn FOREIGN KEY (patient_ssn) REFERENCES patient (ssn)
) ENGINE=InnoDB;
CREATE TABLE prescription_approval (
  approval_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  prescription_id INT NOT NULL,
  policy_id INT NOT NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'pending',
  requested_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decided_at DATETIME,
  rejection_reason TEXT,
  CONSTRAINT chk_prx_appr_status CHECK (status IN ('pending','approved','rejected')),
  CONSTRAINT fk_prx_appr_prescription_id FOREIGN KEY (prescription_id) REFERENCES prescription (prescription_id),
  CONSTRAINT fk_prx_appr_policy_id FOREIGN KEY (policy_id) REFERENCES insurance_policy (policy_id)
) ENGINE=InnoDB;
CREATE TABLE admission_approval (
  approval_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  admission_id INT NOT NULL,
  policy_id INT NOT NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'pending',
  requested_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decided_at DATETIME,
  rejection_reason TEXT,
  CONSTRAINT chk_adm_appr_status CHECK (status IN ('pending','approved','rejected')),
  CONSTRAINT fk_adm_appr_admission_id FOREIGN KEY (admission_id) REFERENCES admission (admission_id),
  CONSTRAINT fk_adm_appr_policy_id FOREIGN KEY (policy_id) REFERENCES insurance_policy (policy_id)
) ENGINE=InnoDB;
CREATE TABLE appointment (
  appointment_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  patient_ssn VARCHAR(20) NOT NULL,
  doctor_ssn VARCHAR(20) NOT NULL,
  location_id INT NOT NULL,
  start_time DATETIME NOT NULL,
  end_time DATETIME NOT NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'booked',
  reason TEXT,
  CONSTRAINT chk_appt_status CHECK (status IN ('booked','completed','cancelled')),
  CONSTRAINT chk_appt_times CHECK (end_time > start_time),
  CONSTRAINT chk_appt_self CHECK (patient_ssn <> doctor_ssn),
  KEY ix_appt_doctor_time (doctor_ssn, start_time, end_time),
  KEY ix_appt_patient_time (patient_ssn, start_time, end_time),
  CONSTRAINT fk_appt_patient_ssn FOREIGN KEY (patient_ssn) REFERENCES patient (ssn),
  CONSTRAINT fk_appt_doctor_ssn FOREIGN KEY (doctor_ssn) REFERENCES doctor (ssn),
  CONSTRAINT fk_appt_location_id FOREIGN KEY (location_id) REFERENCES department_location (location_id)
) ENGINE=InnoDB;
CREATE TABLE appointment_cancellation (
  appointment_id INT NOT NULL PRIMARY KEY,
  cancelled_by INT NULL,
  cancelled_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reason TEXT,
  CONSTRAINT fk_cancel_appointment_id FOREIGN KEY (appointment_id) REFERENCES appointment (appointment_id),
  CONSTRAINT fk_cancel_cancelled_by FOREIGN KEY (cancelled_by) REFERENCES user_account (user_id)
) ENGINE=InnoDB;
CREATE TABLE room_reservation (
  reservation_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  room_id INT NOT NULL,
  appointment_id INT,
  admission_id INT,
  start_time DATETIME NOT NULL,
  end_time DATETIME NOT NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'active',
  CONSTRAINT chk_res_status CHECK (status IN ('active','cancelled')),
  CONSTRAINT chk_res_times CHECK (end_time > start_time),
  CONSTRAINT chk_res_one_target CHECK ((appointment_id IS NULL) + (admission_id IS NULL) = 1),
  KEY ix_res_room_time (room_id, start_time, end_time),
  CONSTRAINT fk_res_room_id FOREIGN KEY (room_id) REFERENCES room (room_id),
  CONSTRAINT fk_res_appointment_id FOREIGN KEY (appointment_id) REFERENCES appointment (appointment_id),
  CONSTRAINT fk_res_admission_id FOREIGN KEY (admission_id) REFERENCES admission (admission_id)
) ENGINE=InnoDB;
CREATE TABLE payment (
  payment_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  appointment_id INT,
  admission_id INT,
  amount DECIMAL(10,2) NOT NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'pending',
  paid_at DATETIME,
  CONSTRAINT chk_pay_amount CHECK (amount > 0),
  CONSTRAINT chk_pay_status CHECK (status IN ('pending','paid','failed')),
  CONSTRAINT chk_pay_one_target CHECK ((appointment_id IS NULL) + (admission_id IS NULL) = 1),
  CONSTRAINT fk_pay_appointment_id FOREIGN KEY (appointment_id) REFERENCES appointment (appointment_id),
  CONSTRAINT fk_pay_admission_id FOREIGN KEY (admission_id) REFERENCES admission (admission_id)
) ENGINE=InnoDB;
CREATE TABLE cash_payment (
  payment_id INT NOT NULL PRIMARY KEY,
  receipt_no VARCHAR(50) NOT NULL,
  received_by_ssn VARCHAR(20) NOT NULL,
  CONSTRAINT uq_cash_receipt UNIQUE (receipt_no),
  CONSTRAINT fk_cash_payment_id FOREIGN KEY (payment_id) REFERENCES payment (payment_id),
  CONSTRAINT fk_cash_received_by_ssn FOREIGN KEY (received_by_ssn) REFERENCES receptionist (ssn)
) ENGINE=InnoDB;
CREATE TABLE card_payment (
  payment_id INT NOT NULL PRIMARY KEY,
  card_type VARCHAR(30) NOT NULL,
  card_last4 CHAR(4) NOT NULL,
  txn_ref VARCHAR(100) NOT NULL,
  CONSTRAINT uq_card_txn UNIQUE (txn_ref),
  CONSTRAINT fk_card_payment_id FOREIGN KEY (payment_id) REFERENCES payment (payment_id)
) ENGINE=InnoDB;
CREATE TABLE wallet_payment (
  payment_id INT NOT NULL PRIMARY KEY,
  provider VARCHAR(50) NOT NULL,
  wallet_phone VARCHAR(20) NOT NULL,
  txn_ref VARCHAR(100) NOT NULL,
  CONSTRAINT uq_wallet_txn UNIQUE (txn_ref),
  CONSTRAINT fk_wallet_payment_id FOREIGN KEY (payment_id) REFERENCES payment (payment_id)
) ENGINE=InnoDB;
CREATE TABLE insurance_payment (
  payment_id INT NOT NULL PRIMARY KEY,
  policy_id INT NOT NULL,
  claim_no VARCHAR(100) NOT NULL,
  CONSTRAINT uq_ins_claim UNIQUE (claim_no),
  CONSTRAINT fk_inspay_payment_id FOREIGN KEY (payment_id) REFERENCES payment (payment_id),
  CONSTRAINT fk_inspay_policy_id FOREIGN KEY (policy_id) REFERENCES insurance_policy (policy_id)
) ENGINE=InnoDB;
CREATE TABLE refund (
  refund_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  payment_id INT NOT NULL,
  refund_amount DECIMAL(10,2) NOT NULL,
  refund_status VARCHAR(10) NOT NULL DEFAULT 'requested',
  requested_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  processed_at DATETIME,
  CONSTRAINT chk_refund_amount CHECK (refund_amount > 0),
  CONSTRAINT chk_refund_status CHECK (refund_status IN ('requested','processed','rejected')),
  CONSTRAINT fk_refund_payment_id FOREIGN KEY (payment_id) REFERENCES payment (payment_id)
) ENGINE=InnoDB;
DELIMITER $$
CREATE PROCEDURE sp_check_appointment(IN p_id INT, IN p_patient VARCHAR(20), IN p_doctor VARCHAR(20),
  IN p_start DATETIME, IN p_end DATETIME, IN p_status VARCHAR(10))
BEGIN
  DECLARE v_lock VARCHAR(20);
  DECLARE v_n INT;
  IF p_status <> 'cancelled' THEN
    SELECT ssn INTO v_lock FROM patient WHERE ssn = p_patient FOR UPDATE;
    SELECT ssn INTO v_lock FROM doctor WHERE ssn = p_doctor FOR UPDATE;
    SELECT COUNT(*) INTO v_n FROM appointment
     WHERE doctor_ssn = p_doctor AND status <> 'cancelled' AND NOT (appointment_id <=> p_id)
       AND start_time < p_end AND end_time > p_start;
    IF v_n > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'doctor has an overlapping appointment'; END IF;
    SELECT COUNT(*) INTO v_n FROM appointment
     WHERE patient_ssn = p_patient AND status <> 'cancelled' AND NOT (appointment_id <=> p_id)
       AND start_time < p_end AND end_time > p_start;
    IF v_n > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'patient has an overlapping appointment'; END IF;
  END IF;
END$$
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
    IF v_n > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'room has a conflicting reservation'; END IF;
  END IF;
END$$
CREATE PROCEDURE sp_check_policy(IN p_patient VARCHAR(20), IN p_policy INT, IN p_event DATE, IN p_status VARCHAR(10))
BEGIN
  DECLARE v_owner VARCHAR(20);
  DECLARE v_from, v_to DATE;
  SELECT patient_ssn, valid_from, valid_to INTO v_owner, v_from, v_to
    FROM insurance_policy WHERE policy_id = p_policy FOR SHARE;
  IF v_owner <> p_patient THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'policy belongs to another patient';
  END IF;
  IF p_status <> 'rejected' AND (p_event < v_from OR p_event > v_to) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'policy is not active on the event date';
  END IF;
END$$
CREATE PROCEDURE sp_check_prescription_approval(IN p_prescription INT, IN p_policy INT, IN p_status VARCHAR(10))
BEGIN
  DECLARE v_patient VARCHAR(20);
  DECLARE v_date DATE;
  SELECT t.patient_ssn, x.prescribed_date INTO v_patient, v_date
    FROM prescription x JOIN treatment_relationship t ON t.treatment_id = x.treatment_id
   WHERE x.prescription_id = p_prescription FOR SHARE;
  CALL sp_check_policy(v_patient, p_policy, v_date, p_status);
END$$
CREATE PROCEDURE sp_check_admission_approval(IN p_admission INT, IN p_policy INT, IN p_status VARCHAR(10))
BEGIN
  DECLARE v_patient VARCHAR(20);
  DECLARE v_date DATE;
  SELECT patient_ssn, DATE(admission_date) INTO v_patient, v_date
    FROM admission WHERE admission_id = p_admission FOR SHARE;
  CALL sp_check_policy(v_patient, p_policy, v_date, p_status);
END$$
CREATE PROCEDURE sp_check_prescription_admission(IN p_treatment INT, IN p_admission INT)
BEGIN
  DECLARE a, b VARCHAR(20);
  IF p_admission IS NOT NULL THEN
    SELECT patient_ssn INTO a FROM treatment_relationship WHERE treatment_id = p_treatment;
    SELECT patient_ssn INTO b FROM admission WHERE admission_id = p_admission;
    IF a <> b THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'admission belongs to another patient'; END IF;
  END IF;
END$$
CREATE PROCEDURE sp_check_payment_subtype(IN p_payment INT, IN p_own VARCHAR(20))
BEGIN
  DECLARE v_lock, v_n INT;
  SELECT payment_id INTO v_lock FROM payment WHERE payment_id = p_payment FOR UPDATE;
  SET v_n = (SELECT COUNT(*) FROM cash_payment WHERE payment_id = p_payment AND p_own <> 'cash' FOR SHARE)
          + (SELECT COUNT(*) FROM card_payment WHERE payment_id = p_payment AND p_own <> 'card' FOR SHARE)
          + (SELECT COUNT(*) FROM wallet_payment WHERE payment_id = p_payment AND p_own <> 'wallet' FOR SHARE)
          + (SELECT COUNT(*) FROM insurance_payment WHERE payment_id = p_payment AND p_own <> 'insurance' FOR SHARE);
  IF v_n > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'payment already has another subtype'; END IF;
END$$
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
  ELSE
    SELECT COUNT(*) INTO v_n
      FROM prescription x
      JOIN treatment_relationship tr ON tr.treatment_id = x.treatment_id
      JOIN prescription_approval a ON a.prescription_id = x.prescription_id
     WHERE tr.patient_ssn = v_patient AND x.prescribed_date = v_service_date
       AND a.policy_id = p_policy AND a.status = 'approved' FOR SHARE;
    IF v_n = 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'appointment has no approved prescription under this policy'; END IF;
  END IF;
END$$
CREATE PROCEDURE sp_check_approval_unused(IN p_admission INT, IN p_policy INT, IN p_status VARCHAR(10))
BEGIN
  DECLARE v_n INT;
  IF p_status = 'approved' THEN
    SELECT COUNT(*) INTO v_n FROM insurance_payment i JOIN payment p ON p.payment_id = i.payment_id
     WHERE p.admission_id = p_admission AND i.policy_id = p_policy FOR SHARE;
    IF v_n > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'approval already used by a payment'; END IF;
  END IF;
END$$
CREATE PROCEDURE sp_check_refund(IN p_refund INT, IN p_payment INT, IN p_amount DECIMAL(10,2), IN p_status VARCHAR(10))
BEGIN
  DECLARE v_amount, v_total DECIMAL(12,2);
  DECLARE v_status VARCHAR(10);
  IF p_amount <= 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'refund amount must be positive'; END IF;
  IF p_status <> 'rejected' THEN
    SELECT amount, status INTO v_amount, v_status FROM payment WHERE payment_id = p_payment FOR UPDATE;
    IF v_status <> 'paid' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'only a paid payment can be refunded'; END IF;
    SELECT COALESCE(SUM(refund_amount), 0) INTO v_total FROM refund
     WHERE payment_id = p_payment AND refund_status <> 'rejected' AND NOT (refund_id <=> p_refund);
    IF v_total + p_amount > v_amount THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'refunds exceed the payment';
    END IF;
  END IF;
END$$
CREATE PROCEDURE sp_cancel_appointment(IN p_appointment INT, IN p_cancelled_by INT, IN p_reason TEXT)
BEGIN
  SET @im_cancelled_by = p_cancelled_by;
  SET @im_cancel_reason = p_reason;
  UPDATE appointment SET status = 'cancelled' WHERE appointment_id = p_appointment AND status <> 'cancelled';
  SET @im_cancelled_by = NULL;
  SET @im_cancel_reason = NULL;
END$$
DELIMITER ;
DELIMITER $$
CREATE TRIGGER trg_appt_bi BEFORE INSERT ON appointment FOR EACH ROW
BEGIN
  CALL sp_check_appointment(NULL, NEW.patient_ssn, NEW.doctor_ssn, NEW.start_time, NEW.end_time, NEW.status);
END$$
CREATE TRIGGER trg_appt_bu BEFORE UPDATE ON appointment FOR EACH ROW
BEGIN
  IF NOT (NEW.patient_ssn <=> OLD.patient_ssn) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'appointment.patient_ssn cannot be changed';
  END IF;
  IF NOT (NEW.location_id <=> OLD.location_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'appointment.location_id cannot be changed';
  END IF;
  CALL sp_check_appointment(OLD.appointment_id, NEW.patient_ssn, NEW.doctor_ssn, NEW.start_time, NEW.end_time, NEW.status);
END$$
CREATE TRIGGER trg_appt_au AFTER UPDATE ON appointment FOR EACH ROW
BEGIN
  IF NEW.status = 'cancelled' AND OLD.status <> 'cancelled' THEN
    INSERT IGNORE INTO appointment_cancellation (appointment_id, cancelled_by, reason)
      VALUES (NEW.appointment_id, @im_cancelled_by, @im_cancel_reason);
    UPDATE room_reservation SET status = 'cancelled' WHERE appointment_id = NEW.appointment_id AND status <> 'cancelled';
  ELSEIF OLD.status = 'cancelled' AND NEW.status <> 'cancelled' THEN
    DELETE FROM appointment_cancellation WHERE appointment_id = NEW.appointment_id;
    UPDATE room_reservation SET status = 'active' WHERE appointment_id = NEW.appointment_id AND status = 'cancelled';
  END IF;
END$$
CREATE TRIGGER trg_cancel_ai AFTER INSERT ON appointment_cancellation FOR EACH ROW
BEGIN
  IF (SELECT status FROM appointment WHERE appointment_id = NEW.appointment_id) <> 'cancelled' THEN
    UPDATE appointment SET status = 'cancelled' WHERE appointment_id = NEW.appointment_id;
  END IF;
END$$
CREATE TRIGGER trg_res_bi BEFORE INSERT ON room_reservation FOR EACH ROW
BEGIN
  CALL sp_check_reservation(NULL, NEW.room_id, NEW.appointment_id, NEW.admission_id, NEW.start_time, NEW.end_time, NEW.status);
END$$
CREATE TRIGGER trg_res_bu BEFORE UPDATE ON room_reservation FOR EACH ROW
BEGIN
  CALL sp_check_reservation(OLD.reservation_id, NEW.room_id, NEW.appointment_id, NEW.admission_id, NEW.start_time, NEW.end_time, NEW.status);
END$$
CREATE TRIGGER trg_treatment_bu BEFORE UPDATE ON treatment_relationship FOR EACH ROW
BEGIN
  IF NOT (NEW.patient_ssn <=> OLD.patient_ssn) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'treatment_relationship.patient_ssn cannot be changed';
  END IF;
END$$
CREATE TRIGGER trg_room_bu BEFORE UPDATE ON room FOR EACH ROW
BEGIN
  IF NOT (NEW.location_id <=> OLD.location_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'room.location_id cannot be changed';
  END IF;
END$$
CREATE TRIGGER trg_admission_bu BEFORE UPDATE ON admission FOR EACH ROW
BEGIN
  IF NOT (NEW.patient_ssn <=> OLD.patient_ssn) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'admission.patient_ssn cannot be changed';
  END IF;
  IF NOT (NEW.admission_date <=> OLD.admission_date) AND EXISTS (
       SELECT 1 FROM admission_approval a JOIN insurance_policy p ON p.policy_id = a.policy_id
        WHERE a.admission_id = OLD.admission_id AND a.status <> 'rejected'
          AND DATE(NEW.admission_date) NOT BETWEEN p.valid_from AND p.valid_to FOR SHARE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'new admission date is outside an approval policy period';
  END IF;
END$$
CREATE TRIGGER trg_policy_bu BEFORE UPDATE ON insurance_policy FOR EACH ROW
BEGIN
  IF NOT (NEW.patient_ssn <=> OLD.patient_ssn) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'insurance_policy.patient_ssn cannot be changed';
  END IF;
  IF (NEW.valid_from <> OLD.valid_from OR NEW.valid_to <> OLD.valid_to) AND (
       EXISTS (SELECT 1 FROM prescription_approval a JOIN prescription x ON x.prescription_id = a.prescription_id
                WHERE a.policy_id = OLD.policy_id AND a.status <> 'rejected'
                  AND x.prescribed_date NOT BETWEEN NEW.valid_from AND NEW.valid_to FOR SHARE)
    OR EXISTS (SELECT 1 FROM admission_approval a JOIN admission x ON x.admission_id = a.admission_id
                WHERE a.policy_id = OLD.policy_id AND a.status <> 'rejected'
                  AND DATE(x.admission_date) NOT BETWEEN NEW.valid_from AND NEW.valid_to FOR SHARE)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'new policy dates would invalidate an existing approval';
  END IF;
END$$
CREATE TRIGGER trg_prescription_bi BEFORE INSERT ON prescription FOR EACH ROW
BEGIN
  CALL sp_check_prescription_admission(NEW.treatment_id, NEW.admission_id);
END$$
CREATE TRIGGER trg_prescription_bu BEFORE UPDATE ON prescription FOR EACH ROW
BEGIN
  IF NOT (NEW.treatment_id <=> OLD.treatment_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'prescription.treatment_id cannot be changed';
  END IF;
  CALL sp_check_prescription_admission(NEW.treatment_id, NEW.admission_id);
  IF NOT (NEW.prescribed_date <=> OLD.prescribed_date) AND EXISTS (
       SELECT 1 FROM prescription_approval a JOIN insurance_policy p ON p.policy_id = a.policy_id
        WHERE a.prescription_id = OLD.prescription_id AND a.status <> 'rejected'
          AND NEW.prescribed_date NOT BETWEEN p.valid_from AND p.valid_to FOR SHARE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'new prescription date is outside an approval policy period';
  END IF;
END$$
CREATE TRIGGER trg_prx_appr_bi BEFORE INSERT ON prescription_approval FOR EACH ROW
BEGIN
  CALL sp_check_prescription_approval(NEW.prescription_id, NEW.policy_id, NEW.status);
END$$
CREATE TRIGGER trg_prx_appr_bu BEFORE UPDATE ON prescription_approval FOR EACH ROW
BEGIN
  CALL sp_check_prescription_approval(NEW.prescription_id, NEW.policy_id, NEW.status);
END$$
CREATE TRIGGER trg_adm_appr_bi BEFORE INSERT ON admission_approval FOR EACH ROW
BEGIN
  CALL sp_check_admission_approval(NEW.admission_id, NEW.policy_id, NEW.status);
END$$
CREATE TRIGGER trg_adm_appr_bu BEFORE UPDATE ON admission_approval FOR EACH ROW
BEGIN
  CALL sp_check_approval_unused(OLD.admission_id, OLD.policy_id, OLD.status);
  CALL sp_check_admission_approval(NEW.admission_id, NEW.policy_id, NEW.status);
END$$
CREATE TRIGGER trg_adm_appr_bd BEFORE DELETE ON admission_approval FOR EACH ROW
BEGIN
  CALL sp_check_approval_unused(OLD.admission_id, OLD.policy_id, OLD.status);
END$$
CREATE TRIGGER trg_payment_bi BEFORE INSERT ON payment FOR EACH ROW
BEGIN
  IF NEW.status = 'paid' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'insert payment as pending, add its subtype, then mark it paid';
  END IF;
END$$
CREATE TRIGGER trg_payment_bu BEFORE UPDATE ON payment FOR EACH ROW
BEGIN
  IF NOT (NEW.payment_id <=> OLD.payment_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'payment.payment_id cannot be changed';
  END IF;
  IF NOT (NEW.appointment_id <=> OLD.appointment_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'payment.appointment_id cannot be changed';
  END IF;
  IF NOT (NEW.admission_id <=> OLD.admission_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'payment.admission_id cannot be changed';
  END IF;
  IF NOT (NEW.amount <=> OLD.amount) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'payment.amount cannot be changed';
  END IF;
  IF NEW.status = 'paid' AND OLD.status <> 'paid' THEN
    IF (SELECT COUNT(*) FROM cash_payment WHERE payment_id = OLD.payment_id FOR SHARE)
     + (SELECT COUNT(*) FROM card_payment WHERE payment_id = OLD.payment_id FOR SHARE)
     + (SELECT COUNT(*) FROM wallet_payment WHERE payment_id = OLD.payment_id FOR SHARE)
     + (SELECT COUNT(*) FROM insurance_payment WHERE payment_id = OLD.payment_id FOR SHARE) <> 1 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'a paid payment needs exactly one subtype';
    END IF;
    IF EXISTS (SELECT 1 FROM insurance_payment WHERE payment_id = OLD.payment_id FOR SHARE) THEN
      CALL sp_check_insurance_payment(OLD.payment_id,
        (SELECT policy_id FROM insurance_payment WHERE payment_id = OLD.payment_id));
    END IF;
  END IF;
  IF OLD.status = 'paid' AND NEW.status <> 'paid' AND EXISTS (
       SELECT 1 FROM refund WHERE payment_id = OLD.payment_id AND refund_status <> 'rejected' FOR SHARE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'a payment with refunds must stay paid';
  END IF;
END$$
CREATE TRIGGER trg_cash_bi BEFORE INSERT ON cash_payment FOR EACH ROW
BEGIN
  CALL sp_check_payment_subtype(NEW.payment_id, 'cash');
END$$
CREATE TRIGGER trg_cash_bu BEFORE UPDATE ON cash_payment FOR EACH ROW
BEGIN
  IF NOT (NEW.payment_id <=> OLD.payment_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'cash_payment.payment_id cannot be changed';
  END IF;
END$$
CREATE TRIGGER trg_cash_bd BEFORE DELETE ON cash_payment FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM payment WHERE payment_id = OLD.payment_id AND status = 'paid' FOR UPDATE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'cannot remove the subtype of a paid payment';
  END IF;
END$$
CREATE TRIGGER trg_card_bi BEFORE INSERT ON card_payment FOR EACH ROW
BEGIN
  CALL sp_check_payment_subtype(NEW.payment_id, 'card');
END$$
CREATE TRIGGER trg_card_bu BEFORE UPDATE ON card_payment FOR EACH ROW
BEGIN
  IF NOT (NEW.payment_id <=> OLD.payment_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'card_payment.payment_id cannot be changed';
  END IF;
END$$
CREATE TRIGGER trg_card_bd BEFORE DELETE ON card_payment FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM payment WHERE payment_id = OLD.payment_id AND status = 'paid' FOR UPDATE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'cannot remove the subtype of a paid payment';
  END IF;
END$$
CREATE TRIGGER trg_wallet_bi BEFORE INSERT ON wallet_payment FOR EACH ROW
BEGIN
  CALL sp_check_payment_subtype(NEW.payment_id, 'wallet');
END$$
CREATE TRIGGER trg_wallet_bu BEFORE UPDATE ON wallet_payment FOR EACH ROW
BEGIN
  IF NOT (NEW.payment_id <=> OLD.payment_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'wallet_payment.payment_id cannot be changed';
  END IF;
END$$
CREATE TRIGGER trg_wallet_bd BEFORE DELETE ON wallet_payment FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM payment WHERE payment_id = OLD.payment_id AND status = 'paid' FOR UPDATE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'cannot remove the subtype of a paid payment';
  END IF;
END$$
CREATE TRIGGER trg_inspay_bi BEFORE INSERT ON insurance_payment FOR EACH ROW
BEGIN
  CALL sp_check_payment_subtype(NEW.payment_id, 'insurance');
  CALL sp_check_insurance_payment(NEW.payment_id, NEW.policy_id);
END$$
CREATE TRIGGER trg_inspay_bu BEFORE UPDATE ON insurance_payment FOR EACH ROW
BEGIN
  IF NOT (NEW.payment_id <=> OLD.payment_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'insurance_payment.payment_id cannot be changed';
  END IF;
  CALL sp_check_insurance_payment(NEW.payment_id, NEW.policy_id);
END$$
CREATE TRIGGER trg_inspay_bd BEFORE DELETE ON insurance_payment FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM payment WHERE payment_id = OLD.payment_id AND status = 'paid' FOR UPDATE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'cannot remove the subtype of a paid payment';
  END IF;
END$$
CREATE TRIGGER trg_refund_bi BEFORE INSERT ON refund FOR EACH ROW
BEGIN
  CALL sp_check_refund(NULL, NEW.payment_id, NEW.refund_amount, NEW.refund_status);
END$$
CREATE TRIGGER trg_refund_bu BEFORE UPDATE ON refund FOR EACH ROW
BEGIN
  CALL sp_check_refund(OLD.refund_id, NEW.payment_id, NEW.refund_amount, NEW.refund_status);
END$$
CREATE TRIGGER trg_nurse_bi BEFORE INSERT ON nurse FOR EACH ROW
BEGIN
  DECLARE v_lock VARCHAR(20);
  SELECT ssn INTO v_lock FROM staff WHERE ssn = NEW.ssn FOR UPDATE;
  IF (SELECT COUNT(*) FROM receptionist WHERE ssn = NEW.ssn FOR SHARE) + (SELECT COUNT(*) FROM admin WHERE ssn = NEW.ssn FOR SHARE) > 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'staff member already has another subtype';
  END IF;
END$$
CREATE TRIGGER trg_nurse_bu BEFORE UPDATE ON nurse FOR EACH ROW
BEGIN
  IF NOT (NEW.ssn <=> OLD.ssn) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'nurse.ssn cannot be changed';
  END IF;
END$$
CREATE TRIGGER trg_nurse_bd BEFORE DELETE ON nurse FOR EACH ROW
BEGIN
  IF COALESCE(@im_allow_role_delete, 0) <> 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'use sp_change_staff_role or sp_delete_person';
  END IF;
END$$
CREATE TRIGGER trg_receptionist_bi BEFORE INSERT ON receptionist FOR EACH ROW
BEGIN
  DECLARE v_lock VARCHAR(20);
  SELECT ssn INTO v_lock FROM staff WHERE ssn = NEW.ssn FOR UPDATE;
  IF (SELECT COUNT(*) FROM nurse WHERE ssn = NEW.ssn FOR SHARE) + (SELECT COUNT(*) FROM admin WHERE ssn = NEW.ssn FOR SHARE) > 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'staff member already has another subtype';
  END IF;
END$$
CREATE TRIGGER trg_receptionist_bu BEFORE UPDATE ON receptionist FOR EACH ROW
BEGIN
  IF NOT (NEW.ssn <=> OLD.ssn) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'receptionist.ssn cannot be changed';
  END IF;
END$$
CREATE TRIGGER trg_receptionist_bd BEFORE DELETE ON receptionist FOR EACH ROW
BEGIN
  IF COALESCE(@im_allow_role_delete, 0) <> 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'use sp_change_staff_role or sp_delete_person';
  END IF;
END$$
CREATE TRIGGER trg_admin_bi BEFORE INSERT ON admin FOR EACH ROW
BEGIN
  DECLARE v_lock VARCHAR(20);
  SELECT ssn INTO v_lock FROM staff WHERE ssn = NEW.ssn FOR UPDATE;
  IF (SELECT COUNT(*) FROM nurse WHERE ssn = NEW.ssn FOR SHARE) + (SELECT COUNT(*) FROM receptionist WHERE ssn = NEW.ssn FOR SHARE) > 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'staff member already has another subtype';
  END IF;
END$$
CREATE TRIGGER trg_admin_bu BEFORE UPDATE ON admin FOR EACH ROW
BEGIN
  IF NOT (NEW.ssn <=> OLD.ssn) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'admin.ssn cannot be changed';
  END IF;
END$$
CREATE TRIGGER trg_admin_bd BEFORE DELETE ON admin FOR EACH ROW
BEGIN
  IF COALESCE(@im_allow_role_delete, 0) <> 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'use sp_change_staff_role or sp_delete_person';
  END IF;
END$$
CREATE TRIGGER trg_patient_role_bd BEFORE DELETE ON patient FOR EACH ROW
BEGIN
  IF COALESCE(@im_allow_role_delete, 0) <> 1 AND NOT EXISTS (SELECT 1 FROM doctor WHERE ssn = OLD.ssn) AND NOT EXISTS (SELECT 1 FROM staff WHERE ssn = OLD.ssn) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'person would be left with no role; use sp_delete_person';
  END IF;
END$$
CREATE TRIGGER trg_doctor_role_bd BEFORE DELETE ON doctor FOR EACH ROW
BEGIN
  IF COALESCE(@im_allow_role_delete, 0) <> 1 AND NOT EXISTS (SELECT 1 FROM patient WHERE ssn = OLD.ssn) AND NOT EXISTS (SELECT 1 FROM staff WHERE ssn = OLD.ssn) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'person would be left with no role; use sp_delete_person';
  END IF;
END$$
CREATE TRIGGER trg_staff_role_bd BEFORE DELETE ON staff FOR EACH ROW
BEGIN
  IF COALESCE(@im_allow_role_delete, 0) <> 1 AND NOT EXISTS (SELECT 1 FROM patient WHERE ssn = OLD.ssn) AND NOT EXISTS (SELECT 1 FROM doctor WHERE ssn = OLD.ssn) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'person would be left with no role; use sp_delete_person';
  END IF;
END$$
CREATE TRIGGER trg_patient_role_bu BEFORE UPDATE ON patient FOR EACH ROW
BEGIN
  IF NOT (NEW.ssn <=> OLD.ssn) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'patient.ssn cannot be changed';
  END IF;
END$$
CREATE TRIGGER trg_doctor_role_bu BEFORE UPDATE ON doctor FOR EACH ROW
BEGIN
  IF NOT (NEW.ssn <=> OLD.ssn) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'doctor.ssn cannot be changed';
  END IF;
END$$
CREATE TRIGGER trg_staff_role_bu BEFORE UPDATE ON staff FOR EACH ROW
BEGIN
  IF NOT (NEW.ssn <=> OLD.ssn) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'staff.ssn cannot be changed';
  END IF;
END$$
DELIMITER ;
DELIMITER $$
CREATE PROCEDURE sp_create_patient(IN p_ssn VARCHAR(20), IN p_first VARCHAR(100), IN p_last VARCHAR(100), IN p_dob DATE, IN p_sex CHAR(1),
  IN p_address VARCHAR(255), IN p_email VARCHAR(254), IN p_patient_no VARCHAR(30), IN p_history TEXT)
BEGIN
  DECLARE v_owns_transaction BOOLEAN DEFAULT FALSE;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN
    IF v_owns_transaction THEN ROLLBACK; END IF;
    RESIGNAL;
  END;
  IF COALESCE(@clinic_transaction_owned, 0) <> 1 THEN START TRANSACTION; SET v_owns_transaction = TRUE; END IF;
  -- Caller owns the transaction; this procedure is safe inside the booking workflow.
  INSERT INTO person (ssn, first_name, last_name, dob, sex, address, email)
  VALUES (p_ssn, p_first, p_last, p_dob, p_sex, p_address, p_email)
  ON DUPLICATE KEY UPDATE ssn = VALUES(ssn);
  INSERT INTO patient (ssn, patient_no, medical_history) VALUES (p_ssn, p_patient_no, p_history);
  IF v_owns_transaction THEN COMMIT; END IF;
END$$
CREATE PROCEDURE sp_create_doctor(IN p_ssn VARCHAR(20), IN p_first VARCHAR(100), IN p_last VARCHAR(100), IN p_dob DATE, IN p_sex CHAR(1),
  IN p_address VARCHAR(255), IN p_email VARCHAR(254),
  IN p_dept INT, IN p_start DATE, IN p_specialty VARCHAR(100), IN p_degree VARCHAR(100))
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; SET @im_allow_role_delete = 0; RESIGNAL; END;
  START TRANSACTION;
  INSERT INTO person (ssn, first_name, last_name, dob, sex, address, email)
  VALUES (p_ssn, p_first, p_last, p_dob, p_sex, p_address, p_email);
  INSERT INTO doctor (ssn, dept_id, dept_start_date, specialty, degree) VALUES (p_ssn, p_dept, p_start, p_specialty, p_degree);
  COMMIT;
END$$
CREATE PROCEDURE sp_create_staff(IN p_ssn VARCHAR(20), IN p_first VARCHAR(100), IN p_last VARCHAR(100), IN p_dob DATE, IN p_sex CHAR(1),
  IN p_address VARCHAR(255), IN p_email VARCHAR(254),
  IN p_location INT, IN p_job_title VARCHAR(100), IN p_role VARCHAR(20), IN p_detail VARCHAR(50))
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; SET @im_allow_role_delete = 0; RESIGNAL; END;
  START TRANSACTION;
  INSERT INTO person (ssn, first_name, last_name, dob, sex, address, email)
  VALUES (p_ssn, p_first, p_last, p_dob, p_sex, p_address, p_email);
  INSERT INTO staff (ssn, location_id, job_title) VALUES (p_ssn, p_location, p_job_title);
  CASE p_role
    WHEN 'nurse' THEN INSERT INTO nurse (ssn, license_no) VALUES (p_ssn, p_detail);
    WHEN 'receptionist' THEN INSERT INTO receptionist (ssn, desk_no) VALUES (p_ssn, p_detail);
    WHEN 'admin' THEN INSERT INTO admin (ssn, access_level) VALUES (p_ssn, p_detail);
    ELSE SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'staff role must be nurse, receptionist or admin';
  END CASE;
  COMMIT;
END$$
CREATE PROCEDURE sp_change_staff_role(IN p_ssn VARCHAR(20), IN p_role VARCHAR(20), IN p_detail VARCHAR(50))
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; SET @im_allow_role_delete = 0; RESIGNAL; END;
  START TRANSACTION;
  SET @im_allow_role_delete = 1;
  DELETE FROM nurse WHERE ssn = p_ssn;
  DELETE FROM receptionist WHERE ssn = p_ssn;
  DELETE FROM admin WHERE ssn = p_ssn;
  SET @im_allow_role_delete = 0;
  CASE p_role
    WHEN 'nurse' THEN INSERT INTO nurse (ssn, license_no) VALUES (p_ssn, p_detail);
    WHEN 'receptionist' THEN INSERT INTO receptionist (ssn, desk_no) VALUES (p_ssn, p_detail);
    WHEN 'admin' THEN INSERT INTO admin (ssn, access_level) VALUES (p_ssn, p_detail);
    ELSE SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'staff role must be nurse, receptionist or admin';
  END CASE;
  COMMIT;
END$$
CREATE PROCEDURE sp_delete_person(IN p_ssn VARCHAR(20))
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; SET @im_allow_role_delete = 0; RESIGNAL; END;
  START TRANSACTION;
  SET @im_allow_role_delete = 1;
  DELETE FROM nurse WHERE ssn = p_ssn;
  DELETE FROM receptionist WHERE ssn = p_ssn;
  DELETE FROM admin WHERE ssn = p_ssn;
  DELETE FROM staff WHERE ssn = p_ssn;
  DELETE FROM doctor WHERE ssn = p_ssn;
  DELETE FROM patient WHERE ssn = p_ssn;
  DELETE FROM person WHERE ssn = p_ssn;
  SET @im_allow_role_delete = 0;
  COMMIT;
END$$
CREATE PROCEDURE sp_create_payment(IN p_appointment INT, IN p_admission INT, IN p_amount DECIMAL(10,2), IN p_status VARCHAR(10),
  IN p_method VARCHAR(10), IN p_receipt_no VARCHAR(50), IN p_received_by VARCHAR(20),
  IN p_card_type VARCHAR(30), IN p_card_last4 CHAR(4), IN p_provider VARCHAR(50), IN p_wallet_phone VARCHAR(20),
  IN p_txn_ref VARCHAR(100), IN p_policy INT, IN p_claim_no VARCHAR(100), OUT p_payment_id INT)
BEGIN
  DECLARE v_owns_transaction BOOLEAN DEFAULT FALSE;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN
    IF v_owns_transaction THEN ROLLBACK; END IF;
    RESIGNAL;
  END;
  IF COALESCE(@clinic_transaction_owned, 0) <> 1 THEN START TRANSACTION; SET v_owns_transaction = TRUE; END IF;
  -- Caller owns the transaction; do not commit a partial booking or payment.
  IF p_method IS NULL OR p_method NOT IN ('cash','card','wallet','insurance') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'payment method is required';
  END IF;
  INSERT INTO payment (appointment_id, admission_id, amount, status)
  VALUES (p_appointment, p_admission, p_amount, 'pending');
  SET p_payment_id = LAST_INSERT_ID();
  CASE p_method
    WHEN 'cash' THEN INSERT INTO cash_payment VALUES (p_payment_id, p_receipt_no, p_received_by);
    WHEN 'card' THEN INSERT INTO card_payment VALUES (p_payment_id, p_card_type, p_card_last4, p_txn_ref);
    WHEN 'wallet' THEN INSERT INTO wallet_payment VALUES (p_payment_id, p_provider, p_wallet_phone, p_txn_ref);
    ELSE INSERT INTO insurance_payment VALUES (p_payment_id, p_policy, p_claim_no);
  END CASE;
  IF p_status <> 'pending' THEN
    UPDATE payment SET status = p_status, paid_at = IF(p_status = 'paid', NOW(), NULL) WHERE payment_id = p_payment_id;
  END IF;
  IF v_owns_transaction THEN COMMIT; END IF;
END$$
DELIMITER ;
CREATE VIEW v_integrity_violations AS
SELECT
    _utf8mb4'person without a role' COLLATE utf8mb4_0900_as_cs AS problem,
    CONVERT(p.ssn USING utf8mb4) COLLATE utf8mb4_0900_as_cs AS record_key
FROM person p
WHERE NOT EXISTS (SELECT 1 FROM patient x WHERE x.ssn = p.ssn)
  AND NOT EXISTS (SELECT 1 FROM doctor x WHERE x.ssn = p.ssn)
  AND NOT EXISTS (SELECT 1 FROM staff x WHERE x.ssn = p.ssn)
UNION ALL
SELECT
    _utf8mb4'staff without exactly one subtype' COLLATE utf8mb4_0900_as_cs,
    CONVERT(s.ssn USING utf8mb4) COLLATE utf8mb4_0900_as_cs
FROM staff s
WHERE (SELECT COUNT(*) FROM nurse x WHERE x.ssn = s.ssn)
    + (SELECT COUNT(*) FROM receptionist x WHERE x.ssn = s.ssn)
    + (SELECT COUNT(*) FROM admin x WHERE x.ssn = s.ssn) <> 1
UNION ALL
SELECT
    _utf8mb4'payment without exactly one subtype' COLLATE utf8mb4_0900_as_cs,
    CAST(p.payment_id AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_0900_as_cs
FROM payment p
WHERE (SELECT COUNT(*) FROM cash_payment x WHERE x.payment_id = p.payment_id)
    + (SELECT COUNT(*) FROM card_payment x WHERE x.payment_id = p.payment_id)
    + (SELECT COUNT(*) FROM wallet_payment x WHERE x.payment_id = p.payment_id)
    + (SELECT COUNT(*) FROM insurance_payment x WHERE x.payment_id = p.payment_id) <> 1;
