USE im_clinic;
CREATE TABLE t_result (
  seq INT AUTO_INCREMENT PRIMARY KEY, test_name VARCHAR(120), expected VARCHAR(160),
  actual VARCHAR(512), outcome CHAR(4)) ENGINE=InnoDB;
DELIMITER $$
CREATE PROCEDURE t_run(IN p_name VARCHAR(120), IN p_expect VARCHAR(160), IN p_sql TEXT)
BEGIN
  DECLARE v_msg VARCHAR(512) DEFAULT NULL;
  BEGIN
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
      GET DIAGNOSTICS CONDITION 1 v_msg = MESSAGE_TEXT;
      BEGIN
        DECLARE CONTINUE HANDLER FOR SQLEXCEPTION BEGIN END;
        DEALLOCATE PREPARE t_stmt;
      END;
    END;
    SET @t_sql = p_sql;
    PREPARE t_stmt FROM @t_sql;
    EXECUTE t_stmt;
    DEALLOCATE PREPARE t_stmt;
  END;
  INSERT INTO t_result (test_name, expected, actual, outcome)
  VALUES (p_name, IFNULL(CONCAT('error: ', p_expect), 'success'), IFNULL(v_msg, 'success'),
          IF((p_expect IS NULL AND v_msg IS NULL) OR IFNULL(v_msg LIKE CONCAT('%', p_expect, '%'), FALSE), 'PASS', 'FAIL'));
END$$
CREATE PROCEDURE t_equal(IN p_name VARCHAR(120), IN p_expect VARCHAR(160), IN p_actual VARCHAR(512))
BEGIN
  INSERT INTO t_result (test_name, expected, actual, outcome)
  VALUES (p_name, p_expect, p_actual, IF(p_expect <=> p_actual, 'PASS', 'FAIL'));
END$$
DELIMITER ;
INSERT INTO department (dept_id, dept_code, dept_name) VALUES (901, 'T-IM', 'T Internal Medicine');
INSERT INTO department_location (location_id, dept_id, building, floor) VALUES (901, 901, 'T', 1), (902, 901, 'T', 2);
INSERT INTO room (room_id, location_id, room_no, room_type, capacity) VALUES (901, 901, 'T1', 'clinic', 1), (902, 902, 'T2', 'clinic', 1);
CALL sp_create_patient('10000000000001','Pat','One','1990-01-01','F',NULL,NULL,'T-001',NULL);
CALL sp_create_patient('10000000000002','Pat','Two','1991-01-01','M',NULL,NULL,'T-002',NULL);
CALL sp_create_doctor('10000000000011','Doc','One','1980-01-01','F',NULL,NULL,901,'2020-01-01','IM','MD');
CALL sp_create_doctor('10000000000012','Doc','Two','1981-01-01','M',NULL,NULL,901,'2020-01-01','IM','MD');
-- DAYOFWEEK(): 2027-04-01 is Thursday (5); 2027-05-01 is Saturday (7).
INSERT INTO doctor_availability (doctor_ssn, week_day, start_time, end_time) VALUES
  ('10000000000011', 5, '09:00:00', '17:00:00'), ('10000000000012', 5, '09:00:00', '17:00:00'),
  ('10000000000011', 7, '09:00:00', '17:00:00'), ('10000000000012', 7, '09:00:00', '17:00:00');
CALL sp_create_staff('10000000000021','Rec','One','1995-01-01','F',NULL,NULL,901,NULL,'receptionist','D1');
INSERT INTO user_account (user_id, ssn, username, password_hash) VALUES (901, '10000000000021', 't_reception', 'x');
INSERT INTO insurance_company (company_id, company_name, email) VALUES (901, 'T Insurer', 't@example.com');
INSERT INTO insurance_policy (policy_id, company_id, patient_ssn, policy_no, coverage_percent, valid_from, valid_to) VALUES
  (901, 901, '10000000000001', 'CUR-1', 80, '2027-01-01', '2027-12-31'),
  (902, 901, '10000000000001', 'OLD-1', 80, '2025-01-01', '2025-12-31'),
  (903, 901, '10000000000002', 'CUR-2', 80, '2027-01-01', '2027-12-31');
