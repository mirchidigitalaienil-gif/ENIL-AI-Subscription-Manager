# Enil AI — Subscription Detail Manager

Enil AI tracks subscriptions, approvals, in-house applications, seat assignments, billing documents and spend in a shared PostgreSQL database.

## Start locally

Use Node.js 24 or later. From D:\enil-ai run npm.cmd ci once, set DATABASE_URL to a PostgreSQL database (for example postgresql://enil:password@127.0.0.1:5432/enil), then npm.cmd start. Open http://127.0.0.1:4173. Create the first administrator on initial local launch. Add departments in Teams, then assign yourself or another owner to a department in Users. Add subscriptions under Subscriptions.

Tables are created on first start. To bring over an older SQLite workspace, see docs/postgres-migration.md. For tests, set TEST_DATABASE_URL to a throwaway PostgreSQL server whose user may create databases, then run npm.cmd test.

## Billing documents

Open Billing documents, choose Upload document and select the subscription, or open Invoices & receipts under a subscription. Upload an invoice or payment receipt as PDF, PNG or JPEG, up to 10 MB each. Multiple files per subscription are supported. Billing documents lets authorized users search by subscription, team, file name, document type or uploader. View opens the original in another tab. Download saves a copy.

Create a Finance account in Users and set a password. Signing in with this account opens the read-only billing library. Files are stored in PostgreSQL, included in database backups and deleted with the parent subscription.

## Access

- Admin manages subscriptions, documents, users, applications, teams, allocations and settings. Another administrator must review approval requests. Create two sign-in-enabled admins for administrator requests.
- Team Lead can edit owned subscriptions, applications and their own team’s licenses within allocated capacity. Member tools lists individual activity and assignments. Team leads can upload and access documents for subscriptions owned by their team.
- Finance can search, view and download billing documents across departments.
- Company Head has read-only access and exclusive access to the consolidated Team usage dashboard with costs, allocations, recent use and idle seats.
- Viewer reads workspace records and exports reports. Company Head and Viewer accounts have no billing document access. Users can dismiss their own notifications.

## Excel import

Admins can upload .xlsx files in Excel import or use the optional template. Review suggested matches on each tab, select the header row and date order, skip unrelated tabs and enter fallbacks. Preview data, expand rows to correct values or uncheck them, then Check rows and Confirm import. Checks roll back all changes. Formula cells require cached results. The import creates records in one transaction. Reference teams by name, users by email and subscriptions by tool, plan and owner email. Edit existing records in the dashboard. Set passwords for imported accounts individually.

## Reporting and reminders

Dates use YYYY-MM-DD in the workspace timezone. Audit timestamps are stored in UTC. The running process checks renewal, expiry and approval-end reminders every minute. An assigned active license occupies a seat. Update the last active date from vendor records. Licenses with no recorded date or at least 30 days of inactivity are idle. Utilization below 50% is flagged.

Monthly run rate divides annual costs by twelve. Spending trends reconstruct scheduled charges from billing terms, with the current month shown to date. Active user costs use distinct recently active people. Per-user cycle costs divide cycle price by active assignments. Team costs follow allocations and charge unallocated shares to the owner department. Reports group currencies separately. Use UTF-8 CSV to preserve scripts outside the PDF font’s Latin character set.

## Hosted deployment

Set ADMIN_EMAIL and ADMIN_PASSWORD for the first launch on an empty database. Use a unique 12–128 character password. Supervise Node behind an HTTPS reverse proxy, set APP_ORIGIN to the public origin and SECURE_COOKIES=1. HOST and PORT default to 127.0.0.1 and 4173. Set DATABASE_URL and schedule pg_dump backups. compose.yaml runs the app and PostgreSQL in separate containers. Run one app instance only. APP_TIMEZONE defaults to UTC for a new workspace. Change an existing timezone in Settings.

## Data model

| Entity | Fields |
| --- | --- |
| Department | id, name, color |
| User | id, name, email, teamId, workspace role, optional password hash |
| Subscription | id, name, vendor, plan, ownerId, teamId, startDate, endDate, renewalDate, billingCycle, cost, currency, seats, status, createdAt, updatedAt. Term costs and seat statistics are computed. |
| Billing document | id, subscriptionId, kind, filename, mime, content, uploadedBy, uploadedAt |
| Approval | id, subscriptionId, requesterId, reviewerId, startDate, endDate, status, requestComments, reviewComments, requestedAt, reviewedAt |
| In-house application | id, name, features, teamId, ownerId, status |
| Allocation | subscriptionId, teamId, seats |
| License | subscriptionId, userId, role, status, lastActive, subscriptionEmail |
| Reminder | id, subscriptionId, kind, targetDate, leadDays, dueDate, status, sentAt, closed |
| Dismissal | userId, reminderId, dismissedAt |
| Setting | key, value for timezone, reminder lead times and database mode |
| Session | hashed token, userId, expiresAt |

## Source files

- server.mjs handles authentication, permissions, API routes, files and scheduling.
- store.mjs contains the PostgreSQL tables, transactions and test fixtures; db.mjs and db-worker.mjs run the queries.
- workbook.mjs handles Excel templates and parsing. report.mjs generates CSV and PDF exports.
- public/shared.mjs contains billing, status and date calculations.
- public/index.html, public/style.css and public/app.mjs provide the browser interface.
- test.mjs covers calendar logic and API workflows.


## Assigning members

In Teams, use Edit team to select users to move into that department. In Users, check multiple names and choose Assign selected to set a department, add a tool, or do both. Listed records indicate a tool association. Active assignments occupy purchased seats. Existing active assignments stay active. Subscription emails can be shared and can differ by tool. Edit them under Assigned users for a subscription. Member accounts have read-only access to their own tool assignments. Team Lead is the displayed name for the stored Manager role.
