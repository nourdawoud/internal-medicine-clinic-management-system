-- Safe additive migration: also runs when the application starts against an existing database.
CREATE TABLE IF NOT EXISTS admission_admin_review (
  admission_id INT NOT NULL PRIMARY KEY,
  admin_ssn VARCHAR(20) NOT NULL,
  status VARCHAR(10) NOT NULL,
  reviewed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  note VARCHAR(500),
  CONSTRAINT chk_admin_stay_review_status CHECK (status IN ('approved','rejected')),
  CONSTRAINT fk_admin_stay_review_admission FOREIGN KEY (admission_id) REFERENCES admission (admission_id),
  CONSTRAINT fk_admin_stay_review_admin FOREIGN KEY (admin_ssn) REFERENCES admin (ssn)
) ENGINE=InnoDB;

-- Databases created before hospital stays had an insurance decision do not have these two columns.
DROP PROCEDURE IF EXISTS sp_upgrade_admission_approval;
DELIMITER $$
CREATE PROCEDURE sp_upgrade_admission_approval()
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = DATABASE() AND table_name = 'admission_approval' AND column_name = 'decided_by') THEN
    ALTER TABLE admission_approval ADD COLUMN decided_by VARCHAR(20), ADD COLUMN approval_note VARCHAR(255), ADD CONSTRAINT fk_adm_appr_decided_by FOREIGN KEY (decided_by) REFERENCES insurance_officer (ssn);
  END IF;
END$$
DELIMITER ;
CALL sp_upgrade_admission_approval();
DROP PROCEDURE sp_upgrade_admission_approval;

-- The rules for stays, the same as in website_additions.sql.
DELIMITER $$
DROP TRIGGER IF EXISTS one_payment_per_visit$$
CREATE TRIGGER one_payment_per_visit BEFORE INSERT ON payment FOR EACH ROW
BEGIN
  IF NEW.appointment_id IS NOT NULL AND EXISTS (SELECT 1 FROM payment y WHERE y.appointment_id = NEW.appointment_id AND y.status <> 'failed') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This visit already has a payment.';
  END IF;
  IF NEW.admission_id IS NOT NULL AND EXISTS (SELECT 1 FROM payment y WHERE y.admission_id = NEW.admission_id AND y.status <> 'failed') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This hospital stay already has a payment.';
  END IF;
END$$

DROP TRIGGER IF EXISTS adm_officer_company_insert$$
CREATE TRIGGER adm_officer_company_insert BEFORE INSERT ON admission_approval FOR EACH ROW
BEGIN
  IF NEW.decided_by IS NOT NULL AND NOT ((SELECT company_id FROM insurance_officer WHERE ssn = NEW.decided_by)
       <=> (SELECT company_id FROM insurance_policy WHERE policy_id = NEW.policy_id)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only an officer of the patient''s insurance company can decide this.';
  END IF;
END$$

DROP TRIGGER IF EXISTS adm_officer_company_update$$
CREATE TRIGGER adm_officer_company_update BEFORE UPDATE ON admission_approval FOR EACH ROW
BEGIN
  IF NEW.decided_by IS NOT NULL AND NOT ((SELECT company_id FROM insurance_officer WHERE ssn = NEW.decided_by)
       <=> (SELECT company_id FROM insurance_policy WHERE policy_id = NEW.policy_id)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only an officer of the patient''s insurance company can decide this.';
  END IF;
END$$
DELIMITER ;

-- Keep the runtime view in step with the schema definition on existing installations.
CREATE OR REPLACE VIEW current_policy AS
SELECT p.policy_id, p.patient_ssn, p.policy_no, p.coverage_percent, p.valid_to, c.company_id, c.company_name
FROM insurance_policy p JOIN insurance_company c ON c.company_id = p.company_id
WHERE p.policy_id = (SELECT MAX(x.policy_id) FROM insurance_policy x
                      WHERE x.patient_ssn = p.patient_ssn AND CURDATE() BETWEEN x.valid_from AND x.valid_to);

DROP PROCEDURE IF EXISTS sp_create_patient;
DROP PROCEDURE IF EXISTS sp_create_payment;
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
  -- Caller owns the transaction. Existing registered people can be promoted to patients without replacing their profile.
  INSERT INTO person (ssn, first_name, last_name, dob, sex, address, email)
  VALUES (p_ssn, p_first, p_last, p_dob, p_sex, p_address, p_email)
  ON DUPLICATE KEY UPDATE ssn = VALUES(ssn);
  INSERT INTO patient (ssn, patient_no, medical_history) VALUES (p_ssn, p_patient_no, p_history);
  IF v_owns_transaction THEN COMMIT; END IF;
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
