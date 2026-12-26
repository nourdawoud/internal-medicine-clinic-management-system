# Database design

| What | Where |
|---|---|
| ERD | [`internal_medicine_ERD.drawio`](../internal_medicine_ERD.drawio): 35 entities, 48 relationships |
| Relational mapping | [`internal_medicine_mapping.drawio`](../internal_medicine_mapping.drawio): 42 relations |
| SQL that the system uses | The three files below |
| Every table, key and column compared | [traceability-matrix.md](traceability-matrix.md) |

Open the drawio files at https://app.diagrams.net. A star (`*`) marks what was added after the first design.

## Which SQL is the real one

Run these three files in this order. The backend does it by itself.

1. `backend/database/internal_medicine_schema_final.sql`: 36 tables, the main schema
2. `backend/database/website_additions.sql`: 5 more tables, extra columns, views and rules
3. `backend/src/main/resources/db/procedure_migration.sql`: 1 more table (`admission_admin_review`), and the newest version of one view and two procedures

`internal_medicine_schema_final.sql` in the main folder is the first submitted version. It is kept as history only. On MySQL 8 it cannot book a visit (error 1442). The reason is in [decisions-and-known-issues.md](decisions-and-known-issues.md).

## How the ERD becomes 42 tables

| Mapping rule | Tables |
|---|---|
| Entity | 22 tables, for example `appointment`, `payment` and `room` |
| Weak entity, with the owner's key in its primary key | `patient_emergency_contact`, `doctor_availability` |
| Subtype, with the parent's key as its primary key | `patient`, `doctor`, `staff`, `insurance_officer`, `nurse`, `receptionist`, `admin`, `cash_payment`, `card_payment`, `wallet_payment`, `insurance_payment` |
| Multivalued attribute | `person_phone`, `location_phone`, `insurance_company_phone` |
| Relationship with its own attributes | `department_chair`, `appointment_cancellation`, `admission_admin_review` |
| Large attribute kept apart | `file_content` |

**`location_phone` and `file_content` are not missing from the ERD.** They are drawn as attributes: `other_phone` is a multivalued attribute (double ellipse) of `DEPARTMENT_LOCATION`, and `content` is an attribute of `UPLOADED_FILE`. A phone number or the bytes of a file have no identity of their own, so they are not entities. The mapping turns them into tables.

**`admission_admin_review` is the relationship `ADMIN_REVIEW`** between `ADMIN` and `ADMISSION`. One administrator can review many stays, and a stay has at most one review. That is why `admission_id` alone is the primary key. `CHAIRED_BY` and `CANCELS` follow the same pattern.

## Main choices

- **People.** `person` holds what everyone shares. The four kinds of person overlap: a doctor can also be a patient. The three kinds of staff are disjoint.
- **Payments.** `payment` holds the amount and the status. A paid payment has exactly one type.
- **One of two.** A payment or a room reservation belongs to a visit or to a stay, never both (`chk_pay_one_target`, `chk_res_one_target`).
- **Department chair.** The composite foreign key `(doctor_ssn, dept_id)` allows only a doctor of that department.
- **Role.** It is not stored. The view `person_role` works it out from the subtype tables.

## Rules and where they are enforced

| Rule | Enforced by |
|---|---|
| No two visits at the same time for a doctor or a patient | `sp_check_appointment`, called by triggers |
| Booking only in the doctor's hours | Trigger `doctor_hours_insert` |
| A room is not reserved twice, a ward takes as many as its beds, a closed room takes none | `sp_check_reservation` |
| One open stay per patient | Triggers `one_open_stay_insert` and `one_open_stay_update` |
| One valid payment per visit or stay | Trigger `one_payment_per_visit` |
| A payment is inserted as pending, gets one type and is then marked paid | Triggers on `payment` and its four types |
| Refund only after a cancellation at least 2 hours before, and never more than was paid | Trigger `refund_in_time_insert` and `sp_check_refund` |
| A policy must belong to the patient and be valid on the day of the service | `sp_check_policy`, `sp_check_insurance_payment` |
| Insurance pays for a stay only with an approval | `sp_check_insurance_payment` |
| Only an officer of the patient's own company decides | Triggers `officer_company_*` and `adm_officer_company_*` |
| An administrator reviews a stay once | Primary key of `admission_admin_review` |
| The access history cannot be changed | Triggers `access_log_no_update` and `access_log_no_delete` |

## Views

| View | What it shows |
|---|---|
| `person_role` | The role of each person |
| `payment_detail` | Each payment with its type, reference and refund status |
| `current_policy` | Each patient's newest policy that is valid today |
| `v_integrity_violations` | People without a role, and staff or payments without exactly one type |

## When you change the design

1. Change the SQL, the ERD and the mapping.
2. For a new table or relationship, add a line to `DESIGN` in `tests/design.mjs`.
3. Run `node tests/design.mjs --write`. It lists every difference and writes the matrix again.
