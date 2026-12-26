# User guide

Website: https://nabda-hospital.vercel.app

The menu is at the bottom of the page after you sign in. Each role sees only its own pages.

## Create an account and book the first visit

1. Open the website and press **Book a visit**.
2. Choose a doctor, a day and a time. Visits can be booked up to 10 days ahead.
3. Create an account, or sign in. The SSN has 14 digits.
4. Fill in your details. You can leave the emergency contact and the medical history empty.
5. Choose how to pay and confirm. A visit costs EGP 400.

You are now a patient and have a patient number, such as P-1013.

## Patient

| I want to | Page | What to press |
|---|---|---|
| See my next visit and last measurements | **Overview** | |
| Book another visit | **Overview** or **Visits** | **Book a visit** |
| Move a visit | **Visits** | **Change time**, then choose a new time |
| Cancel a visit | **Visits** | **Cancel visit**, then write a reason |
| Pay for a visit | **Visits** | **Pay** |
| See what the doctor found | **Visits**, under Past | |
| See medicines and the insurance decision | **Prescriptions** | |
| Open a test result or scan | **Files** | The name of the file. Only nurses and administrators add or remove files |
| Let my insurance company see a file | **Files** | **Share with insurer** |
| See who opened my record | **Files**, under Who opened your record | |
| Change my phone, password or insurance | **Profile** | |

**Money back.** Cancel at least 2 hours before the visit. Card, wallet and insurance payments go back at once. Cash is returned at the front desk.

**Insurance.** The administrator adds your policy first. Then you can choose the company and enter the policy number. A policy that is unknown, over, not started, or belongs to someone else is refused.

## Doctor

| I want to | Page | What to do |
|---|---|---|
| See today's visits | **Dashboard** or **Schedule** | |
| Finish a visit | **Schedule** | Open the visit, write what you found, add medicines if needed, and press **Finish visit** |
| Open a patient's record | **My patients** | Choose the patient. You can open only your own patients |
| Prescribe | The patient's record | **Prescribe** |
| Admit a patient | The patient's record | **Admit patient**. The front desk then reserves the room |
| Ask the insurer again after a rejected stay | The patient's record, under Hospital stays | **Ask insurer** |
| Discharge a patient | The patient's record | **Discharge**. The bed becomes free at once |
| Change working hours | **My hours** | Choose the days and times and press **Save hours**. Booked visits stay |

## Nurse

1. Open **Admitted patients** or **All patients**.
2. Press **Record vitals** next to the patient.
3. Enter the blood pressure, heart rate and temperature in °C, then press **Save vitals**.

Impossible values are refused, for example 98.6, which is Fahrenheit.

To add a test result or scan, open the patient's record and press **Add a file** (PDF, JPG or PNG, up to 10 MB). **Remove** deletes a file.

## Receptionist

| I want to | Page | What to press |
|---|---|---|
| Book for someone on the phone | **Front desk** | **Book a visit** |
| Create an account for a new person | **Patients** | **Create an account** |
| Take a payment | **Front desk** | **Take payment** |
| Confirm cash from a patient who chose cash | **Front desk** | **Cash received** |
| Take a payment for a hospital stay | **Front desk**, under Hospital stay billing | **Take payment**. A stay costs EGP 1,500 a day |
| Reserve a room | **Dashboard** or **Rooms** | **Reserve room** |
| Decide a cash refund | **Refunds** | **Approve refund** or **Reject** |
| Answer a visitor | **Messages** | Send an email, then press **Mark as answered** |

**Patients** shows names, contact details and emergency contacts. You do not see medical details or the name of the insurance company.

## Insurance officer

1. Open **Approvals**. Stays and prescriptions that wait for your company are at the top.
2. Press **Approve**, or **Reject** and write the reason. The decision is final.

**Members** lists the patients of your company. **Shared files** has the files that they shared with you.

## Administrator

| I want to | Page | What to do |
|---|---|---|
| Review a hospital stay | **Stay reviews** | **Approve**, or **Reject** with a reason. A review is final and does not replace the insurer's decision |
| Add or change a medicine | **Medicines** | **Add medicine** or **Edit**. A medicine that was prescribed cannot be deleted |
| Add an insurance company or a policy | **Insurance** | **Add company** or **Add policy**. The person must already be a patient |
| Add or remove a patient's file | **Patient files** | **Add a file** or **Remove**. You cannot open the files |
| Read a report | **Reports** | Choose the report and the dates. **Download CSV** opens in Excel |
| Correct a row | **Database** | Choose the table, then **Edit** |
| Add an employee | **Accounts** | **Add an employee** |
| Stop someone from signing in | **Accounts** | **Switch off** |

**Reset data** on the Accounts page deletes everything and adds the sample data again.

## Common messages

| Message | What to do |
|---|---|
| That time is no longer free | Someone booked it first. Choose another time |
| This policy is not registered for this patient or is not currently valid | Ask the administrator to add or check the policy |
| Insurance approval is required before paying for a hospital stay with insurance | Wait for the insurance company, or pay in another way |
| The old policy started or was used today, so it can be changed from tomorrow | Try again tomorrow |
| Too many attempts | Wait 10 minutes |
| Another record depends on this one | The row is in use, so it cannot be deleted |
