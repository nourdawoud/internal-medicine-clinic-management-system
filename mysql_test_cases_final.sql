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
CALL sp_create_patient('99999999999901','Pat','One','1990-01-01','F',NULL,NULL,'T-001',NULL);
CALL sp_create_patient('99999999999902','Pat','Two','1991-01-01','M',NULL,NULL,'T-002',NULL);
CALL sp_create_doctor('99999999999903','Doc','One','1980-01-01','F',NULL,NULL,901,'2020-01-01','IM','MD');
CALL sp_create_doctor('99999999999904','Doc','Two','1981-01-01','M',NULL,NULL,901,'2020-01-01','IM','MD');
CALL sp_create_staff('99999999999905','Rec','One','1995-01-01','F',NULL,NULL,901,NULL,'receptionist','D1');
INSERT INTO user_account (user_id, ssn, username, password_hash) VALUES (901, '99999999999905', 't_reception', 'x');
INSERT INTO insurance_company (company_id, company_name, email) VALUES (901, 'T Insurer', 't@example.com');
INSERT INTO doctor_availability (doctor_ssn, week_day, start_time, end_time) VALUES
  ('99999999999903', 5, '09:00:00', '18:00:00'),
  ('99999999999904', 5, '09:00:00', '18:00:00');
INSERT INTO appointment (appointment_id, patient_ssn, doctor_ssn, location_id, start_time, end_time) VALUES
  (912, '99999999999901', '99999999999903', 901, '2027-04-01 13:30', '2027-04-01 14:00'),
  (913, '99999999999902', '99999999999903', 901, '2027-04-01 14:00', '2027-04-01 14:30');
INSERT INTO insurance_policy (policy_id, company_id, patient_ssn, policy_no, coverage_percent, valid_from, valid_to) VALUES
  (901, 901, '99999999999901', 'CUR-1', 80, '2027-01-01', '2027-12-31'),
  (902, 901, '99999999999901', 'OLD-1', 80, '2025-01-01', '2025-12-31'),
  (903, 901, '99999999999902', 'CUR-2', 80, '2027-01-01', '2027-12-31');
INSERT INTO treatment_relationship (treatment_id, patient_ssn, doctor_ssn, start_date, weekly_hours) VALUES (901, '99999999999901', '99999999999903', '2027-01-01', 1);
INSERT INTO prescription (prescription_id, treatment_id, prescribed_date) VALUES (901, 901, '2027-03-01');
INSERT INTO admission (admission_id, patient_ssn, admitting_doctor_ssn, admission_date, reason) VALUES (901, '99999999999901', '99999999999903', '2027-03-01 09:00', 'test');
CALL t_run('1a first booking', NULL,
  "INSERT INTO appointment (appointment_id, patient_ssn, doctor_ssn, location_id, start_time, end_time) VALUES (901, '99999999999901', '99999999999903', 901, '2027-04-01 10:00', '2027-04-01 10:30')");
CALL t_run('1b same doctor overlaps', 'doctor has an overlapping',
  "INSERT INTO appointment (appointment_id, patient_ssn, doctor_ssn, location_id, start_time, end_time) VALUES (902, '99999999999902', '99999999999903', 901, '2027-04-01 10:15', '2027-04-01 10:45')");
CALL t_run('1c back-to-back is allowed', NULL,
  "INSERT INTO appointment (appointment_id, patient_ssn, doctor_ssn, location_id, start_time, end_time) VALUES (903, '99999999999902', '99999999999903', 901, '2027-04-01 10:30', '2027-04-01 11:00')");
CALL t_run('1d update into overlap', 'doctor has an overlapping',
  "UPDATE appointment SET start_time='2027-04-01 10:15' WHERE appointment_id=903");
CALL t_run('2a patient overlaps with other doctor', 'patient has an overlapping',
  "INSERT INTO appointment (appointment_id, patient_ssn, doctor_ssn, location_id, start_time, end_time) VALUES (904, '99999999999901', '99999999999904', 901, '2027-04-01 10:15', '2027-04-01 10:45')");
CALL t_run('3a reserve room for 901', NULL,
  "INSERT INTO room_reservation (reservation_id, room_id, appointment_id, start_time, end_time) VALUES (901, 901, 901, '2027-04-01 10:00', '2027-04-01 10:30')");
CALL t_run('3b cancel appointment 901', NULL,
  "CALL sp_cancel_appointment(901, 901, 'test cancellation')");
