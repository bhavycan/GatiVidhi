// Central place for environment configuration.
// Loads .env once and fails fast (with a readable message) when a variable the
// server cannot run without is missing.
require('dotenv').config();

const REQUIRED = [
  'MONGOURL',
  'ADMIN_EMAIL',
  'ADMIN_SECRET',
  'USER_JWT_SECRET',
  'ADMIN_JWT_SECRET',
  'WORKER_JWT_SECRET',
];

// Features that degrade (log a warning) instead of stopping the server.
const OPTIONAL_GROUPS = {
  'Cloudinary uploads': ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'],
  'Email (Brevo SMTP)': ['SMTP_USER', 'SMTP_PASS_KEY'],
  'Gemini AI (chatbot + weekly reports)': ['AI_API_KEY'],
};

const DEFAULT_ORIGINS = [
  'http://localhost:5173',
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
  'https://gati-vidhi.vercel.app',
  'https://gati-vidhi-bd4v.vercel.app',
];

const validateEnv = () => {
  const missing = REQUIRED.filter((key) => !process.env[key]);
  if (missing.length) {
    console.error(`[ENV] Missing required environment variables: ${missing.join(', ')}`);
    console.error('[ENV] Copy interior-backend/.env.example to .env and fill them in.');
    process.exit(1);
  }
  for (const [feature, keys] of Object.entries(OPTIONAL_GROUPS)) {
    const absent = keys.filter((key) => !process.env[key]);
    if (absent.length) console.warn(`[ENV] ${feature} disabled or degraded — missing: ${absent.join(', ')}`);
  }
  if (process.env.SMTP_USER && !process.env.SMTP_FROM) {
    console.warn('[ENV] SMTP_FROM is not set — emails use a fallback sender that may not be verified in Brevo.');
  }
  if (!process.env.COMPANY_NAME) {
    console.warn('[ENV] COMPANY_NAME is not set — using the default brand "Tanika Associates".');
  }
};

// Extra origins can be added without code changes: CORS_ORIGINS=https://a.com,https://b.com
const allowedOrigins = () => {
  const extra = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  return [...new Set([...DEFAULT_ORIGINS, ...extra])];
};

module.exports = {
  validateEnv,
  allowedOrigins,
  port: () => Number(process.env.PORT) || 3000,
  clientAppUrl: () => process.env.CLIENT_APP_URL || 'https://gati-vidhi.vercel.app',
};
