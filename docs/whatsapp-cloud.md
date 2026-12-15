# WhatsApp Cloud API and shared inbox

The dashboard supports one business number. The webhook accepts signed incoming messages, delivery events and template status changes. Staff can reply, send approved utility templates and leave encrypted internal notes.

## Shared inbox

- Platform administrators use `/admin/whatsapp`. Other authorized members use `/dashboard/whatsapp`. Add `?view=settings` for access settings.
- The visible inbox refreshes every ten seconds. Search and filters cover the loaded chats. Load more to search older chats. The interface loads up to 1,000 conversations and 2,000 recent items per conversation.
- New chat accepts an international number and opens a conversation without sending anything. Outside the reply window, contacts who opted in can receive approved templates. Blocking a chat prevents outgoing messages. Incoming webhooks continue to be recorded.
- Pins and unread flags are personal. Labels, country overrides and internal notes are shared. Phone numbers are masked by default. Only the Owner can reveal a number, which records an audit event.
- The details panel uses a unique active school account matching the phone or guardian phone. It shows current enrollments, payment state and classes in IST. Ambiguous matches stay unlinked.

## Deployment

1. Configure the server environment using the settings below. Keep secrets out of source control, browser code, logs and chat. Use separate test and production Meta apps and data stores.
2. The six WhatsApp SQL migrations cover access, messaging, inbox, automation, queries and push subscriptions. The configured remote database lacks Prisma migration history. Reconcile the existing schema before using a blanket migration deploy. For a new database, apply migrations in order. Regenerate Prisma Client during the build. Use UTC for PostgreSQL sessions.
3. Deploy the application to its HTTPS origin. In Meta, set the WhatsApp callback URL to `https://www.gandharvaschoolofmusic.com/api/webhooks/whatsapp` if that is the deployed origin. Use the same verify token in Meta and the server environment. Subscribe the app to the business account and the `messages` and `message_template_status_update` fields.
4. Sign in again as WhatsApp Owner or Admin, open WhatsApp, and choose **Check Meta access**. This performs a read-only phone ID lookup. It does not validate subscriptions or send permissions.
5. Use an authorized test sender to message the configured number and check the last incoming timestamp. A sample event for a different business or phone ID is ignored. Leave outbound delivery disabled until approved for that deployment.

## Server settings

| Variable | Source |
| --- | --- |
| WHATSAPP_GRAPH_VERSION | Supported Graph API version from the Meta app, including the leading v |
| WHATSAPP_BUSINESS_ACCOUNT_ID | Numeric WhatsApp Business Account ID |
| WHATSAPP_PHONE_NUMBER_ID | Numeric phone number ID from Meta |
| WHATSAPP_ACCESS_TOKEN | Server token with WhatsApp messaging, business management and phone metadata access |
| WHATSAPP_APP_SECRET | Meta app secret for verifying signed payloads |
| WHATSAPP_VERIFY_TOKEN | Random webhook challenge secret, at least 16 characters |
| WHATSAPP_DATA_KEY | Stable 32-byte encryption key encoded as 64 hex characters |
| WHATSAPP_SEND_ENABLED | Set to true to permit outbound messages. Defaults to false |
| WHATSAPP_AUTOMATION_ENABLED | Set to true to also permit scheduled sends. Defaults to false |
| WHATSAPP_FOLLOWUP_DAYS | Days to wait before a query needs attention, default 3 |
| WHATSAPP_OPEN_HOUR_IST | First working hour each day in IST, default 9 |
| WHATSAPP_CLOSE_HOUR_IST | End of the working day in IST, default 18 |
| WHATSAPP_VAPID_PUBLIC_KEY | Public application key for browser push |
| WHATSAPP_VAPID_PRIVATE_KEY | Matching private key, server only |
| CRON_SECRET | Random server secret used for the scheduler's Bearer authorization header |

Back up the data key securely. All instances reading the same database must use the same key. Changing it without migrating existing records breaks decryption, chat grouping and consent history. Never use the data key as the verify token.

## Templates and scheduled messages

Owners and Admins open `?view=automations` to sync templates, submit drafts and correct rejected templates. Sync again after Meta review. The picker supports approved body-only utility templates with consecutive numbered variables. Check the language, body and variable order before enabling each rule. Executives can preview and send eligible templates from the inbox. All template sends require an inbound START and respect STOP.

The Vercel schedule calls GET `/api/cron/whatsapp` every minute. Use a deployment supporting that frequency. With both flags enabled, each run processes up to 24 due jobs. Only explicit throttling receives automatic retries, with at most three attempts total. Investigate UNKNOWN jobs before sending manually.

