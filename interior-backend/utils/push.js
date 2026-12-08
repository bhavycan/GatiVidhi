// Push notifications to phones and browsers.
//
//   Web Push (browsers, installed PWA): needs VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY
//     (generate once with `npx web-push generate-vapid-keys`).
//   Native app (Capacitor, Android/iOS): needs FIREBASE_SERVICE_ACCOUNT — the Firebase
//     service-account JSON (raw or base64) — and google-services.json in the Android build.
//
// Either half can be missing: sending then silently does nothing. Sending never throws,
// so callers can fire and forget. Dead subscriptions (uninstalled app, revoked permission)
// are deleted when the push service reports them gone.
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const webpush = require('web-push');
const { pushSubscriptionModel } = require('../models/pushSubscriptionModel');
const brand = require('../config/brand');

const env = (key) => (process.env[key] || '').trim();

// ── Web Push ────────────────────────────────────────────────────────────────

let vapidReady = null;
const webPushEnabled = () => {
  if (vapidReady !== null) return vapidReady;
  const publicKey = env('VAPID_PUBLIC_KEY');
  const privateKey = env('VAPID_PRIVATE_KEY');
  if (!publicKey || !privateKey) return (vapidReady = false);
  const contact = env('VAPID_SUBJECT') || `mailto:${brand.supportEmail || env('ADMIN_EMAIL')}`;
  try {
    webpush.setVapidDetails(contact, publicKey, privateKey);
    vapidReady = true;
  } catch (error) {
    console.error('[PUSH] Invalid VAPID configuration:', error.message);
    vapidReady = false;
  }
  return vapidReady;
};

// Web Push "Topic" (a newer push with the same topic replaces an undelivered one): at most
// 32 URL-safe base64 characters, so tags are hashed rather than cut short.
const topicFor = (tag) => crypto.createHash('sha256').update(String(tag)).digest('base64url').slice(0, 32);

const sendWeb = async (sub, payload) => {
  try {
    await webpush.sendNotification(
      { endpoint: sub.key, keys: { p256dh: sub.keys?.p256dh, auth: sub.keys?.auth } },
      JSON.stringify(payload),
      { TTL: 24 * 60 * 60, urgency: 'high', topic: payload.tag ? topicFor(payload.tag) : undefined }
    );
    return 'ok';
  } catch (error) {
    if (error.statusCode === 404 || error.statusCode === 410) return 'gone';
    console.error('[PUSH] Web push failed:', error.statusCode || '', error.body || error.message);
    return 'error';
  }
};

// ── Firebase Cloud Messaging (native app) ───────────────────────────────────

let serviceAccount;
const fcmAccount = () => {
  if (serviceAccount !== undefined) return serviceAccount;
  const raw = env('FIREBASE_SERVICE_ACCOUNT');
  serviceAccount = null;
  if (!raw) return null;
  try {
    const json = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
    const parsed = JSON.parse(json);
    if (parsed.client_email && parsed.private_key && parsed.project_id) serviceAccount = parsed;
    else console.error('[PUSH] FIREBASE_SERVICE_ACCOUNT is missing client_email, private_key or project_id');
  } catch {
    console.error('[PUSH] FIREBASE_SERVICE_ACCOUNT is not valid JSON (or base64 of JSON)');
  }
  return serviceAccount;
};
const nativePushEnabled = () => Boolean(fcmAccount());

let cachedToken = { value: null, expiresAt: 0 };
const fcmAccessToken = async () => {
  if (cachedToken.value && Date.now() < cachedToken.expiresAt) return cachedToken.value;
  const account = fcmAccount();
  const now = Math.floor(Date.now() / 1000);
  const assertion = jwt.sign(
    {
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: account.token_uri || 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    },
    account.private_key,
    { algorithm: 'RS256' }
  );
  const res = await fetch(account.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) throw new Error(`FCM auth failed: ${data.error_description || data.error || res.status}`);
  cachedToken = { value: data.access_token, expiresAt: Date.now() + (data.expires_in - 120) * 1000 };
  return cachedToken.value;
};

const sendFcm = async (sub, payload) => {
  try {
    const account = fcmAccount();
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await fcmAccessToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: {
          token: sub.key,
          notification: { title: payload.title, body: payload.body },
          data: { url: payload.url || '/', tag: payload.tag || '' },
          android: { priority: 'high', notification: { tag: payload.tag || undefined, color: brand.primaryColor } },
        },
      }),
    });
    if (res.ok) return 'ok';
    const body = await res.text();
    if (res.status === 404 || /UNREGISTERED|registration-token-not-registered/.test(body)) return 'gone';
    console.error('[PUSH] FCM failed:', res.status, body.slice(0, 300));
    return 'error';
  } catch (error) {
    console.error('[PUSH] FCM failed:', error.message);
    return 'error';
  }
};

// ── Public API ──────────────────────────────────────────────────────────────

const pushConfig = () => ({
  webPush: webPushEnabled(),
  publicKey: webPushEnabled() ? env('VAPID_PUBLIC_KEY') : null,
  nativePush: nativePushEnabled(),
});

// payload: { title, body, url (hash route like '/user/update'), tag }
// The tag the device sees is prefixed with the role ("user:quotation-…"), so the app can tell
// whose notification it is (one phone can be signed in as client and as team member) and
// clear the matching in-app entries with POST /push/seen.
const sendPush = async (role, ownerIds, payload) => {
  try {
    const ids = [].concat(ownerIds || []).filter(Boolean);
    if (!ids.length || (!webPushEnabled() && !nativePushEnabled())) return 0;
    const kinds = [webPushEnabled() && 'web', nativePushEnabled() && 'fcm'].filter(Boolean);
    const subs = await pushSubscriptionModel.find({ role, ownerId: { $in: ids }, kind: { $in: kinds } }).lean();
    if (!subs.length) return 0;

    const message = { title: payload.title || brand.appName, body: payload.body || '', url: payload.url || '/', tag: payload.tag ? `${role}:${payload.tag}` : '' };
    const outcomes = await Promise.all(subs.map((sub) => (sub.kind === 'web' ? sendWeb(sub, message) : sendFcm(sub, message))));

    const gone = subs.filter((_, i) => outcomes[i] === 'gone').map((s) => s._id);
    const delivered = subs.filter((_, i) => outcomes[i] === 'ok').map((s) => s._id);
    await Promise.all([
      gone.length && pushSubscriptionModel.deleteMany({ _id: { $in: gone } }),
      delivered.length && pushSubscriptionModel.updateMany({ _id: { $in: delivered } }, { $set: { lastSuccessAt: new Date() } }),
    ]);
    return delivered.length;
  } catch (error) {
    console.error('[PUSH] Send failed:', error.message || error);
    return 0;
  }
};

const removeSubscriptionsOf = (role, ownerId) => pushSubscriptionModel.deleteMany({ role, ownerId });

module.exports = { pushConfig, sendPush, removeSubscriptionsOf, webPushEnabled, nativePushEnabled };