INSERT INTO treatment_relationship (treatment_id, patient_ssn, doctor_ssn, start_date, weekly_hours) VALUES (901, '10000000000001', '10000000000011', '2027-01-01', 1);
INSERT INTO prescription (prescription_id, treatment_id, prescribed_date) VALUES (901, 901, '2027-03-01');
INSERT INTO admission (admission_id, patient_ssn, admitting_doctor_ssn, admission_date, reason) VALUES (901, '10000000000001', '10000000000011', '2027-03-01 09:00', 'test');
-- Isolated appointments keep payment/refund cases independent.
INSERT INTO appointment (appointment_id, patient_ssn, doctor_ssn, location_id, start_time, end_time) VALUES
  (908, '10000000000001', '10000000000011', 901, '2027-04-01 11:30', '2027-04-01 12:00'),
  (909, '10000000000002', '10000000000012', 901, '2027-04-01 11:00', '2027-04-01 11:30'),
  (910, '10000000000002', '10000000000012', 901, '2027-04-01 11:30', '2027-04-01 12:00'),
  (911, '10000000000001', '10000000000011', 901, '2027-04-01 12:00', '2027-04-01 12:30'),
  (912, '10000000000001', '10000000000011', 901, '2027-04-01 12:30', '2027-04-01 13:00'),
  (913, '10000000000001', '10000000000011', 901, '2027-04-01 13:00', '2027-04-01 13:30'),
  (914, '10000000000001', '10000000000011', 901, '2027-04-01 13:30', '2027-04-01 14:00');
CALL t_run('0a invalid availability hours', 'hours_in_order',
  "INSERT INTO doctor_availability (doctor_ssn, week_day, start_time, end_time) VALUES ('10000000000011', 6, '17:00:00', '09:00:00')");
CALL t_run('0b booking outside doctor availability', 'does not see patients at this time',
  "INSERT INTO appointment (appointment_id, patient_ssn, doctor_ssn, location_id, start_time, end_time) VALUES (899, '10000000000002', '10000000000011', 901, '2027-04-01 18:00', '2027-04-01 18:30')");
CALL t_run('1a first booking', NULL,
  "INSERT INTO appointment (appointment_id, patient_ssn, doctor_ssn, location_id, start_time, end_time) VALUES (901, '10000000000001', '10000000000011', 901, '2027-04-01 10:00', '2027-04-01 10:30')");
CALL t_run('1b same doctor overlaps', 'doctor has an overlapping',
  "INSERT INTO appointment (appointment_id, patient_ssn, doctor_ssn, location_id, start_time, end_time) VALUES (902, '10000000000002', '10000000000011', 901, '2027-04-01 10:15', '2027-04-01 10:45')");
CALL t_run('1c back-to-back is allowed', NULL,
  "INSERT INTO appointment (appointment_id, patient_ssn, doctor_ssn, location_id, start_time, end_time) VALUES (903, '10000000000002', '10000000000011', 901, '2027-04-01 10:30', '2027-04-01 11:00')");
CALL t_run('1d update into overlap', 'doctor has an overlapping',
  "UPDATE appointment SET start_time='2027-04-01 10:15' WHERE appointment_id=903");
CALL t_run('2a patient overlaps with other doctor', 'patient has an overlapping',
  "INSERT INTO appointment (appointment_id, patient_ssn, doctor_ssn, location_id, start_time, end_time) VALUES (904, '10000000000001', '10000000000012', 901, '2027-04-01 10:15', '2027-04-01 10:45')");
CALL t_run('3a reserve room for 901', NULL,
  "INSERT INTO room_reservation (reservation_id, room_id, appointment_id, start_time, end_time) VALUES (901, 901, 901, '2027-04-01 10:00', '2027-04-01 10:30')");
CALL t_run('3b cancel appointment 901', NULL,
  "CALL sp_cancel_appointment(901, 901, 'test cancellation')");
CALL t_equal('3c appointment marked cancelled', 'cancelled', (SELECT status FROM appointment WHERE appointment_id=901));
CALL t_equal('3d reservation released', 'cancelled', (SELECT status FROM room_reservation WHERE reservation_id=901));
CALL t_run('3e same slot can be rebooked', NULL,
  "INSERT INTO appointment (appointment_id, patient_ssn, doctor_ssn, location_id, start_time, end_time) VALUES (905, '10000000000001', '10000000000011', 901, '2027-04-01 10:00', '2027-04-01 10:30')");
