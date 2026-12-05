// Every Monday 09:00 (server time): for each ongoing project, generate the
// AI weekly report (if one is due and there were updates) and email the client.
const cron = require('node-cron');
const { projectModel } = require('../models/projectModel');
const { createReport, publishReport, emailReport } = require('../utils/aiReportGeneration');

const runWeeklyReports = async () => {
  const projects = await projectModel.find({ status: 'ongoing' }).select('_id projectName').lean();
  console.log(`[WEEKLY REPORTS] Checking ${projects.length} ongoing project(s)`);

  for (const project of projects) {
    try {
      const result = await createReport(project._id);
      if (result.skipped) {
        console.log(`[WEEKLY REPORTS] Skipped "${project.projectName}": ${result.skipped}`);
        continue;
      }

      await publishReport(project._id, result.text);
      if (!(await emailReport(project._id, result.text))) {
        console.warn(`[WEEKLY REPORTS] No client email for "${project.projectName}"`);
        continue;
      }
      console.log(`[WEEKLY REPORTS] Report published and emailed for "${project.projectName}"`);
    } catch (error) {
      // One failing project (AI quota, SMTP, ...) must not stop the others.
      console.error(`[WEEKLY REPORTS] Failed for "${project.projectName}":`, error.message || error);
    }
  }
};

const emailCron = {
  start: () =>
    cron.schedule('0 9 * * 1', () => {
      runWeeklyReports().catch((err) => console.error('[WEEKLY REPORTS] Run failed:', err));
    }),
  runNow: runWeeklyReports,
};

module.exports = emailCron;