CALL t_equal('3c appointment marked cancelled', 'cancelled', (SELECT status FROM appointment WHERE appointment_id=901));
CALL t_equal('3d reservation released', 'cancelled', (SELECT status FROM room_reservation WHERE reservation_id=901));
CALL t_run('3e same slot can be rebooked', NULL,
  "INSERT INTO appointment (appointment_id, patient_ssn, doctor_ssn, location_id, start_time, end_time) VALUES (905, '99999999999901', '99999999999903', 901, '2027-04-01 10:00', '2027-04-01 10:30')");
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
  "INSERT INTO appointment (appointment_id, patient_ssn, doctor_ssn, location_id, start_time, end_time) VALUES (906, '99999999999902', '99999999999904', 901, '2027-04-01 10:00', '2027-04-01 10:30')");
CALL t_run('4h competing room reservation', NULL,
  "INSERT INTO room_reservation (reservation_id, room_id, appointment_id, start_time, end_time) VALUES (907, 901, 906, '2027-04-01 10:00', '2027-04-01 10:30')");
CALL t_run('4i reactivation blocked by room conflict', 'conflicting reservation',
  "UPDATE appointment SET status='booked' WHERE appointment_id=905");
CALL t_run('5a paid payment of 100', NULL,
  "CALL sp_create_payment(912, NULL, 100, 'paid', 'cash', 'RC-1', '99999999999905', NULL,NULL,NULL,NULL,NULL,NULL,NULL, @paid)");
CALL t_run('6a pending payment of 100', NULL,
  "CALL sp_create_payment(913, NULL, 100, 'pending', 'cash', 'RC-2', '99999999999905', NULL,NULL,NULL,NULL,NULL,NULL,NULL, @pend)");
CALL t_run('5b single refund over payment', 'exceed',
  "INSERT INTO refund (payment_id, refund_amount) VALUES (@paid, 150)");
CALL t_run('5c negative refund', 'must be positive',
  "INSERT INTO refund (payment_id, refund_amount) VALUES (@paid, -5)");
CALL t_run('5d zero refund', 'must be positive',
  "INSERT INTO refund (payment_id, refund_amount) VALUES (@paid, 0)");
CALL t_run('5d1 cancel visit before refund window', NULL,
  "CALL sp_cancel_appointment(912, 901, 'refund test cancellation')");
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
  "INSERT INTO vital_sign (patient_ssn, recorded_at, systolic_bp, diastolic_bp, heart_rate, temp_c) VALUES ('99999999999901', '2027-04-01 09:00', 120, 80, 72, 36.8)");
CALL t_run('9b systolic', 'chk_vital_systolic',
  "INSERT INTO vital_sign (patient_ssn, recorded_at, systolic_bp, diastolic_bp, heart_rate, temp_c) VALUES ('99999999999901', '2027-04-01 09:00', 900, 80, 72, 36.8)");
CALL t_run('9c diastolic', 'chk_vital_diastolic',
  "INSERT INTO vital_sign (patient_ssn, recorded_at, systolic_bp, diastolic_bp, heart_rate, temp_c) VALUES ('99999999999901', '2027-04-01 09:00', 120, -1, 72, 36.8)");
CALL t_run('9d heart rate', 'chk_vital_heart',
  "INSERT INTO vital_sign (patient_ssn, recorded_at, systolic_bp, diastolic_bp, heart_rate, temp_c) VALUES ('99999999999901', '2027-04-01 09:00', 120, 80, 0, 36.8)");
CALL t_run('9e temperature (Fahrenheit typed)', 'chk_vital_temp',
  "INSERT INTO vital_sign (patient_ssn, recorded_at, systolic_bp, diastolic_bp, heart_rate, temp_c) VALUES ('99999999999901', '2027-04-01 09:00', 120, 80, 72, 98.6)");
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
  "INSERT INTO cash_payment VALUES (951, 'RC-3', '99999999999905')");
CALL t_run('10g second subtype', 'another subtype',
  "INSERT INTO card_payment VALUES (951, 'visa', '1111', 'TX-1')");
CALL t_run('10h orphan subtype', 'foreign key',
  "INSERT INTO card_payment VALUES (999999, 'visa', '1111', 'TX-2')");
CALL t_run('10i now it can be paid', NULL,
  "UPDATE payment SET status='paid' WHERE payment_id=951");
CALL t_run('10j paid subtype cannot be deleted', 'cannot remove',
  "DELETE FROM cash_payment WHERE payment_id=951");
