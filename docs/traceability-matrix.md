# Traceability matrix: ERD, mapping and SQL

> Written by `node tests/design.mjs --write`. Do not edit by hand: `tests/design.test.mjs` fails when this file, the diagrams or the SQL no longer agree.

| Compared | Count |
|---|---|
| ERD entities | 35 |
| ERD relationships | 48 |
| Mapping relations | 42 |
| SQL tables | 42 |
| SQL columns | 210 |
| SQL foreign keys | 66 |

**Why the ERD has fewer entities than the SQL has tables.** Seven tables do not come from an entity, and that is how ER-to-relational mapping works: three come from multivalued attributes, three from relationships that have their own attributes, and one from an attribute that is kept apart because it is large.

| SQL table | Comes from |
|---|---|
| `person_phone` | Multivalued attribute: PERSON.phone |
| `department_chair` | Relationship with attributes: CHAIRED_BY |
| `location_phone` | Multivalued attribute: DEPARTMENT_LOCATION.other_phone |
| `admission_admin_review` | Relationship with attributes: ADMIN_REVIEW |
| `file_content` | Attribute kept in its own table: UPLOADED_FILE.content |
| `insurance_company_phone` | Multivalued attribute: INSURANCE_COMPANY.phone |
| `appointment_cancellation` | Relationship with attributes: CANCELS |

## 1. Tables

| SQL table | ERD element | Mapping rule | Mapping relation | Created in |
|---|---|---|---|---|
| `person` | PERSON | Entity | PERSON | main schema |
| `person_phone` | PERSON.phone | Multivalued attribute | PERSON_PHONE | main schema |
| `user_account` | USER_ACCOUNT | Entity | USER_ACCOUNT | main schema |
| `patient` | PATIENT | Subtype of PERSON | PATIENT | main schema |
| `patient_emergency_contact` | PATIENT_EMERGENCY_CONTACT | Weak entity | PATIENT_EMERGENCY_CONTACT | main schema |
| `doctor` | DOCTOR | Subtype of PERSON | DOCTOR | main schema |
| `doctor_availability` | DOCTOR_AVAILABILITY | Weak entity | DOCTOR_AVAILABILITY | website additions |
| `staff` | STAFF | Subtype of PERSON | STAFF | main schema |
| `nurse` | NURSE | Subtype of STAFF | NURSE | main schema |
| `receptionist` | RECEPTIONIST | Subtype of STAFF | RECEPTIONIST | main schema |
| `admin` | ADMIN | Subtype of STAFF | ADMIN | main schema |
| `insurance_officer` | INSURANCE_OFFICER | Subtype of PERSON | INSURANCE_OFFICER | website additions |
| `department` | DEPARTMENT | Entity | DEPARTMENT | main schema |
| `department_chair` | CHAIRED_BY | Relationship with attributes | DEPARTMENT_CHAIR | main schema |
| `department_location` | DEPARTMENT_LOCATION | Entity | DEPARTMENT_LOCATION | main schema |
| `location_phone` | DEPARTMENT_LOCATION.other_phone | Multivalued attribute | LOCATION_PHONE | website additions |
| `room` | ROOM | Entity | ROOM | main schema |
| `treatment_relationship` | TREATMENT_RELATIONSHIP | Entity | TREATMENT_RELATIONSHIP | main schema |
| `admission` | ADMISSION | Entity | ADMISSION | main schema |
| `admission_admin_review` | ADMIN_REVIEW | Relationship with attributes | ADMISSION_ADMIN_REVIEW | startup migration |
| `vital_sign` | VITAL_SIGN | Entity | VITAL_SIGN | main schema |
| `uploaded_file` | UPLOADED_FILE | Entity | UPLOADED_FILE | main schema |
| `file_content` | UPLOADED_FILE.content | Attribute kept in its own table | FILE_CONTENT | website additions |
| `record_access` | RECORD_ACCESS | Entity | RECORD_ACCESS | website additions |
| `prescription` | PRESCRIPTION | Entity | PRESCRIPTION | main schema |
| `prescription_item` | PRESCRIPTION_ITEM | Entity | PRESCRIPTION_ITEM | main schema |
| `medication` | MEDICATION | Entity | MEDICATION | main schema |
| `insurance_company` | INSURANCE_COMPANY | Entity | INSURANCE_COMPANY | main schema |
| `insurance_company_phone` | INSURANCE_COMPANY.phone | Multivalued attribute | INSURANCE_COMPANY_PHONE | main schema |
| `insurance_policy` | INSURANCE_POLICY | Entity | INSURANCE_POLICY | main schema |
| `prescription_approval` | PRESCRIPTION_APPROVAL | Entity | PRESCRIPTION_APPROVAL | main schema |
| `admission_approval` | ADMISSION_APPROVAL | Entity | ADMISSION_APPROVAL | main schema |
| `appointment` | APPOINTMENT | Entity | APPOINTMENT | main schema |
| `appointment_cancellation` | CANCELS | Relationship with attributes | APPOINTMENT_CANCELLATION | main schema |
| `room_reservation` | ROOM_RESERVATION | Entity | ROOM_RESERVATION | main schema |
| `payment` | PAYMENT | Entity | PAYMENT | main schema |
| `cash_payment` | CASH_PAYMENT | Subtype of PAYMENT | CASH_PAYMENT | main schema |
| `card_payment` | CARD_PAYMENT | Subtype of PAYMENT | CARD_PAYMENT | main schema |
| `wallet_payment` | WALLET_PAYMENT | Subtype of PAYMENT | WALLET_PAYMENT | main schema |
| `insurance_payment` | INSURANCE_PAYMENT | Subtype of PAYMENT | INSURANCE_PAYMENT | main schema |
| `refund` | REFUND | Entity | REFUND | main schema |
| `contact_request` | CONTACT_REQUEST | Entity | CONTACT_REQUEST | main schema |

