# Testing

| Suite | File | What it checks | Needs |
|---|---|---|---|
| SQL rules | `mysql_test_cases_final.sql` | 116 cases that write directly to MySQL | A clean MySQL 8 |
| Roles | `tests/access.test.mjs` | All 97 endpoints as a visitor and as each of the 7 roles, plus cookies and the query box | A running backend |
| Workflows | `tests/workflows.test.mjs` | The daily work, wrong input, rollback, requests at the same moment, and the state of the database at the end | A running backend |
| Design | `tests/design.test.mjs` | The ERD, the mapping, the SQL and the traceability matrix agree | Nothing |

All of them run on GitHub for every pull request to `main` (`.github/workflows/verify.yml`).

## Last run

26 December 2026, MySQL 8.0.46, clean databases:

| Suite | Result |
|---|---|
| SQL rules | 116 passed, 0 failed |
| Roles, workflows and design | 148 passed, 0 failed. The same workflows also passed on a database made by the version that was live on that day, after the upgrade |

This run used the real Java classes and a real MySQL, but **a small replacement for Spring Boot**, because the computer that ran it could not download Spring. The GitHub workflow runs the same tests with the real Spring Boot. Look at its result before you merge.

## Run them yourself (Windows PowerShell)

You need Java 21 or newer, MySQL 8 and Node 22 or newer.

### 1. SQL rules

These commands delete the database `im_clinic` on your computer. Do not run them if it has data that you need.

```powershell
$mysql = "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe"
$env:MYSQL_PWD = "your MySQL password"
& $mysql -u root -e "DROP DATABASE IF EXISTS im_clinic"
cmd /c "`"$mysql`" -u root < backend\database\internal_medicine_schema_final.sql"
cmd /c "`"$mysql`" -u root im_clinic < backend\database\website_additions.sql"
cmd /c "`"$mysql`" -u root im_clinic < backend\src\main\resources\db\procedure_migration.sql"
cmd /c "`"$mysql`" -u root im_clinic < mysql_test_cases_final.sql"
```

The last line must show `failed` as 0. You can also use MySQL Workbench: see [MYSQL_SETUP_AND_TEST_GUIDE.md](../MYSQL_SETUP_AND_TEST_GUIDE.md).

### 2. Roles, workflows and design

Start the backend with a separate database, so the tests never touch your own data:

```powershell
cd backend
$env:MYSQLPASSWORD = "your MySQL password"
$env:MYSQLDATABASE = "im_clinic_test"
$env:ADMIN_PASSWORD = "local-admin-1234"
.\mvnw.cmd spring-boot:run
```

When it has started, open a second window in the main folder:

```powershell
$env:ADMIN_PASSWORD = "local-admin-1234"
node --test "tests/*.test.mjs"
```

**Never run the tests against the live website.** They create people, companies and visits.

You can run them many times on the same database. Every run makes new people.

## Where each requirement is tested

| Requirement | Test |
|---|---|
| All roles and unauthorized access | `access.test.mjs`: one test for each endpoint |
| A new endpoint cannot be forgotten | `access.test.mjs`: "every endpoint in the Java files is in the list above" |
| Registration, profiles and records | `workflows.test.mjs`: "registration, profiles and records" |
| Booking, rescheduling and cancellation | "booking, rescheduling and cancellation" |
| Consultation, diagnosis and prescriptions | "consultation, diagnosis and prescriptions" |
| Vital signs | "nurse vital signs" |
| Admission, rooms and discharge | "admission, rooms and discharge" |
| Valid, unknown, expired, future and mismatched policies | "a patient can use only a registered policy of their own that is valid today" and SQL cases 7, 8, 13 and 23 |
| Officer permissions | "officers decide prescriptions of their own company, once" and SQL case 18 |
| Payments, types and refunds | "payments and refunds" and SQL cases 5, 6, 10, 15 and 17 |
| Stay reviews only by administrators, and only once | "administrator review of hospital stays" and SQL case 22 |
| Medicines, companies and policies | "administrator medicines and insurance" |
| Rollback | "transactions: everything is saved together or not at all" and SQL case 10k |
| Integrity | "at the end the database is still consistent" |

## If a test fails

1. Read the name of the test and the line that starts with `AssertionError`. It shows the request and the answer.
2. `Set ADMIN_PASSWORD` means that the second window does not have the password. If signing in answers 401, the database was created with another password. Use a new database name.
3. If the design test fails, run `node tests/design.mjs`. It lists the differences.
