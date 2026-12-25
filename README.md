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

With these changes, all 79 tests in the team's `mysql_test_cases_final.sql` pass on MySQL 8.0.46. Without them, 44 fail.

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
| Patient | Their own, and the list of who opened them |
| Doctor | Patients they treat or have a visit with |
| Nurse | Every patient |
| Insurance officer | Prescriptions sent to their company, and files the patient shares |
| Receptionist | Name, email and phone number, plus visit times and payments. No medical details, no insurer and no files |
| Administrator | Sees that a file exists, but cannot open it |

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