## 2. Foreign keys and relationships

When the parent row is deleted, *refuse* means that MySQL blocks the deletion while a child row exists.

| Foreign key | References | ERD relationship | Required | Parent deleted |
|---|---|---|---|---|
| `person_phone.ssn` | `person.ssn` | PERSON.phone | yes | cascade |
| `user_account.ssn` | `person.ssn` | HAS_ACCOUNT | yes | refuse |
| `patient.ssn` | `person.ssn` | is a kind of PERSON | yes | refuse |
| `patient_emergency_contact.patient_ssn` | `patient.ssn` | HAS_CONTACT | yes | cascade |
| `department_location.dept_id` | `department.dept_id` | HAS_LOCATION | yes | refuse |
| `room.location_id` | `department_location.location_id` | CONTAINS_ROOM | yes | refuse |
| `doctor.ssn` | `person.ssn` | is a kind of PERSON | yes | refuse |
| `doctor.dept_id` | `department.dept_id` | WORKS_IN | yes | refuse |
| `doctor.room_id` | `room.room_id` | SEES_IN | no | refuse |
| `department_chair.dept_id` | `department.dept_id` | CHAIRED_BY | yes | refuse |
| `department_chair.dept_id` | `doctor.dept_id` (composite) | CHAIRED_BY | yes | refuse |
| `department_chair.doctor_ssn` | `doctor.ssn` (composite) | CHAIRED_BY | yes | refuse |
| `staff.ssn` | `person.ssn` | is a kind of PERSON | yes | refuse |
| `staff.location_id` | `department_location.location_id` | BASED_AT | no | refuse |
| `nurse.ssn` | `staff.ssn` | is a kind of STAFF | yes | refuse |
| `receptionist.ssn` | `staff.ssn` | is a kind of STAFF | yes | refuse |
| `admin.ssn` | `staff.ssn` | is a kind of STAFF | yes | refuse |
| `contact_request.handled_by_ssn` | `staff.ssn` | HANDLES | no | refuse |
| `treatment_relationship.patient_ssn` | `patient.ssn` | RECEIVES_CARE | yes | refuse |
| `treatment_relationship.doctor_ssn` | `doctor.ssn` | TREATS | yes | refuse |
| `admission.patient_ssn` | `patient.ssn` | ADMITTED | yes | refuse |
| `admission.admitting_doctor_ssn` | `doctor.ssn` | ADMITS | yes | refuse |
| `vital_sign.patient_ssn` | `patient.ssn` | MEASURED_ON | yes | refuse |
| `vital_sign.nurse_ssn` | `nurse.ssn` | RECORDS | no | refuse |
| `uploaded_file.patient_ssn` | `patient.ssn` | OWNS_FILE | yes | refuse |
| `uploaded_file.uploaded_by` | `user_account.user_id` | UPLOADS | yes | refuse |
| `prescription.treatment_id` | `treatment_relationship.treatment_id` | PRESCRIBED_IN | yes | refuse |
| `prescription.admission_id` | `admission.admission_id` | DURING | no | refuse |
| `prescription.appointment_id` | `appointment.appointment_id` | WRITTEN_AT | no | refuse |
| `prescription_item.prescription_id` | `prescription.prescription_id` | CONTAINS | yes | refuse |
| `prescription_item.medication_id` | `medication.medication_id` | REFERS_TO | yes | refuse |
| `insurance_company_phone.company_id` | `insurance_company.company_id` | INSURANCE_COMPANY.phone | yes | cascade |
| `insurance_policy.company_id` | `insurance_company.company_id` | ISSUES | yes | refuse |
| `insurance_policy.patient_ssn` | `patient.ssn` | COVERS | yes | refuse |
| `prescription_approval.prescription_id` | `prescription.prescription_id` | REVIEWS | yes | refuse |
| `prescription_approval.policy_id` | `insurance_policy.policy_id` | UNDER_POLICY | yes | refuse |
| `prescription_approval.decided_by` | `insurance_officer.ssn` | DECIDES | no | refuse |
| `admission_approval.admission_id` | `admission.admission_id` | REVIEWS_STAY | yes | refuse |
| `admission_approval.policy_id` | `insurance_policy.policy_id` | STAY_POLICY | yes | refuse |
| `admission_approval.decided_by` | `insurance_officer.ssn` | DECIDES_STAY | no | refuse |
| `appointment.patient_ssn` | `patient.ssn` | BOOKS | yes | refuse |
| `appointment.doctor_ssn` | `doctor.ssn` | ATTENDS | yes | refuse |
| `appointment.location_id` | `department_location.location_id` | HELD_AT | yes | refuse |
| `appointment_cancellation.appointment_id` | `appointment.appointment_id` | CANCELS | yes | refuse |
| `appointment_cancellation.cancelled_by` | `user_account.user_id` | CANCELS | no | refuse |
| `room_reservation.room_id` | `room.room_id` | RESERVES | yes | refuse |
| `room_reservation.appointment_id` | `appointment.appointment_id` | FOR_VISIT | no | refuse |
| `room_reservation.admission_id` | `admission.admission_id` | FOR_STAY | no | refuse |
| `payment.appointment_id` | `appointment.appointment_id` | PAYS_FOR | no | refuse |
| `payment.admission_id` | `admission.admission_id` | PAYS_STAY | no | refuse |
| `cash_payment.payment_id` | `payment.payment_id` | is a kind of PAYMENT | yes | refuse |
| `cash_payment.received_by_ssn` | `receptionist.ssn` | COLLECTS | yes | refuse |
| `card_payment.payment_id` | `payment.payment_id` | is a kind of PAYMENT | yes | refuse |
| `wallet_payment.payment_id` | `payment.payment_id` | is a kind of PAYMENT | yes | refuse |
| `insurance_payment.payment_id` | `payment.payment_id` | is a kind of PAYMENT | yes | refuse |
| `insurance_payment.policy_id` | `insurance_policy.policy_id` | CLAIMS_ON | yes | refuse |
| `refund.payment_id` | `payment.payment_id` | REFUNDS | yes | refuse |
| `doctor_availability.doctor_ssn` | `doctor.ssn` | HAS_HOURS | yes | cascade |
| `insurance_officer.ssn` | `person.ssn` | is a kind of PERSON | yes | refuse |
| `insurance_officer.company_id` | `insurance_company.company_id` | WORKS_FOR | yes | refuse |
| `location_phone.location_id` | `department_location.location_id` | DEPARTMENT_LOCATION.other_phone | yes | cascade |
| `file_content.file_id` | `uploaded_file.file_id` | UPLOADED_FILE.content | yes | cascade |
| `record_access.user_id` | `user_account.user_id` | BY_USER | yes | refuse |
| `record_access.patient_ssn` | `patient.ssn` | ABOUT | yes | refuse |
| `record_access.file_id` | `uploaded_file.file_id` | ON_FILE | no | set null |
| `admission_admin_review.admission_id` | `admission.admission_id` | ADMIN_REVIEW | yes | refuse |
| `admission_admin_review.admin_ssn` | `admin.ssn` | ADMIN_REVIEW | yes | refuse |

