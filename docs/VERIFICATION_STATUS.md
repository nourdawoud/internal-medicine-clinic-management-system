# Verification status

Last verified: 26 December 2026.

## GitHub Actions evidence

The integration branch was merged into `main` after its required workflow completed successfully.

- Java backend: Maven package build passed. The workflow uses `-DskipTests`; this is a build check, not a Java unit-test run.
- Frontend: JavaScript syntax check passed.
- Database: MySQL 8.0.46 schema installation, website additions, procedure migration, and SQL rule suite passed.
- SQL result on the merged integration commit: **93 assertions passed, 0 failed**.

Workflow run: https://github.com/nourdawoud/internal-medicine-clinic-management-system/actions/runs/51862445957

## Additional design validation

The uploaded completed ZIP's design consistency test was run locally on 26 December 2026:

- ERD, relational mapping, and SQL agreement: passed.
- Traceability matrix consistency: passed.

Result: **2 passed, 0 failed**.

## What these checks do not establish

- The GitHub workflow on the merged integration commit contains three jobs. It does not run the ZIP's separate API/workflow test suite.
- The backend has no Java `src/test` files in the reviewed ZIP.
- A full live end-to-end test against the deployed website and production database has not been performed here.
- The DOCX report and ZIP documentation contain historical test counts from different revisions. Use the 93/93 SQL result above for the GitHub-verified integration commit; do not present 116 SQL cases or 148 API/workflow/design cases as GitHub-verified.

## Release rule

Do not describe unexecuted API, role, workflow, or production smoke tests as passed. Keep the known limitations visible until those tests are run against the final deployed application.
