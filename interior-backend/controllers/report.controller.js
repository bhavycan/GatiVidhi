const { reportModel } = require('../models/reportModel');
const { projectModel } = require('../models/projectModel');
const { userModel } = require('../models/userModel');
const { projectScope } = require('../utils/teamAccess');
const { createReport, publishReport, emailReport, SKIP_MESSAGES } = require('../utils/aiReportGeneration');

// GET /report/all — client: reports for their own project, newest first
module.exports.reportGetAllController = async (req, res) => {
  try {
    const user = await userModel.findOne({ email: req.user.email }).lean();
    if (!user) return res.status(404).json({ message: "User not found" });

    const project = await projectModel.findOne({ clientId: user._id }).lean();
    if (!project) return res.status(200).json({ reports: [] });

    const reports = await reportModel.find({ projectId: project._id }).sort({ PublishedDate: -1 }).lean();
    res.status(200).json({ reports });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Something went wrong" });
  }
};

// GET /report/admin-all — admin: every report across projects
module.exports.reportGetAllAdminController = async (req, res) => {
  try {
    const reports = await reportModel
      .find(await projectScope(req.admin))
      .populate('projectId', 'projectName')
      .sort({ PublishedDate: -1 })
      .lean();
    res.status(200).json({ reports });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

// POST /report/create/:id — admin: generate a report for a project right now
module.exports.reportCreateController = async (req, res) => {
  const { id } = req.params;
  try {
    const result = await createReport(id, { force: true });
    if (result.skipped) {
      const status = result.skipped === 'no-project' ? 404 : 400;
      return res.status(status).json({ message: SKIP_MESSAGES[result.skipped] });
    }

    const report = await publishReport(id, result.text);
    console.log(`[REPORT CREATED] project: ${id} | reportId: ${report._id}`);
    emailReport(id, result.text).catch((err) => console.error('[REPORT EMAIL ERROR]', err.message || err));
    const populated = await report.populate('projectId', 'projectName');
    res.status(200).json({ report: populated });
  } catch (error) {
    console.error('[REPORT CREATE ERROR]', error);
    const rateLimited = String(error?.message || '').includes('429') || error?.status === 429;
    res.status(rateLimited ? 429 : 500).json({
      message: rateLimited
        ? 'The AI service is busy right now. Please try again in a minute.'
        : 'Failed to generate the report',
    });
  }
};

// DELETE /report/:id — admin: remove a report
module.exports.reportDeleteController = async (req, res) => {
  try {
    const report = await reportModel.findByIdAndDelete(req.params.id);
    if (!report) return res.status(404).json({ message: 'Report not found' });
    res.status(200).json({ message: 'Report deleted' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Something went wrong' });
  }
};