INSERT INTO appointment (appointment_id, patient_ssn, doctor_ssn, location_id, start_time, end_time) VALUES (911, '99999999999902', '99999999999904', 901, '2027-04-01 13:00', '2027-04-01 13:30');
CALL t_run('10k subtype insert failure rolls back payment', 'foreign key',
  "CALL sp_create_payment(911, NULL, 10, 'paid', 'cash', 'RC-ROLLBACK', 'NO-SUCH-STAFF', NULL,NULL,NULL,NULL,NULL,NULL,NULL, @rollback_id)");
CALL t_equal('10l failed subtype leaves no payment', '0',
  (SELECT COUNT(*) FROM payment p JOIN cash_payment c ON c.payment_id=p.payment_id WHERE c.receipt_no='RC-ROLLBACK'));
CALL t_run('s1 second staff subtype', 'another subtype',
  "INSERT INTO nurse (ssn, license_no) VALUES ('99999999999905', 'L-1')");
CALL t_run('s2 removing only subtype', 'sp_change_staff_role',
  "DELETE FROM receptionist WHERE ssn='99999999999905'");
CALL t_run('s3 removing only person role', 'no role',
  "DELETE FROM patient WHERE ssn='99999999999902'");
CALL t_run('s4 change staff role (no cash history)', NULL,
  "CALL sp_create_staff('99999999999906','Nur','One','1993-01-01','F',NULL,NULL,901,NULL,'nurse','L-9')");
CALL t_run('s5 nurse to admin', NULL,
  "CALL sp_change_staff_role('99999999999906','admin','2')");
CALL t_run('s6 delete person atomically', NULL,
  "CALL sp_delete_person('99999999999906')");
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
  "INSERT INTO appointment (appointment_id, patient_ssn, doctor_ssn, location_id, start_time, end_time) VALUES (907, '99999999999901', '99999999999903', 901, '2027-04-01 11:00', '2027-04-01 11:30')");
CALL t_run('13a appointment insurance without prior approval is allowed', NULL,
  "CALL sp_create_payment(907, NULL, 25, 'paid', 'insurance', NULL,NULL,NULL,NULL,NULL,NULL,NULL, 901, 'APPT-CLAIM-NO-APPROVAL', @ins_no)");
INSERT INTO appointment (appointment_id, patient_ssn, doctor_ssn, location_id, start_time, end_time) VALUES (908, '99999999999901', '99999999999903', 901, '2027-04-01 11:30', '2027-04-01 12:00');
CALL t_run('13a2 expired policy cannot complete appointment payment', 'not valid on the service date',
  "CALL sp_create_payment(908, NULL, 25, 'paid', 'insurance', NULL,NULL,NULL,NULL,NULL,NULL,NULL, 902, 'APPT-CLAIM-EXPIRED', @ins_exp)");
INSERT INTO appointment (appointment_id, patient_ssn, doctor_ssn, location_id, start_time, end_time) VALUES (909, '99999999999901', '99999999999903', 901, '2027-04-01 12:00', '2027-04-01 12:30');
CALL t_run('13a3 another patient policy cannot complete appointment payment', 'another patient',
  "CALL sp_create_payment(909, NULL, 25, 'paid', 'insurance', NULL,NULL,NULL,NULL,NULL,NULL,NULL, 903, 'APPT-CLAIM-WRONG-OWNER', @ins_owner)");
CALL t_run('13b create same-day prescription', NULL,
  "INSERT INTO prescription (prescription_id, treatment_id, prescribed_date) VALUES (902, 901, '2027-04-01')");
CALL t_run('13c approve same-day prescription', NULL,
  "INSERT INTO prescription_approval (prescription_id, policy_id, status) VALUES (902, 901, 'approved')");
INSERT INTO appointment (appointment_id, patient_ssn, doctor_ssn, location_id, start_time, end_time) VALUES (910, '99999999999901', '99999999999903', 901, '2027-04-01 12:30', '2027-04-01 13:00');
CALL t_run('13d appointment insurance with approval', NULL,
  "CALL sp_create_payment(910, NULL, 25, 'paid', 'insurance', NULL,NULL,NULL,NULL,NULL,NULL,NULL, 901, 'APPT-CLAIM-APPROVED', @ins_yes)");
INSERT INTO person (ssn, first_name, last_name, dob, sex) VALUES ('99999999999907', 'New', 'Patient', '1992-01-01', 'F');
CALL t_run('14a create patient procedure promotes an existing person', NULL,
  "CALL sp_create_patient('99999999999907','New','Patient','1992-01-01','F',NULL,NULL,'P-TEST',NULL)");
CALL t_equal('14b patient procedure creates patient subtype', '1',
  (SELECT COUNT(*) FROM patient WHERE ssn='99999999999907'));
