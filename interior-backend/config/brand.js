// White-label settings for one deployment (one interior design firm).
// Every customer-facing name, contact detail and email signature comes from here,
// so selling the app to another firm only requires changing environment variables.
require('dotenv').config();
const { clientAppUrl } = require('./env');

const env = (key, fallback = '') => (process.env[key] || '').trim() || fallback;

const brand = {
  appName: env('APP_NAME', 'GatiVidhi'),
  companyName: env('COMPANY_NAME', 'Tanika Associates'),
  tagline: env('COMPANY_TAGLINE', 'Transforming spaces. Creating stories.'),
  supportEmail: env('SUPPORT_EMAIL'),
  supportPhone: env('SUPPORT_PHONE'),
  address: env('COMPANY_ADDRESS'),
  website: env('COMPANY_WEBSITE'),
  primaryColor: env('BRAND_COLOR', '#883bbc'),
  get appUrl() {
    return clientAppUrl().replace(/\/$/, '');
  },
};

// Deep link into the hash-routed web app, e.g. appLink('/user/approval').
brand.appLink = (route = '/') => `${brand.appUrl}/#${route}`;

module.exports = brand;
