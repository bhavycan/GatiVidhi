const mongoose = require('mongoose');

// In-app copy of a push sent to a team member, for events that have no other in-app home
// (a quotation accepted or declined, a worker's site photos). Tickets, approval responses and
// chat already show up in the admin notification panel and chat badge, so they are not stored here.
// `tag` is the same tag the push carried: tapping that push marks these rows read.
const adminNotificationSchema = new mongoose.Schema({
  adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'admin', required: true },
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'project' },
  kind: { type: String, default: 'activity' },
  title: { type: String, default: '' },
  message: { type: String, required: true },
  url: { type: String, default: '/admin/profile' },
  tag: { type: String, default: '' },
  read: { type: Boolean, default: false },
}, { timestamps: true });

adminNotificationSchema.index({ adminId: 1, read: 1, createdAt: -1 });
adminNotificationSchema.index({ adminId: 1, tag: 1 });
// Old activity disappears on its own after 30 days.
adminNotificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

const adminNotificationModel = mongoose.model('adminnotification', adminNotificationSchema);
module.exports = { adminNotificationModel };
