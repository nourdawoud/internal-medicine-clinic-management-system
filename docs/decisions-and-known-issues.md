# Decisions and known issues

## Decisions

### 1. The SQL files of the backend are the real ones

There were two copies of `internal_medicine_schema_final.sql`. We ran the same 79 original tests on both, on MySQL 8.0.46:

| File | Passed | Failed |
|---|---|---|
| In the main folder (first submitted version) | 35 | 44 |
| In `backend/database/` | 79 | 0 |

The first version uses `SELECT ... FOR UPDATE` on a table inside that table's own trigger. MySQL refuses this with error 1442, so not even one visit can be booked. The backend copy removes it. The doctor, patient, room and payment rows are still locked, so two requests cannot take the same time.

The old file stays in the main folder, unchanged, as history.

### 2. 35 entities and 42 tables

Seven tables come from multivalued attributes, relationships or a large attribute. See [database-design.md](database-design.md).

### 3. The administrator's review of a stay is separate from the insurer's approval

The insurer decides if it pays. The administrator reviews the stay for the hospital. An approved review does not let insurance pay, and a rejected review does not discharge the patient.

### 4. Patients cannot create policies

A patient can only choose a policy that the administrator already registered for them. Before, any number that was typed in became a valid policy.

### 5. A policy is valid on its last day

`valid_to` is the last day of the policy. When a patient removes a policy or changes to another one, the old one ends yesterday, so it is over at once.

### 6. The SQL tests use the website's rules

The version of `mysql_test_cases_final.sql` from the branch `fix/schema-test-alignment-2026-12-26` stops at line 35 on the real database, because `exam` is not a room type and `T-P1` is not a 14-digit SSN. The working version is used again, with the good ideas of that branch added.

## Bugs found by the new tests, and fixed

| Bug | Fix |
|---|---|
| The administrator's **Data map** page did not open after `admission_admin_review` was added | The table has a place on the map (`AdminPages.js`) |
| Changing to another registered policy ended both policies, and the old one was still used that day | Only the other policies end, one day earlier (`ClinicService.policy`) |
| A removed policy could still pay on the same day | Same fix |
| A doctor who works until 23:30 was shown with free times during the night | Times are counted in minutes (`ClinicService.halfHours`) |
| On a database made by an older version, health records and stay approvals answered with a server error, because two columns of `admission_approval` were created only in an empty database | The startup migration adds them (`procedure_migration.sql`) |
| A phone number of a company that was too long was cut without a message | It is refused now (`AdminController.saveCompanyPhones`) |
| A policy that has not started was shown as active | The start date is checked too (`AdminController.policies`) |

## Known issues

These are not fixed, because they change how the hospital works or need a team decision.

| # | Issue | What happens | Possible solution |
|---|---|---|---|
| 1 | A stay can be paid before the discharge | The price is counted up to today, and a stay has only one payment. Later days are never charged | Allow the payment only after the discharge |
| 2 | A new user cannot use insurance for the first visit | A policy belongs to a patient, and a user becomes a patient with the first booking. The checkout page still offers insurance | Hide insurance on the first booking, or let the administrator register policies for users |
| 3 | The report "Bills by payment type" leaves out hospital stays | It joins `appointment` only | Join `admission` too |
| 4 | Two clocks | The backend uses Cairo time. `CURDATE()` uses the time zone of the MySQL server. If that is UTC, a policy that ended yesterday still works for the first 2 hours after midnight in Cairo (3 in summer) | Set the time zone of MySQL to Cairo |
| 5 | `coverage_percent` is saved but not used | Insurance pays the full price | Split the price between the insurer and the patient |
| 6 | `v_integrity_violations` lists insurance officers and new users as "person without a role", and cash that is not yet received as "payment without exactly one subtype" | These rows are expected | Add `insurance_officer` to the view |
| 7 | The administrator can read `medical_history` and `diagnosis` on the Database page | Only files and passwords are hidden there | Hide these columns too |
| 8 | Payments are simulated | No bank or wallet is contacted | Outside this project |
