# Trial feedback

Teachers open **Completed** on their dashboard and select **Add trial feedback** for an ended trial. A pending-feedback reminder links to that tab. The form asks for student level, a published course, one or two classes per week, interest in continuing, and an optional note of at most 150 characters. The requested 24-hour deadline is displayed; late submissions remain possible.

Submissions are immutable and unique per lesson. The server checks the authenticated teacher's ownership, trial source, session timing/status, selected course, and every form field. Teacher and student identities come from the lesson. Submitted course titles are preserved if a course is renamed or deleted.

Admins open **Trial bookings → Feedback** to see all assessments, search teacher/student/course/reference, and filter interest. Every active admin receives a portal notification. Students receive neither feedback content nor notifications; teachers receive only submission status after saving. Assessment data is stored separately from lesson fields, and the admin page authorizes the role before querying it.

Teacher and student trial cards display their respective important instructions above the room-entry button. Student instructions include the admission/payment confirmation note.

## Database

`20261130090000_trial_feedback` adds the `TrialFeedback` table, its unique lesson constraint, validation checks, indexes, and foreign keys. Apply it before deploying the application. It does not change existing lesson or CRM notes.

For a database already managed by Prisma migrations, use the normal migration deployment workflow. The configured existing database has no `_prisma_migrations` history; only this new SQL file was applied using `prisma db execute --file prisma/migrations/20261130090000_trial_feedback/migration.sql`. Do not replay the initial migration against that existing database without first baselining its migration history.

## Verification

- `node scripts/trial-feedback-check.mjs`: actual server actions with isolated database/auth boundaries; role and ownership checks, session eligibility, field validation, course availability, duplicate retries, admin notification recipients, and transaction rollback.
- `node scripts/trial-feedback-browser-check.mjs`: real dashboard/form/list components with simulated server actions; required fields, loading errors/retry, save errors/retry, submission state, role-specific instructions, admin filters, and desktop/mobile dialog bounds. Requires local Chrome (or `CHROME_PATH`).
- TypeScript, focused ESLint, and `next build --webpack` passed. The initial sandboxed Turbopack build could not fetch Google Fonts.

The checks do not submit sample feedback or send notifications to real users.
