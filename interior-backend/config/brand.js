// White-label settings for one deployment (one interior design firm).
// Every customer-facing name, contact detail and email signature comes from here,
// so selling the app to another firm only requires changing environment variables.
require('dotenv').config();
const { clientAppUrl } = require('./env');

const env = (key, fallback = '') => (process.env[key] || '').trim() || fallback;
// Multi-line values are written on one line in .env, separated by "|".
const lines = (key, fallback = []) => {
  const value = env(key);
  return value ? value.split('|').map((l) => l.trim()).filter(Boolean) : fallback;
};
const number = (key, fallback) => {
  const value = Number(env(key));
  return env(key) && Number.isFinite(value) ? value : fallback;
};

const DEFAULT_QUOTATION_TERMS = [
  'Prices are valid until the date shown on this quotation.',
  'Work not listed in this quotation will be quoted separately.',
  'Payments are due as per the agreed payment schedule.',
  'Final measurements on site may change quantities; the final bill uses actual quantities.',
];

const brand = {
  appName: env('APP_NAME', 'GatiVidhi'),
  companyName: env('COMPANY_NAME', 'Tanika Associates'),
  tagline: env('COMPANY_TAGLINE', 'Transforming spaces. Creating stories.'),
  supportEmail: env('SUPPORT_EMAIL'),
  supportPhone: env('SUPPORT_PHONE'),
  address: env('COMPANY_ADDRESS'),
  website: env('COMPANY_WEBSITE'),
  primaryColor: env('BRAND_COLOR', '#883bbc'),

  // Quotations, invoices and receipts (PDF documents)
  gstin: env('COMPANY_GSTIN'),
  logoUrl: env('COMPANY_LOGO_URL'), // PNG or JPEG
  paymentDetails: lines('PAYMENT_DETAILS'), // e.g. "Bank: HDFC|A/c: 1234|IFSC: HDFC0001|UPI: studio@hdfc"
  quotationTerms: lines('QUOTATION_TERMS', DEFAULT_QUOTATION_TERMS),
  invoiceNote: env('INVOICE_NOTE'),
  defaultTaxPercent: number('DEFAULT_TAX_PERCENT', 18),
  quotationValidDays: number('QUOTATION_VALID_DAYS', 15),
  get appUrl() {
    return clientAppUrl().replace(/\/$/, '');
  },
};

// Deep link into the hash-routed web app, e.g. appLink('/user/approval').
brand.appLink = (route = '/') => `${brand.appUrl}/#${route}`;

module.exports = brand;
