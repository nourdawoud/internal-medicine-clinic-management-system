# Internal Medicine Clinic Management System

Internal Medicine department of a hospital, with a working website on top of it: **Nabda Hospital**, https://nabda-hospital.vercel.app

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
| Nurse | Every patient's record. Records vital signs, adds and removes files |
| Receptionist | Name, email, phone and emergency contact of patients, visit times and payments. Reserves rooms. No medical details |
| Insurance officer | Prescriptions sent to their own company, and files the patient shares |
| Administrator | Accounts, reports, stay reviews, medicines, insurance and the data in the tables. Adds and removes patient files, but cannot open them |

## Entities

The database has **42 tables**: 36 in the main schema and 6 that were added for the website (marked with *).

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
| `admission_admin_review` * | `admission_id` | The administrator's review of a stay, at most one for each stay |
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

These rules hold even if someone changes the data directly in MySQL. The schema has 66 foreign keys, 50 `CHECK` constraints, 19 `UNIQUE` constraints and 61 triggers.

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


## Project files

| File | What it is |
|---|---|
| `internal_medicine_ERD.drawio` | Entity relationship diagram |
| `internal_medicine_mapping.drawio` | Relational mapping |
| `internal_medicine_schema_final.sql` | The original main schema, 36 tables. History only: it cannot book a visit on MySQL 8 |
| `mysql_test_cases_final.sql` | 116 automated tests of the database rules |
| `MYSQL_SETUP_AND_TEST_GUIDE.md` | How to set up and test the main schema |
| `backend/database/internal_medicine_schema_final.sql` | The main schema with corrections. **The system uses this one** |
| `backend/database/website_additions.sql` | 5 added tables, extra columns, views and rules |
| `backend/src/main/resources/db/procedure_migration.sql` | The table `admission_admin_review` and the newest procedures. Runs at every start |
| `tests/` | Automated tests of every role, every workflow and the design |

## Documentation

| File | What it is |
|---|---|
| [docs/architecture.md](docs/architecture.md) | How the website, the backend and the database work together |
| [docs/database-design.md](docs/database-design.md) | The design, the mapping rules and which SQL is the real one |
| [docs/traceability-matrix.md](docs/traceability-matrix.md) | Every table, key and column in the ERD, the mapping and the SQL |
| [docs/api-reference.md](docs/api-reference.md) | All 97 endpoints |
| [docs/user-guide.md](docs/user-guide.md) | How each role uses the website |
| [docs/testing.md](docs/testing.md) | The tests and how to run them |
| [docs/decisions-and-known-issues.md](docs/decisions-and-known-issues.md) | Why things are the way they are, and what is still open |



---

# Website and backend setup guide

# Nabda Hospital: website, Java backend and MySQL

Live site: https://nabda-hospital.vercel.app (the old address, https://internal-medicine-clinic.vercel.app, still works)

## Project structure

```
Nabda-Hospital/
├── frontend/                  the website: HTML, CSS and JavaScript (hosted on Vercel)
│   ├── index.html
│   ├── dev-server.js          shows the website on your computer and forwards /api to Java
│   ├── public/                font, three.js and the shapes of the 3D body
│   └── src/
│       ├── main.js            menus, choosing the page for the address, and events
│       ├── pages/             pages, in one file per role or public page
│       ├── components/        shared parts (tables, windows, charts, doctor picker, 3D body)
│       ├── actions/           what the buttons do
│       └── services/          calls to the backend, dates and shared state
└── backend/                   Java 21 + Spring Boot (hosted on Railway, next to MySQL)
    ├── database/              the SQL files
    ├── src/main/java/com/nabda/
    │   ├── admin/             administrator pages, 8 reports and 20 rule checks
    │   ├── care/              records, prescriptions, stays and rooms
    │   ├── visit/             booking, payments, refunds and the front desk
    │   ├── user/              sign-in, role checks, accounts and profile
    │   ├── file/              patient files, stored in MySQL
    │   ├── dashboard/         the first page for each employee
    │   ├── clinic/            rules that several parts share, such as who may open a record
    │   ├── common/            database helper, input checks and error messages
    │   └── config/            creates the tables and the sample data
    └── pom.xml
```

The files in `backend/database/`:
- `internal_medicine_schema_final.sql`: the team's database, 36 tables.
- `website_additions.sql`: the 5 tables, extra columns, views and rules the website needs. It runs after the first file.

## Run it on your computer
You need Java 21 or newer, MySQL 8 and Node.

### 1. Backend
The first start creates a database called `im_clinic` with all tables and sample data, so you do not run the SQL files yourself.