INSERT INTO appointment (appointment_id, patient_ssn, doctor_ssn, location_id, start_time, end_time)
VALUES (914, '99999999999902', '99999999999904', 901, '2027-04-01 14:30', '2027-04-01 15:00');
CALL t_run('15a create wallet payment through stored procedure', NULL,
  "CALL sp_create_payment(914, NULL, 400, 'paid', 'wallet', NULL,NULL,NULL,NULL,'Vodafone Cash','01012345678','WALLET-TEST',NULL,NULL, @wallet_payment_id)");
CALL t_equal('15b wallet payment subtype is visible', 'wallet',
  (SELECT method FROM payment_detail WHERE appointment_id=914));
-- 16 to 23: the tables, columns and rules of website_additions.sql and procedure_migration.sql
CALL t_run('16a SSN must have 14 digits', 'ssn_14_digits',
  "INSERT INTO person (ssn, first_name, last_name, dob, sex) VALUES ('12345', 'Bad', 'Ssn', '1990-01-01', 'F')");
CALL t_run('16b birth date in the future', 'birth date cannot be in the future',
  "INSERT INTO person (ssn, first_name, last_name, dob, sex) VALUES ('99999999999920', 'Not', 'Born', '2999-01-01', 'F')");
CALL t_run('16c working hours in the wrong order', 'hours_in_order',
  "INSERT INTO doctor_availability (doctor_ssn, week_day, start_time, end_time) VALUES ('99999999999903', 6, '17:00:00', '09:00:00')");
CALL t_run('16d week day out of range', 'week_day_range',
  "INSERT INTO doctor_availability (doctor_ssn, week_day, start_time, end_time) VALUES ('99999999999903', 8, '09:00:00', '17:00:00')");
CALL t_run('16e booking outside the doctor hours', 'does not see patients at this time',
  "INSERT INTO appointment (patient_ssn, doctor_ssn, location_id, start_time, end_time) VALUES ('99999999999902', '99999999999903', 901, '2027-04-01 18:00', '2027-04-01 18:30')");
CALL t_run('16f booking on a day without hours', 'does not see patients at this time',
  "INSERT INTO appointment (patient_ssn, doctor_ssn, location_id, start_time, end_time) VALUES ('99999999999902', '99999999999903', 901, '2027-04-02 10:00', '2027-04-02 10:30')");
CALL t_run('17a one payment per visit', 'already has a payment',
  "INSERT INTO payment (appointment_id, amount) VALUES (914, 400)");
CALL t_run('17b one payment per stay', 'already has a payment',
  "INSERT INTO payment (admission_id, amount) VALUES (901, 400)");
CALL t_run('17c refund of a visit that was not cancelled', 'at least 2 hours before',
  "INSERT INTO refund (payment_id, refund_amount) VALUES (@wallet_payment_id, 10)");
CALL t_run('17d one open stay per patient', 'already admitted',
  "INSERT INTO admission (patient_ssn, admitting_doctor_ssn, admission_date, reason) VALUES ('99999999999901', '99999999999904', '2027-05-01 09:00', 'second stay')");
CALL t_run('17e diastolic must be lower than systolic', 'diastolic_lower',
  "INSERT INTO vital_sign (patient_ssn, recorded_at, systolic_bp, diastolic_bp, heart_rate, temp_c) VALUES ('99999999999901', '2027-04-01 09:00', 100, 110, 72, 36.8)");
UPDATE room SET is_active = 0 WHERE room_id = 902;
CALL t_run('17f closed room', 'room is closed',
  "INSERT INTO room_reservation (room_id, admission_id, start_time, end_time) VALUES (902, 901, '2027-03-02 09:00', '2027-03-02 10:00')");
CALL t_run('18a insurance officer', NULL,
  "INSERT INTO person (ssn, first_name, last_name, dob, sex) VALUES ('99999999999908', 'Ins', 'Officer', '1985-01-01', 'F'), ('99999999999909', 'Other', 'Officer', '1985-01-01', 'M')");
INSERT INTO insurance_company (company_id, company_name, email) VALUES (902, 'T Other Insurer', 'o@example.com');
INSERT INTO insurance_officer (ssn, company_id) VALUES ('99999999999908', 901), ('99999999999909', 902);
CALL t_run('18b officer of the company decides a prescription', NULL,
  "UPDATE prescription_approval SET decided_by = '99999999999908', approval_note = 'Verified' WHERE prescription_id = 901 AND policy_id = 901");
