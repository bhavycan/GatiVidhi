const mongoose = require('mongoose');

// One row per device (and role) that agreed to receive push notifications.
//   kind 'web' → Web Push subscription (browser / installed PWA): endpoint + keys
//   kind 'fcm' → Firebase Cloud Messaging token from the Android/iOS app
// `key` is the endpoint or token; the same browser can be subscribed as client and admin.
const pushSubscriptionSchema = new mongoose.Schema({
  role: { type: String, enum: ['user', 'admin', 'worker'], required: true },
  ownerId: { type: mongoose.Schema.Types.ObjectId, required: true },
  kind: { type: String, enum: ['web', 'fcm'], required: true },
  key: { type: String, required: true },
  keys: {
    p256dh: { type: String },
    auth: { type: String },
  },
  userAgent: { type: String, default: '' },
  lastSuccessAt: { type: Date, default: null },
}, { timestamps: true });

pushSubscriptionSchema.index({ key: 1, role: 1 }, { unique: true });
pushSubscriptionSchema.index({ role: 1, ownerId: 1 });

const pushSubscriptionModel = mongoose.model('pushsubscription', pushSubscriptionSchema);
module.exports = { pushSubscriptionModel };