## 3. Columns

### person

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `ssn` | VARCHAR(20) | PK |  | PERSON.ssn |
| `first_name` | VARCHAR(100) |  |  | PERSON.first_name |
| `last_name` | VARCHAR(100) |  |  | PERSON.last_name |
| `dob` | DATE |  |  | PERSON.dob |
| `sex` | CHAR(1) |  |  | PERSON.sex |
| `address` | VARCHAR(255) |  | yes | PERSON.address |
| `email` | VARCHAR(254) |  | yes | PERSON.email |

### person_phone

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `ssn` | VARCHAR(20) | PK, FK |  | key of PERSON |
| `phone` | VARCHAR(20) | PK |  | PERSON.phone |

### user_account

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `user_id` | INT | PK |  | USER_ACCOUNT.user_id |
| `ssn` | VARCHAR(20) | FK, UNIQUE |  | HAS_ACCOUNT |
| `username` | VARCHAR(100) | UNIQUE |  | USER_ACCOUNT.username |
| `password_hash` | VARCHAR(255) |  |  | USER_ACCOUNT.password_hash |
| `is_active` | BOOLEAN |  |  | USER_ACCOUNT.is_active |
| `created_at` | DATETIME |  |  | USER_ACCOUNT.created_at |

### patient

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `ssn` | VARCHAR(20) | PK, FK |  | key of PERSON |
| `patient_no` | VARCHAR(30) | UNIQUE |  | PATIENT.patient_no |
| `medical_history` | TEXT |  | yes | PATIENT.medical_history |

