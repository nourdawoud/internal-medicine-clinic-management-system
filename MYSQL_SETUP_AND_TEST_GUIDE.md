# Internal Medicine Clinic — MySQL Setup and Verification Guide

## Files

- `backend/database/internal_medicine_schema_final.sql`: creates the base `im_clinic` database objects.
- `backend/database/website_additions.sql`: applies the website/database additions, including doctor availability, insurance officers, file content, location phones, and immutable record-access auditing.
- `mysql_test_cases_final.sql`: inserts test fixtures and runs automated checks against the combined schema.
- `backend/src/main/resources/db/procedure_migration.sql`: adds `admission_admin_review` and refreshes one view and two procedures. It can be repeated safely.
- `internal_medicine_schema_final.sql` in the main folder is the first submitted version and is kept as history. Do not use it: it cannot book a visit on MySQL 8 (error 1442).

## Requirements

- MySQL Server 8.0.16 or later.
- MySQL Workbench (recommended for running the scripts and reviewing result grids).
- InnoDB support and permission to create a database, tables, routines, triggers, and views.

## First-time setup

1. Open MySQL Workbench and connect to your local MySQL Server.
2. Open `backend/database/internal_medicine_schema_final.sql` using **File → Open SQL Script**.
3. Execute the complete script with the lightning-bolt button.
4. Confirm the Action Output panel contains no errors.
5. Run `SHOW DATABASES;` and confirm `im_clinic` exists.
6. Run `USE im_clinic;`, then open and execute `backend/database/website_additions.sql` and `backend/src/main/resources/db/procedure_migration.sql`, in this order.
7. Run `SHOW TABLES;` and confirm that there are 42 tables and the 4 views.
8. Open `mysql_test_cases_final.sql` and execute the complete script.
9. Review the final two result grids. The automated suite is expected to report `failed = 0` and every test row as `PASS`.

## Important execution notes

- Run the schema on a fresh database. The script intentionally creates `im_clinic` and does not drop an existing database.
- The test script leaves its fixtures and test results in the database. Do not run it repeatedly on the same database unless the test data has been reset.
- Appointment fixtures require `doctor_availability` rows. The suite adds Thursday hours for its own doctors because MySQL `DAYOFWEEK()` uses 1=Sunday through 7=Saturday.
- The test helper cleans up its prepared statement after both successful and failed dynamic SQL statements so one expected failure does not contaminate the following test.
- To start over, first ensure that `im_clinic` contains no data you need. Then, from a separate Workbench query tab, run `DROP DATABASE im_clinic;` and execute the schema script again, followed by the test script.
- Do not drop the database just to clear a test failure; preserve the Action Output error and test result rows so the failure can be diagnosed.
- The integrity view `v_integrity_violations` reports people without a role, staff without exactly one staff subtype, and payments without exactly one payment subtype. A pending payment may temporarily have zero subtypes while it is being created; it must have exactly one subtype before it becomes `paid`.
- Application procedures that manage their own transactions should not be called inside a larger transaction that the caller expects to roll back.
- If a transaction fails with MySQL error 1213 (deadlock) or 1205 (lock wait timeout), retry the transaction as appropriate.

## Collation compatibility

The schema uses `utf8mb4_0900_as_cs`. The integrity view explicitly applies that collation to each text column participating in its `UNION ALL`, including the numeric payment identifier converted to text. This avoids MySQL error 1271 (illegal mix of collations for operation `UNION`).

## Manual two-session concurrency check: refunds

Run this after the automated test script has completed successfully.

1. In a query tab, find the paid cash payment created by the fixtures:

   ```sql
   USE im_clinic;
   SELECT p.payment_id, p.amount
   FROM payment p
   JOIN cash_payment c ON c.payment_id = p.payment_id
   WHERE c.receipt_no = 'RC-1';
   ```

2. Record the returned `payment_id`. The fixture payment amount is 100. The test script already refunded it, so first free the amount again: `UPDATE refund SET refund_status = 'rejected' WHERE payment_id = <PAYMENT_ID>;`
3. Open two independent Workbench connections (Session A and Session B) to the same MySQL server.
4. In Session A, substitute the returned ID and execute:

   ```sql
   USE im_clinic;
   START TRANSACTION;
   INSERT INTO refund (payment_id, refund_amount) VALUES (<PAYMENT_ID>, 60);
   ```

   Leave Session A's transaction open; do not commit yet.

5. In Session B, substitute the same ID and execute:

   ```sql
   USE im_clinic;
   INSERT INTO refund (payment_id, refund_amount) VALUES (<PAYMENT_ID>, 60);
   ```

   Session B should wait for the payment-row lock held by Session A.

6. Return to Session A and execute:

   ```sql
   COMMIT;
   ```

7. Session B should resume and reject its insert because the combined non-rejected refunds would exceed the payment amount.
8. Verify the result:

   ```sql
   SELECT SUM(refund_amount) AS total_refunded
   FROM refund
   WHERE payment_id = <PAYMENT_ID>
     AND refund_status <> 'rejected';
   ```

   Expected `total_refunded`: 60. It must not become 120.

## Manual two-session appointment concurrency check

This optional check can be run on a fresh test database after the fixtures are present.

1. In Session A, execute:

   ```sql
   USE im_clinic;
   START TRANSACTION;
   INSERT INTO appointment (patient_ssn, doctor_ssn, location_id, start_time, end_time)
   VALUES ('99999999999901', '99999999999904', 901, '2027-04-01 16:00', '2027-04-01 16:30');
   ```

2. While Session A remains open, in Session B execute:

   ```sql
   USE im_clinic;
   INSERT INTO appointment (patient_ssn, doctor_ssn, location_id, start_time, end_time)
   VALUES ('99999999999902', '99999999999904', 901, '2027-04-01 16:15', '2027-04-01 16:45');
   ```

   Session B should wait for the relevant lock.

3. Commit Session A. Session B should then fail with the overlapping-doctor appointment validation.

## Reporting a failure

If any statement fails or any automated test reports `FAIL`, save or screenshot the complete error from Workbench's **Action Output** panel and include the failing test name, expected result, and actual result. 
