# Internal Medicine Clinic Management System

A MySQL 8 database for the Internal Medicine department of a hospital, with a working website on top of it: **Nabda Hospital**, https://nabda-hospital.vercel.app

Database Systems course project. All people and records are invented, and payments are simulated.

## Contents
1. [The system](#the-system)
2. [Entities](#entities)
3. [Relationships](#relationships)
4. [Design decisions](#design-decisions)
5. [Rules the database enforces](#rules-the-database-enforces)
6. [Procedures and views](#procedures-and-views)
7. [Mock data](#mock-data)
8. [Mock accounts](#mock-accounts)
9. [Project files](#project-files)
10. [Set up the database](#set-up-the-database)

## The system

The database follows a patient from the first booking to the end of treatment.

1. A person creates an account. They become a **patient** with their first booking.
2. The patient books an **appointment** with a **doctor**, during that doctor's working hours, and pays by cash, card or insurance.
3. The doctor's clinic **room** is reserved for the visit if it is free. Otherwise the receptionist reserves one.
4. The doctor finishes the visit with a diagnosis and can write a **prescription** with one or more medicines.
5. If the patient is insured, the **insurance company** approves or rejects the prescription.
6. If the patient needs to stay, the doctor creates an **admission**, the receptionist reserves a room, and nurses record **vital signs**.
7. If a visit is cancelled at least 2 hours before it starts, the payment can be **refunded**.

| Role | What they can see and do |
|---|---|
| Patient | Their own visits, prescriptions, payments and files |
| Doctor | The records of their own patients. Diagnoses, prescribes and admits |
| Nurse | Every patient's record. Records vital signs |
| Receptionist | Name, email and phone of patients, visit times and payments. Reserves rooms. No medical details |
| Insurance officer | Prescriptions sent to their own company, and files the patient shares |
| Administrator | Accounts, reports and the data in the tables. Cannot open patient files |

## Entities

The database has **41 tables**: 36 in the main schema and 5 that were added for the website (marked with *).

### People and accounts
| Table | Primary key | What it stores |
|---|---|---|
| `person` | `ssn` | Name, birth date, sex, address and email of everyone in the system |
| `person_phone` | `ssn, phone` | Phone numbers. A person can have several |
| `user_account` | `user_id` | Username and password hash. One account per person |
| `patient` | `ssn` | Patient number and medical history |
| `patient_emergency_contact` | `patient_ssn, contact_phone` | Who to call for a patient |
| `doctor` | `ssn` | Department, specialty, degree and clinic room |
| `staff` | `ssn` | Job title and work location |
| `nurse` | `ssn` | License number and shift |
| `receptionist` | `ssn` | Desk number |
| `admin` | `ssn` | Access level |
| `insurance_officer` * | `ssn` | The insurance company the officer works for |

### Department and rooms
| Table | Primary key | What it stores |
|---|---|---|
| `department` | `dept_id` | Department code and name |
| `department_chair` | `dept_id` | The doctor who leads the department, and since when |
| `department_location` | `location_id` | Building, floor and address |
| `location_phone` * | `location_id, phone` | More phone numbers of a location |
| `room` | `room_id` | Room number, type (clinic, ward, ICU, operating) and capacity |
| `doctor_availability` * | `doctor_ssn, week_day` | The hours a doctor works on each day of the week |

### Medical care
| Table | Primary key | What it stores |
|---|---|---|
| `treatment_relationship` | `treatment_id` | Which doctor treats which patient, from when, and weekly hours |
| `admission` | `admission_id` | Hospital stays, with admission and discharge dates |
| `vital_sign` | `vital_id` | Blood pressure, heart rate and temperature |
| `prescription` | `prescription_id` | A prescription written within a treatment |
| `prescription_item` | `item_id` | The medicines in a prescription, with dose and frequency |
| `medication` | `medication_id` | Medicine name, strength and form |
| `uploaded_file` | `file_id` | Details of a patient's file, such as name, type and size |
| `file_content` * | `file_id` | The file itself |
| `record_access` * | `access_id` | Who opened which patient's record, and when |

### Appointments and payments
| Table | Primary key | What it stores |
|---|---|---|
| `appointment` | `appointment_id` | Patient, doctor, location, time, status and diagnosis |
| `appointment_cancellation` | `appointment_id` | Who cancelled a visit, when and why |
| `room_reservation` | `reservation_id` | A room reserved for one visit or one stay |
| `payment` | `payment_id` | Amount, status and date of a payment for a visit or a stay |
| `cash_payment` | `payment_id` | Receipt number and the receptionist who took the money |
| `card_payment` | `payment_id` | Card type, last 4 digits and transaction reference |
| `wallet_payment` | `payment_id` | Mobile wallet provider, phone and transaction reference |
| `insurance_payment` | `payment_id` | The policy used and the claim number |
| `refund` | `refund_id` | Money returned for a payment |

### Insurance and messages
| Table | Primary key | What it stores |
|---|---|---|
| `insurance_company` | `company_id` | Company name and email |
| `insurance_company_phone` | `company_id, phone` | Phone numbers of a company |
| `insurance_policy` | `policy_id` | A patient's policy, coverage and valid dates |
| `prescription_approval` | `approval_id` | The company's decision on a prescription |
| `admission_approval` | `approval_id` | The company's decision on a hospital stay |
| `contact_request` | `request_id` | Messages from visitors |

## Relationships

The main relationships. The full design is in `internal_medicine_ERD.drawio`.

```mermaid
erDiagram
    PERSON ||--o| USER_ACCOUNT : "signs in with"
    PERSON ||--o| PATIENT : "is a"
    PERSON ||--o| DOCTOR : "is a"
    PERSON ||--o| STAFF : "is a"
    DEPARTMENT ||--o{ DOCTOR : employs
    DEPARTMENT ||--o{ DEPARTMENT_LOCATION : has
    DEPARTMENT_LOCATION ||--o{ ROOM : contains
    PATIENT ||--o{ TREATMENT_RELATIONSHIP : receives
    DOCTOR ||--o{ TREATMENT_RELATIONSHIP : gives
    TREATMENT_RELATIONSHIP ||--o{ PRESCRIPTION : includes
    PRESCRIPTION ||--o{ PRESCRIPTION_ITEM : contains
    MEDICATION ||--o{ PRESCRIPTION_ITEM : "used in"
    PATIENT ||--o{ APPOINTMENT : books
    DOCTOR ||--o{ APPOINTMENT : attends
    PATIENT ||--o{ ADMISSION : has
    ROOM ||--o{ ROOM_RESERVATION : "reserved by"
    APPOINTMENT |o--o{ ROOM_RESERVATION : needs
    ADMISSION |o--o{ ROOM_RESERVATION : needs
    APPOINTMENT |o--o{ PAYMENT : "paid by"
    ADMISSION |o--o{ PAYMENT : "paid by"
    PAYMENT ||--o{ REFUND : "returned by"
    PATIENT ||--o{ INSURANCE_POLICY : holds
    INSURANCE_COMPANY ||--o{ INSURANCE_POLICY : issues
    INSURANCE_POLICY ||--o{ PRESCRIPTION_APPROVAL : covers
    PRESCRIPTION ||--o{ PRESCRIPTION_APPROVAL : "sent for"
```

**Many-to-many relationships** have their own table:
- Patients and doctors: `treatment_relationship`, with dates and weekly hours.
- Prescriptions and medicines: `prescription_item`, with dose and frequency.

## Design decisions

- **Supertype and subtypes.** `person` holds what everyone shares. `patient`, `doctor`, `staff` and `insurance_officer` use the same `ssn` as primary key and foreign key. A person can have more than one role, for example a doctor who is also a patient. `staff` is divided again into `nurse`, `receptionist` and `admin`, and each staff member is exactly one of them.
- **Payment types.** `payment` holds the amount and status. Each type has its own table, and a paid payment has exactly one type.
- **Multivalued attributes** such as phone numbers have their own tables (`person_phone`, `location_phone`, `insurance_company_phone`).
- **Exclusive relationships.** A payment or a room reservation belongs to a visit or to a stay, never both. A `CHECK` constraint enforces this.
- **Department chair.** The foreign key uses `(doctor_ssn, dept_id)` together, so only a doctor of that department can lead it.
- **Role is not stored.** The view `person_role` works it out from the subtype tables, so it cannot disagree with them.
- **Card numbers are not stored,** only the last 4 digits. Passwords are stored as hashes.

## Rules the database enforces

These rules hold even if someone changes the data directly in MySQL. The schema has 63 foreign keys, 49 `CHECK` constraints, 19 `UNIQUE` constraints and 59 triggers.

| Rule | How |
|---|---|
| A doctor or a patient cannot have two visits at the same time | Trigger |
| A visit can only be booked during the doctor's working hours | Trigger |
| A room cannot be reserved twice for the same time. A ward takes as many patients as it has beds | Trigger |
| A closed room cannot be reserved | Trigger |
| A patient cannot be admitted twice at the same time | Trigger |
| A visit has only one valid payment | Trigger |
| Refunds cannot be more than the payment | Trigger |
| A visit is refunded only if it was cancelled at least 2 hours before | Trigger |
| Only an officer of the patient's own insurance company can decide on a prescription | Trigger |
| The history of who opened a record cannot be changed or deleted | Trigger |
| A birth date cannot be in the future | Trigger |
| An end time comes after its start time, and amounts are above zero | `CHECK` |
| Diastolic blood pressure is lower than systolic | `CHECK` |
| A medicine appears once in a prescription | `UNIQUE` |

## Procedures and views

There are 17 stored procedures. Ten of them (`sp_check_...`) hold the rules that the triggers call. The others do a complete task:

| Procedure | What it does |
|---|---|
| `sp_create_patient`, `sp_create_doctor`, `sp_create_staff` | Add a person and their role together, or nothing at all |
| `sp_change_staff_role` | Changes a staff member's job, for example nurse to receptionist |
| `sp_delete_person` | Removes a person and their roles |
| `sp_create_payment` | Saves a payment and its type together |
| `sp_cancel_appointment` | Cancels a visit and records who cancelled it and why |

| View | What it shows |
|---|---|
| `person_role` | The role of each person |
| `payment_detail` | Each payment with its type, reference and refund status |
| `current_policy` | Each patient's newest valid policy |
| `v_integrity_violations` | People without a role, and staff or payments without exactly one type |

`v_integrity_violations` shows 3 rows with the mock data. This is expected: it does not know the two insurance officers, and one mock user has not booked a visit yet.

## Mock data

An empty database is filled with mock data the first time the system starts. Visits and dates are created around that day, so the exact number of visits, payments and refunds changes a little. These numbers are from 25 December 2026.

| Data | Rows |
|---|---|
| People, each with an account | 32 |
| Patients | 12 (8 with insurance) |
| Doctors | 12, two in each of 6 specialties |
| Nurses, receptionists, administrators | 2, 2 and 1 |
| Insurance companies and officers | 2 and 2 |
| Buildings and rooms | 3 and 11 (6 clinic, 2 ward, 2 ICU, 1 operating) |
| Appointments | 234 (170 completed, 35 cancelled, 29 booked) |
| Payments | 231 (100 card, 65 cash, 66 insurance) |
| Refunds | 35 (25 processed, 10 waiting) |
| Hospital stays | 8 (3 patients are staying now) |
| Treatments | 18 |
| Prescriptions | 27, with 45 medicine lines from 8 medicines |
| Vital signs | 96 |
| Patient files | 3 |

The specialties are cardiology, gastroenterology, endocrinology, nephrology, pulmonology and rheumatology. A visit costs EGP 400.

## Mock accounts

Sign in at https://nabda-hospital.vercel.app/#/signin

| Role | Name | Email | Password |
|---|---|---|---|
| Patient | Amal Fouad | `patient@nabda.test` | `pass123` |
| Doctor (cardiology) | Hana Farouk | `doctor@nabda.test` | `pass123` |
| Nurse | Mona Sabry | `nurse@nabda.test` | `pass123` |
| Receptionist | Dina Kamal | `reception@nabda.test` | `pass123` |
| Insurance officer | Laila Aziz | `insurance@nabda.test` | `pass123` |
| New user, no visit yet | Nour Salem | `user@nabda.test` | `pass123` |

The emails are not real mailboxes. Please do not enter real personal information on the website. The administrator's password is not published here.

## Project files

| File | What it is |
|---|---|
| `internal_medicine_ERD.drawio` | Entity relationship diagram |
| `internal_medicine_mapping.drawio` | Relational mapping |
| `internal_medicine_schema_final.sql` | The original main schema, 36 tables |
| `mysql_test_cases_final.sql` | Automated tests of the main schema |
| `MYSQL_SETUP_AND_TEST_GUIDE.md` | How to set up and test the main schema |
| `backend/database/internal_medicine_schema_final.sql` | The main schema with corrections. **The system uses this one** |
| `backend/database/website_additions.sql` | The 5 added tables, extra columns, views and rules |

**What was corrected:** MySQL refused some statements in the original file (error 1442), because a trigger cannot lock the table it belongs to. `FOR UPDATE` was removed from those checks, and `sp_cancel_appointment` no longer adds the cancellation row itself, because a trigger already does.

The ERD and the mapping show the main schema. The 5 added tables are not in them yet.

## Set up the database

You need MySQL 8.0.16 or newer. In MySQL Workbench:

1. Open `backend/database/internal_medicine_schema_final.sql` and run the whole file. It creates the database `im_clinic`.
2. Run `USE im_clinic;`, then open `backend/database/website_additions.sql` and run it in the same connection.
3. Check the result. You should see 41 tables and 4 views:

```sql
USE im_clinic;
SHOW FULL TABLES;
```

These files create empty tables. The mock data is not in the SQL files.

An example query, the busiest doctors:

```sql
SELECT CONCAT(p.first_name, ' ', p.last_name) AS doctor, d.specialty,
       COUNT(*) AS visits, SUM(a.status = 'cancelled') AS cancelled
FROM appointment a
JOIN doctor d ON d.ssn = a.doctor_ssn
JOIN person p ON p.ssn = d.ssn
GROUP BY d.ssn, p.first_name, p.last_name, d.specialty
ORDER BY visits DESC;
```

## Credits

The 3D body on the website is simplified from BodyParts3D, © 2008 Life Science Integrated Database Center, licensed under CC BY-SA 2.1 Japan.