### patient_emergency_contact

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `patient_ssn` | VARCHAR(20) | PK, FK |  | HAS_CONTACT |
| `contact_phone` | VARCHAR(20) | PK |  | PATIENT_EMERGENCY_CONTACT.contact_phone |
| `contact_name` | VARCHAR(200) |  |  | PATIENT_EMERGENCY_CONTACT.contact_name |
| `relationship` | VARCHAR(50) |  |  | PATIENT_EMERGENCY_CONTACT.relationship |

### doctor

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `ssn` | VARCHAR(20) | PK, FK |  | key of PERSON |
| `dept_id` | INT | FK |  | WORKS_IN |
| `dept_start_date` | DATE |  |  | WORKS_IN.start_date |
| `specialty` | VARCHAR(100) |  |  | DOCTOR.specialty |
| `degree` | VARCHAR(100) |  |  | DOCTOR.degree |
| `room_id` (website addition) | INT | FK | yes | SEES_IN |

UNIQUE (ssn, dept_id)

### doctor_availability

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `doctor_ssn` | VARCHAR(20) | PK, FK |  | HAS_HOURS |
| `week_day` | INT | PK |  | DOCTOR_AVAILABILITY.week_day |
| `start_time` | TIME |  |  | DOCTOR_AVAILABILITY.start_time |
| `end_time` | TIME |  |  | DOCTOR_AVAILABILITY.end_time |