CALL t_run('3f un-cancel into overlap', 'overlapping appointment',
  "UPDATE appointment SET status='booked' WHERE appointment_id=901");
CALL t_run('4a reserve room', NULL,
  "INSERT INTO room_reservation (reservation_id, room_id, appointment_id, start_time, end_time) VALUES (902, 901, 905, '2027-04-01 10:00', '2027-04-01 10:30')");
CALL t_run('4b conflicting reservation', 'conflicting reservation',
  "INSERT INTO room_reservation (reservation_id, room_id, appointment_id, start_time, end_time) VALUES (903, 901, 905, '2027-04-01 10:00', '2027-04-01 10:30')");
CALL t_run('4c room at another location', 'not at the appointment location',
  "INSERT INTO room_reservation (reservation_id, room_id, appointment_id, start_time, end_time) VALUES (904, 902, 903, '2027-04-01 10:30', '2027-04-01 11:00')");
CALL t_run('4d reservation for cancelled appointment', 'cancelled appointment',
  "INSERT INTO room_reservation (reservation_id, room_id, appointment_id, start_time, end_time) VALUES (905, 901, 901, '2027-04-01 12:00', '2027-04-01 12:30')");
CALL t_run('4e set status cancelled directly', NULL,
  "UPDATE appointment SET status='cancelled' WHERE appointment_id=905");
CALL t_run('4f released room can be reserved', NULL,
  "INSERT INTO room_reservation (reservation_id, room_id, appointment_id, start_time, end_time) VALUES (906, 901, 903, '2027-04-01 10:30', '2027-04-01 11:00')");
CALL t_run('4g create competing appointment', NULL,
  "INSERT INTO appointment (appointment_id, patient_ssn, doctor_ssn, location_id, start_time, end_time) VALUES (906, '10000000000002', '10000000000012', 901, '2027-04-01 10:00', '2027-04-01 10:30')");
CALL t_run('4h competing room reservation', NULL,
  "INSERT INTO room_reservation (reservation_id, room_id, appointment_id, start_time, end_time) VALUES (907, 901, 906, '2027-04-01 10:00', '2027-04-01 10:30')");
CALL t_run('4i reactivation blocked by room conflict', 'conflicting reservation',
  "UPDATE appointment SET status='booked' WHERE appointment_id=905");
CALL t_run('5a paid payment of 100', NULL,
  "CALL sp_create_payment(908, NULL, 100, 'paid', 'cash', 'RC-1', '10000000000021', NULL,NULL,NULL,NULL,NULL,NULL,NULL, @paid)");
CALL t_run('6a pending payment of 100', NULL,
  "CALL sp_create_payment(909, NULL, 100, 'pending', 'cash', 'RC-2', '10000000000021', NULL,NULL,NULL,NULL,NULL,NULL,NULL, @pend)");
CALL sp_cancel_appointment(908, 901, 'refund test cancellation');
CALL t_run('5b single refund over payment', 'exceed',
  "INSERT INTO refund (payment_id, refund_amount) VALUES (@paid, 150)");
CALL t_run('5c negative refund', 'must be positive',
  "INSERT INTO refund (payment_id, refund_amount) VALUES (@paid, -5)");
CALL t_run('5d zero refund', 'must be positive',
  "INSERT INTO refund (payment_id, refund_amount) VALUES (@paid, 0)");
CALL t_run('5e first partial refund 60', NULL,
  "INSERT INTO refund (payment_id, refund_amount) VALUES (@paid, 60)");
CALL t_run('5f second refund passes the cap', 'exceed',
  "INSERT INTO refund (payment_id, refund_amount) VALUES (@paid, 41)");
CALL t_run('5g remaining 40 allowed', NULL,
  "INSERT INTO refund (payment_id, refund_amount) VALUES (@paid, 40)");
CALL t_run('5h refunded payment cannot become failed', 'must stay paid',
  "UPDATE payment SET status='failed' WHERE payment_id=@paid");
