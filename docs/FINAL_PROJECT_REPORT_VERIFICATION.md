# Final project report — verification and reconciliation

**Project:** Nabda Hospital — Internal Medicine Clinic Management System  
**Verification date:** 26 December 2026  
**Repository:** https://github.com/nourdawoud/internal-medicine-clinic-management-system

## Final database structure

The final database contains **42 tables**:
- 36 core tables from `internal_medicine_schema_final.sql`
- 5 website tables from `website_additions.sql`
- 1 migration table, `admission_admin_review`, from `procedure_migration.sql`

The final schema has **4 views** and **61 triggers**. It has **18 distinct stored procedures**: 17 core procedures, with later scripts replacing selected definitions, plus the migration-only `sp_upgrade_admission_approval`.

The ERD and relational mapping committed to `main` are the versions that include the added website and migration entities.

## Test results — keep the two revisions separate

There are two SQL test-file revisions and their counts must not be conflated:

| Test source | Result | What it means |
|---|---:|---|
| ZIP/local revision | 116 cases, recorded as 116 passed | This is the result stated in the supplied project report for its 116-case test file. It is not the GitHub Actions result. |
| GitHub `main` revision | **93 assertions passed, 0 failed** | This is the SQL suite actually executed by the successful GitHub Actions workflow on the merged integration code. |

The latest GitHub Actions run on `main` completed successfully:
- Java backend Maven package build — passed (`-DskipTests`; not a Java unit-test run).
- Frontend JavaScript syntax check — passed.
- MySQL 8.0.46 schema installation and SQL rule suite — passed, 93/93.

[Latest GitHub Actions run](https://github.com/nourdawoud/internal-medicine-clinic-management-system/actions/runs/51863176258)

The supplied ZIP's design consistency checks were also run locally: ERD/mapping/SQL agreement and traceability-matrix consistency both passed (2 passed, 0 failed).

## Verification limits

- The ZIP's separate API/role/workflow test suite was not run through GitHub Actions.
- The backend Maven workflow uses `-DskipTests`; Java unit tests are therefore not claimed as passed.
- A full end-to-end smoke test against the deployed website and production database was not performed.
- The local 116-case result and GitHub's 93-assertion result refer to different test-file revisions.

## Final status

The repository's integration changes, schema diagrams, README corrections, and verification record are on `main`. The latest main-branch CI run is green. Do not describe the unrun API/workflow suite or a production smoke test as verified.
