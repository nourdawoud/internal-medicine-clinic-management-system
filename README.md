# Internal Medicine Clinic Management System

A database-backed Internal Medicine Clinic Management System developed using Flask, MySQL, HTML, CSS, and JavaScript.

## Backend setup

Requirements:
- Python 3.10 or newer
- MySQL 8.0.16 or newer

1. Create and activate a virtual environment.
2. Install dependencies with `pip install -r requirements.txt`.
3. Copy `.env.example` to `.env` and enter your local MySQL credentials. Never commit `.env`.
4. Run `internal_medicine_schema_final.sql` in MySQL Workbench to create the `im_clinic` database and its database objects.
5. Start the backend from the repository root with `python -m backend.run`.
6. Open `http://127.0.0.1:5000/api/health`. A successful response reports `status: ok` and `database: connected`.

The backend currently contains the Flask application factory, MySQL connection helper, and database health endpoint. Feature modules will be added incrementally.

## Database and design deliverables

- `internal_medicine_ERD.drawio`
- `internal_medicine_mapping.drawio`
- `internal_medicine_schema_final.sql`
- `mysql_test_cases_final.sql`
- `MYSQL_SETUP_AND_TEST_GUIDE.md`
