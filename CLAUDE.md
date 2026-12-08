# GatiVidhi — end-to-end home interior workflow

GatiVidhi is the project-tracking app of **Tanika Associates** (an interior design firm). One
mobile-first app serves three roles that share a single backend:

| Role | Route prefix | What they do |
|------|--------------|--------------|
| **Team** (owner / manager / designer) | `/admin/*` | Creates clients & projects, plans tasks, posts daily updates, requests approvals, sends quotations, tracks payments + invoices, chats with clients, manages workers, materials, templates, AR models, reports. Designers only see the projects they are assigned to (see "Team accounts") |
| **Client** (homeowner) | `/user/*` | Follows their single project: dashboard, daily updates, gallery, progress, approvals, quotations (accept / request changes), payments with invoices + receipts, weekly AI reports, design PDF + 3D/AR, tickets, chat with the team, AI chatbot |
| **Worker** (site staff) | `/worker/*` | Submits daily site photos/videos for the project they are assigned to |

The former browser-only admin panel (`admin-desktop/`) was removed; the mobile app's `/admin/*`
screens are the only admin UI.

## Repository layout

```
interior-backend/     Express 5 + MongoDB (Mongoose 8) + Socket.IO API      → port 3000
  app.js              entry: env check, middleware, rate limits, routes, error handler
  config/             env.js (required vars, CORS origins), mongoose, cloudinary, nodemailer, socketio, gemini
  controllers/        one file per resource (user, admin, worker, project, update, task, approval, payment, …)
  middlewares/        requireRole.js + admin/user/workerAuthentification.js (thin wrappers)
  models/             Mongoose schemas (see "Data model")
  routes/             one router per resource, mounted at /<resource>
  utils/              authTokens, teamAccess, notify, push, pdfDocuments + officeDocuments (PDF/Excel/Word), documentNumbers, cloudinary, otpStore, projectCleanup, …
  assets/fonts/       Poppins (OFL) — used by the PDF documents (has the ₹ glyph)
  cron/emailCron.js   Monday 09:00 weekly AI report + email
  views/emails/*.ejs  email templates (layout + credentials, OTP, welcome, approval, payment reminder, report, quotation)
  scripts/checkSyntax.js   `npm run check`
interiro-frontend/    React 19 + Vite 7 + Tailwind 4 SPA, wrapped by Capacitor 8 for Android/iOS
  src/App.jsx         all routes (HashRouter, lazy-loaded pages)
  src/lib/http.js     global axios setup: credentials + 401 → login redirect, errorMessage()
  src/lib/socket.js   createSocket(namespace, role)
  src/lib/push.js     push notifications (web push via public/sw.js, native via Capacitor/FCM)
  src/lib/adminMe.js  useAdminMe(): logged-in team member + role permissions
  src/context/        PopCard (top banner), AdminMsg / ClientMsg (unread chat badges)
  src/components/admin|client|common, src/worker/   pages
  src/templates/      shared UI pieces (navbars, cards, dropdown, PDF viewer, sheets)
  src/Portals/        full-screen overlays (notifications, image viewer, toast)
  android/, ios/      Capacitor native projects (appId com.tanika.interior)
```
Note the folder name is spelled `interiro-frontend` (sic) — keep it; scripts and Capacitor paths use it.

## Commands