### staff

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `ssn` | VARCHAR(20) | PK, FK |  | key of PERSON |
| `location_id` | INT | FK | yes | BASED_AT |
| `job_title` | VARCHAR(100) |  | yes | STAFF.job_title |

### nurse

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `ssn` | VARCHAR(20) | PK, FK |  | key of STAFF |
| `license_no` | VARCHAR(50) | UNIQUE |  | NURSE.license_no |
| `shift` (website addition) | VARCHAR(10) |  |  | NURSE.shift |

### receptionist

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `ssn` | VARCHAR(20) | PK, FK |  | key of STAFF |
| `desk_no` | VARCHAR(20) |  |  | RECEPTIONIST.desk_no |

### admin

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `ssn` | VARCHAR(20) | PK, FK |  | key of STAFF |
| `access_level` | INT |  |  | ADMIN.access_level |

### insurance_officer

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `ssn` | VARCHAR(20) | PK, FK |  | key of PERSON |
| `company_id` | INT | FK |  | WORKS_FOR |

### department

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `dept_id` | INT | PK |  | DEPARTMENT.dept_id |
| `dept_code` | VARCHAR(20) | UNIQUE |  | DEPARTMENT.dept_code |
| `dept_name` | VARCHAR(100) | UNIQUE |  | DEPARTMENT.dept_name |

### department_chair

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `dept_id` | INT | PK, FK |  | CHAIRED_BY |
| `doctor_ssn` | VARCHAR(20) | FK, UNIQUE |  | CHAIRED_BY |
| `start_date` | DATE |  |  | CHAIRED_BY.start_date |

### department_location

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `location_id` | INT | PK |  | DEPARTMENT_LOCATION.location_id |
| `dept_id` | INT | FK |  | HAS_LOCATION |
| `building` | VARCHAR(100) |  |  | DEPARTMENT_LOCATION.building |
| `floor` | INT |  |  | DEPARTMENT_LOCATION.floor |
| `address` | VARCHAR(255) |  | yes | DEPARTMENT_LOCATION.address |
| `phone` | VARCHAR(20) |  | yes | DEPARTMENT_LOCATION.phone |

### location_phone

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `location_id` | INT | PK, FK |  | key of DEPARTMENT_LOCATION |
| `phone` | VARCHAR(20) | PK |  | DEPARTMENT_LOCATION.other_phone |

### room

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `room_id` | INT | PK |  | ROOM.room_id |
| `location_id` | INT | FK |  | CONTAINS_ROOM |
| `room_no` | VARCHAR(20) |  |  | ROOM.room_no |
| `room_type` | VARCHAR(50) |  |  | ROOM.room_type |
| `capacity` | INT |  |  | ROOM.capacity |
| `is_active` | BOOLEAN |  |  | ROOM.is_active |

UNIQUE (location_id, room_no)

### treatment_relationship

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `treatment_id` | INT | PK |  | TREATMENT_RELATIONSHIP.treatment_id |
| `patient_ssn` | VARCHAR(20) | FK |  | RECEIVES_CARE |
| `doctor_ssn` | VARCHAR(20) | FK |  | TREATS |
| `start_date` | DATE |  |  | TREATMENT_RELATIONSHIP.start_date |
| `end_date` | DATE |  | yes | TREATMENT_RELATIONSHIP.end_date |
| `weekly_hours` | DECIMAL(4,1) |  |  | TREATMENT_RELATIONSHIP.weekly_hours |

UNIQUE (patient_ssn, doctor_ssn, start_date)

### admission

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `admission_id` | INT | PK |  | ADMISSION.admission_id |
| `patient_ssn` | VARCHAR(20) | FK |  | ADMITTED |
| `admitting_doctor_ssn` | VARCHAR(20) | FK |  | ADMITS |
| `admission_date` | DATETIME |  |  | ADMISSION.admission_date |
| `discharge_date` | DATETIME |  | yes | ADMISSION.discharge_date |
| `reason` | TEXT |  |  | ADMISSION.reason |

