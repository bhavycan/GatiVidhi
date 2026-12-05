// Builds and publishes the AI-written weekly project report.
//   createReport(projectId, { force })  → { text } | { skipped: reason }
//   publishReport(projectId, text)      → saves the report + notifies the client in-app
//   emailReport(projectId, text)        → emails the client a summary with a link to the report
// `force` is used by the admin's manual "Generate report" button: it ignores the
// once-a-week rule and, when nothing was posted since the last report, falls back
// to the last 7 days of updates.
const { updateModel } = require('../models/updateModel');
const { userModel } = require('../models/userModel');
const { projectModel } = require('../models/projectModel');
const { reportModel } = require('../models/reportModel');
const { generateReport } = require('../config/gemini');
const isNewWeek = require('./checkNewWeek');
const sendEmail = require('./emailNotification');
const moment = require('moment');

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const SKIP_MESSAGES = {
  'no-project': 'Project does not exist',
  'already-this-week': 'A report was already published for this project this week',
  'no-updates': 'There are no new updates to summarise for this project yet',
  'empty-ai-response': 'The AI service returned an empty report. Please try again.',
};

const createReport = async (projectId, { force = false } = {}) => {
  const project = await projectModel.findById(projectId).lean();
  if (!project) return { skipped: 'no-project' };

  const latestReport = await reportModel.findOne({ projectId }).sort({ PublishedDate: -1 }).lean();
  if (!force && latestReport && !isNewWeek(new Date(latestReport.PublishedDate))) {
    return { skipped: 'already-this-week' };
  }

  const since = latestReport ? latestReport.PublishedDate : project.startDate;
  let updates = await updateModel.find({ projectId, createdAt: { $gt: since } }).sort({ createdAt: 1 }).lean();
  if (!updates.length && force) {
    updates = await updateModel
      .find({ projectId, createdAt: { $gt: new Date(Date.now() - WEEK_MS) } })
      .sort({ createdAt: 1 })
      .lean();
  }
  if (!updates.length) return { skipped: 'no-updates' };

  const client = await userModel.findById(project.clientId).select('name').lean();

  // Only the text matters to the model; leave out media URLs to keep the prompt small.
  const text = await generateReport({
    projectName: project.projectName,
    description: project.description,
    clientName: client?.name || 'Client',
    updates: updates.map((u) => ({
      date: u.createdAt,
      task: u.task,
      workDone: u.workDone,
      workLeft: u.workLeft,
      notes: u.notes,
      activeRooms: u.activeRooms,
    })),
  });

  if (!text || !text.trim()) return { skipped: 'empty-ai-response' };
  return { text: text.trim() };
};

const publishReport = async (projectId, text) => {
  const report = await reportModel.create({ projectId, summary: text, PublishedDate: new Date() });
  await projectModel.updateOne(
    { _id: projectId },
    { $push: { notifications: { type: 'report', message: 'A new project report has been published' } } }
  );
  return report;
};

const emailReport = async (projectId, text) => {
  const project = await projectModel.findById(projectId).select('projectName clientId').lean();
  const user = project ? await userModel.findById(project.clientId).select('name email').lean() : null;
  if (!user?.email) return false;

  const firstParagraph = text.split(/\n+/).find((p) => p.trim().length > 40) || '';
  await sendEmail(
    {
      name: user.name,
      email: user.email,
      subject: `Your weekly project report — ${project.projectName}`,
      projectName: project.projectName,
      date: moment().format('D MMMM YYYY'),
      excerpt: firstParagraph.length > 420 ? `${firstParagraph.slice(0, 420).trim()}…` : firstParagraph,
    },
    'report'
  );
  return true;
};

module.exports = { createReport, publishReport, emailReport, SKIP_MESSAGES };