```powershell
cd backend
$env:MYSQLPASSWORD = "your MySQL password"
.\mvnw.cmd spring-boot:run
```

The API runs on http://localhost:8080.

### 2. Frontend
In a second window:

```powershell
cd frontend
npm.cmd run dev
```

Open http://localhost:5173. There is nothing to install.

## The database files
`internal_medicine_schema_final.sql` comes from https://github.com/nourdawoud/internal-medicine-clinic-management-system. Six lines are different, because MySQL refused them (error 1442) and no visit could be booked:
- `sp_check_appointment` (2 lines), `sp_check_reservation`, `sp_check_insurance_payment` and `sp_check_refund`: `FOR UPDATE` is removed. A trigger cannot lock the table it belongs to.
- `sp_cancel_appointment`: it no longer adds the cancellation row itself, because the trigger on `appointment` already does.

With these changes, all 79 tests of the first `mysql_test_cases_final.sql` pass on MySQL 8.0.46. Without them, 44 fail. The file has 116 tests now, and all pass.

`website_additions.sql` changes two of the team's rules:
- Insurance can pay for a visit when it is booked. The team's rule needed an approved prescription first, which does not exist before the visit. Stays still need an approval.
- A ward takes as many reservations as it has beds, and a closed room takes none.

## Settings on Railway
| Name | Value |
|---|---|
| `MYSQLHOST`, `MYSQLPORT`, `MYSQLUSER`, `MYSQLPASSWORD` | from the Railway MySQL service |
| `MYSQLDATABASE` | `im_clinic` |
| `SESSION_SECRET` | at least 32 random characters |
| `COOKIE_SECURE` | `true` |
| `ADMIN_PASSWORD` | the administrator's password, used when the sample data is created or reset |
| `SAMPLE_PASSWORD` | the password of the saved accounts, except the administrator. They get it again at every start |
| `DEMO_ACCOUNTS` | `false`. `true` is only for the tests on your own computer |

Sample data only. Payments are simulated.

## Who can open what
Signing up creates a person and a user account. The first booking also creates the patient, the visit and the payment, in the same transaction.

| Person | Record and files |
|---|---|
| Patient | Their own, and the list of who opened them. Cannot add or remove files |
| Doctor | Patients they treat or have a visit with |
| Nurse | Every patient. Adds and removes files |
| Insurance officer | Prescriptions sent to their company, and files the patient shares |
| Receptionist | Name, email, phone number and emergency contact, plus visit times and payments. No medical details, no insurer and no files |
| Administrator | Adds and removes files, but cannot open them |

Files (PDF, JPG, PNG, up to 10 MB) are stored in the `file_content` table. Each time someone else opens a record or file, a row is added to `record_access`, which cannot be changed.

## Booking rules
- Each doctor has their own days and hours (`doctor_availability`) and a clinic room (`doctor.room_id`). Doctors change their hours on the page My hours.
- Visits can be booked from today to ten days ahead, in half hours. Patients confirm by choosing card, cash or insurance.
- Cancelling at least 2 hours before the visit returns the money: at once for card and insurance, at the front desk for cash. Later there is no refund. A trigger enforces this too.
- Only the receptionist reserves rooms and cancels reservations. The doctor's own clinic room is held automatically when a visit is booked, if it is free. A doctor admits a patient, then the receptionist gives them a room. The visit or the stay shows which doctor the room is for.
- The doctor finishes a visit with a result (`appointment.diagnosis`) and can add medicines (`prescription.appointment_id`). The first prescription starts the treatment. There is no separate button for it.

## Publish a change
Sign in once with `npx.cmd @railway/cli login` and `npx.cmd vercel login`. Railway also has to know this folder. Do this once, inside `backend`:

    npx.cmd @railway/cli link --project internal-medicine-clinic --environment production --service clinic-backend

Then, in PowerShell inside this folder:

    cd backend
    npx.cmd @railway/cli up --service clinic-backend
    cd ../frontend
    npx.cmd vercel deploy --prod

`backend/railway.json` only holds the health check setting. Railway stops reading that file on 1 January 2027. The Dockerfile keeps working, and the health check path `/api/health` can be set in the service settings on Railway.

## The 3D body
`frontend/src/components/stage.js` draws the scene with three.js (`frontend/public/vendor/three.min.js`, MIT license). `frontend/public/body.dat` holds the shapes. They are simplified from BodyParts3D, © 2008 Life Science Integrated Database Center, licensed under CC BY-SA 2.1 Japan, so `body.dat` has the same license and the credit in the page footer must stay. If a browser cannot show 3D, the six body parts still work as a list.
