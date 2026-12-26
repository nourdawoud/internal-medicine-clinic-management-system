# Architecture

Nabda Hospital has three parts: a website, a Java backend and a MySQL database. The database holds the rules. The backend decides who may do what. The website only shows pages and sends requests.

```mermaid
flowchart LR
    B["Browser<br/>frontend/ (Vercel)"] -- "/api requests + session cookie" --> J["Java 21, Spring Boot<br/>backend/ (Railway)"]
    J -- "JDBC, transactions" --> M[("MySQL 8<br/>im_clinic")]
```

| Part | Where | Job |
|---|---|---|
| Website | `frontend/` | Pages for each role in plain HTML, CSS and JavaScript. No build step and no packages to install |
| Backend | `backend/src/main/java/com/nabda/` | Sign-in, role checks, input checks, transactions and clear error messages |
| Database | `backend/database/`, `backend/src/main/resources/db/` | 42 tables, 66 foreign keys, 50 `CHECK` constraints, 19 `UNIQUE` constraints, 61 triggers, 17 procedures and 4 views |
| Tests | `tests/`, `mysql_test_cases_final.sql` | See [testing.md](testing.md) |

## What happens in one request

1. The website calls `/api/...`. Vercel sends the request to Railway. On your own computer, `frontend/dev-server.js` does the same.
2. `Auth` reads the signed `clinic_session` cookie and loads the account from the database again. A switched-off account stops working at once.
3. `Auth` compares the role with `@Allow(...)` on the method. A method without `@Allow` or `@Open` is refused.
4. The controller checks the input with `Req`, then works inside `db.tx(...)`, so everything is saved or nothing is.
5. MySQL checks its own constraints and triggers.
6. `GlobalExceptionHandler` turns a database error into a sentence that a person can act on, usually with status 409.

## Backend packages

| Package | What is in it |
|---|---|
| `user` | Sign-in, cookie, role checks, registration, profile and public pages |
| `visit` | Booking, rescheduling, cancelling, payments, refunds, the front desk and messages |
| `care` | Records, prescriptions, vital signs, admissions, rooms and insurance decisions |
| `file` | Patient files and who opened them |
| `dashboard` | First page of each employee |
| `admin` | Dashboard, reports, stay reviews, medicines, insurance, database browser, rule checks and accounts |
| `clinic` | Rules that several parts share, such as who may open a record and which times are free |
| `common` | `Db` (JDBC helper), `Req` (input checks) and error messages |
| `config` | `Setup`: creates the tables and the sample data |

## What happens when the backend starts

1. If the database is empty, `Setup` runs `internal_medicine_schema_final.sql` and then `website_additions.sql`.
2. It always runs `procedure_migration.sql`. This file can be repeated safely. On databases that already exist, it adds `admission_admin_review`, the decision columns of `admission_approval` and their triggers, and refreshes one view and two procedures.
3. If there is no department, it adds the sample data.
4. `/api/health` answers 200 only when the data is ready. Railway waits for that.

## Transactions

The backend owns the transaction. Two procedures, `sp_create_patient` and `sp_create_payment`, can also run alone and then open their own. The backend sets `@clinic_transaction_owned = 1` before it calls them, so they do not commit half of a booking.

Two people can press the same button at the same moment. The backend locks the doctor, patient, room or stay row first, and the triggers check again. The tests send such requests together and expect exactly one to succeed.

## Security

- Passwords are BCrypt hashes. The cookie is `HttpOnly`, `SameSite=Strict`, signed, and lasts 12 hours. A new password ends every older session.
- Every request that changes something needs the header `X-Clinic: 1`. Another website cannot add it.
- After 8 wrong passwords, a username is blocked for 10 minutes from that address.
- Values always go to MySQL as parameters. Table and column names are accepted only if the database itself lists them.
- Only the last 4 digits of a card are stored. Payments are simulated.
