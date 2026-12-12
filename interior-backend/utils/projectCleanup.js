// Deletes a project together with everything that hangs off it (DB records and
// Cloudinary media). Shared by "delete project" and "delete client".
const { projectModel } = require('../models/projectModel');
const { updateModel } = require('../models/updateModel');
const { reportModel } = require('../models/reportModel');
const { taskListModel } = require('../models/taskListModel');
const { commentModel } = require('../models/commentModel');
const { designModel } = require('../models/designModel');
const { approvalModel } = require('../models/approvalModel');
const { workerUpdateModel } = require('../models/workerUpdateModel');
const { workerModel } = require('../models/workerModel');
const { paymentModel } = require('../models/paymentModel');
const { arDesignModel } = require('../models/arDesignModel');
const { chatMessageModel } = require('../models/chatMessageModel');
const { directMessageModel } = require('../models/directMessageModel');
const { quotationModel } = require('../models/quotationModel');
const { adminNotificationModel } = require('../models/adminNotificationModel');
const { deleteCloudinaryUrls } = require('./cloudinary');

const deleteProjectCascade = async (project) => {
  const projectId = project._id;

  const [updates, designs, approvals, workerUpdates, arDesigns, directMessages] = await Promise.all([
    updateModel.find({ projectId }).select('images videos').lean(),
    designModel.find({ projectId }).select('images').lean(),
    approvalModel.find({ projectId }).select('images').lean(),
    workerUpdateModel.find({ projectId }).select('updateImages updateVideos').lean(),
    arDesignModel.find({ projectId }).select('glbUrl').lean(),
    directMessageModel.find({ projectId }).select('images').lean(),
  ]);

  const urls = [
    ...updates.flatMap((u) => [...(u.images || []), ...(u.videos || [])]),
    ...designs.flatMap((d) => d.images || []),
    ...approvals.flatMap((a) => a.images || []),
    ...workerUpdates.flatMap((w) => [...(w.updateImages || []), ...(w.updateVideos || [])]),
    ...arDesigns.map((d) => d.glbUrl),
    ...directMessages.flatMap((m) => m.images || []),
    project.designPdfUrl,
    project.modelGlbUrl,
  ].filter(Boolean);

  const deletedAssets = await deleteCloudinaryUrls(urls);

  await Promise.all([
    updateModel.deleteMany({ projectId }),
    reportModel.deleteMany({ projectId }),
    taskListModel.deleteMany({ projectId }),
    commentModel.deleteMany({ projectId }),
    designModel.deleteMany({ projectId }),
    approvalModel.deleteMany({ projectId }),
    workerUpdateModel.deleteMany({ projectId }),
    paymentModel.deleteMany({ projectId }),
    arDesignModel.deleteMany({ projectId }),
    chatMessageModel.deleteMany({ projectId }),
    directMessageModel.deleteMany({ projectId }),
    quotationModel.deleteMany({ projectId }),
    adminNotificationModel.deleteMany({ projectId }),
    // Spending entries are kept as financial history (they store projectName).
    // Attendance and purchase orders are kept as history (they store the project name).
    workerModel.updateMany({ assignedProjectIds: projectId }, { $pull: { assignedProjectIds: projectId } }),
  ]);
  await projectModel.deleteOne({ _id: projectId });

  console.log(`[PROJECT DELETE] "${project.projectName}" removed with ${deletedAssets} Cloudinary assets`);
};

module.exports = { deleteProjectCascade };
