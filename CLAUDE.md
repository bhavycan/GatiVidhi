# GatiVidhi — end-to-end home interior workflow

GatiVidhi is the project-tracking app of **Tanika Associates** (an interior design firm). One
mobile-first app serves three roles that share a single backend:

| Role | Route prefix | What they do |
|------|--------------|--------------|
| **Admin** (one seeded account) | `/admin/*` | Creates clients & projects, plans tasks, posts daily updates, requests approvals, tracks payments, chats with clients, manages workers, materials, templates, AR models, reports |
| **Client** (homeowner) | `/user/*` | Follows their single project: dashboard, daily updates, gallery, progress, approvals, weekly AI reports, design PDF + 3D/AR, tickets, chat with admin, AI chatbot |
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
  utils/              authTokens, cloudinary, otpStore, projectCleanup, aiReportGeneration, emailNotification, …
  cron/emailCron.js   Monday 09:00 weekly AI report + email
  views/*.ejs         email templates (credentials, OTP, welcome, approval, payment reminder, report)
  scripts/checkSyntax.js   `npm run check`
interiro-frontend/    React 19 + Vite 7 + Tailwind 4 SPA, wrapped by Capacitor 8 for Android/iOS
  src/App.jsx         all routes (HashRouter, lazy-loaded pages)
  src/lib/http.js     global axios setup: credentials + 401 → login redirect, errorMessage()
  src/lib/socket.js   createSocket(namespace, role)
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
(Brevo email), `AI_API_KEY`/`GEMINI_MODEL` (chatbot + reports), `CLIENT_APP_URL` (links in emails),
`CORS_ORIGINS` (extra origins, comma separated), `TRUST_PROXY` (default 1 = behind a PaaS proxy), `PORT`.
The admin account is created on first boot from `ADMIN_EMAIL`/`ADMIN_SECRET` (`utils/adminSeederScript.js`).

Frontend: `VITE_API_URL` (full API URL). Leave it unset in dev to use the Vite proxy.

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
with its own secret, 24 h, `httpOnly; Secure; SameSite=None` (API and app are on different origins).
All cookie/JWT logic lives in `utils/authTokens.js`; routes use `requireRole('user'|'admin'|'worker')`
via the `*Authentification.js` wrappers, which put the payload on `req.user` / `req.admin` / `req.worker`.
- Any auth failure (no cookie, expired, revoked) is **401**; the frontend relies on that to redirect.
- Logout blacklists the token (`blacklisttoken` collection, TTL 1 day).
- Admin tokens are additionally checked against `ADMIN_EMAIL`.
- Emails are normalised to lowercase on create/login.
- OTP password reset/change uses `utils/otpStore.js` (in memory, 10 min TTL, 5 attempts, one store per role).
- Rate limits (per role, per IP, 15 min): 10 *failed* logins; 10 forgot/reset requests.

**Ownership** — client endpoints never trust ids from the request for authorization: they resolve
`req.user.email → user → project` and check the resource belongs to that project (approvals, task list,
AR designs, notifications). Workers may only post updates to their `assignedProjectId`.

**Sockets** (`config/socketio.js`) — authenticated from the same cookies during the handshake; clients
must connect with `withCredentials: true` (use `createSocket` on the frontend). `auth.role` only selects
*which* cookie to verify; identity is always derived server-side.
- default namespace: AI chatbot for clients (`question` → `answer`), messages persisted in `chatmessage`.
- `/dm`: client ⇄ admin chat. Clients auto-join `room:<clientId>`; only admins may `dm:join` a room.
  `dm:message` (full message) goes to the room, `dm:notify` (summary incl. client/project name) to `admin-broadcast`.
  Messages can carry `updateRef`, `approvalRef`, `ticketRef` and up to 5 image URLs (uploaded first via `POST /chat/dm/upload`).

**Uploads** — multer memory storage (`config/multer.js`, 200 MB, images/videos/PDF/GLB) → `utils/cloudinary.js`:
`uploadMediaFiles(files, folder)` streams to Cloudinary under `gatividhi/<folder>` with unique ids,
`uploadRawFile(file, folder, ext)` for PDF/GLB, `deleteCloudinaryUrls(urls)` (handles image/video/raw).
Never build `public_id`s from `Date.now()` alone — parallel uploads collide and overwrite each other.

**Email** — `utils/emailNotification.js#sendEmail(user, templateName)` renders `views/emails/<templateName>.ejs`
in the branded layout and sends via Brevo (`SMTP_FROM` must be a verified sender).
It throws on failure: either `await` it inside try/catch, or call it fire-and-forget **with `.catch()`**
(an unhandled rejection crashes Node). Side-effect emails (credentials, welcome, approval) don't block responses.

**AI** (`config/gemini.js`, lazy client; `GEMINI_MODEL` default `gemini-3.5-flash`, retries 429/5xx and falls back to
`GEMINI_FALLBACK_MODEL` = `gemini-flash-latest` when the main model is retired/overloaded) — `generateReply` for the chatbot (project data in the system
prompt, last 6 turns of history) and `generateReport`. `utils/aiReportGeneration.js`:
`createReport(projectId, { force })` returns `{ text }` or `{ skipped: reason }`; `publishReport` saves it
and notifies the client. The cron runs without `force` (once per ISO week, only if there were updates);
the admin's "Generate report" uses `force` (falls back to the last 7 days of updates).

**Errors** — controllers answer with plain text (`res.send('…')`) or `{ message }`; the frontend's
`errorMessage(err)` handles both. Multer errors become 400s in the global error handler.

## Data model (Mongoose, `interior-backend/models`)

- `user` (client), `admin`, `worker` (`assignedProjectId`, `assignedClientId`, embedded `notifications`).
- `project` — **exactly one per client** (enforced in `projectCreateController`; the whole client side
  uses `projectModel.findOne({ clientId })`). `projectName` is unique and is also used as a lookup key
  (`POST /update/create` takes `projectName`). Holds embedded client `notifications[]` (`type`: update | task |
  ticket | report | approval), specs (`squareFeet`, `totalRooms`), `designPdfUrl`, `modelGlbUrl`, `status`
  (ongoing | completed | cancelled). Marking a project completed deletes its chat history.
- `dailyupdate` (`updateModel`) — admin-posted update: images, videos, workDone/workLeft/notes, `task`, `activeRooms`.
- `workerupdate` — worker submission; admin reviews it in Daily Update ("use" copies photos into the form, "retake" notifies the worker).
- `tasklist` — one per project, ordered `tasks[{ name, status, date }]`. `date` = when the task entered its
  current status and is preserved across saves; "overdue/due tasks" on the admin side means *started but not completed*.
  Only newly completed tasks notify the client. Task templates: 6 built-ins in `template.controller.js` + custom `template` docs.
- `approval` — admin request (title, priority, images, note) → client approves/rejects once; `projectName` is denormalised.
- `payment` — one plan per project with `installments[]` (client view: `GET /payment/my` → `/user/payments`;
  creating a plan and marking an installment paid notify the client); `spending` — expense log (kept when a project is deleted).
- `report` (weekly AI summary, `PublishedDate`), `comment` (= support **ticket**), `directmessage`, `chatmessage` (AI),
  `ardesign` (GLB per project), `material`, `note` (admin todo), `blacklist`.
- `design` is legacy (no routes); kept only so old data is cleaned up on delete.

Deleting a project or a client goes through `utils/projectCleanup.js#deleteProjectCascade`, which removes
every related collection and Cloudinary asset and unassigns workers. Use it for any new delete path.

## Frontend architecture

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
- **Unread badges**: `AdminMsgContext` / `ClientMsgContext` hold a `/dm` socket only while inside their section.
- **Page skeleton** (copy an existing page): full-screen `relative overflow-hidden` wrapper, fixed menu button
  top-right (`AdminNavbar` / `Navbar` slide-in), background `/images/background.png` + `<Butterfly parent={ref}>`,
  split-colour title (`<h1>Re</h1><h1 className='text-white'>ports</h1>`), scrollable `main` with `max-w-3xl`.
- **Style**: Tailwind 4 utility classes only; brand purple `#883bbc`, pinks `#F7D6F3` / `#f3a9de`;
  icons are Remix Icon classes (`ri-*`, loaded from CDN in `index.html`); animation via `motion/react`
  (and GSAP for the butterflies). Mobile-first; desktop is a centred column.
- **Heavy libraries** load only where used: `@google/model-viewer` + `three` (ARViewer: 3D preview + Android
  Scene Viewer / iOS Quick Look AR), `react-pdf` (PdfViewer — worker imported via `?url`), `recharts` (client dashboard),
  `jspdf` (report PDF download), `yet-another-react-lightbox` (gallery).
- **Menus**: when adding a screen, register it in `App.jsx` *and* in `templates/AdminNavbar.jsx` or `templates/Navbar.jsx`.

## End-to-end workflow (how the features connect)

1. Admin creates a **client** (credentials emailed) → a **project** for that client (welcome update + report created).
2. Admin adds project specs, design **PDF** and **3D model** (Project → Additional Information) and **AR designs**.
3. Admin builds the **task list** (from a template) and updates task statuses → client Progress/Task widgets.
4. Admin creates a **worker** and assigns the project → worker submits daily **photos/videos**.
5. Admin composes the **daily update** (reusing worker media, tagging task + active rooms) → client notified.
6. Admin raises **approvals** → client approves/rejects with a note → admin notification.
7. Admin manages the **payment plan**, marks installments paid, emails reminders; tracks spendings.
8. Every Monday (or on demand from Reports) an **AI weekly report** is published and emailed.
9. Client raises **tickets** (Tickets page or dashboard "Having Issue?") and **chats** with the admin;
   updates, approvals and tickets can be referenced inside chat messages.

## Known limitations / follow-ups

- OTP store is in memory (lost on restart, single instance only).
- The admin account is a single seeded user (no multi-admin support).
- Capacitor config ships `webContentsDebuggingEnabled: true`, `androidScheme: "http"` and cleartext enabled — review before a store release.
- `npm run lint` still reports react-hooks/exhaustive-deps *warnings* for mount-only effects.
- App-level safety nets: `ErrorBoundary` (friendly crash/offline-chunk screen) and `OfflineBanner` wrap all routes in `App.jsx`.
- Icons come from the local `remixicon` npm package (works offline in the native app).
- Currency is fixed to ₹ / en-IN formatting.
- Deployment checklist per firm: Cloudinary → Settings → Security → enable "Allow delivery of PDF and ZIP files"
  (otherwise design PDFs return 401); Brevo SMTP key + verified `SMTP_FROM` sender; run `npm run test:integration`.