- Class and trial reminders run within 30 minutes before the start for both student and teacher. Trial confirmations cover new allocations since activation, for up to 24 hours and before class starts. A trial request phone takes priority over the student phone. A missing student phone falls back to the guardian phone.
- An Owner or Admin supplies a CREATED payment reference and due date or an ACTIVE enrollment ID and expiry date. The school records have no authoritative dates for these reminders. Payment reminders link to billing history. The scheduler checks eligibility again before sending.
- Notices run from 9 am until midnight IST on the due date or seven days before expiry. Changing a date replaces a pending notice. Disabling a rule cancels pending jobs for it.

## Queries and reports

- Open `?view=queries` to manage leads. New inbound conversations without a matching active student, guardian or teacher create one query per chat. Consent keywords, reactions, system messages and unsupported events alone do not create queries. Older conversations are not backfilled. Add course and country details if missing.
- Executives can claim unassigned leads and transfer their own. Owners and Admins can reassign across the team. Follow-up dates are internal reminders. The stage and due list are recalculated on page load. An explicit follow-up time overrides the default.
- Requesting a trial creates a pending school trial. Existing student emails require the matching student or guardian phone. Creating a new student requires platform administrator access. The board shows pending requests under Trial booked and displays the school status until the trial is completed or closed.
- A platform administrator opens the enrollment planner from the query and saves a new enrollment. This creates the WhatsApp package and records the owner, purchase time, session identifiers and teacher history. Its default start is seven days later. Owners and Admins set its actual start and expiry dates on the purchased card. These dates do not change scheduled lessons or schedule messages. Lesson IDs and package session IDs are separate. Conversion measures enrollment, not payment settlement.
- Open `?view=reports` to review a seven-day, thirty-day or custom range of up to 366 days in IST. Only Owners and Admins receive the team view and CSV/PDF controls. PDF uses Helvetica and substitutes unsupported characters. Use CSV for multilingual names.
- Messages handled counts accepted staff sends. Each chat contributes at most one first response per period, using elapsed working time after the first eligible incoming message. Conversion uses queries created in the period and their current outcomes. Delivery and read rates use receipts for accepted automatic sends.

## Mobile and notifications

- At widths up to 960 px the five tabs open Chats, Queries, Classes, Reports and More. Tap a conversation header or the three-dot button to open details. The Classes list uses the selected IST date and shows lessons linked to an existing WhatsApp conversation through a student, guardian or trial phone.
- The WhatsApp pages link to a standalone web app manifest. The notification worker is scoped to `/whatsapp-alerts/` and does not cache conversations or intercept application requests.
- Generate a dedicated VAPID pair for each environment using `npx web-push generate-vapid-keys` in a private terminal. Store the pair securely. Keep it stable across deployments. Changing keys may require users to unsubscribe and subscribe again.
- Open More or Settings over HTTPS. Select new messages, unassigned queries or both and save. Grant notification access only on trusted devices. To disable alerts clear both options and save. Preferences apply to the current staff member and browser. A device subscription can belong to one account at a time. Disable notifications before signing out on a shared device.
- Alerts are best effort after durable webhook processing. They contain no conversation text, contact names or phone numbers. Webhook retries do not send duplicate alerts. Staff access removal deletes subscriptions. Membership version changes invalidate existing subscriptions. Ordinary browser sign-out does not revoke device permission.
- For deployment testing, opt in on a test account, receive a test message from an authorized sender, verify the notification opens the intended view, then turn alerts off. Test on each target mobile browser.

## Operational checks

- GET returns the challenge only when configuration and verification succeed. POST validates the raw request before parsing. An unavailable database returns 503 so delivery can be retried. Successful duplicate events are ignored.
- Incoming payloads are encrypted with AES-256-GCM. Message and receipt metadata are indexed separately. Media references are retained inside encrypted payloads. Media files are not downloaded.
- The reply action accepts a chat key, text and a unique request UUID per user intent. Reuse the UUID on retries. STOP blocks replies until START. The reply window closes 24 hours after the last eligible inbound message.
- ACCEPTED means Meta supplied a message ID. Use receipts for actual delivery. Investigate UNKNOWN, UNCONFIRMED or stale SENDING records before resending. The service does not automatically repeat ambiguous requests.
- Run `npx tsx scripts/test-whatsapp-cloud.ts` and `npx tsx scripts/test-whatsapp-access.ts` for isolated checks. These use in-memory PostgreSQL and simulated Meta calls.

See [Meta’s text message example](https://www.postman.com/meta/whatsapp-business-platform/request/8gvd47s/send-text-message) and [webhook setup](https://developers.facebook.com/docs/graph-api/webhooks/getting-started).
