// Small, dependency-free test toolkit shared by test/e2e.js and test/integration.js.
const path = require('path');
const { spawn } = require('child_process');
const { io } = require('socket.io-client');

const BACKEND_DIR = path.join(__dirname, '..');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const createReporter = () => {
  const results = { passed: 0, failed: 0, skipped: 0 };
  const check = (name, condition, detail = '') => {
    if (condition) {
      results.passed++;
      console.log(`  ✓ ${name}`);
    } else {
      results.failed++;
      console.log(`  ✗ ${name}${detail ? `  → ${detail}` : ''}`);
    }
    return Boolean(condition);
  };
  const skip = (name, reason) => {
    results.skipped++;
    console.log(`  - ${name} (skipped: ${reason})`);
  };
  const section = (title) => console.log(`\n${title}`);
  return { check, skip, section, results };
};

// Starts `node app.js` with extra env vars; resolves once it is listening.
const startServer = async (env, { readyText = 'listening', timeoutMs = 60000 } = {}) => {
  const child = spawn(process.execPath, ['app.js'], { cwd: BACKEND_DIR, env: { ...process.env, ...env } });
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));
  const getLog = () => log;

  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (log.includes(readyText) && log.includes('admin')) break;
    if (child.exitCode !== null) throw new Error(`Server exited early:\n${log}`);
    await sleep(250);
  }
  if (!log.includes(readyText)) throw new Error(`Server did not start in time:\n${log}`);

  // Resolves when `text` appears in the server log (e.g. "[EMAIL] "otp" sent").
  const waitForLog = async (text, ms = 30000) => {
    const stop = Date.now() + ms;
    while (Date.now() < stop) {
      if (log.includes(text)) return true;
      await sleep(250);
    }
    return false;
  };

  return { child, getLog, waitForLog, stop: () => child.kill() };
};

// Cookie-jar HTTP client (the API authenticates with cookies).
const createAgent = (baseUrl) => {
  const jar = {};
  const cookieHeader = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
  const call = async (method, url, { json, form } = {}) => {
    const headers = { Cookie: cookieHeader() };
    let body;
    if (form) body = form;
    else if (json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(json);
    }
    const res = await fetch(baseUrl + url, { method, headers, body });
    for (const cookie of res.headers.getSetCookie()) {
      const [pair] = cookie.split(';');
      const idx = pair.indexOf('=');
      const key = pair.slice(0, idx);
      const value = pair.slice(idx + 1);
      if (value) jar[key] = value;
      else delete jar[key];
    }
    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
    return { status: res.status, data };
  };
  return {
    cookieHeader,
    get: (url) => call('GET', url),
    del: (url) => call('DELETE', url),
    post: (url, json) => call('POST', url, { json }),
    put: (url, json) => call('PUT', url, { json }),
    patch: (url, json) => call('PATCH', url, { json }),
    // Raw response (for binary downloads such as PDFs).
    raw: (url) => fetch(baseUrl + url, { headers: { Cookie: cookieHeader() } }),
    postForm: (url, form) => call('POST', url, { form }),
  };
};

const connectSocket = (baseUrl, namespace, cookie, role) =>
  new Promise((resolve) => {
    const socket = io(baseUrl + namespace, {
      extraHeaders: cookie ? { Cookie: cookie } : {},
      auth: role ? { role } : {},
      transports: ['websocket'],
      reconnection: false,
    });
    socket.on('connect', () => resolve({ socket, ok: true }));
    socket.on('connect_error', (err) => resolve({ socket, ok: false, error: err.message }));
  });

const waitForEvent = (socket, event, ms = 3000) =>
  new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    socket.once(event, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });

// Fake Web Push service for tests: an HTTPS server (throwaway self-signed certificate,
// trusted by the API via NODE_EXTRA_CA_CERTS) that decrypts every push it receives with
// the keys of the fake device it was addressed to. Endpoints starting with "gone" answer
// 410, like a real push service does for an uninstalled app.
const createPushService = async () => {
  const fs = require('fs');
  const os = require('os');
  const https = require('https');
  const crypto = require('crypto');
  const ece = require('http_ece');
  const selfsigned = require('selfsigned');

  const pems = selfsigned.generate([{ name: 'commonName', value: 'localhost' }], {
    days: 1,
    keySize: 2048,
    extensions: [{ name: 'subjectAltName', altNames: [{ type: 2, value: 'localhost' }] }],
  });
  const certFile = path.join(os.tmpdir(), `gatividhi-push-test-${process.pid}.pem`);
  fs.writeFileSync(certFile, pems.cert);

  const devices = new Map();
  const received = [];
  const server = https.createServer({ key: pems.private, cert: pems.cert }, (req, res) => {
    const name = decodeURIComponent(req.url.slice(1));
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      if (name.startsWith('gone')) {
        res.statusCode = 410;
        return res.end();
      }
      let payload = null;
      const device = devices.get(name);
      try {
        const plain = ece.decrypt(Buffer.concat(chunks), { version: 'aes128gcm', privateKey: device.ecdh, authSecret: device.auth });
        payload = JSON.parse(plain.toString());
      } catch {
        payload = { undecryptable: true };
      }
      received.push({ name, payload });
      res.statusCode = 201;
      res.end();
    });
  });
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();

  // A new fake browser subscription named `name`.
  const subscription = (name) => {
    const ecdh = crypto.createECDH('prime256v1');
    ecdh.generateKeys();
    const auth = crypto.randomBytes(16);
    devices.set(name, { ecdh, auth });
    return { endpoint: `https://localhost:${port}/${name}`, keys: { p256dh: ecdh.getPublicKey().toString('base64url'), auth: auth.toString('base64url') } };
  };

  const pushesFor = (name) => received.filter((r) => r.name === name).map((r) => r.payload);
  // Waits until `name` has received a push matching `predicate` (or times out → null).
  const waitForPush = async (name, predicate = () => true, ms = 5000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const hit = pushesFor(name).find(predicate);
      if (hit) return hit;
      await sleep(100);
    }
    return null;
  };

  const close = () => {
    server.close();
    try { fs.unlinkSync(certFile); } catch { /* already gone */ }
  };
  return { certFile, subscription, pushesFor, waitForPush, close };
};

module.exports = { sleep, createReporter, startServer, createAgent, connectSocket, waitForEvent, createPushService, BACKEND_DIR };
