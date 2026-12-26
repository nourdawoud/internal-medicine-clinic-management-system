# API reference

97 endpoints. Every path starts with `/api`. Data is JSON, except for files.

## Before you call it

- **Cookie.** Signing in sets the cookie `clinic_session`. Send it with every request.
- **Header.** Every `POST` needs `X-Clinic: 1`. Without it the answer is 403.
- **Dates.** `2026-12-26` for a day and `10:30` for a time. Times in answers are Cairo time, such as `2026-12-26 10:30`.
- A question mark after a field means that it can be left out.

```bash
curl -c cookies.txt -H "X-Clinic: 1" -H "Content-Type: application/json" \
  -d '{"username":"patient","password":"demo1234"}' http://localhost:8080/api/auth/login
curl -b cookies.txt http://localhost:8080/api/patient/appointments
```

## Errors

An error has a message for the user: `{"error":"That time is no longer free. Choose another time."}`

| Status | Meaning |
|---|---|
| 400 | Something in the request is missing or wrong |
| 401 | Not signed in, or a wrong password |
| 403 | This role or person may not do it |
| 404 | Not found, or it belongs to another patient |
| 409 | A rule does not allow it now, for example the time is taken |
| 413 | The file is larger than 10 MB |
| 429 | Too many wrong passwords. Wait 10 minutes |

## Payment fields

| `method` | Other fields | Result |
|---|---|---|
| `card` | `last4` | Paid at once |
| `wallet` | `provider` (`Vodafone Cash`, `Orange Cash`, `Etisalat Cash` or `WE Pay`) and `wallet_phone` | Paid at once |
| `insurance` | Nothing, or `company_id` and `policy_no` to choose another registered policy | Paid at once. A stay needs an approval first |
| `cash` | – | Pending until the receptionist confirms it. Paid at once when the receptionist takes it |

## Medicine lines (`items`)

A list of at most 20: `medicine` (its number), `dose`, `unit`, `times_per_day` (1 to 24), `start_date` and `end_date`?

## Visitors and accounts

| Endpoint | Who | Input | What it does |
|---|---|---|---|
| `GET /health` | Everyone | – | 200 when the data is ready, 503 while it loads |
| `GET /home` | Everyone | – | Doctors, locations, insurance companies, the price and today's date |
| `GET /slots` | Everyone | `?doctor=` `patient=`? | Free times of a doctor for the next days |
| `POST /contact` | Everyone | `visitor_name` `email` `phone`? `subject` `message` | Sends a message to the front desk |
| `GET /auth/me` | Everyone | – | The person who is signed in, or null |
| `POST /auth/login` | Everyone | `username` (or email) `password` | Signs in and sets the cookie |
| `POST /auth/demo` | Everyone | `role` | Signs in without a password. Works only with `DEMO_ACCOUNTS=true`, on your own computer |
| `POST /auth/register` | Everyone | `ssn` `first_name` `last_name` `sex` `dob` `phone` `phone2`? `email`? `username` `password` | Creates a person and an account, and signs in |
| `POST /auth/logout` | Everyone | – | Signs out |
| `GET /profile` | Signed in | – | Own details, phones, patient number and insurance |
| `POST /profile` | Signed in | `first_name` `last_name` `email`? `address`?. Patients also: `medical_history`? `emergency_name`? `emergency_phone`? `emergency_relation`? `company_id`? `policy_no`? | Saves the own details. An empty company and number remove the insurance |
| `POST /profile/password` | Signed in | `current_password` `new_password` | Changes the password and ends older sessions |
| `POST /profile/phones` | Signed in | `phone` | Adds a phone number |
| `POST /profile/phones/remove` | Signed in | `phone` | Removes a phone number |

## Visits

| Endpoint | Who | Input | What it does |
|---|---|---|---|
| `GET /patient/appointments` | Patient | – | Own visits with results, prescriptions and refunds |
| `GET /desk` | Receptionist | `?day=` | Visits of one day, without medical details |
| `POST /appointments` | User, patient, receptionist | `doctor` `day` `time` `reason`?. Patients also: `method` and the payment fields below. Receptionists also: `patient` | Books a visit. The first booking makes a user a patient and accepts the patient fields of `/profile` |
| `POST /appointments/{id}/reschedule` | Patient | `day` `time` | Moves an own visit and its room |
| `POST /appointments/{id}/cancel` | Patient, receptionist | `reason` | Cancels a visit and starts the refund. `refund` is `returned`, `desk`, `late` or `none` |
| `POST /appointments/{id}/complete` | Doctor | `diagnosis` `notes`? `items`? | Finishes a visit of today or earlier |