CALL t_run('6b refund on pending payment', 'only a paid payment',
  "INSERT INTO refund (payment_id, refund_amount) VALUES (@pend, 10)");
CALL t_run('6c mark it failed', NULL,
  "UPDATE payment SET status='failed' WHERE payment_id=@pend");
CALL t_run('6d refund on failed payment', 'only a paid payment',
  "INSERT INTO refund (payment_id, refund_amount) VALUES (@pend, 10)");
CALL t_run('7a prescription approval, expired policy', 'not active',
  "INSERT INTO prescription_approval (prescription_id, policy_id) VALUES (901, 902)");
CALL t_run('7b admission approval, expired policy', 'not active',
  "INSERT INTO admission_approval (admission_id, policy_id) VALUES (901, 902)");
CALL t_run('7c rejected row may record expired policy', NULL,
  "INSERT INTO prescription_approval (prescription_id, policy_id, status) VALUES (901, 902, 'rejected')");
CALL t_run('8a prescription approval, other patient', 'another patient',
  "INSERT INTO prescription_approval (prescription_id, policy_id) VALUES (901, 903)");
CALL t_run('8b admission approval, other patient', 'another patient',
  "INSERT INTO admission_approval (admission_id, policy_id) VALUES (901, 903)");
CALL t_run('8c valid prescription approval', NULL,
  "INSERT INTO prescription_approval (prescription_id, policy_id) VALUES (901, 901)");
CALL t_run('8d valid admission approval', NULL,
  "INSERT INTO admission_approval (approval_id, admission_id, policy_id, status) VALUES (901, 901, 901, 'approved')");
CALL t_run('8e shrinking policy dates', 'invalidate',
  "UPDATE insurance_policy SET valid_to='2027-02-01' WHERE policy_id=901");
CALL t_run('8f insurance payment with approval', NULL,
  "CALL sp_create_payment(NULL, 901, 500, 'paid', 'insurance', NULL,NULL,NULL,NULL,NULL,NULL,NULL, 901, 'CLM-1', @ins)");
CALL t_run('8g used approval cannot be withdrawn', 'already used',
  "UPDATE admission_approval SET status='rejected' WHERE approval_id=901");
CALL t_run('9a normal values', NULL,
  "INSERT INTO vital_sign (patient_ssn, recorded_at, systolic_bp, diastolic_bp, heart_rate, temp_c) VALUES ('10000000000001', '2027-04-01 09:00', 120, 80, 72, 36.8)");
CALL t_run('9b systolic', 'chk_vital_systolic',
  "INSERT INTO vital_sign (patient_ssn, recorded_at, systolic_bp, diastolic_bp, heart_rate, temp_c) VALUES ('10000000000001', '2027-04-01 09:00', 900, 80, 72, 36.8)");
CALL t_run('9c diastolic', 'chk_vital_diastolic',
  "INSERT INTO vital_sign (patient_ssn, recorded_at, systolic_bp, diastolic_bp, heart_rate, temp_c) VALUES ('10000000000001', '2027-04-01 09:00', 120, -1, 72, 36.8)");
CALL t_run('9d heart rate', 'chk_vital_heart',
  "INSERT INTO vital_sign (patient_ssn, recorded_at, systolic_bp, diastolic_bp, heart_rate, temp_c) VALUES ('10000000000001', '2027-04-01 09:00', 120, 80, 0, 36.8)");
CALL t_run('9e temperature (Fahrenheit typed)', 'chk_vital_temp',
  "INSERT INTO vital_sign (patient_ssn, recorded_at, systolic_bp, diastolic_bp, heart_rate, temp_c) VALUES ('10000000000001', '2027-04-01 09:00', 120, 80, 72, 98.6)");
CALL t_run('10a insert as paid with 0 subtypes', 'insert payment as pending',
  "INSERT INTO payment (payment_id, appointment_id, amount, status) VALUES (950, 903, 10, 'paid')");
CALL t_run('10b pending with 0 subtypes (MySQL limitation)', NULL,
  "INSERT INTO payment (payment_id, appointment_id, amount, status) VALUES (951, 903, 10, 'pending')");
