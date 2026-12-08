const { pushSubscriptionModel } = require('../models/pushSubscriptionModel');
const { userModel } = require('../models/userModel');
const { workerModel } = require('../models/workerModel');
const { pushConfig, sendPush, webPushEnabled, nativePushEnabled } = require('../utils/push');
const { markSeen } = require('../utils/notify');
const brand = require('../config/brand');

// The account behind the cookie of `role` (set by the role middleware in pushRoute.js).
const ownerIdFor = async (role, req) => {
  if (role === 'admin') return req.admin._id;
  const model = role === 'user' ? userModel : workerModel;
  return (await model.findOne({ email: req[role].email }).select('_id').lean())?._id || null;
};

// GET /push/config — public: which push channels this server can deliver.
module.exports.pushConfigController = (req, res) => res.status(200).json(pushConfig());

// POST /push/subscribe  { role, subscription }  (web)  or  { role, token, platform }  (native)
module.exports.subscribeController = async (req, res) => {
  const { role, subscription, token } = req.body;
  const isWeb = Boolean(subscription);
  try {
    if (isWeb) {
      if (!webPushEnabled()) return res.status(503).send('Push notifications are not configured on this server');
      if (typeof subscription.endpoint !== 'string' || !/^https:\/\//.test(subscription.endpoint) || !subscription.keys?.p256dh || !subscription.keys?.auth) {
        return res.status(400).send('Invalid push subscription');
      }
    } else {
      if (!nativePushEnabled()) return res.status(503).send('App push notifications are not configured on this server');
      if (typeof token !== 'string' || token.length < 20 || token.length > 4096) return res.status(400).send('Invalid device token');
    }

    const ownerId = await ownerIdFor(role, req);
    if (!ownerId) return res.status(404).send('Account not found');

    const key = isWeb ? subscription.endpoint : token;
    await pushSubscriptionModel.findOneAndUpdate(
      { key, role },
      {
        $set: {
          ownerId,
          kind: isWeb ? 'web' : 'fcm',
          keys: isWeb ? { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth } : undefined,
          userAgent: String(req.get('user-agent') || '').slice(0, 300),
        },
      },
      { upsert: true, setDefaultsOnInsert: true }
    );
    res.status(200).json({ subscribed: true });
  } catch (error) {
    console.error('[PUSH SUBSCRIBE]', error);
    res.status(500).send('Something went wrong');
  }
};

// POST /push/unsubscribe  { role, endpoint | token } — no login needed: knowing the
// device's endpoint/token is proof enough, and it must work during logout.
module.exports.unsubscribeController = async (req, res) => {
  const { role } = req.body;
  const key = req.body.endpoint || req.body.token;
  if (typeof key !== 'string' || !key) return res.status(400).send('endpoint or token is required');
  try {
    const filter = { key };
    if (['user', 'admin', 'worker'].includes(role)) filter.role = role;
    await pushSubscriptionModel.deleteMany(filter);
    res.status(200).json({ subscribed: false });
  } catch (error) {
    console.error('[PUSH UNSUBSCRIBE]', error);
    res.status(500).send('Something went wrong');
  }
};

// POST /push/test { role } — sends a test notification to every device of the caller.
module.exports.testPushController = async (req, res) => {
  const { role } = req.body;
  try {
    const ownerId = await ownerIdFor(role, req);
    const delivered = await sendPush(role, ownerId, {
      title: brand.appName,
      body: 'Notifications are working. You will hear from us here.',
      url: role === 'user' ? '/user/profile' : `/${role}/profile`,
      tag: 'test',
    });
    if (!delivered) return res.status(404).send('No device of yours is subscribed yet');
    res.status(200).json({ delivered });
  } catch (error) {
    console.error('[PUSH TEST]', error);
    res.status(500).send('Something went wrong');
  }
};

// POST /push/seen { role, tag } — a push was tapped: clear the in-app notifications behind it,
// so the bell in the app matches what the person has already seen on the phone.
module.exports.pushSeenController = async (req, res) => {
  const { role, tag } = req.body;
  if (typeof tag !== 'string' || !tag.trim()) return res.status(400).send('tag is required');
  try {
    const owner = role === 'admin' ? req.admin : { _id: await ownerIdFor(role, req) };
    if (!owner._id) return res.status(404).send('Account not found');
    // Devices see the tag prefixed with the role ("admin:quotation-…"); stored tags have no prefix.
    await markSeen(role, owner, tag.trim().replace(/^(user|admin|worker):/, ''));
    res.status(200).json({ seen: true });
  } catch (error) {
    console.error('[PUSH SEEN]', error);
    res.status(500).send('Something went wrong');
  }
};