## Payments

| Endpoint | Who | Input | What it does |
|---|---|---|---|
| `POST /appointments/{id}/pay` | Patient, receptionist | Payment fields | Pays for a visit |
| `GET /appointments/{id}/insurer` | Patient, receptionist | – | Whether insurance is possible |
| `GET /stays/billing` | Receptionist | – | Stays with days, amount and payment, without medical details |
| `GET /admissions/{id}/insurer` | Patient, receptionist | – | Whether the stay is insured and approved |
| `POST /admissions/{id}/pay` | Patient, receptionist | Payment fields | Pays for a stay. Insurance needs an approval |
| `POST /payments/{id}/received` | Receptionist | – | Confirms that cash was received |
| `GET /patient/payments` | Patient | – | Own payments and refunds |
| `GET /refunds` | Receptionist | – | All refunds, waiting ones first |
| `POST /refunds/{id}/decide` | Receptionist | `status`: `completed` or `rejected` | Decides a cash refund, once |

## Front desk

| Endpoint | Who | Input | What it does |
|---|---|---|---|
| `GET /patients` | Receptionist | – | Patients with email, phones and emergency contact |
| `POST /patients` | Receptionist | The same as `/auth/register` | Creates an account for someone. Returns `ref` |
| `GET /people/options` | Receptionist | – | Everyone who can be booked. `ref` is used as `patient` |
| `GET /messages` | Receptionist, administrator | – | Messages from visitors |
| `POST /messages/{id}/answered` | Receptionist, administrator | – | Marks a message as answered |

## Medical care

| Endpoint | Who | Input | What it does |
|---|---|---|---|
| `GET /patient/overview` | Patient | – | Next visit, vital signs and prescriptions |
| `GET /patient/record` | Patient | – | Own record |
| `GET /charts/{number}` | Doctor (own patients), nurse | – | A patient's record. The opening is written down |
| `GET /doctor/schedule` | Doctor | `?day=` | Visits of the day and the next ones |
| `GET /doctor/patients` | Doctor | – | Own treatments |
| `GET /prescriptions` | Patient, doctor | – | Own prescriptions |
| `POST /treatments/{id}` | Doctor | `weekly_hours` `end_date`? | Changes an own treatment |
| `GET /charts/{number}/prescribe` | Doctor | – | What the prescription form needs |
| `POST /charts/{number}/prescriptions` | Doctor | `items` `notes`? | Saves a prescription. `approval` is true when the insurer was asked |
| `GET /medicines` | Doctor | – | Medicines for the form |
| `GET /doctor/hours` | Doctor | – | Own working hours |
| `POST /doctor/hours` | Doctor | `days`: list of `week_day` (1 is Sunday) `start` `end` | Replaces the working hours |
| `GET /ward` | Nurse | – | Admitted patients with their last measurements |
| `GET /nurse/patients` | Nurse | – | All patients |
| `POST /charts/{number}/vitals` | Nurse | `systolic_bp` `diastolic_bp` `heart_rate` `temp_c` | Saves vital signs |

## Stays and rooms

| Endpoint | Who | Input | What it does |
|---|---|---|---|
| `POST /charts/{number}/admit` | Doctor | `reason` | Admits a patient and asks the insurer, if there is one |
| `POST /admissions/{id}/request-approval` | Doctor | – | Asks the insurer again, for example after a rejection |
| `POST /admissions/{id}/discharge` | Doctor | – | Ends the stay and frees the bed |
| `GET /rooms` | Doctor, nurse, receptionist | `?day=` | Rooms and reservations of a day |
| `GET /reservations/options` | Receptionist | – | Visits and stays that can get a room |
| `POST /reservations` | Receptionist | `room` `start_time` `end_time`, and `appointment_id` or `admission_id` | Reserves a room |
| `POST /reservations/{id}/cancel` | Receptionist | – | Cancels a reservation |

## Insurance officer