### admission_admin_review

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `admission_id` | INT | PK, FK |  | ADMIN_REVIEW |
| `admin_ssn` | VARCHAR(20) | FK |  | ADMIN_REVIEW |
| `status` | VARCHAR(10) |  |  | ADMIN_REVIEW.status |
| `reviewed_at` | DATETIME |  |  | ADMIN_REVIEW.reviewed_at |
| `note` | VARCHAR(500) |  | yes | ADMIN_REVIEW.note |

### vital_sign

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `vital_id` | INT | PK |  | VITAL_SIGN.vital_id |
| `patient_ssn` | VARCHAR(20) | FK |  | MEASURED_ON |
| `nurse_ssn` | VARCHAR(20) | FK | yes | RECORDS |
| `recorded_at` | DATETIME |  |  | VITAL_SIGN.recorded_at |
| `systolic_bp` | INT |  |  | VITAL_SIGN.systolic_bp |
| `diastolic_bp` | INT |  |  | VITAL_SIGN.diastolic_bp |
| `heart_rate` | INT |  |  | VITAL_SIGN.heart_rate |
| `temp_c` | DECIMAL(4,1) |  |  | VITAL_SIGN.temp_c |

### uploaded_file

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `file_id` | INT | PK |  | UPLOADED_FILE.file_id |
| `patient_ssn` | VARCHAR(20) | FK |  | OWNS_FILE |
| `uploaded_by` | INT | FK |  | UPLOADS |
| `file_type` | VARCHAR(50) |  |  | UPLOADED_FILE.file_type |
| `original_name` | VARCHAR(255) |  |  | UPLOADED_FILE.original_name |
| `storage_path` | VARCHAR(500) | UNIQUE |  | UPLOADED_FILE.storage_path |
| `mime_type` | VARCHAR(100) |  |  | UPLOADED_FILE.mime_type |
| `size_bytes` | BIGINT |  |  | UPLOADED_FILE.size_bytes |
| `uploaded_at` | DATETIME |  |  | UPLOADED_FILE.uploaded_at |
| `shared_with_insurer` (website addition) | BOOLEAN |  |  | UPLOADED_FILE.shared_with_insurer |

### file_content

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `file_id` | INT | PK, FK |  | key of UPLOADED_FILE |
| `content` | MEDIUMBLOB |  |  | UPLOADED_FILE.content |

### record_access

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `access_id` | INT | PK |  | RECORD_ACCESS.access_id |
| `user_id` | INT | FK |  | BY_USER |
| `patient_ssn` | VARCHAR(20) | FK |  | ABOUT |
| `file_id` | INT | FK | yes | ON_FILE |
| `action` | VARCHAR(20) |  |  | RECORD_ACCESS.action |
| `accessed_at` | DATETIME |  |  | RECORD_ACCESS.accessed_at |

### prescription

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `prescription_id` | INT | PK |  | PRESCRIPTION.prescription_id |
| `treatment_id` | INT | FK |  | PRESCRIBED_IN |
| `admission_id` | INT | FK | yes | DURING |
| `prescribed_date` | DATE |  |  | PRESCRIPTION.prescribed_date |
| `notes` | TEXT |  | yes | PRESCRIPTION.notes |
| `appointment_id` (website addition) | INT | FK | yes | WRITTEN_AT |

### prescription_item

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `item_id` | INT | PK |  | PRESCRIPTION_ITEM.item_id |
| `prescription_id` | INT | FK |  | CONTAINS |
| `medication_id` | INT | FK |  | REFERS_TO |
| `dose_amount` | DECIMAL(12,4) |  |  | PRESCRIPTION_ITEM.dose_amount |
| `dose_unit` | VARCHAR(30) |  |  | PRESCRIPTION_ITEM.dose_unit |
| `frequency_per_day` | INT |  |  | PRESCRIPTION_ITEM.frequency_per_day |
| `start_date` | DATE |  |  | PRESCRIPTION_ITEM.start_date |
| `end_date` | DATE |  | yes | PRESCRIPTION_ITEM.end_date |

UNIQUE (prescription_id, medication_id)