CALL t_equal('10c view reports it', '1', (SELECT COUNT(*) FROM v_integrity_violations WHERE record_key='951'));
CALL t_run('10d cannot mark it paid', 'exactly one subtype',
  "UPDATE payment SET status='paid' WHERE payment_id=951");
CALL t_run('10e procedure without method', 'method is required',
  "CALL sp_create_payment(903, NULL, 10, 'paid', NULL, NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL, @x)");
CALL t_run('10f first subtype', NULL,
  "INSERT INTO cash_payment VALUES (951, 'RC-3', '10000000000021')");
CALL t_run('10g second subtype', 'another subtype',
  "INSERT INTO card_payment VALUES (951, 'visa', '1111', 'TX-1')");
CALL t_run('10h orphan subtype', 'foreign key',
  "INSERT INTO card_payment VALUES (999999, 'visa', '1111', 'TX-2')");
CALL t_run('10i now it can be paid', NULL,
  "UPDATE payment SET status='paid' WHERE payment_id=951");
CALL t_run('10j paid subtype cannot be deleted', 'cannot remove',
  "DELETE FROM cash_payment WHERE payment_id=951");
CALL t_run('10k subtype insert failure rolls back payment', 'foreign key',
  "CALL sp_create_payment(910, NULL, 10, 'paid', 'cash', 'RC-ROLLBACK', 'NO-SUCH-STAFF', NULL,NULL,NULL,NULL,NULL,NULL,NULL, @rollback_id)");
CALL t_equal('10l failed subtype leaves no payment', '0',
  (SELECT COUNT(*) FROM payment p JOIN cash_payment c ON c.payment_id=p.payment_id WHERE c.receipt_no='RC-ROLLBACK'));
CALL t_run('s1 second staff subtype', 'another subtype',
  "INSERT INTO nurse (ssn, license_no) VALUES ('10000000000021', 'L-1')");
CALL t_run('s2 removing only subtype', 'sp_change_staff_role',
  "DELETE FROM receptionist WHERE ssn='10000000000021'");
CALL t_run('s3 removing only person role', 'no role',
  "DELETE FROM patient WHERE ssn='10000000000002'");
CALL t_run('s4 change staff role (no cash history)', NULL,
  "CALL sp_create_staff('10000000000031','Nur','One','1993-01-01','F',NULL,NULL,901,NULL,'nurse','L-9')");
CALL t_run('s5 nurse to admin', NULL,
  "CALL sp_change_staff_role('10000000000031','admin','2')");
CALL t_run('s6 delete person atomically', NULL,
  "CALL sp_delete_person('10000000000031')");
CALL t_run('11a appointment reservation outside window', 'inside appointment time',
  "INSERT INTO room_reservation (reservation_id, room_id, appointment_id, start_time, end_time) VALUES (910, 901, 903, '2027-04-01 10:00', '2027-04-01 10:30')");
CALL t_run('11b admission reservation outside period', 'inside admission period',
  "INSERT INTO room_reservation (reservation_id, room_id, admission_id, start_time, end_time) VALUES (911, 901, 901, '2027-02-28 10:00', '2027-02-28 11:00')");
CALL t_run('11c admission reservation in admitting department', NULL,
  "INSERT INTO room_reservation (reservation_id, room_id, admission_id, start_time, end_time) VALUES (912, 901, 901, '2027-03-01 09:00', '2027-03-01 10:00')");
CALL t_run('12a direct cancellation creates audit row', NULL,
  "UPDATE appointment SET status='cancelled' WHERE appointment_id=903");
CALL t_equal('12b direct cancellation audit exists', '1',
  (SELECT COUNT(*) FROM appointment_cancellation WHERE appointment_id=903));
CALL t_run('12c repeated cancellation procedure is harmless', NULL,
  "CALL sp_cancel_appointment(903, 901, 'repeat cancellation')");
CALL t_equal('12d one cancellation row after repeat', '1',
  (SELECT COUNT(*) FROM appointment_cancellation WHERE appointment_id=903));
CALL t_run('13z insurance test appointment fixture', NULL,
  "INSERT INTO appointment (appointment_id, patient_ssn, doctor_ssn, location_id, start_time, end_time) VALUES (907, '10000000000001', '10000000000011', 901, '2027-04-01 11:00', '2027-04-01 11:30')");
