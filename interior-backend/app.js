const { validateEnv, allowedOrigins, port } = require('./config/env');
validateEnv();

const express = require('express');
const http = require('http');
const path = require('path');
const socketIo = require('socket.io');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const multer = require('multer');
const rateLimit = require('express-rate-limit');

const connectDb = require('./config/mongoose');
const connectCloudinary = require('./config/cloudinary');
const connectSocket = require('./config/socketio');
const adminSeederScript = require('./utils/adminSeederScript');
const { runMigrations } = require('./utils/migrations');
const emailCron = require('./cron/emailCron');

const userRoute = require('./routes/userRoute');
const projectRoute = require('./routes/projectRoute');
const adminRoute = require('./routes/adminRoute');
const updateRoute = require('./routes/updateRoute');
const reportRoute = require('./routes/reportRoute');
const chatRoute = require('./routes/chatRoute');
const taskRoute = require('./routes/taskRoute');
const commentRoute = require('./routes/commentRoute');
const noteRoute = require('./routes/noteRoute');
const templateRoute = require('./routes/templateRoute');
const materialRoute = require('./routes/materialRoute');
const workerRoute = require('./routes/workerRoute');
const approvalRoute = require('./routes/approvalRoute');
const paymentRoute = require('./routes/paymentRoute');
const arRoute = require('./routes/arRoute');
const pushRoute = require('./routes/pushRoute');
const quotationRoute = require('./routes/quotationRoute');
const aiImageRoute = require('./routes/aiImageRoute');
const budgetRoute = require('./routes/budgetRoute');
const purchaseRoute = require('./routes/purchaseRoute');

const app = express();
const server = http.createServer(app);
const ORIGINS = allowedOrigins();

// Behind a PaaS proxy (Render, Railway, ...) the client IP comes from X-Forwarded-For;
// needed for per-IP rate limiting. Set TRUST_PROXY=0 when exposing Node directly.
app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 1));
app.set('view engine', 'ejs');

const io = socketIo(server, {
  cors: { origin: ORIGINS, credentials: true, methods: ['GET', 'POST'] },
});

connectDb().then(runMigrations);
adminSeederScript();
connectCloudinary();
connectSocket(io);
emailCron.start();

app.use(cors({ origin: ORIGINS, credentials: true }));
// AI Aspiration sends generated pictures back as base64 when saving them.
app.use('/ai-image', express.json({ limit: '12mb' }));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

// Brute-force protection, per role and per IP (15 min window).
// Logins count only failures, so many workers on one site network don't lock each other out.
const limiter = (max, message, extra = {}) =>
  rateLimit({ windowMs: 15 * 60 * 1000, max, message, standardHeaders: true, legacyHeaders: false, ...extra });

for (const role of ['user', 'admin', 'worker']) {
  app.use(`/${role}/login`, limiter(10, 'Too many failed login attempts, please try again after 15 minutes', { skipSuccessfulRequests: true }));
  const passwordResetLimiter = limiter(10, 'Too many password reset attempts, please try again after 15 minutes');
  app.use(`/${role}/forgot-password`, passwordResetLimiter);
  app.use(`/${role}/reset-password`, passwordResetLimiter);
}

// Image generation costs money per picture: cap it per IP.
app.use('/ai-image/generate', limiter(30, 'Too many images generated, please try again after 15 minutes'));

app.get('/', (req, res) => res.send('GatiVidhi API is running'));
app.get('/health', (req, res) => res.json({ ok: true, uptime: process.uptime() }));

app.use('/user', userRoute);
app.use('/project', projectRoute);
app.use('/admin', adminRoute);
app.use('/update', updateRoute);
app.use('/report', reportRoute);
app.use('/chat', chatRoute);
app.use('/task', taskRoute);
app.use('/comment', commentRoute);
app.use('/note', noteRoute);
app.use('/template', templateRoute);
app.use('/material', materialRoute);
app.use('/worker', workerRoute);
app.use('/approval', approvalRoute);
app.use('/payment', paymentRoute);
app.use('/ar', arRoute);
app.use('/push', pushRoute);
app.use('/quotation', quotationRoute);
app.use('/ai-image', aiImageRoute);
app.use('/budget', budgetRoute);
app.use('/purchase', purchaseRoute);

app.use((req, res) => res.status(404).send('Not found'));

// Upload validation errors (size/type) become readable 400s instead of HTML 500s.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'File is too large (max 200 MB)' : err.message;
    return res.status(400).send(message);
  }
  if (err?.message?.startsWith('Only images')) return res.status(400).send(err.message);
  console.error('[UNHANDLED]', err);
  res.status(500).send('Something went wrong');
});

server.listen(port(), () => console.log(`GatiVidhi API listening on port ${port()}`));
