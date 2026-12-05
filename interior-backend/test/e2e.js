// End-to-end API test against a throwaway in-memory MongoDB.
//   npm run test:e2e
// External services (Cloudinary, email, Gemini) are explicitly disabled, so this is
// safe to run anywhere — it never touches real data, inboxes or media storage.
// The first run downloads a MongoDB binary (~100 MB) into the npm cache.
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { createReporter, startServer, createAgent, connectSocket, waitForEvent, sleep } = require('./helpers');

const PORT = 3999;
const BASE = `http://localhost:${PORT}`;
const { ObjectId } = mongoose.Types;

(async () => {
  const { check, section, results } = createReporter();
  const mongo = await MongoMemoryServer.create();
  const mongoUrl = mongo.getUri('gatividhi_e2e');
  const testStart = Date.now();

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
  });

  await mongoose.connect(mongoUrl);
  const db = mongoose.connection.db;
  const setPassword = async (collection, email, pw) =>
    db.collection(collection).updateOne({ email }, { $set: { password: await bcrypt.hash(pw, 4) } });

  const admin = createAgent(BASE), c1 = createAgent(BASE), c2 = createAgent(BASE), anon = createAgent(BASE), worker = createAgent(BASE);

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

    section('Logout & cascade delete');
    const oldCookie = c2.cookieHeader();
    check('client logout', (await c2.post('/user/logout', {})).status === 200);
    check('revoked session → 401', (await fetch(`${BASE}/user/profile`, { headers: { Cookie: oldCookie } })).status === 401);
    check('delete project', (await admin.post('/project/delete', { id: alphaId })).status === 200);
    const oid = new ObjectId(alphaId);
    const leftovers = {};
    for (const c of ['dailyupdates', 'reports', 'tasklists', 'approvals', 'payments', 'directmessages']) {
      leftovers[c] = await db.collection(c).countDocuments({ projectId: oid });
    }
    check('no orphaned data', Object.values(leftovers).every((n) => n === 0), JSON.stringify(leftovers));
    check('worker unassigned', (await db.collection('workers').findOne({ _id: wDoc._id })).assignedProjectId === null);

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
    await mongoose.disconnect();
    await mongo.stop();
    process.exit(results.failed ? 1 : 0);
  }
})();