CALL t_run('18c officer of another company', 'Only an officer of the patient',
  "UPDATE prescription_approval SET decided_by = '99999999999909' WHERE prescription_id = 901 AND policy_id = 901");
CALL t_run('18d person who is not an officer', 'Only an officer of the patient',
  "UPDATE prescription_approval SET decided_by = '99999999999905' WHERE prescription_id = 901 AND policy_id = 901");
CALL t_run('18e another company decides a stay', 'Only an officer of the patient',
  "INSERT INTO admission_approval (admission_id, policy_id, status, decided_by) VALUES (901, 901, 'rejected', '99999999999909')");
CALL t_run('19a file details and contents', NULL,
  "INSERT INTO uploaded_file (file_id, patient_ssn, uploaded_by, file_type, original_name, storage_path, mime_type, size_bytes) VALUES (901, '99999999999901', 901, 'Lab result', 'test.pdf', 'file_content/test', 'application/pdf', 3)");
INSERT INTO file_content (file_id, content) VALUES (901, X'010203');
CALL t_equal('19b contents are stored', '3', (SELECT OCTET_LENGTH(content) FROM file_content WHERE file_id = 901));
CALL t_run('19c file above 10 MB', 'size_limit',
  "INSERT INTO uploaded_file (patient_ssn, uploaded_by, file_type, original_name, storage_path, mime_type, size_bytes) VALUES ('99999999999901', 901, 'Scan', 'big.png', 'file_content/big', 'image/png', 10485761)");
CALL t_run('20a access history row', NULL,
  "INSERT INTO record_access (user_id, patient_ssn, file_id, action, accessed_at) VALUES (901, '99999999999901', 901, 'opened file', '2027-04-01 12:00:00')");
CALL t_run('20b access history cannot be changed', 'cannot be changed',
  "UPDATE record_access SET action = 'opened record' WHERE file_id = 901");
CALL t_run('20c access history cannot be deleted', 'cannot be deleted',
  "DELETE FROM record_access WHERE file_id = 901");
CALL t_run('21a location phone', NULL,
  "INSERT INTO location_phone (location_id, phone) VALUES (901, '+201000000901')");
CALL t_run('21b same location phone twice', 'Duplicate entry',
  "INSERT INTO location_phone (location_id, phone) VALUES (901, '+201000000901')");
CALL sp_create_staff('99999999999910','Adm','One','1980-01-01','F',NULL,NULL,901,'Administrator','admin','1');
CALL t_run('22a administrator reviews a stay', NULL,
  "INSERT INTO admission_admin_review (admission_id, admin_ssn, status) VALUES (901, '99999999999910', 'approved')");
CALL t_run('22b second review of the same stay', 'Duplicate entry',
  "INSERT INTO admission_admin_review (admission_id, admin_ssn, status) VALUES (901, '99999999999910', 'rejected')");
CALL t_run('22c unknown review status', 'chk_admin_stay_review_status',
  "UPDATE admission_admin_review SET status = 'maybe' WHERE admission_id = 901");
CALL t_run('22d reviewer must be an administrator', 'foreign key',
  "UPDATE admission_admin_review SET admin_ssn = '99999999999905' WHERE admission_id = 901");
CALL t_run('22e review of a stay that does not exist', 'foreign key',
  "INSERT INTO admission_admin_review (admission_id, admin_ssn, status) VALUES (999999, '99999999999910', 'approved')");
INSERT INTO insurance_policy (policy_id, company_id, patient_ssn, policy_no, coverage_percent, valid_from, valid_to) VALUES
  (910, 901, '99999999999907', 'NOW', 80, CURDATE() - INTERVAL 10 DAY, CURDATE()),
  (911, 901, '99999999999907', 'ENDED', 80, CURDATE() - INTERVAL 10 DAY, CURDATE() - INTERVAL 1 DAY),
  (912, 901, '99999999999907', 'LATER', 80, CURDATE() + INTERVAL 5 DAY, CURDATE() + INTERVAL 50 DAY);
CALL t_equal('23a only the policy that is valid today is current', '910',
  (SELECT GROUP_CONCAT(policy_id) FROM current_policy WHERE patient_ssn = '99999999999907'));
CALL t_equal('23b role of an insurance officer', 'officer',
  (SELECT role FROM person_role WHERE ssn = '99999999999908'));
SELECT seq, outcome, test_name, expected, actual FROM t_result ORDER BY seq;
SELECT COUNT(*) AS total, SUM(outcome = 'PASS') AS passed, SUM(outcome = 'FAIL') AS failed FROM t_result;
