// Integration test against the REAL external services configured in .env
// (MongoDB Atlas, Cloudinary, Brevo SMTP, Gemini).
//   npm run test:integration
//
// Safety rules:
//  - Your real database is never touched: the server is pointed at a separate,
//    freshly named database on the same cluster, which is dropped at the end.
//    (Override with INTEGRATION_MONGOURL if your DB user is limited to one database, or
//    INTEGRATION_MONGOURL=memory to test the other services with a throwaway in-memory DB.)
//  - Emails only go to plus-addresses of ADMIN_EMAIL (you+gv-client@…), i.e. your own inbox.
//    Expect about 6 emails: credentials, welcome, approval, report, payment reminder, OTP.
//  - Every Cloudinary upload is deleted through the app's own project delete, then
//    verified gone with the Cloudinary API.
// Services without credentials in .env are skipped, not failed.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const cloudinary = require('cloudinary').v2;
const { createReporter, startServer, createAgent, connectSocket, waitForEvent, sleep } = require('./helpers');
const { parseCloudinaryUrl } = require('../utils/cloudinary');

const PORT = 3997;
const BASE = `http://localhost:${PORT}`;
const env = process.env;

// Replace the database name in a MongoDB URI, keeping credentials and options.
const withDatabase = (uri, dbName) => {
  const [base, query] = uri.split('?');
  const hostStart = Math.max(base.indexOf('://') + 3, base.lastIndexOf('@') + 1);
  const slash = base.indexOf('/', hostStart);
  const host = slash === -1 ? base : base.slice(0, slash);
  return `${host}/${dbName}${query ? `?${query}` : ''}`;
};
const plusAddress = (tag) => env.ADMIN_EMAIL.toLowerCase().replace('@', `+gv-${tag}@`);

// Tiny but valid sample files
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 144]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const GLB = (() => {
  const json = Buffer.from('{"asset":{"version":"2.0"}}  ');
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + json.length, 8);
  const chunkHeader = Buffer.alloc(8);
  chunkHeader.writeUInt32LE(json.length, 0);
  chunkHeader.writeUInt32LE(0x4e4f534a, 4);
  return Buffer.concat([header, chunkHeader, json]);
})();
const file = (buffer, type, name) => [new Blob([buffer], { type }), name];

