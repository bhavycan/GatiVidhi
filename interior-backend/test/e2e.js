// End-to-end API test against a throwaway in-memory MongoDB.
//   npm run test:e2e
// External services (Cloudinary, email, Gemini) are explicitly disabled, so this is
// safe to run anywhere — it never touches real data, inboxes or media storage.
// The first run downloads a MongoDB binary (~100 MB) into the npm cache.
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const { MongoMemoryServer } = require('mongodb-memory-server');
const webpush = require('web-push');
const ExcelJS = require('exceljs');
const { createReporter, startServer, createAgent, connectSocket, waitForEvent, createPushService, sleep } = require('./helpers');

const PORT = 3999;
const BASE = `http://localhost:${PORT}`;
const { ObjectId } = mongoose.Types;

(async () => {
  const { check, section, results } = createReporter();
  const mongo = await MongoMemoryServer.create();
  const mongoUrl = mongo.getUri('gatividhi_e2e');
  const testStart = Date.now();
  const push = await createPushService();
  const vapid = webpush.generateVAPIDKeys();

  const server = await startServer({
    PORT: String(PORT),
    MONGOURL: mongoUrl,
    ADMIN_EMAIL: 'Admin@Test.com',
    ADMIN_SECRET: 'adminpass',
    USER_JWT_SECRET: 'e2e-user',
    ADMIN_JWT_SECRET: 'e2e-admin',
    WORKER_JWT_SECRET: 'e2e-worker',
    TRUST_PROXY: '0',
    // Blank values win over interior-backend/.env (dotenv never overrides set vars).
    SMTP_USER: '', SMTP_PASS_KEY: '', SMTP_FROM: '', AI_API_KEY: '',
    CLOUDINARY_CLOUD_NAME: '', CLOUDINARY_API_KEY: '', CLOUDINARY_API_SECRET: '',
    // Web Push goes to the fake push service; native (FCM) push stays off.
    VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey, VAPID_SUBJECT: 'mailto:admin@test.com',
    NODE_EXTRA_CA_CERTS: push.certFile, FIREBASE_SERVICE_ACCOUNT: '',
    COMPANY_LOGO_URL: '', PAYMENT_DETAILS: '', DEFAULT_TAX_PERCENT: '', QUOTATION_PREFIX: '', INVOICE_PREFIX: '', RECEIPT_PREFIX: '',
  });

  await mongoose.connect(mongoUrl);
  const db = mongoose.connection.db;
  const setPassword = async (collection, email, pw) =>
    db.collection(collection).updateOne({ email }, { $set: { password: await bcrypt.hash(pw, 4) } });

  const admin = createAgent(BASE), c1 = createAgent(BASE), c2 = createAgent(BASE), anon = createAgent(BASE), worker = createAgent(BASE);
  const designer = createAgent(BASE), manager = createAgent(BASE);
  const isPdf = async (res) => res.status === 200 && res.headers.get('content-type') === 'application/pdf' && Buffer.from(await res.arrayBuffer()).subarray(0, 4).toString() === '%PDF';
  // Excel/Word exports: right type, downloaded as an attachment, a real zip (OOXML) file.
  const OFFICE_TYPES = { xlsx: 'spreadsheetml.sheet', docx: 'wordprocessingml.document' };
  const officeFile = async (res, ext) => {
    if (res.status !== 200 || !String(res.headers.get('content-type')).includes(OFFICE_TYPES[ext])) return null;
    if (!new RegExp(`attachment; filename="[A-Za-z0-9._-]+\.${ext}"`).test(res.headers.get('content-disposition'))) return null;
    const buffer = Buffer.from(await res.arrayBuffer());
    return buffer.subarray(0, 2).toString() === 'PK' ? buffer : null;
  };
  // Every numeric cell of the first sheet (amounts stay real numbers in the Excel export).
  const xlsxNumbers = async (buffer) => {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const numbers = [];
    workbook.worksheets[0].eachRow((row) => row.eachCell((cell) => { if (typeof cell.value === 'number') numbers.push(cell.value); }));
    return numbers;
  };

  try {
    section('Basics & auth');
    check('health', (await anon.get('/health')).status === 200);
    check('unknown route → 404', (await anon.get('/nope')).status === 404);
    check('protected route without cookie → 401', (await anon.get('/admin/profile-info')).status === 401);
    check('admin wrong password → 400', (await admin.post('/admin/login', { email: 'admin@test.com', password: 'x' })).status === 400);
    check('admin login (case-insensitive email)', (await admin.post('/admin/login', { email: 'ADMIN@test.com', password: 'adminpass' })).status === 200);
    const prof = await admin.get('/admin/profile-info');
    check('admin profile-info', prof.status === 200 && prof.data.admin?.email === 'admin@test.com', JSON.stringify(prof.data));

    section('Clients & projects');
    const cr1 = await admin.post('/user/create', { name: 'Client One', email: 'Client.One@Test.com', phone: '9000000001' });
    check('create client (password never returned)', cr1.status === 201 && !('password' in cr1.data), JSON.stringify(cr1.data));
    const cr2 = await admin.post('/user/create', { name: 'Client Two', email: 'two@test.com', phone: '9000000002' });
    check('create second client', cr2.status === 201);
    check('duplicate phone rejected', (await admin.post('/user/create', { name: 'X', email: 'x@test.com', phone: '9000000002' })).status === 400);
    await setPassword('users', 'client.one@test.com', 'pw1');
    await setPassword('users', 'two@test.com', 'pw2');

    const p1 = await admin.post('/project/create', { projectName: 'Alpha', clientEmail: 'client.one@test.com', description: 'Flat', estimatedEndDate: '2027-01-01' });
    check('create project', p1.status === 200, JSON.stringify(p1.data));
    check('one project per client', (await admin.post('/project/create', { projectName: 'Alpha2', clientEmail: 'client.one@test.com', description: 'x', estimatedEndDate: '2027-01-01' })).status === 400);
    const p2 = await admin.post('/project/create', { projectName: 'Beta', clientEmail: 'two@test.com', description: 'Villa', estimatedEndDate: '2027-01-01' });
    check('create second project', p2.status === 200);
    const alphaId = p1.data._id;
    const betaId = p2.data._id;
    check('project can be put on hold', (await admin.post('/project/update', { id: betaId, status: 'on-hold' })).status === 200);
    check('unknown project status rejected', (await admin.post('/project/update', { id: betaId, status: 'paused-ish' })).status === 400);
    await admin.post('/project/update', { id: betaId, status: 'ongoing' });

    check('client login (case-insensitive)', (await c1.post('/user/login', { email: 'CLIENT.ONE@test.com', password: 'pw1' })).status === 200);
    check('second client login', (await c2.post('/user/login', { email: 'two@test.com', password: 'pw2' })).status === 200);
    const profile = await c1.get('/user/profile');
    check('client sees project + welcome update', profile.data.project?.projectName === 'Alpha' && !!profile.data.lastUpdate);
    check('welcome report dated now', new Date(profile.data.report?.PublishedDate).getTime() >= testStart - 1000);

    section('Demo tour');
    check('new client has not seen the demo', profile.data.user?.tourSeenAt === null);
    check('tour-seen needs a client login', (await anon.post('/user/tour-seen', {})).status === 401);
    const seen1 = await c1.post('/user/tour-seen', {});
    check('client marks the demo as seen', seen1.status === 200 && !!seen1.data.tourSeenAt);
    const seen2 = await c1.post('/user/tour-seen', {});
    check('marking again keeps the first date', seen2.status === 200 && seen2.data.tourSeenAt === seen1.data.tourSeenAt);
    check('profile reports the demo as seen', !!(await c1.get('/user/profile')).data.user?.tourSeenAt);
    check('other client still gets the demo', (await c2.get('/user/profile')).data.user?.tourSeenAt === null);

    section('Tasks');
    const t1 = await admin.post('/task/update', { projectId: alphaId, tasks: [{ name: 'A', status: 'completed' }, { name: 'B', status: 'ongoing' }, { name: 'C' }] });
    check('save task list', t1.status === 200);
    const dateA = t1.data.tasks.find((t) => t.name === 'A').date;
    await sleep(1100);
    const t2 = await admin.post('/task/update', { projectId: alphaId, tasks: [{ name: 'A', status: 'completed' }, { name: 'B', status: 'ongoing' }, { name: 'C' }] });
    check('re-saving keeps task dates', t2.data.tasks.find((t) => t.name === 'A').date === dateA);
    await admin.post('/task/update', { projectId: alphaId, tasks: [{ name: 'A', status: 'completed' }, { name: 'B', status: 'completed' }, { name: 'C' }] });
    const taskNotes = (await c1.get('/project/notifications')).data.notifications.filter((n) => n.type === 'task');
    check('only newly completed tasks notify the client', taskNotes.length === 2, JSON.stringify(taskNotes.map((n) => n.message)));
    check('client reads own tasks', (await c1.get(`/task/client/${alphaId}`)).status === 200);
    check("client cannot read another project's tasks", (await c1.get(`/task/client/${betaId}`)).status === 403);

    section('Task schedule');
    const ownerId = (await admin.get('/admin/profile-info')).data.admin._id;
    const sched = await admin.post('/task/update', { projectId: alphaId, tasks: [
      { name: 'A', status: 'completed' }, { name: 'B', status: 'completed' },
      { name: 'C', plannedStart: '2026-01-01', dueDate: '2026-01-10', assigneeType: 'admin', assigneeId: ownerId },
      { name: 'D', dueDate: '2999-01-01' },
    ] });
    const taskC = sched.data.tasks?.find((t) => t.name === 'C');
    check('save due dates and an assignee', sched.status === 200 && taskC?.dueDate?.startsWith('2026-01-10') && taskC?.assigneeName === 'Studio Owner', JSON.stringify(sched.data.tasks));
    check('overdue task makes the project delayed', sched.data.schedule?.state === 'delayed' && sched.data.schedule.delayDays > 300 && sched.data.schedule.overdue[0]?.name === 'C', JSON.stringify(sched.data.schedule));
    const statusOnly = await admin.post('/task/update', { projectId: alphaId, tasks: [{ name: 'A', status: 'completed' }, { name: 'B', status: 'completed' }, { name: 'C', status: 'ongoing' }, { name: 'D' }] });
    check('status-only saves keep dates and assignees', statusOnly.data.tasks?.find((t) => t.name === 'C')?.dueDate?.startsWith('2026-01-10') && statusOnly.data.tasks.find((t) => t.name === 'C').assigneeName === 'Studio Owner');
    check('a task cannot start after it is due', (await admin.post('/task/update', { projectId: alphaId, tasks: [{ name: 'C', plannedStart: '2026-02-01', dueDate: '2026-01-10' }] })).status === 400);
    check('invalid due date rejected', (await admin.post('/task/update', { projectId: alphaId, tasks: [{ name: 'C', dueDate: 'soon' }] })).status === 400);
    check('duplicate task names rejected', (await admin.post('/task/update', { projectId: alphaId, tasks: [{ name: 'C' }, { name: 'c ' }] })).status === 400);
    check('assignee must be on the project', (await admin.post('/task/update', { projectId: alphaId, tasks: [{ name: 'C', assigneeType: 'worker', assigneeId: String(new ObjectId()) }] })).status === 400);
    check('assignee list includes the owner', (await admin.get(`/task/assignees/${alphaId}`)).data.team?.some((m) => m.name === 'Studio Owner'));
    const clientTasks = (await c1.get(`/task/client/${alphaId}`)).data;
    check('client sees the schedule without names', clientTasks.schedule?.state === 'delayed' && clientTasks.tasks.every((t) => !('assigneeName' in t)) && clientTasks.schedule.overdue.every((t) => !('assigneeName' in t)), JSON.stringify(clientTasks.schedule));
    const overview = (await admin.get('/task/schedule-overview')).data.projects || [];
    check('schedule overview ranks delayed projects first', overview[0]?.projectName === 'Alpha' && overview[0]?.state === 'delayed', JSON.stringify(overview.map((p) => [p.projectName, p.state])));

    section('Approvals');
    const form = new FormData();
    form.append('projectId', alphaId);
    form.append('title', 'Tiles');
    form.append('date', '2026-12-10');
    form.append('priority', 'High');
    const ap = await admin.postForm('/approval/create', form);
    check('create approval', ap.status === 201, JSON.stringify(ap.data));
    const apId = ap.data.approval?._id;
    check('other client cannot approve', (await c2.post(`/approval/approve/${apId}`, {})).status === 403);
    check('owner approves', (await c1.post(`/approval/approve/${apId}`, { clientNote: 'ok' })).status === 200);
    check('cannot respond twice', (await c1.post(`/approval/reject/${apId}`, {})).status === 400);

    section('Payments');
    const plan = await admin.post('/payment/create', { projectId: alphaId, totalAmount: 500000, installments: [{ amount: 200000, dueDate: '2026-11-01' }, { amount: 300000, dueDate: '2027-02-01' }] });
    check('create payment plan', plan.status === 201);
    const insId = plan.data.plan.installments[0]._id;
    check('mark installment paid', (await admin.post('/payment/mark-paid', { planId: plan.data.plan._id, installmentId: insId })).status === 200);
    const mine = await c1.get('/payment/my');
    check('client sees own schedule with totals', mine.data.plan?.paidAmount === 200000 && mine.data.plan?.balance === 300000, JSON.stringify(mine.data));
    check('client schedule hides reminder bookkeeping', !('lastReminderAt' in (mine.data.plan?.installments?.[0] || {})));
    check('client without a plan gets an empty state', (await c2.get('/payment/my')).data.plan === null);
    check('clients cannot use admin payment routes', (await c1.get('/payment/all')).status === 401);
    const payNotes = (await c1.get('/project/notifications')).data.notifications.filter((n) => n.type === 'payment');
    check('client notified of schedule + received payment', payNotes.length === 2, JSON.stringify(payNotes.map((n) => n.message)));

    section('Notifications');
    const list = (await c1.get('/project/notifications')).data.notifications;
    const target = list[1];
    check('delete notification by id', (await c1.del(`/project/notifications/${target._id}`)).status === 200);
    const after = (await c1.get('/project/notifications')).data.notifications;
    check('exactly that notification removed', after.length === list.length - 1 && !after.some((n) => n._id === target._id));

    section('Reports');
    const rep = await admin.post(`/report/create/${alphaId}`);
    check('report without AI key → clean JSON error', rep.status === 500 && typeof rep.data.message === 'string', JSON.stringify(rep.data));
    check('report for unknown project → 404', (await admin.post(`/report/create/${new ObjectId()}`)).status === 404);

    section('Sockets');
    const noAuth = await connectSocket(BASE, '/dm', '', 'admin');
    check('admin socket without cookie rejected', !noAuth.ok);
    noAuth.socket.close();
    const spoof = await connectSocket(BASE, '/dm', c1.cookieHeader(), 'admin');
    check('client cookie cannot act as admin', !spoof.ok);
    spoof.socket.close();
    const aiAnon = await connectSocket(BASE, '/', '', null);
    check('AI chatbot requires login', !aiAnon.ok);
    aiAnon.socket.close();

    const adminSock = await connectSocket(BASE, '/dm', admin.cookieHeader(), 'admin');
    const s1 = await connectSocket(BASE, '/dm', c1.cookieHeader(), 'user');
    const s2 = await connectSocket(BASE, '/dm', c2.cookieHeader(), 'user');
    check('admin + clients connect with cookies', adminSock.ok && s1.ok && s2.ok);
    const notify = waitForEvent(adminSock.socket, 'dm:notify');
    const echo = waitForEvent(s1.socket, 'dm:message');
    const leak = waitForEvent(s2.socket, 'dm:message', 1500);
    s1.socket.emit('dm:send', { text: 'hello', targetClientId: cr2.data._id });
    const [nt, ec, lk] = await Promise.all([notify, echo, leak]);
    check('admin notified with client + project name', nt?.clientName === 'Client One' && nt?.projectName === 'Alpha', JSON.stringify(nt));
    check('spoofed target ignored', String(ec?.clientId) === String(cr1.data._id));
    check('other client does not receive it', lk === null);
    s2.socket.emit('dm:join', String(cr1.data._id));
    await sleep(200);
    const toC1 = waitForEvent(s1.socket, 'dm:message');
    const leak2 = waitForEvent(s2.socket, 'dm:message', 1500);
    adminSock.socket.emit('dm:send', { targetClientId: String(cr1.data._id), text: 'hi back' });
    const [m1, l2] = await Promise.all([toC1, leak2]);
    check('admin reply reaches client', m1?.text === 'hi back');
    check('client cannot eavesdrop with dm:join', l2 === null);
    [adminSock, s1, s2].forEach((s) => s.socket.close());

    section('Workers');
    check('create worker', (await admin.post('/worker/create', { name: 'Ravi', email: 'Ravi@Test.com' })).status === 201);
    await setPassword('workers', 'ravi@test.com', 'wpw');
    const wDoc = await db.collection('workers').findOne({ email: 'ravi@test.com' });
    check('assign worker', (await admin.post('/worker/assign-project', { workerId: String(wDoc._id), projectId: alphaId })).status === 200);
    check('worker login', (await worker.post('/worker/login', { email: 'ravi@test.com', password: 'wpw' })).status === 200);
    check('worker notified of assignment', (await worker.get('/worker/notifications')).data.notifications?.some((n) => n.message.includes('Alpha')));
    const wf = new FormData();
    wf.append('projectId', betaId);
    check('worker cannot post to unassigned project', (await worker.postForm('/worker/update', wf)).status === 403);
    check('assign a second project', (await admin.post('/worker/assign-project', { workerId: String(wDoc._id), projectId: betaId })).data.worker?.assignedProjectIds?.length === 2);
    const wProfile = (await worker.get('/worker/profile')).data;
    check('worker sees both sites with client names', wProfile.projects?.length === 2 && wProfile.projects.every((p) => p.clientName), JSON.stringify(wProfile.projects));
    await admin.post('/worker/assign-project', { workerId: String(wDoc._id), projectId: alphaId });
    check('re-assigning does not notify twice', (await worker.get('/worker/notifications')).data.notifications.filter((n) => n.message.includes('Alpha')).length === 1);
    check('unassign one project', (await admin.post('/worker/unassign-project', { workerId: String(wDoc._id), projectId: betaId })).data.worker?.assignedProjectIds?.length === 1);
    check('assigned workers can be given tasks', (await admin.get(`/task/assignees/${alphaId}`)).data.workers?.some((w) => w.name === 'Ravi'));
    await admin.post('/task/update', { projectId: alphaId, tasks: [{ name: 'A', status: 'completed' }, { name: 'B', status: 'completed' }, { name: 'C' }, { name: 'D', assigneeType: 'worker', assigneeId: String(wDoc._id) }] });
    check('worker told about a new task', (await worker.get('/worker/notifications')).data.notifications?.some((n) => /New task on Alpha: D/.test(n.message)));
    const myTasks = (await worker.get('/worker/tasks')).data.tasks || [];
    check('worker sees the tasks given to them', myTasks.length === 1 && myTasks[0].name === 'D' && myTasks[0].projectName === 'Alpha', JSON.stringify(myTasks));

    section('Attendance');
    check('check-in needs an assigned project', (await worker.post('/worker/attendance/check-in', { projectId: betaId })).status === 403);
    check('check-out before check-in is refused', (await worker.post('/worker/attendance/check-out', { projectId: alphaId })).status === 400);
    const checkIn = await worker.post('/worker/attendance/check-in', { projectId: alphaId });
    check('worker checks in', checkIn.status === 200 && checkIn.data.record?.projectName === 'Alpha' && checkIn.data.record?.source === 'check-in', JSON.stringify(checkIn.data));
    await worker.post('/worker/attendance/check-in', { projectId: alphaId });
    check('checking in twice keeps one row', (await db.collection('attendances').countDocuments({ workerId: wDoc._id })) === 1);
    check('worker checks out', Boolean((await worker.post('/worker/attendance/check-out', { projectId: alphaId })).data.record?.checkOutAt));
    const todayAtt = (await worker.get('/worker/attendance/today')).data;
    check("worker sees today's attendance", todayAtt.records?.length === 1 && /^\d{4}-\d{2}-\d{2}$/.test(todayAtt.day));
    check('worker month summary', (await worker.get('/worker/attendance/mine')).data.days === 1);
    check('bad month rejected', (await worker.get('/worker/attendance/mine?month=2026-13')).status === 400);
    const teamAtt = (await admin.get('/worker/attendance/team')).data;
    check('team sees attendance', teamAtt.records?.length === 1 && teamAtt.records[0].workerName === 'Ravi');
    check('worker list shows who is on site today', (await admin.get('/worker/all')).data.workers?.find((w) => w.email === 'ravi@test.com')?.today?.length === 1);
    const marked = await admin.post('/worker/attendance/team', { workerId: String(wDoc._id), projectId: alphaId, day: '2026-01-05' });
    check('team marks a past day by hand', marked.status === 200 && marked.data.record?.source === 'team');
    check('future days cannot be marked', (await admin.post('/worker/attendance/team', { workerId: String(wDoc._id), projectId: alphaId, day: '2999-01-01' })).status === 400);
    check('month filter', (await admin.get('/worker/attendance/team?month=2026-01')).data.records?.length === 1);
    check('remove a marked day', (await admin.del(`/worker/attendance/team/${marked.data.record._id}`)).status === 200);
    check('workers cannot use team attendance', (await worker.get('/worker/attendance/team')).status === 401);

    section('Profile photos');
    const photoForm = (type, name, bytes = 10) => { const f = new FormData(); f.append('avatar', new Blob([Buffer.alloc(bytes)], { type }), name); return f; };
    check('photo upload needs a login', (await anon.postForm('/user/avatar', photoForm('image/png', 'a.png'))).status === 401);
    check('photo is required', (await c1.postForm('/user/avatar', new FormData())).status === 400);
    check('only images are accepted', (await worker.postForm('/worker/avatar', photoForm('application/pdf', 'a.pdf'))).status === 400);
    check('photos over 5 MB are refused', (await admin.postForm('/admin/avatar', photoForm('image/jpeg', 'big.jpg', 5 * 1024 * 1024 + 1))).status === 400);
    await db.collection('users').updateOne({ email: 'client.one@test.com' }, { $set: { avatarUrl: 'https://example.com/old.png' } });
    check('profile returns the photo', (await c1.get('/user/profile')).data.user?.avatarUrl === 'https://example.com/old.png');
    check('photo removed', (await c1.del('/user/avatar')).status === 200 && (await c1.get('/user/profile')).data.user?.avatarUrl === null);
    check('team and worker profiles include the field', (await admin.get('/admin/profile-info')).data.admin?.avatarUrl === null && (await worker.get('/worker/profile')).data.worker?.avatarUrl === null);

    section('Team accounts');
    const ownerProfile = (await admin.get('/admin/profile-info')).data;
    check('seeded admin is the owner', ownerProfile.admin?.teamRole === 'owner' && ownerProfile.permissions?.manageTeam === true, JSON.stringify(ownerProfile));
    const inv = await admin.post('/admin/team', { name: 'Dee Signer', email: 'Dee@Test.com', teamRole: 'designer' });
    check('owner invites a designer (password returned when email is off)', inv.status === 201 && inv.data.emailSent === false && inv.data.temporaryPassword, JSON.stringify(inv.data));
    check('duplicate team email rejected', (await admin.post('/admin/team', { name: 'X', email: 'dee@test.com' })).status === 400);
    check('invalid role rejected', (await admin.post('/admin/team', { name: 'X', email: 'x1@test.com', teamRole: 'boss' })).status === 400);
    const invM = await admin.post('/admin/team', { name: 'Mona Manager', email: 'mona@test.com', teamRole: 'manager' });
    check('owner invites a manager', invM.status === 201);
    const designerId = inv.data.member._id;
    check('designer logs in with the temporary password', (await designer.post('/admin/login', { email: 'dee@test.com', password: inv.data.temporaryPassword })).status === 200);
    check('manager logs in', (await manager.post('/admin/login', { email: 'mona@test.com', password: invM.data.temporaryPassword })).status === 200);
    const dProfile = (await designer.get('/admin/profile-info')).data;
    check('designer profile shows role + limited permissions', dProfile.admin?.teamRole === 'designer' && dProfile.permissions?.finance === false && dProfile.permissions?.allProjects === false);
    check('unassigned designer sees no projects', (await designer.get('/project/all')).data.projects?.length === 0);
    check('designer cannot create clients', (await designer.post('/user/create', { name: 'Y', email: 'y@test.com', phone: '9000000009' })).status === 403);
    check('designer cannot see payments', (await designer.get('/payment/all')).status === 403);
    check('designer cannot open the team page', (await designer.get('/admin/team')).status === 403);
    check('designer cannot delete projects', (await designer.post('/project/delete', { id: betaId })).status === 403);
    check('designer cannot mark attendance', (await designer.post('/worker/attendance/team', { workerId: String(wDoc._id), projectId: alphaId, day: '2026-01-05' })).status === 403);
    const assign = await admin.patch(`/admin/team/${designerId}`, { projectIds: [alphaId] });
    check('owner assigns the designer to Alpha', assign.status === 200 && assign.data.member?.projects?.length === 1, JSON.stringify(assign.data));
    const dProjects = (await designer.get('/project/all')).data.projects || [];
    check('designer now sees only Alpha', dProjects.length === 1 && dProjects[0].projectName === 'Alpha');
    check('project list shows its team', dProjects[0]?.team?.some((m) => m.name === 'Dee Signer'));
    check("designer reads Alpha's tasks", (await designer.get(`/task/${alphaId}`)).status === 200);
    check("designer blocked from Beta's tasks", (await designer.get(`/task/${betaId}`)).status === 403);
    check('designer schedule overview shows only Alpha', ((await designer.get('/task/schedule-overview')).data.projects || []).every((p) => p.projectName === 'Alpha'));
    check('designer attendance is scoped to their projects', ((await designer.get('/worker/attendance/team')).data.records || []).every((r) => String(r.projectId) === alphaId));
    check("designer blocked from Beta's approvals", (await designer.get(`/approval/by-project/${betaId}`)).status === 403);
    check('designer cannot fake a Beta daily update', (await designer.postForm('/update/create', (() => { const f = new FormData(); f.append('projectName', 'Beta'); f.append('workDone', 'x'); f.append('workLeft', 'x'); f.append('notes', 'x'); return f; })())).status === 403);
    const dClients = (await designer.get('/user/all')).data.users || [];
    check('designer sees only the clients of their projects', dClients.length === 1 && dClients[0].email === 'client.one@test.com', JSON.stringify(dClients.map((u) => u.email)));
    check('designer sees only their approvals', ((await designer.get('/approval/all')).data.approvals || []).every((a) => String(a.projectId) === alphaId));
    check('team list for managers', (await manager.get('/admin/team')).data.members?.length === 3);
    check('managers cannot invite', (await manager.post('/admin/team', { name: 'Z', email: 'z@test.com' })).status === 403);
    check('managers see payments', (await manager.get('/payment/all')).status === 200);
    check('owner cannot change own role', (await admin.patch(`/admin/team/${ownerProfile.admin._id}`, { teamRole: 'designer' })).status === 400);
    check('main owner cannot be removed', (await admin.del(`/admin/team/${ownerProfile.admin._id}`)).status === 400);
    await admin.patch(`/admin/team/${designerId}`, { teamRole: 'manager' });
    check('role change applies without re-login', (await designer.get('/payment/all')).status === 200);
    await admin.patch(`/admin/team/${designerId}`, { teamRole: 'designer' });
    check('…and back', (await designer.get('/payment/all')).status === 403);
    await designer.post('/note/create', { title: 'Designer todo' });
    check('notes are personal', !((await admin.get('/note/all')).data || []).some((n) => n.title === 'Designer todo'));
    check('owner removes the manager', (await admin.del(`/admin/team/${invM.data.member._id}`)).status === 200);
    check("removed member's session ends", (await manager.get('/admin/profile-info')).status === 401);

    section('AI Aspiration');
    const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const lib = await admin.get('/ai-image');
    check('team lists the library with its categories', lib.status === 200 && Array.isArray(lib.data.images) && lib.data.categories?.includes('Mandir / Pooja room') && lib.data.aiEnabled === false, JSON.stringify(lib.data));
    check('clients cannot open the library', (await c1.get('/ai-image')).status === 401);
    check('generate needs a description', (await admin.post('/ai-image/generate', { prompt: '' })).status === 400);
    check('photo of the space must be an image', (await admin.post('/ai-image/generate', { prompt: 'Modular kitchen', spaceImage: 'data:text/html;base64,PGI+' })).status === 400);
    check('photo of the space or a saved image, not both', (await admin.post('/ai-image/generate', { prompt: 'Modular kitchen', spaceImage: tinyPng, baseImageId: '64b000000000000000000000' })).status === 400);
    check('a valid photo of the space is accepted (then 503 without AI_API_KEY)', (await admin.post('/ai-image/generate', { prompt: 'Modular kitchen', spaceImage: tinyPng })).status === 503);
    check('generate without AI_API_KEY → 503', (await admin.post('/ai-image/generate', { prompt: 'White marble mandir', category: 'Mandir / Pooja room' })).status === 503);
    check('save needs a real image', (await admin.post('/ai-image', { image: 'data:text/html;base64,PGI+', category: 'Kitchen' })).status === 400);
    check('save needs a known category', (await admin.post('/ai-image', { image: tinyPng, category: 'Garage' })).status === 400);
    check('save without Cloudinary → 502, nothing stored', (await admin.post('/ai-image', { image: tinyPng, category: 'Kitchen' })).status === 502 && (await db.collection('aiimages').countDocuments()) === 0);
    const ownerImg = (await db.collection('aiimages').insertOne({ title: 'Owner mandir', category: 'Mandir / Pooja room', prompt: 'p', style: '', imageUrl: 'https://example.com/owner.png', createdBy: new ObjectId(ownerProfile.admin._id), createdByName: 'Owner', createdAt: new Date(), updatedAt: new Date() })).insertedId;
    const deeImg = (await db.collection('aiimages').insertOne({ title: 'Dee kitchen', category: 'Kitchen', prompt: 'p', style: '', imageUrl: 'https://example.com/dee.png', createdBy: new ObjectId(designerId), createdByName: 'Dee', createdAt: new Date(), updatedAt: new Date() })).insertedId;
    check('designers see the whole library', ((await designer.get('/ai-image')).data.images || []).length === 2);
    check('filter by category', ((await designer.get('/ai-image?category=Kitchen')).data.images || []).map((i) => i.title).join() === 'Dee kitchen');
    const ren = await designer.patch(`/ai-image/${deeImg}`, { title: 'Dee modular kitchen', category: 'Dining area' });
    check('designer renames + recategorises own image', ren.status === 200 && ren.data.image?.title === 'Dee modular kitchen' && ren.data.image?.category === 'Dining area');
    check("designer cannot edit someone else's image", (await designer.patch(`/ai-image/${ownerImg}`, { title: 'x' })).status === 403);
    check("designer cannot delete someone else's image", (await designer.del(`/ai-image/${ownerImg}`)).status === 403);
    check('edit rejects an unknown category', (await admin.patch(`/ai-image/${ownerImg}`, { category: 'Garage' })).status === 400);
    check('edit rejects an empty title', (await admin.patch(`/ai-image/${ownerImg}`, { title: '  ' })).status === 400);
    check("owner edits anyone's image", (await admin.patch(`/ai-image/${deeImg}`, { category: 'Kitchen' })).status === 200);
    check('unknown image → 404', (await admin.patch('/ai-image/nope', { title: 'x' })).status === 404);
    check('designer deletes own image', (await designer.del(`/ai-image/${deeImg}`)).status === 200 && !(await db.collection('aiimages').findOne({ _id: deeImg })));
    check("owner deletes anyone's image", (await admin.del(`/ai-image/${ownerImg}`)).status === 200 && (await db.collection('aiimages').countDocuments()) === 0);

    section('Team chat access');
    const dSock = await connectSocket(BASE, '/dm', designer.cookieHeader(), 'admin');
    const ca = await connectSocket(BASE, '/dm', c1.cookieHeader(), 'user');
    const cb = await connectSocket(BASE, '/dm', c2.cookieHeader(), 'user');
    await sleep(300);
    const betaNotify = waitForEvent(dSock.socket, 'dm:notify', 1500);
    cb.socket.emit('dm:send', { text: 'beta question' });
    check('designer is not told about other projects’ chats', (await betaNotify) === null);
    const alphaNotify = waitForEvent(dSock.socket, 'dm:notify');
    ca.socket.emit('dm:send', { text: 'alpha question' });
    check('designer is told about their project’s chat', (await alphaNotify)?.projectName === 'Alpha');
    const denied = waitForEvent(dSock.socket, 'dm:error');
    dSock.socket.emit('dm:send', { targetClientId: String(cr2.data._id), text: 'hi from designer' });
    check('designer cannot message other clients', typeof (await denied) === 'string');
    check("designer cannot read other clients' chat history", (await designer.get(`/chat/dm/history/${cr2.data._id}`)).status === 403);
    [dSock, ca, cb].forEach((x) => x.socket.close());

    section('Push notifications');
    const pcfg = (await anon.get('/push/config')).data;
    check('push config is public', pcfg.webPush === true && pcfg.publicKey === vapid.publicKey && pcfg.nativePush === false, JSON.stringify(pcfg));
    check('subscribing needs the role cookie', (await anon.post('/push/subscribe', { role: 'user', subscription: push.subscription('anon') })).status === 401);
    check('invalid subscription rejected', (await c1.post('/push/subscribe', { role: 'user', subscription: { endpoint: 'http://insecure', keys: {} } })).status === 400);
    check('client subscribes', (await c1.post('/push/subscribe', { role: 'user', subscription: push.subscription('client1') })).status === 200);
    check('owner subscribes', (await admin.post('/push/subscribe', { role: 'admin', subscription: push.subscription('owner') })).status === 200);
    check('designer subscribes', (await designer.post('/push/subscribe', { role: 'admin', subscription: push.subscription('designer') })).status === 200);
    check('worker subscribes', (await worker.post('/push/subscribe', { role: 'worker', subscription: push.subscription('worker') })).status === 200);
    check('test push reaches the device', (await c1.post('/push/test', { role: 'user' })).data?.delivered === 1);
    check('…and decrypts to the message', Boolean(await push.waitForPush('client1', (p) => p.tag === 'user:test')));
    await c1.post('/comment/create', { note: 'Paint is peeling', priorityLevel: 'high' });
    check('client ticket → owner push', Boolean(await push.waitForPush('owner', (p) => /ticket/i.test(p.title) && p.url === '/admin/tickets')));
    check('client ticket → designer on the project gets it too', Boolean(await push.waitForPush('designer', (p) => /ticket/i.test(p.title))));
    await c2.post('/comment/create', { note: 'Beta door squeaks', priorityLevel: 'low' });
    await push.waitForPush('owner', (p) => /Beta/.test(p.title));
    check("designer is not pushed about other projects", !push.pushesFor('designer').some((p) => /Beta/.test(p.title)));
    await admin.post('/worker/unassign-project', { workerId: String(wDoc._id), projectId: alphaId });
    await admin.post('/worker/assign-project', { workerId: String(wDoc._id), projectId: alphaId });
    check('worker assignment → worker push', Boolean(await push.waitForPush('worker', (p) => /Alpha/.test(p.body))));
    await admin.post('/task/update', { projectId: alphaId, tasks: [{ name: 'A', status: 'completed' }, { name: 'B', status: 'completed' }, { name: 'C', status: 'completed' }] });
    check('task completed → client push with deep link', Boolean(await push.waitForPush('client1', (p) => p.url === '/user/projectview' && /C/.test(p.body))));
    check('dead subscriptions are removed', (await c2.post('/push/subscribe', { role: 'user', subscription: push.subscription('gone-c2') })).status === 200
      && (await c2.post('/push/test', { role: 'user' })).status === 404
      && (await db.collection('pushsubscriptions').countDocuments({ key: /gone-c2/ })) === 0);
    const c1Endpoint = (await db.collection('pushsubscriptions').findOne({ key: /client1/ })).key;
    check('unsubscribe works without login', (await anon.post('/push/unsubscribe', { role: 'user', endpoint: c1Endpoint })).status === 200
      && (await c1.post('/push/test', { role: 'user' })).status === 404);
    await c1.post('/push/subscribe', { role: 'user', subscription: push.subscription('client1b') });

    section('Quotations');
    const defaults = (await designer.get('/quotation/defaults')).data;
    check('quotation defaults', defaults.taxPercent === 18 && defaults.terms?.length > 0);
    const qItems = [
      { room: 'Living room', description: 'TV unit', quantity: 2, unit: 'nos', rate: 10000 },
      { room: 'Kitchen', description: 'Modular kitchen', quantity: 1, rate: 150000 },
    ];
    const q1 = await designer.post('/quotation', { projectId: alphaId, title: 'Full interiors', items: qItems, discount: 10000 });
    check('designer drafts a quotation', q1.status === 201, JSON.stringify(q1.data));
    const q = q1.data.quotation || {};
    check('server computes totals (subtotal − discount + 18% GST)', q.subtotal === 170000 && q.taxAmount === 28800 && q.total === 188800, JSON.stringify({ s: q.subtotal, t: q.taxAmount, tot: q.total }));
    check('quotation number per financial year', /^QT\/\d\d-\d\d\/0001$/.test(q.number), q.number);
    check('designer cannot quote other projects', (await designer.post('/quotation', { projectId: betaId, title: 'X', items: qItems })).status === 403);
    check('empty quotation rejected', (await designer.post('/quotation', { projectId: alphaId, title: 'X', items: [] })).status === 400);
    check('drafts are hidden from the client', (await c1.get('/quotation/my')).data.quotations?.length === 0);
    const edited = await designer.put(`/quotation/${q._id}`, { items: [{ ...qItems[0], quantity: 3 }, qItems[1]] });
    check('editing a draft recalculates', edited.data.quotation?.subtotal === 180000, JSON.stringify(edited.data));
    check('team quotation PDF', await isPdf(await designer.raw(`/quotation/${q._id}/pdf`)));
    const qXlsx = await officeFile(await designer.raw(`/quotation/${q._id}/pdf?format=xlsx`), 'xlsx');
    const qNumbers = qXlsx ? await xlsxNumbers(qXlsx) : [];
    check('quotation as Excel, with real numbers (rate, total)', qNumbers.includes(10000) && qNumbers.includes(edited.data.quotation?.total), JSON.stringify(qNumbers));
    check('quotation as Word', Boolean(await officeFile(await designer.raw(`/quotation/${q._id}/pdf?format=docx`), 'docx')));
    check('unknown export format → 400', (await designer.raw(`/quotation/${q._id}/pdf?format=exe`)).status === 400);
    check('send to client', (await designer.post(`/quotation/${q._id}/send`, {})).status === 200);
    check('client pushed about the quotation', Boolean(await push.waitForPush('client1b', (p) => p.url === '/user/quotations')));
    const myQ = (await c1.get('/quotation/my')).data.quotations || [];
    check('client sees the sent quotation', myQ.length === 1 && myQ[0].status === 'sent');
    check('client gets an in-app notification', (await c1.get('/project/notifications')).data.notifications.some((n) => n.type === 'quotation'));
    check('other clients cannot see or accept it', (await c2.get('/quotation/my')).data.quotations?.length === 0 && (await c2.post(`/quotation/my/${q._id}/accept`, {})).status === 404);
    check('sent quotations are locked', (await designer.put(`/quotation/${q._id}`, { title: 'Changed' })).status === 400);
    check('declining needs a reason', (await c1.post(`/quotation/my/${q._id}/decline`, {})).status === 400);
    check('client declines with a note', (await c1.post(`/quotation/my/${q._id}/decline`, { note: 'Kitchen is over budget' })).status === 200);
    check('team pushed about the decline', Boolean(await push.waitForPush('designer', (p) => /declined/i.test(p.title))));
    const rev = await designer.post(`/quotation/${q._id}/revise`, {});
    check('revision keeps the number, bumps the revision', rev.status === 201 && rev.data.quotation?.number === q.number && rev.data.quotation?.revision === 2, JSON.stringify(rev.data));
    check('only one open draft revision', (await designer.post(`/quotation/${q._id}/revise`, {})).status === 400);
    await designer.put(`/quotation/${rev.data.quotation._id}`, { discount: 30000 });
    await designer.post(`/quotation/${rev.data.quotation._id}/send`, {});
    const afterRev = (await c1.get('/quotation/my')).data.quotations || [];
    check('client sees only the latest revision', afterRev.length === 1 && afterRev[0].revision === 2 && afterRev[0].displayNumber.endsWith('(Rev 2)'));
    check('older version marked superseded', (await designer.get(`/quotation/${q._id}`)).data.quotation?.status === 'superseded');
    check('client accepts', (await c1.post(`/quotation/my/${rev.data.quotation._id}/accept`, { note: 'Go ahead' })).status === 200);
    check('cannot respond twice', (await c1.post(`/quotation/my/${rev.data.quotation._id}/accept`, {})).status === 400);
    check('accepted quotations cannot be deleted or revised', (await designer.del(`/quotation/${rev.data.quotation._id}`)).status === 400 && (await designer.post(`/quotation/${rev.data.quotation._id}/revise`, {})).status === 400);
    check('client quotation PDF', await isPdf(await c1.raw(`/quotation/my/${rev.data.quotation._id}/pdf`)));
    check('client quotation as Excel and Word', Boolean(await officeFile(await c1.raw(`/quotation/my/${rev.data.quotation._id}/pdf?format=xlsx`), 'xlsx'))
      && Boolean(await officeFile(await c1.raw(`/quotation/my/${rev.data.quotation._id}/pdf?format=docx`), 'docx')));
    check("other clients cannot download it", (await c2.raw(`/quotation/my/${rev.data.quotation._id}/pdf`)).status === 404);
    const q2 = await admin.post('/quotation', { projectId: betaId, title: 'Wardrobes', items: [{ description: 'Wardrobe', quantity: 1, rate: 50000 }], taxPercent: 0, validUntil: '2020-01-01' });
    check('next quotation gets the next number', /\/0002$/.test(q2.data.quotation?.number || ''));
    check('expired quotations cannot be sent', (await admin.post(`/quotation/${q2.data.quotation._id}/send`, {})).status === 400);
    check('designer list is scoped', ((await designer.get('/quotation/all')).data.quotations || []).every((x) => String(x.projectId._id) === alphaId));
    check('drafts can be deleted', (await admin.del(`/quotation/${q2.data.quotation._id}`)).status === 200);

    section('Budget & purchases');
    check('designers cannot see budgets or purchases', (await designer.get('/budget/overview')).status === 403 && (await designer.get('/purchase/orders')).status === 403);
    check('spending needs an amount above zero', (await admin.post('/payment/spending', { name: 'X', amount: 0 })).status === 400);
    check('unknown spending category rejected', (await admin.post('/payment/spending', { name: 'X', amount: 10, category: 'party' })).status === 400);
    const labour = await admin.post('/payment/spending', { name: 'Carpenter wages', amount: 20000, projectId: alphaId, category: 'labour', room: 'Kitchen' });
    check('spending linked to a project', labour.status === 201 && labour.data.spending?.projectName === 'Alpha' && labour.data.spending?.category === 'labour', JSON.stringify(labour.data));
    await admin.post('/payment/spending', { name: 'Office rent', amount: 5000 });
    check('spendings filter by project', ((await admin.get(`/payment/spendings?projectId=${alphaId}`)).data.spendings || []).length === 1);
    check('cost budget saved', (await admin.put(`/budget/project/${alphaId}`, { costBudget: 50000 })).data.costBudget === 50000);
    check('invalid cost budget rejected', (await admin.put(`/budget/project/${alphaId}`, { costBudget: -1 })).status === 400);
    check('cost budget is never sent to the client', !('costBudget' in ((await c1.get('/user/profile')).data.project || {})));
    const vendor = await admin.post('/purchase/vendors', { name: 'Sharma Plywood', phone: '9000000001', gstin: '27abcde1234f1z5', category: 'material' });
    check('add vendor', vendor.status === 201 && vendor.data.vendor?.gstin === '27ABCDE1234F1Z5', JSON.stringify(vendor.data));
    check('vendor needs a name', (await admin.post('/purchase/vendors', { name: ' ' })).status === 400);
    const vendorId = vendor.data.vendor?._id;
    const qItemsForPo = (await admin.get(`/purchase/quotation-items/${alphaId}`)).data;
    check('orders can start from accepted quotation items (without selling rates)', qItemsForPo.quotations?.length === 1 && qItemsForPo.quotations[0].items.length === 2 && !('rate' in qItemsForPo.quotations[0].items[0]), JSON.stringify(qItemsForPo));
    const poItems = [{ room: 'Kitchen', description: 'BWP plywood 18mm', quantity: 10, unit: 'sheet', rate: 2500 }, { room: 'Living room', description: 'Laminate', quantity: 5, rate: 1000 }];
    const po = await admin.post('/purchase/orders', { projectId: alphaId, vendorId, taxPercent: 18, items: poItems });
    const order = po.data.order || {};
    check('create purchase order (server totals, PO number)', po.status === 201 && order.subtotal === 30000 && order.total === 35400 && /^PO\/\d\d-\d\d\/0001$/.test(order.number), JSON.stringify(po.data));
    check('order keeps a copy of the vendor', order.vendor?.name === 'Sharma Plywood' && order.projectName === 'Alpha');
    check('order needs a vendor', (await admin.post('/purchase/orders', { projectId: alphaId, items: poItems })).status === 400);
    check('draft orders can be edited', (await admin.put(`/purchase/orders/${order._id}`, { vendorId, taxPercent: 18, items: poItems, notes: 'Deliver after 10 am' })).data.order?.notes === 'Deliver after 10 am');
    check('a draft cannot jump to received', (await admin.post(`/purchase/orders/${order._id}/status`, { status: 'received' })).status === 409);
    check('mark ordered', (await admin.post(`/purchase/orders/${order._id}/status`, { status: 'ordered' })).data.order?.status === 'ordered');
    check('placed orders are locked', (await admin.put(`/purchase/orders/${order._id}`, { vendorId, items: poItems })).status === 409);
    const committed = (await admin.get(`/budget/project/${alphaId}`)).data.summary;
    check('an open order counts as committed', committed?.committed === 35400 && committed?.spent === 20000, JSON.stringify(committed));
    check('purchase order PDF', await isPdf(await admin.raw(`/purchase/orders/${order._id}/document`)));
    check('purchase order as Excel and Word', Boolean(await officeFile(await admin.raw(`/purchase/orders/${order._id}/document?format=xlsx`), 'xlsx'))
      && Boolean(await officeFile(await admin.raw(`/purchase/orders/${order._id}/document?format=docx`), 'docx')));
    check('mark received', (await admin.post(`/purchase/orders/${order._id}/status`, { status: 'received' })).data.order?.status === 'received');
    const budgetDetail = (await admin.get(`/budget/project/${alphaId}`)).data;
    const bs = budgetDetail.summary || {};
    check('receiving books the cost as spending', bs.spent === 55400 && bs.committed === 0, JSON.stringify(bs));
    check('budget figures (revenue before GST, collected, profit, over budget)', bs.revenue === 150000 && bs.contractValue === 177000 && bs.collected === 200000 && bs.profit === 94600 && bs.flags?.includes('over-budget'), JSON.stringify(bs));
    const kitchen = budgetDetail.byRoom?.find((r) => r.room === 'Kitchen');
    check('cost vs quoted, room by room', kitchen?.spent === 49500 && kitchen?.quoted === 150000, JSON.stringify(budgetDetail.byRoom));
    check('cost by category', budgetDetail.byCategory?.find((c) => c.category === 'material')?.spent === 35400 && budgetDetail.byCategory?.find((c) => c.category === 'labour')?.spent === 20000, JSON.stringify(budgetDetail.byCategory));
    const poSpending = budgetDetail.spendings?.find((x) => x.purchaseOrderId);
    check('order costs cannot be deleted by hand', (await admin.del(`/payment/spending/${poSpending?._id}`)).status === 409);
    check('received orders cannot be deleted', (await admin.del(`/purchase/orders/${order._id}`)).status === 409);
    check('undo "received" removes the booked cost', (await admin.post(`/purchase/orders/${order._id}/status`, { status: 'ordered' })).status === 200 && (await admin.get(`/budget/project/${alphaId}`)).data.summary?.spent === 20000);
    const budgetOverview = (await admin.get('/budget/overview')).data;
    check('overview lists projects and overhead', budgetOverview.projects?.some((p) => p.projectName === 'Alpha' && p.committed === 35400) && budgetOverview.overhead === 5000, JSON.stringify({ overhead: budgetOverview.overhead, totals: budgetOverview.totals }));
    check('vendor list shows order totals', (await admin.get('/purchase/vendors')).data.vendors?.find((x) => x.name === 'Sharma Plywood')?.orderValue === 35400);
    check('cancel, then delete an order', (await admin.post(`/purchase/orders/${order._id}/status`, { status: 'cancelled' })).status === 200 && (await admin.del(`/purchase/orders/${order._id}`)).status === 200);
    check('delete vendor', (await admin.del(`/purchase/vendors/${vendorId}`)).status === 200);

    section('Push ⇄ in-app sync');
    const adminNotes = async (agent) => (await agent.get('/admin/notifications')).data;
    const dNotes = await adminNotes(designer);
    const qAct = (dNotes.activity || []).filter((a) => a.kind === 'quotation');
    check('quotation responses become in-app activity for the team', qAct.length === 2 && qAct.every((a) => a.url === '/admin/quotations' && a.tag.startsWith('quotation-')), JSON.stringify(dNotes.activity));
    check('badge count includes activity', dNotes.count === dNotes.notifications.length + dNotes.activity.length);
    check('tickets and chat are not duplicated as activity', !(dNotes.activity || []).some((a) => /ticket/i.test(a.title) || a.url === '/admin/chat'));
    check('seen needs a tag', (await designer.post('/push/seen', { role: 'admin' })).status === 400);
    check('seen needs the role cookie', (await anon.post('/push/seen', { role: 'admin', tag: qAct[0]?.tag })).status === 401);
    check('tapping a push → seen', (await designer.post('/push/seen', { role: 'admin', tag: qAct[0]?.tag })).status === 200);
    const dLeft = (await adminNotes(designer)).activity.filter((a) => a.kind === 'quotation');
    check('…clears exactly that in-app entry', dLeft.length === 1 && dLeft[0].tag !== qAct[0]?.tag, JSON.stringify(dLeft));
    const ownerAct = (await adminNotes(admin)).activity.filter((a) => a.kind === 'quotation');
    check('…only for the person who tapped it', ownerAct.length === 2);
    check('dismiss one activity entry', (await admin.del(`/admin/notifications/activity/${ownerAct[0]._id}`)).status === 200
      && !(await adminNotes(admin)).activity.some((a) => a._id === ownerAct[0]._id));
    check("cannot dismiss someone else's entry", (await designer.del(`/admin/notifications/activity/${ownerAct[1]._id}`)).status === 200
      && (await adminNotes(admin)).activity.some((a) => a._id === ownerAct[1]._id));
    check('invalid activity id rejected', (await admin.del('/admin/notifications/activity/nope')).status === 400);
    check('clear all activity', (await admin.post('/admin/notifications/activity/clear', {})).status === 200 && (await adminNotes(admin)).activity.length === 0);
    check('approval response listed for the owner', (await adminNotes(admin)).notifications.some((n) => n.type === 'approval' && String(n.approvalId) === String(apId)));
    await admin.post('/push/seen', { role: 'admin', tag: `approval-${apId}` });
    check('tapping the approval push marks the response seen', !(await adminNotes(admin)).notifications.some((n) => n.type === 'approval' && String(n.approvalId) === String(apId)));
    const cNotes = (await c1.get('/project/notifications')).data.notifications;
    check('client notifications carry the push tag and deep link', cNotes.some((n) => n.type === 'quotation' && n.tag === `quotation-${alphaId}` && n.url === '/user/quotations'), JSON.stringify(cNotes.map((n) => [n.type, n.tag, n.url])));
    check('the push carried the same tag, prefixed with the role', push.pushesFor('client1b').some((p) => p.tag === `user:quotation-${alphaId}`));
    await c1.post('/push/seen', { role: 'user', tag: `user:quotation-${alphaId}` });
    const cAfter = (await c1.get('/project/notifications')).data.notifications;
    check('tapping a client push clears those notifications only', !cAfter.some((n) => n.type === 'quotation') && cAfter.some((n) => n.type === 'task'));
    check("a client's tag cannot touch another project", (await c2.post('/push/seen', { role: 'user', tag: `task-${alphaId}` })).status === 200
      && (await c1.get('/project/notifications')).data.notifications.some((n) => n.type === 'task'));
    const wNotes = (await worker.get('/worker/notifications')).data.notifications || [];
    check('worker notifications carry the push tag', wNotes.length > 0 && wNotes.every((n) => n.tag === `worker-${wDoc._id}`));
    await worker.post('/push/seen', { role: 'worker', tag: `worker-${wDoc._id}` });
    check('tapping a worker push marks them read', ((await worker.get('/worker/notifications')).data.notifications || []).every((n) => n.read));

    section('Invoices & receipts');
    const planDoc = await db.collection('payments').findOne({ projectId: new ObjectId(alphaId) });
    const [paidIns, dueIns] = planDoc.installments;
    check('receipt number issued when marked paid', /^RCT\/\d\d-\d\d\/0001$/.test(paidIns.receiptNumber || ''), paidIns.receiptNumber);
    check('receipt PDF', await isPdf(await admin.raw(`/payment/document/${planDoc._id}/${paidIns._id}`)));
    const rXlsx = await officeFile(await admin.raw(`/payment/document/${planDoc._id}/${paidIns._id}?format=xlsx`), 'xlsx');
    check('receipt as Excel shows the paid amount', Boolean(rXlsx) && (await xlsxNumbers(rXlsx)).includes(paidIns.amount));
    check('receipt as Word', Boolean(await officeFile(await admin.raw(`/payment/document/${planDoc._id}/${paidIns._id}?format=docx`), 'docx')));
    check('invoice PDF for a pending installment', await isPdf(await admin.raw(`/payment/document/${planDoc._id}/${dueIns._id}`)));
    const invNo = (await db.collection('payments').findOne({ _id: planDoc._id })).installments[1].invoiceNumber;
    await admin.raw(`/payment/document/${planDoc._id}/${dueIns._id}`);
    check('invoice number issued once and kept', /^INV\/\d\d-\d\d\/0001$/.test(invNo || '') && (await db.collection('payments').findOne({ _id: planDoc._id })).installments[1].invoiceNumber === invNo, invNo);
    check('client downloads own invoice', await isPdf(await c1.raw(`/payment/my/document/${dueIns._id}`)));
    check('client downloads own invoice as Word', Boolean(await officeFile(await c1.raw(`/payment/my/document/${dueIns._id}?format=docx`), 'docx')));
    check("other clients can't", (await c2.raw(`/payment/my/document/${dueIns._id}`)).status === 404);
    check('designers cannot issue invoices', (await designer.raw(`/payment/document/${planDoc._id}/${dueIns._id}`)).status === 403);

    section('Logout & cascade delete');
    const oldCookie = c2.cookieHeader();
    check('client logout', (await c2.post('/user/logout', {})).status === 200);
    check('revoked session → 401', (await fetch(`${BASE}/user/profile`, { headers: { Cookie: oldCookie } })).status === 401);
    const revoked = await db.collection('blacklists').findOne({}, { sort: { _id: -1 } });
    check('30-day session stays revoked until it expires', revoked?.expiresAt - Date.now() > 29 * 864e5, String(revoked?.expiresAt));
    check('delete project', (await admin.post('/project/delete', { id: alphaId })).status === 200);
    const oid = new ObjectId(alphaId);
    const leftovers = {};
    for (const c of ['dailyupdates', 'reports', 'tasklists', 'approvals', 'payments', 'directmessages', 'quotations']) {
      leftovers[c] = await db.collection(c).countDocuments({ projectId: oid });
    }
    check('no orphaned data', Object.values(leftovers).every((n) => n === 0), JSON.stringify(leftovers));
    check('worker unassigned', (await db.collection('workers').findOne({ _id: wDoc._id })).assignedProjectIds.length === 0);

    section('Rate limiting');
    let last;
    for (let i = 0; i < 11; i++) last = await anon.post('/worker/login', { email: 'nobody@test.com', password: 'x' });
    check('11th failed login → 429', last.status === 429);
    check('other roles unaffected', (await anon.post('/admin/login', { email: 'admin@test.com', password: 'adminpass' })).status === 200);

    const crashes = server.getLog().match(/UnhandledPromiseRejection|TypeError|ReferenceError/g);
    check('no crashes in server log', !crashes, crashes?.join(', '));
  } catch (error) {
    results.failed++;
    console.error('\nTest run aborted:', error);
  } finally {
    console.log(`\n${results.passed} passed, ${results.failed} failed`);
    if (results.failed) console.log('\n--- server log (tail) ---\n' + server.getLog().split('\n').slice(-40).join('\n'));
    server.stop();
    push.close();
    await mongoose.disconnect();
    await mongo.stop();
    process.exit(results.failed ? 1 : 0);
  }
})();