### medication

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `medication_id` | INT | PK |  | MEDICATION.medication_id |
| `generic_name` | VARCHAR(150) |  |  | MEDICATION.generic_name |
| `strength` | VARCHAR(50) |  |  | MEDICATION.strength |
| `form` | VARCHAR(50) |  |  | MEDICATION.form |

UNIQUE (generic_name, strength, form)

### insurance_company

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `company_id` | INT | PK |  | INSURANCE_COMPANY.company_id |
| `company_name` | VARCHAR(150) | UNIQUE |  | INSURANCE_COMPANY.company_name |
| `email` | VARCHAR(254) |  |  | INSURANCE_COMPANY.email |

### insurance_company_phone

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `company_id` | INT | PK, FK |  | key of INSURANCE_COMPANY |
| `phone` | VARCHAR(20) | PK |  | INSURANCE_COMPANY.phone |

### insurance_policy

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `policy_id` | INT | PK |  | INSURANCE_POLICY.policy_id |
| `company_id` | INT | FK |  | ISSUES |
| `patient_ssn` | VARCHAR(20) | FK |  | COVERS |
| `policy_no` | VARCHAR(50) |  |  | INSURANCE_POLICY.policy_no |
| `coverage_percent` | DECIMAL(5,2) |  |  | INSURANCE_POLICY.coverage_percent |
| `valid_from` | DATE |  |  | INSURANCE_POLICY.valid_from |
| `valid_to` | DATE |  |  | INSURANCE_POLICY.valid_to |

UNIQUE (company_id, policy_no)

### prescription_approval

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `approval_id` | INT | PK |  | PRESCRIPTION_APPROVAL.approval_id |
| `prescription_id` | INT | FK |  | REVIEWS |
| `policy_id` | INT | FK |  | UNDER_POLICY |
| `status` | VARCHAR(10) |  |  | PRESCRIPTION_APPROVAL.status |
| `requested_at` | DATETIME |  |  | PRESCRIPTION_APPROVAL.requested_at |
| `decided_at` | DATETIME |  | yes | PRESCRIPTION_APPROVAL.decided_at |
| `rejection_reason` | TEXT |  | yes | PRESCRIPTION_APPROVAL.rejection_reason |
| `decided_by` (website addition) | VARCHAR(20) | FK | yes | DECIDES |
| `approval_note` (website addition) | VARCHAR(255) |  | yes | PRESCRIPTION_APPROVAL.approval_note |

### admission_approval

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `approval_id` | INT | PK |  | ADMISSION_APPROVAL.approval_id |
| `admission_id` | INT | FK |  | REVIEWS_STAY |
| `policy_id` | INT | FK |  | STAY_POLICY |
| `status` | VARCHAR(10) |  |  | ADMISSION_APPROVAL.status |
| `requested_at` | DATETIME |  |  | ADMISSION_APPROVAL.requested_at |
| `decided_at` | DATETIME |  | yes | ADMISSION_APPROVAL.decided_at |
| `rejection_reason` | TEXT |  | yes | ADMISSION_APPROVAL.rejection_reason |
| `decided_by` (website addition) | VARCHAR(20) | FK | yes | DECIDES_STAY |
| `approval_note` (website addition) | VARCHAR(255) |  | yes | ADMISSION_APPROVAL.approval_note |

### appointment

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `appointment_id` | INT | PK |  | APPOINTMENT.appointment_id |
| `patient_ssn` | VARCHAR(20) | FK |  | BOOKS |
| `doctor_ssn` | VARCHAR(20) | FK |  | ATTENDS |
| `location_id` | INT | FK |  | HELD_AT |
| `start_time` | DATETIME |  |  | APPOINTMENT.start_time |
| `end_time` | DATETIME |  |  | APPOINTMENT.end_time |
| `status` | VARCHAR(10) |  |  | APPOINTMENT.status |
| `reason` | TEXT |  | yes | APPOINTMENT.reason |
| `diagnosis` (website addition) | VARCHAR(500) |  | yes | APPOINTMENT.diagnosis |

