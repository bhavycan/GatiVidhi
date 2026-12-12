// "Who hears about what": every event that should reach a person goes through here.
//
//   notifyClient(projectId, type, message)   → in-app notification on the project + push to the client
//   notifyTeam(projectId, { title, body })   → in-app activity + push to owners/managers and the project's designers
//   notifyAdmin(adminId, projectId, {...})   → in-app activity + push to one team member
//   notifyWorker(workerId, message)          → in-app worker notification + push to the worker
//
// Push and in-app stay in step through the push `tag`: the in-app entry stores the same tag, and
// `markSeen(role, ownerId, tag)` (called when a push is tapped) clears the in-app entries behind it.
// All of them are safe to fire and forget: failures are logged, never thrown.
const { projectModel } = require('../models/projectModel');
const { adminModel } = require('../models/adminModel');
const { workerModel } = require('../models/workerModel');
const { adminNotificationModel } = require('../models/adminNotificationModel');
const { approvalModel } = require('../models/approvalModel');
const brand = require('../config/brand');
const { sendPush } = require('./push');
const { projectScope } = require('./teamAccess');

// Where tapping the notification opens the client app, per notification type.
const CLIENT_ROUTES = {
  update: '/user/update',
  task: '/user/projectview',
  ticket: '/user/ticket',
  report: '/user/report',
  approval: '/user/approval',
  payment: '/user/payments',
  quotation: '/user/quotations',
  message: '/user/support',
};

const CLIENT_TITLES = {
  update: 'New site update',
  task: 'Progress update',
  ticket: 'Support ticket',
  report: 'Weekly report',
  approval: 'Approval needed',
  payment: 'Payments',
  quotation: 'Quotation',
  message: 'New message',
};

const log = (label) => (error) => console.error(`[NOTIFY ${label}]`, error?.message || error);

// In-app notification (stored on the project) + push to the project's client.
// `inApp: false` sends only the push (used for chat messages, which have their own unread badge).
const clientTag = (type, projectId) => `${type}-${projectId}`;

const notifyClient = async (projectId, type, message, { inApp = true, title } = {}) => {
  try {
    const tag = clientTag(type, projectId);
    const project = inApp
      ? await projectModel.findOneAndUpdate({ _id: projectId }, { $push: { notifications: { type, message, tag } } }, { projection: { clientId: 1 } }).lean()
      : await projectModel.findById(projectId).select('clientId').lean();
    if (!project) return;
    sendPush('user', project.clientId, {
      title: title || CLIENT_TITLES[type] || brand.companyName,
      body: message,
      url: CLIENT_ROUTES[type] || '/user/profile',
      tag,
    }).catch(log('CLIENT PUSH'));
  } catch (error) {
    log('CLIENT')(error);
  }
};

// Admin ids who should hear about a project: every owner and manager plus its designers.
const teamFor = async (projectId) => {
  const [leaders, project] = await Promise.all([
    adminModel.find({ teamRole: { $in: ['owner', 'manager'] } }).distinct('_id'),
    projectModel.findById(projectId).select('team').lean(),
  ]);
  const ids = new Map([...leaders, ...(project?.team || [])].map((id) => [String(id), id]));
  return [...ids.values()];
};

// Push to the team of a project, plus an in-app activity entry for each of them.
// `url` is an admin route; `exclude` skips one admin (the actor). `inApp: false` sends only the push,
// for events the admin panel already lists on its own (open tickets, approval responses, chat).
const notifyTeam = async (projectId, { title, body, url = '/admin/profile', tag, exclude, kind = 'activity', inApp = true } = {}) => {
  try {
    const ids = (await teamFor(projectId)).filter((id) => !exclude || String(id) !== String(exclude));
    if (!ids.length) return;
    if (inApp) {
      await adminNotificationModel.insertMany(ids.map((adminId) => ({
        adminId, projectId, kind, title: title || '', message: body || title || '', url, tag: tag || '',
      })));
    }
    await sendPush('admin', ids, { title, body, url, tag });
  } catch (error) {
    log('TEAM')(error);
  }
};

// One team member (e.g. a task was assigned to them): in-app activity + push.
const notifyAdmin = async (adminId, projectId, { title, body, url = '/admin/task', tag, kind = 'activity' } = {}) => {
  try {
    await adminNotificationModel.create({ adminId, projectId, kind, title: title || '', message: body || title || '', url, tag: tag || '' });
    await sendPush('admin', [adminId], { title, body, url, tag });
  } catch (error) {
    log('ADMIN')(error);
  }
};

const notifyWorker = async (workerId, message, { url = '/worker/profile' } = {}) => {
  try {
    const tag = `worker-${workerId}`;
    await workerModel.updateOne({ _id: workerId }, { $push: { notifications: { message, tag } } });
    await sendPush('worker', workerId, { title: brand.companyName, body: message, url, tag });
  } catch (error) {
    log('WORKER')(error);
  }
};

// A push with `tag` was tapped (or seen): clear what it stands for in the app, so the bell
// and the phone's notification shade agree. Unknown or foreign tags simply match nothing.
//   user   → removes the project's in-app notifications with that tag
//   admin  → marks the admin's activity entries read; `approval-<id>` also marks that response seen
//   worker → marks the worker's notifications read
const markSeen = async (role, owner, tag) => {
  const value = String(tag || '').slice(0, 120);
  if (!value) return;
  if (role === 'user') {
    await projectModel.updateOne({ clientId: owner._id }, { $pull: { notifications: { tag: value } } });
  } else if (role === 'admin') {
    await adminNotificationModel.updateMany({ adminId: owner._id, tag: value, read: false }, { $set: { read: true } });
    const approvalId = value.match(/^approval-([a-f0-9]{24})$/)?.[1];
    if (approvalId) {
      await approvalModel.updateOne(
        { _id: approvalId, status: { $in: ['approved', 'rejected'] }, ...(await projectScope(owner)) },
        { $set: { adminSeen: true } }
      );
    }
  } else if (role === 'worker') {
    await workerModel.updateOne({ _id: owner._id }, { $set: { 'notifications.$[n].read': true } }, { arrayFilters: [{ 'n.tag': value }] });
  }
};

module.exports = { notifyClient, notifyTeam, notifyAdmin, notifyWorker, markSeen, CLIENT_ROUTES };
