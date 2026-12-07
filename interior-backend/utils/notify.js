// "Who hears about what": every event that should reach a person goes through here.
//
//   notifyClient(projectId, type, message)   → in-app notification on the project + push to the client
//   notifyTeam(projectId, { title, body })   → push to owners/managers and the designers on that project
//   notifyWorker(workerId, message)          → in-app worker notification + push to the worker
//
// All of them are safe to fire and forget: failures are logged, never thrown.
const { projectModel } = require('../models/projectModel');
const { adminModel } = require('../models/adminModel');
const { workerModel } = require('../models/workerModel');
const brand = require('../config/brand');
const { sendPush } = require('./push');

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
const notifyClient = async (projectId, type, message, { inApp = true, title } = {}) => {
  try {
    const project = inApp
      ? await projectModel.findOneAndUpdate({ _id: projectId }, { $push: { notifications: { type, message } } }, { projection: { clientId: 1 } }).lean()
      : await projectModel.findById(projectId).select('clientId').lean();
    if (!project) return;
    sendPush('user', project.clientId, {
      title: title || CLIENT_TITLES[type] || brand.companyName,
      body: message,
      url: CLIENT_ROUTES[type] || '/user/profile',
      tag: `${type}-${projectId}`,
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

// Push to the team of a project. `url` is an admin route; `exclude` skips one admin (the actor).
const notifyTeam = async (projectId, { title, body, url = '/admin/profile', tag, exclude } = {}) => {
  try {
    const ids = (await teamFor(projectId)).filter((id) => !exclude || String(id) !== String(exclude));
    await sendPush('admin', ids, { title, body, url, tag });
  } catch (error) {
    log('TEAM')(error);
  }
};

const notifyWorker = async (workerId, message, { url = '/worker/profile' } = {}) => {
  try {
    await workerModel.updateOne({ _id: workerId }, { $push: { notifications: { message } } });
    await sendPush('worker', workerId, { title: brand.companyName, body: message, url, tag: `worker-${workerId}` });
  } catch (error) {
    log('WORKER')(error);
  }
};

module.exports = { notifyClient, notifyTeam, notifyWorker, CLIENT_ROUTES };