CALL t_run('13a appointment insurance without approval is allowed at booking', NULL,
  "CALL sp_create_payment(911, NULL, 25, 'paid', 'insurance', NULL,NULL,NULL,NULL,NULL,NULL,NULL, 901, 'APPT-CLAIM-NO-APPROVAL', @ins_no)");
CALL t_run('13a2 expired policy cannot complete appointment payment', 'not valid on the service date',
  "CALL sp_create_payment(912, NULL, 25, 'paid', 'insurance', NULL,NULL,NULL,NULL,NULL,NULL,NULL, 902, 'APPT-CLAIM-EXPIRED', @ins_exp)");
CALL t_run('13a3 another patient policy cannot complete appointment payment', 'another patient',
  "CALL sp_create_payment(913, NULL, 25, 'paid', 'insurance', NULL,NULL,NULL,NULL,NULL,NULL,NULL, 903, 'APPT-CLAIM-WRONG-OWNER', @ins_owner)");
CALL t_run('13b create same-day prescription', NULL,
  "INSERT INTO prescription (prescription_id, treatment_id, prescribed_date) VALUES (902, 901, '2027-04-01')");
CALL t_run('13c approve same-day prescription', NULL,
  "INSERT INTO prescription_approval (prescription_id, policy_id, status) VALUES (902, 901, 'approved')");
CALL t_run('13d appointment insurance with approval', NULL,
  "CALL sp_create_payment(914, NULL, 25, 'paid', 'insurance', NULL,NULL,NULL,NULL,NULL,NULL,NULL, 901, 'APPT-CLAIM-APPROVED', @ins_yes)");
CALL t_run('14a add location phone', NULL,
  "INSERT INTO location_phone (location_id, phone) VALUES (901, '+201000000901')");
CALL t_run('14b duplicate location phone rejected', 'Duplicate entry',
  "INSERT INTO location_phone (location_id, phone) VALUES (901, '+201000000901')");
CALL t_run('15a create insurance officer person', NULL,
  "INSERT INTO person (ssn, first_name, last_name, dob, sex) VALUES ('10000000000041', 'Ins', 'Officer', '1985-01-01', 'F')");
CALL t_run('15b assign officer to insurer', NULL,
  "INSERT INTO insurance_officer (ssn, company_id) VALUES ('10000000000041', 901)");
CALL t_run('15c authorized officer can decide approval', NULL,
  "UPDATE prescription_approval SET decided_by='10000000000041', approval_note='Verified' WHERE prescription_id=901 AND policy_id=901");
CALL t_run('15d non-officer cannot decide approval', 'Only an officer of the patient',
  "UPDATE prescription_approval SET decided_by='10000000000021' WHERE prescription_id=901 AND policy_id=901");
CALL t_run('16a create uploaded file metadata', NULL,
  "INSERT INTO uploaded_file (file_id, patient_ssn, uploaded_by, file_type, original_name, storage_path, mime_type, size_bytes) VALUES (901, '10000000000001', 901, 'lab_result', 'test.pdf', '/test/test.pdf', 'application/pdf', 3)");
CALL t_run('16b save file bytes', NULL,
  "INSERT INTO file_content (file_id, content) VALUES (901, X'010203')");
CALL t_equal('16c file bytes stored', '3', (SELECT OCTET_LENGTH(content) FROM file_content WHERE file_id=901));
CALL t_run('17a record access audit row', NULL,
  "INSERT INTO record_access (user_id, patient_ssn, file_id, action, accessed_at) VALUES (901, '10000000000001', 901, 'opened file', '2027-04-01 12:00:00')");
CALL t_run('17b access audit cannot be updated', 'cannot be changed',
  "UPDATE record_access SET action='opened record' WHERE patient_ssn='10000000000001' AND file_id=901");
CALL t_run('17c access audit cannot be deleted', 'cannot be deleted',
  "DELETE FROM record_access WHERE patient_ssn='10000000000001' AND file_id=901");
SELECT seq, outcome, test_name, expected, actual FROM t_result ORDER BY seq;
SELECT COUNT(*) AS total, SUM(outcome = 'PASS') AS passed, SUM(outcome = 'FAIL') AS failed FROM t_result;