(async () => {
  const { check, skip, section, results } = createReporter();

  const missing = ['MONGOURL', 'ADMIN_EMAIL', 'ADMIN_SECRET', 'USER_JWT_SECRET', 'ADMIN_JWT_SECRET', 'WORKER_JWT_SECRET'].filter((k) => !env[k]);
  if (missing.length) {
    console.error(`Fill these in interior-backend/.env first: ${missing.join(', ')}`);
    process.exit(2);
  }
  const has = {
    cloudinary: Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET),
    email: Boolean(env.SMTP_USER && env.SMTP_PASS_KEY),
    ai: Boolean(env.AI_API_KEY),
  };

  const testDbName = `gatividhi_integration_${Date.now()}`;
  let memoryServer = null;
  if (env.INTEGRATION_MONGOURL === 'memory') {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create();
  }
  const testDbUrl = memoryServer
    ? memoryServer.getUri(testDbName)
    : env.INTEGRATION_MONGOURL || withDatabase(env.MONGOURL, testDbName);
  console.log(`Using isolated test database: ${memoryServer ? `${testDbName} (in-memory)` : env.INTEGRATION_MONGOURL ? '(INTEGRATION_MONGOURL)' : testDbName}`);
  console.log(`Services: Cloudinary ${has.cloudinary ? 'on' : 'off'} · Email ${has.email ? 'on' : 'off'} · Gemini ${has.ai ? 'on' : 'off'}`);

  let server;
  const uploadedUrls = [];
  const admin = createAgent(BASE);
  const client = createAgent(BASE);
  let projectId, clientId, teamMemberId;

  try {
    server = await startServer({ PORT: String(PORT), MONGOURL: testDbUrl, TRUST_PROXY: '0' }, { timeoutMs: 90000 });
    await mongoose.connect(testDbUrl);
    const db = mongoose.connection.db;

    section('MongoDB');
    check('server connected to the database', server.getLog().includes('Database connected'));
    check('admin seeded into the test database', (await admin.post('/admin/login', { email: env.ADMIN_EMAIL, password: env.ADMIN_SECRET })).status === 200);

    section('Client & project (+ emails)');
    const clientEmail = plusAddress('client');
    const created = await admin.post('/user/create', { name: 'Integration Test Client', email: clientEmail, phone: `9${Date.now().toString().slice(-9)}` });
    check('create client', created.status === 201, JSON.stringify(created.data));
    clientId = created.data._id;
    const project = await admin.post('/project/create', {
      projectName: `Integration Test ${new Date().toISOString().slice(0, 16)}`,
      clientEmail,
      description: 'Automated integration test project — safe to ignore',
      estimatedEndDate: '2027-12-31',
    });
    check('create project', project.status === 200, JSON.stringify(project.data));
    projectId = project.data._id;
    if (has.email) {
      check('credentials email sent', await server.waitForLog('[EMAIL] "credentials" sent'), 'see server log');
      check('welcome email sent', await server.waitForLog('[EMAIL] "welcome" sent'));
    } else skip('credentials + welcome emails', 'SMTP not configured');

    section('Cloudinary');
    if (has.cloudinary) {
      const update = new FormData();
      update.append('projectName', project.data.projectName);
      update.append('workDone', 'Integration test: false ceiling framing completed.');
      update.append('workLeft', 'Integration test: electrical wiring.');
      update.append('notes', 'Automated test update');
      update.append('images', ...file(PNG, 'image/png', 'site.png'));
      const up = await admin.postForm('/update/create', update);
      const imageUrl = up.data?.images?.[0];
      check('daily update photo uploaded', up.status === 200 && imageUrl?.includes('res.cloudinary.com'), JSON.stringify(up.data));
      if (imageUrl) {
        uploadedUrls.push(imageUrl);
        check('uploaded photo is publicly reachable', (await fetch(imageUrl)).status === 200);
      }

      const avatarForm = () => { const f = new FormData(); f.append('avatar', ...file(PNG, 'image/png', 'me.png')); return f; };
      const av1 = await admin.postForm('/admin/avatar', avatarForm());
      check('profile photo uploaded', av1.status === 200 && av1.data?.avatarUrl?.includes('res.cloudinary.com'), JSON.stringify(av1.data));
      const av2 = await admin.postForm('/admin/avatar', avatarForm());
      check('profile photo replaced', av2.status === 200 && av2.data?.avatarUrl && av2.data.avatarUrl !== av1.data?.avatarUrl);
      [av1.data?.avatarUrl, av2.data?.avatarUrl].filter(Boolean).forEach((u) => uploadedUrls.push(u));
      check('profile photo removed', (await admin.del('/admin/avatar')).status === 200 && (await admin.get('/admin/profile-info')).data?.admin?.avatarUrl === null);

      const info = new FormData();
      info.append('projectId', projectId);
      info.append('squareFeet', '1200');
      info.append('totalRooms', '4');
      info.append('designPdf', ...file(PDF, 'application/pdf', 'design.pdf'));
      info.append('designGlb', ...file(GLB, 'model/gltf-binary', 'home.glb'));
      check('design PDF + 3D model uploaded', (await admin.postForm('/project/additional-info', info)).status === 200);
      const saved = await db.collection('projects').findOne({ _id: new mongoose.Types.ObjectId(projectId) });
      for (const url of [saved?.designPdfUrl, saved?.modelGlbUrl]) {
        if (url) uploadedUrls.push(url);
        const res = url ? await fetch(url) : null;
        const blocked = res?.status === 401 && /deny|ACL/i.test(res.headers.get('x-cld-error') || '');
        check(
          `raw file reachable (${url?.split('.').pop()})`,
          res?.status === 200,
          blocked ? 'Cloudinary blocks PDF delivery — enable Settings → Security → "Allow delivery of PDF and ZIP files"' : url
        );
      }

      const ar = new FormData();
      ar.append('projectId', projectId);
      ar.append('title', 'Integration test model');
      ar.append('glbFile', ...file(GLB, 'model/gltf-binary', 'living-room.glb'));
      const arRes = await admin.postForm('/ar/upload', ar);
      check('AR model uploaded', arRes.status === 201, JSON.stringify(arRes.data));
      if (arRes.data?.glbUrl) uploadedUrls.push(arRes.data.glbUrl);
    } else skip('uploads', 'Cloudinary not configured');

    const approval = new FormData();
    approval.append('projectId', projectId);
    approval.append('title', 'Integration test approval');
    approval.append('date', '2026-12-31');
    approval.append('priority', 'medium');
    if (has.cloudinary) approval.append('images', ...file(PNG, 'image/png', 'sample.png'));
    const ap = await admin.postForm('/approval/create', approval);
    check('approval created', ap.status === 201, JSON.stringify(ap.data));
    if (ap.data?.approval?.images?.[0]) uploadedUrls.push(ap.data.approval.images[0]);
    if (has.email) check('approval email sent', await server.waitForLog('[EMAIL] "approval" sent'));

    section('Gemini AI');
    if (has.ai) {
      const report = await admin.post(`/report/create/${projectId}`);
      check('weekly report generated', report.status === 200 && (report.data?.report?.summary || '').length > 200, JSON.stringify(report.data).slice(0, 300));
      if (has.email) check('report email sent', await server.waitForLog('[EMAIL] "report" sent', 45000));

      await db.collection('users').updateOne({ email: clientEmail }, { $set: { password: await bcrypt.hash('integration-pw', 4) } });
      check('client login', (await client.post('/user/login', { email: clientEmail, password: 'integration-pw' })).status === 200);
      const { socket, ok } = await connectSocket(BASE, '/', client.cookieHeader(), 'user');
      check('AI chatbot connects', ok);
      if (ok) {
        const answer = waitForEvent(socket, 'answer', 60000);
        socket.emit('question', 'What work was done on my project recently?');
        const reply = (await answer)?.reply || '';
        check('AI chatbot answers', reply.length > 20 && !/technical issue|too many requests/i.test(reply), reply.slice(0, 200));
        socket.close();
      }
    } else skip('report + chatbot', 'AI_API_KEY not configured');

    section('Payment reminder & OTP emails');
    if (has.email) {
      const plan = await admin.post('/payment/create', { projectId, totalAmount: 100000, installments: [{ amount: 100000, dueDate: '2026-01-01' }] });
      check('payment plan created', plan.status === 201);
      const reminder = await admin.post('/payment/send-reminder', { planId: plan.data.plan._id, installmentId: plan.data.plan.installments[0]._id });
      check('payment reminder email sent', reminder.status === 200 && (await server.waitForLog('[EMAIL] "paymentReminder" sent')));
      const otp = await admin.post('/admin/forgot-password', { email: env.ADMIN_EMAIL });
      check('password reset OTP email sent', otp.status === 200 && (await server.waitForLog('[EMAIL] "otp" sent')), JSON.stringify(otp.data));
    } else skip('payment + OTP emails', 'SMTP not configured');

    section('Team, quotations & documents');
    const invite = await admin.post('/admin/team', { name: 'Integration Designer', email: plusAddress('designer'), teamRole: 'designer' });
    teamMemberId = invite.data?.member?._id;
    check('team member invited', invite.status === 201, JSON.stringify(invite.data));
    if (has.email) check('team invitation emailed', invite.data?.emailSent === true, JSON.stringify(invite.data));
    const quote = await admin.post('/quotation', { projectId, title: 'Integration quotation', items: [{ room: 'Kitchen', description: 'Modular kitchen', quantity: 1, unit: 'set', rate: 150000 }] });
    check('quotation drafted', quote.status === 201, JSON.stringify(quote.data));
    const sent = await admin.post(`/quotation/${quote.data.quotation?._id}/send`, {});
    check('quotation sent', sent.status === 200, JSON.stringify(sent.data));
    if (has.email) check('quotation email sent', await server.waitForLog('[EMAIL] "quotation" sent'));
    const pdfOk = async (url) => {
      const res = await admin.raw(url);
      return res.status === 200 && Buffer.from(await res.arrayBuffer()).subarray(0, 4).toString() === '%PDF';
    };
    check('quotation PDF renders', await pdfOk(`/quotation/${quote.data.quotation?._id}/pdf`));
    const docPlan = await admin.get(`/payment/project/${projectId}`);
    const docIns = docPlan.data?.plan?.installments?.[0];
    if (docIns) check('invoice PDF renders', await pdfOk(`/payment/document/${docPlan.data.plan._id}/${docIns._id}`));
    const pushCfg = (await admin.get('/push/config')).data;
    if (env.VAPID_PUBLIC_KEY) check('web push configured', pushCfg.webPush === true, JSON.stringify(pushCfg));
    else skip('web push', 'VAPID keys not configured');
    if (teamMemberId) check('team member removed', (await admin.del(`/admin/team/${teamMemberId}`)).status === 200);
    teamMemberId = null;

    section('Cleanup');
    check('project deleted (cascade)', (await admin.post('/project/delete', { id: projectId })).status === 200);
    projectId = null;
    if (has.cloudinary && uploadedUrls.length) {
      cloudinary.config({ cloud_name: env.CLOUDINARY_CLOUD_NAME, api_key: env.CLOUDINARY_API_KEY, api_secret: env.CLOUDINARY_API_SECRET });
      await sleep(3000);
      let remaining = 0;
      for (const url of uploadedUrls) {
        const asset = parseCloudinaryUrl(url);
        const stillThere = await cloudinary.api
          .resource(asset.publicId, { resource_type: asset.resourceType })
          .then(() => true)
          .catch((err) => err?.error?.http_code !== 404);
        if (stillThere) remaining++;
      }
      check(`all ${uploadedUrls.length} Cloudinary test uploads deleted`, remaining === 0, `${remaining} still present`);
    }
    check('test client deleted', (await admin.post('/user/delete', { id: clientId })).status === 200);
    clientId = null;

    const crashes = server.getLog().match(/UnhandledPromiseRejection|TypeError|ReferenceError/g);
    check('no crashes in server log', !crashes, crashes?.join(', '));
  } catch (error) {
    results.failed++;
    console.error('\nIntegration run aborted:', error.message || error);
    if (/querySrv ENOTFOUND|ENOTFOUND/.test(String(error))) {
      console.error('The MongoDB host in MONGOURL does not exist (DNS lookup failed). The Atlas cluster may have been deleted or renamed —');
      console.error('copy a fresh connection string from Atlas → Connect → Drivers. To test the other services meanwhile: INTEGRATION_MONGOURL=memory npm run test:integration');
    }
    if (/not authorized|Unauthorized/i.test(String(error))) {
      console.error(`Your MongoDB user cannot use the "${testDbName}" database. Grant it readWrite on any database, or set INTEGRATION_MONGOURL to a URI for a spare test database.`);
    }
  } finally {
    // Best-effort cleanup if the run stopped half way
    if (projectId) await admin.post('/project/delete', { id: projectId }).catch(() => {});
    if (teamMemberId) await admin.del(`/admin/team/${teamMemberId}`).catch(() => {});
    if (clientId) await admin.post('/user/delete', { id: clientId }).catch(() => {});
    if (mongoose.connection.readyState === 1 && (!env.INTEGRATION_MONGOURL || memoryServer)) {
      const testDb = mongoose.connection.db;
      try {
        await testDb.dropDatabase();
      } catch {
        // Atlas "readWrite" users may not drop databases; an empty database disappears on its own.
        for (const { name } of await testDb.listCollections({}, { nameOnly: true }).toArray()) {
          await testDb.dropCollection(name).catch(() => {});
        }
      }
      const remaining = await testDb.listCollections({}, { nameOnly: true }).toArray().catch(() => []);
      console.log(remaining.length ? `\nWARNING: could not fully remove test database ${testDbName}` : `\nRemoved test database ${testDbName}`);
    }
    await mongoose.disconnect().catch(() => {});
    console.log(`\n${results.passed} passed, ${results.failed} failed, ${results.skipped} skipped`);
    if (results.failed && server) console.log('\n--- server log (tail) ---\n' + server.getLog().split('\n').slice(-40).join('\n'));
    server?.stop();
    await memoryServer?.stop();
    process.exit(results.failed ? 1 : 0);
  }
})();