```bash
# Backend (needs interior-backend/.env — copy .env.example)
cd interior-backend
npm install
npm run dev        # nodemon
npm start
npm run check      # syntax-check every file + load every router (no DB needed)

# Frontend
cd interiro-frontend
npm install
npm run dev        # http://localhost:5173, proxies API prefixes to localhost:3000 (override: API_PROXY_TARGET)
npm run lint       # must stay at 0 errors (warnings are the existing mount-only useEffect pattern)
npm run build      # needs VITE_API_URL for production (see .env.production.example)
npm run build:mobile && npm run open:android
```
Android builds (no Android Studio needed): `.env.production` must set `VITE_API_URL`; Gradle needs **JDK 21**
(`JAVA_HOME=~/.jdks/jbr-21.*` on this machine; JDK 18 is too old, Android Studio's bundled JDK 25 is too new for Gradle 8.14)
and `android/local.properties` with `sdk.dir`. Then `npm run build:mobile` and in `android/`:
`./gradlew assembleDebug` (test APK), `./gradlew bundleRelease` (Play Store `.aab`), `./gradlew assembleRelease` (signed APK).
Release signing reads `android/keystore.properties` (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`); it and
`*.jks` are git-ignored, and without it release builds come out unsigned. Losing the upload key means asking Google
Play support for an upload-key reset, so it must be backed up outside the repo.
Backend tests: `npm test` = `check` + `test:e2e` (real server against an in-memory MongoDB, all external
services blanked — safe anywhere). `npm run test:integration` exercises the REAL services from `.env`
(Atlas, Cloudinary, Brevo, Gemini) on an isolated, auto-dropped database (`INTEGRATION_MONGOURL=memory`
tests the other services with an in-memory DB instead); emails go only to plus-addresses
of `ADMIN_EMAIL`; uploads are deleted and verified gone. Before finishing a change run `npm test`
(backend) and `npm run lint && npm run build` (frontend).

## Environment (backend)

Required (server exits with a clear message if missing): `MONGOURL`, `ADMIN_EMAIL`, `ADMIN_SECRET`,
`USER_JWT_SECRET`, `ADMIN_JWT_SECRET`, `WORKER_JWT_SECRET`.
Optional — features degrade with a warning: `CLOUDINARY_*` (uploads), `SMTP_USER`/`SMTP_PASS_KEY`/`SMTP_FROM`
(Brevo email; without them `sendEmail` fails fast), `AI_API_KEY`/`GEMINI_MODEL` (chatbot + reports), `GEMINI_IMAGE_MODEL`/`GEMINI_IMAGE_FALLBACK_MODEL` (AI Aspiration), `CLIENT_APP_URL` (links in emails),
`VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`/`VAPID_SUBJECT` (web push), `FIREBASE_SERVICE_ACCOUNT` (native app push),
document settings `COMPANY_GSTIN`, `COMPANY_LOGO_URL`, `PAYMENT_DETAILS`, `QUOTATION_TERMS`, `INVOICE_NOTE`,
`DEFAULT_TAX_PERCENT`, `QUOTATION_VALID_DAYS`, `QUOTATION_PREFIX`/`INVOICE_PREFIX`/`RECEIPT_PREFIX`
(multi-line values use `|` between lines), `CORS_ORIGINS` (extra origins, comma separated),
`TRUST_PROXY` (default 1 = behind a PaaS proxy), `PORT`.
The studio owner's account is created on first boot from `ADMIN_EMAIL`/`ADMIN_SECRET` (`utils/adminSeederScript.js`)
and is always an owner; every other team member is invited from the Team screen.

Frontend: `VITE_API_URL` (full API URL). Leave it unset in dev to use the Vite proxy.
`VITE_NATIVE_PUSH=true` only once `android/app/google-services.json` exists (see "Push notifications").

## White-label branding (product is sold to multiple interior firms)

One deployment = one firm. Never hard-code a company name; use the brand config.
- Backend `config/brand.js` ← `COMPANY_NAME`, `COMPANY_TAGLINE`, `APP_NAME`, `BRAND_COLOR`, `SUPPORT_EMAIL/PHONE`,
  `COMPANY_ADDRESS`, `COMPANY_WEBSITE`, `CLIENT_APP_URL` (used by emails, AI prompts, welcome texts; `brand.appLink(route)`).
- Frontend `src/brand.js` ← `VITE_APP_NAME`, `VITE_COMPANY_NAME`, `VITE_APP_TAGLINE`, `VITE_BRAND_COLOR`,
  `VITE_ASSISTANT_NAME`, `VITE_SUPPORT_PHONE/EMAIL`. `vite.config.js`'s brand plugin fills `%APP_NAME%` etc. in
  `index.html` and generates `manifest.webmanifest`. Capacitor `appId`/`appName` must be edited per firm by hand.
- Emails: `views/emails/<name>.ejs` content blocks rendered inside `views/emails/layout.ejs` via
  `sendEmail(user, '<name>')`; templates get `{ user, brand, ui }` (`ui.button/details/code/note/...`, inline styles).

## Backend architecture

**Auth** — three independent JWT cookies: `token` (client), `admintoken`, `workertoken`, each signed
with its own secret, 30 days (`SESSION_DAYS`), `httpOnly; Secure; SameSite=None` (API and app are on different origins).
All cookie/JWT logic lives in `utils/authTokens.js`; routes use `requireRole('user'|'admin'|'worker')`
via the `*Authentification.js` wrappers, which put the payload on `req.user` / `req.admin` / `req.worker`.
- Any auth failure (no cookie, expired, revoked) is **401**; the frontend relies on that to redirect.
- Logout blacklists the token (`blacklisttoken` collection) until the token's own expiry (`expiresAt` TTL index;
  the old 1-day `createdAt` TTL index may still exist in older databases and only affects old rows).
- Admin tokens must belong to an existing team member: `verifyRoleToken('admin')` loads the `admin` document on
  every request and puts `{ _id, email, name, teamRole, isPrimaryOwner }` on `req.admin`. Removing a member ends
  their sessions immediately; a role change applies on the next request. The `ADMIN_EMAIL` account is always an owner.
- Emails are normalised to lowercase on create/login.
- OTP password reset/change uses `utils/otpStore.js` (in memory, 10 min TTL, 5 attempts, one store per role).
- Rate limits (per role, per IP, 15 min): 10 *failed* logins; 10 forgot/reset requests.

**Team accounts** (`utils/teamAccess.js`) — roles and what they may do (`CAPABILITIES`):

| Role | Projects | Clients/projects create+delete | Workers | Payments, spendings, invoices | Team |
|------|----------|---------------------------------|---------|-------------------------------|------|
| owner | all | yes | yes | yes | manage |
| manager | all | yes | yes | yes | view |
| designer | only where `project.team` contains them | no | sees workers on their projects | no | no |

Routes guard features with `requireCapability('finance' | 'manageClients' | 'manageWorkers' | 'manageTeam' | 'allProjects')`
and single projects with `requireProjectAccess(resolver)` — resolvers `fromRequest('body','projectId')`,
`fromDocument(model,'params','id')`, `fromClient(...)`, `fromProjectName(...)` (put it *after* multer on multipart
routes, the body is empty before). List endpoints narrow their queries with `await projectScope(req.admin, field)`.
**Every new admin endpoint must use one of these**, otherwise designers see other projects. Notes are personal
(`note.adminId`). Team management: `GET/POST /admin/team`, `PATCH /admin/team/:id` (`teamRole`, `projectIds`),
`POST /admin/team/:id/reset-password`, `DELETE /admin/team/:id`; invitations email a temporary password, or return
it as `temporaryPassword` when email is not configured/fails. In the app, `useAdminMe()` hides menu items and
buttons the role can't use (the API enforces the same rules).

**Ownership** — client endpoints never trust ids from the request for authorization: they resolve
`req.user.email → user → project` and check the resource belongs to that project (approvals, task list,
AR designs, notifications). Workers may only post updates to their `assignedProjectId`.

**Sockets** (`config/socketio.js`) — authenticated from the same cookies during the handshake; clients
must connect with `withCredentials: true` (use `createSocket` on the frontend). `auth.role` only selects
*which* cookie to verify; identity is always derived server-side.
- default namespace: AI chatbot for clients (`question` → `answer`), messages persisted in `chatmessage`.
- `/dm`: client ⇄ admin chat. Clients auto-join `room:<clientId>`; only admins may `dm:join` a room.
  `dm:message` (full message) goes to the room, `dm:notify` (summary incl. client/project name) to `admin-broadcast`
  (owners/managers) and `team:<projectId>` (designers on that project). Designers can only join/send in conversations
  of their projects. Listeners are attached synchronously in `connection` (async work must not delay them).
  Messages can carry `updateRef`, `approvalRef`, `ticketRef` and up to 5 image URLs (uploaded first via `POST /chat/dm/upload`).

**Uploads** — multer memory storage (`config/multer.js`, 200 MB, images/videos/PDF/GLB) → `utils/cloudinary.js`:
`uploadMediaFiles(files, folder)` streams to Cloudinary under `gatividhi/<folder>` with unique ids,
`uploadRawFile(file, folder, ext)` for PDF/GLB, `deleteCloudinaryUrls(urls)` (handles image/video/raw).
Never build `public_id`s from `Date.now()` alone — parallel uploads collide and overwrite each other.

**Email** — `utils/emailNotification.js#sendEmail(user, templateName)` renders `views/emails/<templateName>.ejs`
in the branded layout and sends via Brevo (`SMTP_FROM` must be a verified sender).
It throws on failure: either `await` it inside try/catch, or call it fire-and-forget **with `.catch()`**
(an unhandled rejection crashes Node). Side-effect emails (credentials, welcome, approval) don't block responses.

**Notifications** (`utils/notify.js`) — the single place that decides who hears about what:
`notifyClient(projectId, type, message)` (in-app notification on the project + push to the client; `type` picks the
deep link), `notifyTeam(projectId, { title, body, url, tag })` (push to owners, managers and the project's designers),
`notifyWorker(workerId, message)`. Use these instead of `$push`-ing into `notifications` by hand.
Push and in-app stay in step: every push carries a tag `<role>:<key>` and the in-app entry stores `<key>`.
Team pushes are also saved as **activity** (`adminnotification`, 30-day TTL; "Recent activity" in the admin bell,
`GET /admin/notifications` → `activity`, `DELETE /admin/notifications/activity/:id`, `POST .../activity/clear`) unless the
panel already lists the event (tickets, approval responses, chat → `inApp: false`). Tapping a push calls
`POST /push/seen {role, tag}` (`markSeen`: removes/marks read the matching in-app entries; `approval-<id>` marks that
response seen). In the app (`lib/push.js`): `onNotificationsChanged(reload)` re-loads a bell when a push arrives or the
app returns to the foreground, `clearSystemNotifications(role, keys?)` removes the matching phone/browser notifications
when they are dismissed in the app. Native pushes also show while the app is open (`presentationOptions`).

**Push notifications** (`utils/push.js`, `routes/pushRoute.js`) — `pushsubscription` rows per device *and* role.
Web push (browsers / installed PWA) via VAPID keys; native app push via FCM HTTP v1 (service-account JWT signed with
`jsonwebtoken`, no Firebase SDK). `GET /push/config` (public), `POST /push/subscribe {role, subscription|token}`
(the role's cookie proves identity), `POST /push/unsubscribe` (no login, called on logout), `POST /push/test`.
Dead subscriptions (404/410, `UNREGISTERED`) are deleted automatically. Chat messages push only to the side that
is not currently in the conversation. Frontend: `src/lib/push.js` + `public/sw.js` (no fetch handler — nothing is
cached), `PushPrompt` on dashboards and `PushSettings` on profile pages (`components/common/PushControls.jsx`).
Native push needs `VITE_NATIVE_PUSH=true` **and** `android/app/google-services.json`; without the file the app would
crash on register, so the flag defaults to off.

**Quotations & documents** — `quotation` model (line items with room, qty, unit, rate; discount; GST %; totals are
always computed server-side in `pre('validate')`). Life cycle draft → sent → accepted | rejected; changing a sent or
declined quotation creates a *revision* (same `number`, `revision+1`), sending it marks older ones `superseded`;
accepted quotations are locked; sending refuses past validity dates, clients cannot accept expired ones.
Numbers come from `utils/documentNumbers.js` (`QT/26-27/0001`, per Indian financial year, atomic `counter` docs).
`utils/pdfDocuments.js` renders branded A4 PDFs with pdfkit: quotations (grouped by room, amount in words,
terms, DRAFT/REVISED/DECLINED stamps) and per-installment invoices / payment receipts (receipt number issued when
an installment is marked paid, invoice number on first download; both stored on the installment, never reused).
Team: `/quotation/*`; client: `/quotation/my`, `/quotation/my/:id/pdf|accept|decline`; documents:
`/payment/document/:planId/:installmentId` (finance roles), `/payment/my/document/:installmentId` (client).
**Export formats**: every document endpoint takes `?format=pdf|xlsx|docx` (default pdf; unknown → 400). Each
document is described once (`describeQuotation` / `describeInstallment` in `pdfDocuments.js`: meta, parties,
columns, rows with raw `values`, totals, blocks, stamp) and drawn by `renderPdf` or by `renderXlsx` / `renderDocx`
in `utils/officeDocuments.js` (exceljs / docx) — change a document's content in the describe function, not in a
renderer. Excel keeps amounts as numbers with an Indian-grouped ₹ format. PDFs are sent inline, Excel/Word as attachments.
The app shows PDFs with `components/common/DocumentViewer.jsx` (credentialed fetch). Its Download/Export menu offers
PDF, Excel and Word: a browser download on the web, and in the native app the file is written to the cache
(`@capacitor/filesystem`) and handed to the share sheet (`@capacitor/share`).
Pickers use `components/common/AnimatedDropdown.jsx` (the app's own dropdown) instead of a native `<select>`, which
opens the phone's system picker.
An accepted quotation's "Payment plan" button opens Payments with the total pre-filled.

**AI** (`config/gemini.js`, lazy client; `GEMINI_MODEL` default `gemini-3.5-flash`, retries 429/5xx and falls back to
`GEMINI_FALLBACK_MODEL` = `gemini-flash-latest` when the main model is retired/overloaded) — `generateReply` for the chatbot (project data in the system
prompt, last 6 turns of history) and `generateReport`. `utils/aiReportGeneration.js`:
`createReport(projectId, { force })` returns `{ text }` or `{ skipped: reason }`; `publishReport` saves it
and notifies the client. The cron runs without `force` (once per ISO week, only if there were updates);
the admin's "Generate report" uses `force` (falls back to the last 7 days of updates).

**AI Aspiration** (`/ai-image`, `controllers/aiImage.controller.js`, page `/admin/ai-aspiration`) — firm-wide library of
AI interior images. `POST /ai-image/generate {prompt, category, style, baseImageId?, spaceImage?}` returns a base64 preview only
(`generateInteriorImage` in `config/gemini.js`, `GEMINI_IMAGE_MODEL` → `GEMINI_IMAGE_FALLBACK_MODEL`; with `baseImageId`
it edits that image; with `spaceImage` — an optional data-URL photo of the client's empty space, shrunk to 1536 px in the
app — it designs that exact room, keeping its architecture and camera angle); `POST /ai-image` saves it to Cloudinary (`gatividhi/ai-aspiration`) with a category from
`AI_IMAGE_CATEGORIES`; `PATCH /ai-image/:id` (title, category, prompt, or a new `image`), `DELETE /ai-image/:id`.
Every team role may view, generate and save; owners/managers manage every image, designers only their own.
`/ai-image` has a 12 MB JSON limit (base64 images) and `/generate` is rate limited (30 per 15 min per IP).
Image models need billing on the Gemini key: on the Free Tier the quota is 0 (`isNoQuota`), which `/generate` reports as 503.

**Profile photos** (`utils/avatar.js`) — `avatarUrl` on `user`, `admin` and `worker`. `POST /user|admin|worker/avatar`
(multipart `avatar`, JPEG/PNG/WebP ≤ 5 MB → Cloudinary `gatividhi/avatars`, 400×400 face crop, old photo deleted) and
`DELETE /<role>/avatar`. Deleting a client, worker or team member deletes their photo. App: `components/common/Avatar.jsx`
(`Avatar` shows the photo or initials; `AvatarPicker` on the profile pages shrinks the photo to 1024 px before upload);
dashboards show it next to the greeting, the admin menu next to the name.

**Errors** — controllers answer with plain text (`res.send('…')`) or `{ message }`; the frontend's
`errorMessage(err)` handles both. Multer errors become 400s in the global error handler.

## Data model (Mongoose, `interior-backend/models`)

- `user` (client), `admin` (team member: `teamRole` owner | manager | designer, `lastLoginAt`), `worker`
  (`assignedProjectId`, `assignedClientId`, embedded `notifications`).
- `project` — **exactly one per client** (enforced in `projectCreateController`; the whole client side
  uses `projectModel.findOne({ clientId })`). `projectName` is unique and is also used as a lookup key
  (`POST /update/create` takes `projectName`). Holds embedded client `notifications[]` (`type`: update | task |
  ticket | report | approval | payment | quotation), specs (`squareFeet`, `totalRooms`), `designPdfUrl`, `modelGlbUrl`,
  `status` (ongoing | on-hold | completed | cancelled) and `team[]` (admin ids of the designers/managers on it).
  Marking a project completed deletes its chat history.
- `dailyupdate` (`updateModel`) — admin-posted update: images, videos, workDone/workLeft/notes, `task`, `activeRooms`.
- `workerupdate` — worker submission; admin reviews it in Daily Update ("use" copies photos into the form, "retake" notifies the worker).
- `tasklist` — one per project, ordered `tasks[{ name, status, date }]`. `date` = when the task entered its
  current status and is preserved across saves; "overdue/due tasks" on the admin side means *started but not completed*.
  Only newly completed tasks notify the client. Task templates: 6 built-ins in `template.controller.js` + custom `template` docs.
- `approval` — admin request (title, priority, images, note) → client approves/rejects once; `projectName` is denormalised.
- `payment` — one plan per project with `installments[]` (+ `invoiceNumber`, `receiptNumber`; client view:
  `GET /payment/my` → `/user/payments`; creating a plan and marking an installment paid notify the client);
  `spending` — expense log (kept when a project is deleted).
- `quotation` (see above), `counter` (document number sequences), `pushsubscription` (push devices per role),
  `adminnotification` (team activity feed, see Notifications).
- `report` (weekly AI summary, `PublishedDate`), `comment` (= support **ticket**), `directmessage`, `chatmessage` (AI),
  `ardesign` (GLB per project), `aiimage` (AI Aspiration library: title, category, prompt, style, imageUrl, createdBy), `material`, `note` (personal todo of one team member, `adminId`), `blacklist`.
- `design` is legacy (no routes); kept only so old data is cleaned up on delete.

Deleting a project or a client goes through `utils/projectCleanup.js#deleteProjectCascade`, which removes
every related collection and Cloudinary asset and unassigns workers. Use it for any new delete path.

## Frontend architecture

- **Staying signed in**: `lib/session.js` — login pages call `useResumeSession(role)` and skip to the dashboard when
  the cookie is still valid; the home page uses `useResumeSession('last')` (role remembered by `rememberRole` on login).
  `MainActivity.onPause` flushes the WebView cookie store so a login survives the app being killed.
- **Routing**: `HashRouter` (required for Capacitor's file-based webview). Because of that,
  `window.location.pathname` is always `/` — use `useLocation()` or `currentRoute()` from `lib/http.js`.
  Every page is `React.lazy`-loaded in `App.jsx`; unknown routes redirect to `/`.
- **HTTP**: plain `axios` with `${API_BASE}/...`; `lib/http.js` (imported in `main.jsx`) sets
  `withCredentials` globally and turns any 401 into a redirect to the login page of the current section.
  Pages therefore don't need their own auth checks. Use `errorMessage(error, fallback)` for user-facing errors.
- **Adding an API route prefix** → also add it to `API_PREFIXES` in `interiro-frontend/vite.config.js` (dev proxy).
- **Feedback UI**: `usePopcard().showPopcard(msg, ok, ms)` shows the top banner; with a duration it's a timed
  toast and is shown for both success (`ok=true`) and errors (`ok=false`); `showPopcard('', false)` hides it.
  Several admin pages instead use a local bottom `Toast` portal.
- **Android back button** (`lib/backButton.js`): on a dashboard or the home page it closes the app, on a login page it
  goes home, elsewhere it goes back (or to the section's dashboard). Open menus register `onBack(handler)` to close first.
- **Unread badges**: `AdminMsgContext` / `ClientMsgContext` hold a `/dm` socket only while inside their section.
- **Page skeleton** (copy an existing page): full-screen `relative overflow-hidden` wrapper, fixed menu button
  top-right (`AdminNavbar` / `Navbar` slide-in), background `/images/background.png` + `<Butterfly parent={ref}>`,
  split-colour title (`<h1>Re</h1><h1 className='text-white'>ports</h1>`), scrollable `main` with `max-w-3xl`.
- **Style**: Tailwind 4 utility classes only; brand purple `#883bbc`, pinks `#F7D6F3` / `#f3a9de`;
  icons are Remix Icon classes (`ri-*`, bundled from the `remixicon` npm package); animation via `motion/react`
  (and GSAP for the butterflies). Mobile-first; desktop is a centred column.
- **Heavy libraries** load only where used: `@google/model-viewer` + `three` (ARViewer: 3D preview + Android
  Scene Viewer / iOS Quick Look AR), `react-pdf` (PdfViewer — worker imported via `?url`), `recharts` (client dashboard),
  `jspdf` (report PDF download), `yet-another-react-lightbox` (gallery).
- **Menus**: when adding a screen, register it in `App.jsx` *and* in `templates/AdminNavbar.jsx` (with `needs:` when a
  role permission is required) or `templates/Navbar.jsx`.
- **Client demo tour** (`context/DemoTourContext.jsx`): "See the demo" at the bottom of the client menu walks through
  every client screen (`STEPS`: route + explanation, optional `target` selector that gets a pulsing ring). The dashboard's
  `DemoWelcome` offers it once, as a notification, until the client starts or dismisses it (`user.tourSeenAt`, set by
  `POST /user/tour-seen`, plus a localStorage flag). When adding a client screen, add a step for it.
- Pickers can use `components/common/AnimatedDropdown.jsx` (the app's own dropdown) instead of a native `<select>`,
  which opens the phone's system picker.
- **New screens** can use `components/common/PageShell.jsx` (menu, background, split title, scroll column) —
  see `AdminTeam`, `AdminQuotations`, `ClientQuotations`.

## End-to-end workflow (how the features connect)

0. The owner invites the **team** (Team screen) and assigns designers to projects.
1. Admin creates a **client** (credentials emailed) → a **project** for that client (welcome update + report created).
2. Admin adds project specs, design **PDF** and **3D model** (Project → Additional Information) and **AR designs**.
3. Admin builds the **task list** (from a template) and updates task statuses → client Progress/Task widgets.
4. Admin creates a **worker** and assigns the project → worker submits daily **photos/videos**.
5. Admin composes the **daily update** (reusing worker media, tagging task + active rooms) → client notified.
6. Admin raises **approvals** → client approves/rejects with a note → admin notification.
7. The designer prices the work in a **quotation** → client accepts or requests changes (revisions) in the app.
   The accepted total becomes the **payment plan**; installments get PDF **invoices** and, once marked paid,
   **receipts**; reminders by email; spendings tracked.
8. Every Monday (or on demand from Reports) an **AI weekly report** is published and emailed.
9. Client raises **tickets** (Tickets page or dashboard "Having Issue?") and **chats** with the admin;
   updates, approvals and tickets can be referenced inside chat messages.

## Known limitations / follow-ups

- OTP store is in memory (lost on restart, single instance only).
- Push: headless-browser tests cannot receive pushes from Google's push service, so delivery to a real phone/browser
  was verified only up to "accepted by FCM" + the service worker's display logic. Native (FCM) push is untested until a
  Firebase project is set up.
- The app needs Chrome / Android System WebView **111+** (Tailwind 4). `index.html` shows an "update WebView" screen on
  older engines instead of a blank page. Android app origin is `http://localhost` (`androidScheme: "http"`, kept so existing
  installs keep their local storage); cleartext traffic and mixed content are off. WebView debugging is on only in debug builds.
- Android WebView scales text with the phone's font-size setting; `index.css` gives inputs `min-width: 0` so icon + input +
  button rows don't overflow. Check new forms with a large system font.
- `npm run lint` still reports react-hooks/exhaustive-deps *warnings* for mount-only effects.
- Security: both `package.json`s pin vulnerable transitive packages with `overrides` (backend `ws`, `uuid`, `unzipper`,
  `glob`; frontend `ws`, `tar`, `glob`, `minimatch`). `npm audit` (all dependencies) reports 0 in both apps as of 1.1 —
  re-run it after dependency changes. Don't override `archiver` to v8: it is ESM with a different API and exceljs
  `require`s it at load time. The Android app turns off backup and device transfer of its data (`allowBackup="false"`,
  `res/xml/data_extraction_rules.xml`) so login cookies are never copied to another device. Nothing secret is built
  into the app: `VITE_*` values are public, and the only key in the APK is the Firebase Android key from
  `google-services.json` (restrict it to the app's package + signing SHA-1 in Google Cloud Console).
- Releases: bump `versionCode`/`versionName` in `android/app/build.gradle` for every Play upload; signed APK/AAB copies
  are kept outside the repo in `Desktop/GatiVidhi-main/releases/<version>/`.
- App-level safety nets: `ErrorBoundary` (friendly crash/offline-chunk screen) and `OfflineBanner` wrap all routes in `App.jsx`.
- Icons come from the local `remixicon` npm package (works offline in the native app).
- Currency is fixed to ₹ / en-IN formatting.
- Deployment checklist per firm: Cloudinary → Settings → Security → enable "Allow delivery of PDF and ZIP files"
  (otherwise design PDFs return 401); Brevo SMTP key + verified `SMTP_FROM` sender; a VAPID key pair
  (`npx web-push generate-vapid-keys`, never rotate it); document settings (`COMPANY_GSTIN`, `PAYMENT_DETAILS`,
  `COMPANY_LOGO_URL`); optionally Firebase for native push; run `npm run test:integration`.