| Endpoint | Who | Input | What it does |
|---|---|---|---|
| `GET /approvals` | Officer | – | Prescriptions of the own company |
| `POST /approvals/{id}/decide` | Officer | `status`: `approved` or `rejected`, `reason` (needed to reject) | Decides a prescription, once |
| `GET /admission-approvals` | Officer | – | Hospital stays of the own company |
| `POST /admission-approvals/{id}/decide` | Officer | The same as above | Decides a stay, once |
| `GET /members` | Officer | – | Patients insured by the own company |
| `GET /insurer/files` | Officer | – | Files that members share |

## Files and dashboard

| Endpoint | Who | Input | What it does |
|---|---|---|---|
| `GET /patient/files` | Patient | – | Own files, and who opened the record |
| `GET /files` | Administrator | – | Details of all files, without their contents, and the choices for the form |
| `POST /files` | Nurse, administrator | Form data: `file` `kind` (`Lab result`, `Scan` or `Letter`) `patient` | Adds a PDF, JPG or PNG up to 10 MB |
| `GET /files/{id}` | Patient, doctor, nurse, officer | – | The file. An officer needs a shared file |
| `POST /files/{id}/share` | Patient | `shared`: `yes` or `no` | Shares a file with the insurer |
| `POST /files/{id}/remove` | Nurse, administrator | – | Removes a file |
| `GET /dashboard` | Doctor, nurse, receptionist, officer | – | First page of the employee |

## Administrator

| Endpoint | Who | Input | What it does |
|---|---|---|---|
| `GET /admin/dashboard` | Administrator | – | Numbers of today and the last 8 weeks |
| `GET /admin/stays/reviews` | Administrator | – | All stays with the insurer's and the administrator's decision |
| `POST /admin/stays/{id}/review` | Administrator | `status`: `approved` or `rejected`, `note` (needed to reject) | Reviews a stay, once |
| `GET /admin/medicines` | Administrator | – | Medicines and how often they are used |
| `POST /admin/medicines` | Administrator | `generic_name` `strength` `form` | Adds a medicine |
| `POST /admin/medicines/{id}` | Administrator | The same | Changes a medicine |
| `POST /admin/medicines/{id}/delete` | Administrator | – | Deletes a medicine that was never prescribed |
| `GET /admin/companies` | Administrator | – | Insurance companies with phones, policies and officers |
| `POST /admin/companies` | Administrator | `company_name` `email` `phones`? (separated by commas) | Adds a company |
| `POST /admin/companies/{id}` | Administrator | The same | Changes a company and replaces its phones |
| `POST /admin/companies/{id}/delete` | Administrator | – | Deletes a company without policies and officers |
| `GET /admin/policies` | Administrator | – | Policies, and the choices for the form |
| `POST /admin/policies` | Administrator | `company_id` `patient_ssn` `policy_no` `coverage_percent` `valid_from` `valid_to` | Adds a policy |
| `POST /admin/policies/{id}` | Administrator | The same without `patient_ssn` | Changes a policy |
| `POST /admin/policies/{id}/delete` | Administrator | – | Deletes a policy that was never used |
| `GET /admin/reports` | Administrator | – | The 8 reports and their SQL |
| `GET /admin/reports/{n}` | Administrator | `?from=` `to=` | Result of report 0 to 7 |
| `POST /admin/query` | Administrator | `sql` | Runs one reading query, at most 201 rows and 5 seconds |
| `GET /admin/schema` | Administrator | – | Tables and columns |
| `GET /admin/tables/{t}` | Administrator | `?page=`? `find=`? `col=`? | Rows of a table, 25 on a page |
| `POST /admin/tables/{t}/form` | Administrator | `key`? | The row to edit and the choices for its links |
| `POST /admin/tables/{t}/save` | Administrator | `values` `key`? | Adds a row, or changes the row with this key |
| `POST /admin/tables/{t}/delete` | Administrator | `key` | Deletes a row |
| `GET /admin/checks` | Administrator | – | The 20 rule checks |
| `POST /admin/checks` | Administrator | – | Runs them and undoes everything |
| `GET /admin/accounts` | Administrator | – | All accounts |
| `POST /admin/accounts` | Administrator | `role`: `doctor`, `nurse`, `receptionist` or `officer`, and the fields of `/auth/register`. Doctor: `specialty` `degree`. Nurse: `license_no` `shift` `location_id`. Receptionist: `desk_no` `location_id`. Officer: `company_id` | Creates an employee |
| `POST /admin/accounts/{id}/toggle` | Administrator | – | Switches an account off or on |
| `POST /admin/reset` | Administrator | – | **Deletes everything** and adds the sample data again |