### appointment_cancellation

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `appointment_id` | INT | PK, FK |  | CANCELS |
| `cancelled_by` | INT | FK | yes | CANCELS |
| `cancelled_at` | DATETIME |  |  | CANCELS.cancelled_at |
| `reason` | TEXT |  | yes | CANCELS.reason |

### room_reservation

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `reservation_id` | INT | PK |  | ROOM_RESERVATION.reservation_id |
| `room_id` | INT | FK |  | RESERVES |
| `appointment_id` | INT | FK | yes | FOR_VISIT |
| `admission_id` | INT | FK | yes | FOR_STAY |
| `start_time` | DATETIME |  |  | ROOM_RESERVATION.start_time |
| `end_time` | DATETIME |  |  | ROOM_RESERVATION.end_time |
| `status` | VARCHAR(10) |  |  | ROOM_RESERVATION.status |

### payment

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `payment_id` | INT | PK |  | PAYMENT.payment_id |
| `appointment_id` | INT | FK | yes | PAYS_FOR |
| `admission_id` | INT | FK | yes | PAYS_STAY |
| `amount` | DECIMAL(10,2) |  |  | PAYMENT.amount |
| `status` | VARCHAR(10) |  |  | PAYMENT.status |
| `paid_at` | DATETIME |  | yes | PAYMENT.paid_at |

### cash_payment

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `payment_id` | INT | PK, FK |  | key of PAYMENT |
| `receipt_no` | VARCHAR(50) | UNIQUE |  | CASH_PAYMENT.receipt_no |
| `received_by_ssn` | VARCHAR(20) | FK |  | COLLECTS |

### card_payment

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `payment_id` | INT | PK, FK |  | key of PAYMENT |
| `card_type` | VARCHAR(30) |  |  | CARD_PAYMENT.card_type |
| `card_last4` | CHAR(4) |  |  | CARD_PAYMENT.card_last4 |
| `txn_ref` | VARCHAR(100) | UNIQUE |  | CARD_PAYMENT.txn_ref |

### wallet_payment

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `payment_id` | INT | PK, FK |  | key of PAYMENT |
| `provider` | VARCHAR(50) |  |  | WALLET_PAYMENT.provider |
| `wallet_phone` | VARCHAR(20) |  |  | WALLET_PAYMENT.wallet_phone |
| `txn_ref` | VARCHAR(100) | UNIQUE |  | WALLET_PAYMENT.txn_ref |

### insurance_payment

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `payment_id` | INT | PK, FK |  | key of PAYMENT |
| `policy_id` | INT | FK |  | CLAIMS_ON |
| `claim_no` | VARCHAR(100) | UNIQUE |  | INSURANCE_PAYMENT.claim_no |

### refund

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `refund_id` | INT | PK |  | REFUND.refund_id |
| `payment_id` | INT | FK |  | REFUNDS |
| `refund_amount` | DECIMAL(10,2) |  |  | REFUND.refund_amount |
| `refund_status` | VARCHAR(10) |  |  | REFUND.refund_status |
| `requested_at` | DATETIME |  |  | REFUND.requested_at |
| `processed_at` | DATETIME |  | yes | REFUND.processed_at |

### contact_request

| Column | Type | Key | Empty allowed | ERD element |
|---|---|---|---|---|
| `request_id` | INT | PK |  | CONTACT_REQUEST.request_id |
| `handled_by_ssn` | VARCHAR(20) | FK | yes | HANDLES |
| `visitor_name` | VARCHAR(200) |  |  | CONTACT_REQUEST.visitor_name |
| `email` | VARCHAR(254) |  |  | CONTACT_REQUEST.email |
| `phone` | VARCHAR(20) |  | yes | CONTACT_REQUEST.phone |
| `subject` | VARCHAR(200) |  |  | CONTACT_REQUEST.subject |
| `message` | TEXT |  |  | CONTACT_REQUEST.message |
| `status` | VARCHAR(20) |  |  | CONTACT_REQUEST.status |
| `submitted_at` | DATETIME |  |  | CONTACT_REQUEST.submitted_at |
