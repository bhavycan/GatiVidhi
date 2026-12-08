const path = require('path');
const mongoose = require('mongoose');
const { projectModel } = require("../models/projectModel");
const { reportModel } = require("../models/reportModel");
const { updateModel } = require("../models/updateModel");
const { userModel } = require("../models/userModel");
const { directMessageModel } = require("../models/directMessageModel");
const { approvalModel } = require("../models/approvalModel");
const sendEmail = require("../utils/emailNotification");
const brand = require("../config/brand");
const { uploadRawFile, deleteCloudinaryUrls } = require("../utils/cloudinary");
const { deleteProjectCascade } = require("../utils/projectCleanup");
const { projectScope } = require('../utils/teamAccess');
const { CLIENT_ROUTES } = require('../utils/notify');

const PROJECT_STATUSES = ['ongoing', 'on-hold', 'completed', 'cancelled'];

const WELCOME_IMAGES = [
  "https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?w=800&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1586023492125-27b2c045efd7?w=800&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=800&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1524758631624-e2822e304c36?w=800&auto=format&fit=crop&q=80",
];

const welcomeReportText = (clientName, projectName) => `Dear ${clientName},

Welcome to ${brand.companyName}! Your project "${projectName}" has been registered and our team is ready to begin.

Every week you will receive a report like this one summarising the progress made, the work completed and what comes next. For day-to-day progress, photos and videos, keep an eye on the Updates section of the app.

Thank you for trusting us with your home.

Warm regards,
Team ${brand.companyName}`;

module.exports.projectCreateController = async (req, res) => {
  const { projectName, description, clientEmail, estimatedEndDate } = req.body;
  if (!projectName || !clientEmail || !estimatedEndDate || !description)
    return res.status(400).send("Project name, client, description and end date are required");

  try {
    if (await projectModel.exists({ projectName })) return res.status(400).send("A project with this name already exists");

    const client = await userModel.findOne({ email: String(clientEmail).toLowerCase() });
    if (!client) return res.status(400).send("Client does not exist");

    // The client app shows a single project per client account.
    if (await projectModel.exists({ clientId: client._id })) {
      return res.status(400).send("This client already has a project assigned");
    }

    const project = await projectModel.create({
      projectName,
      startDate: new Date(),
      estimatedEndDate,
      description,
      clientId: client._id,
    });

    await reportModel.create({
      projectId: project._id,
      summary: welcomeReportText(client.name, projectName),
    });

    const welcomeUpdate = await updateModel.create({
      projectId: project._id,
      workDone: `Welcome to ${brand.companyName}! Your project has been officially registered and our team is all set to begin. We have completed the initial site assessment and measurements, reviewed your design brief, and assigned a dedicated project manager who will oversee every stage of your transformation.`,
      workLeft: "Our design team is now preparing your personalised concept board, material palette, and 3D layout plan. Once approved, we will begin procurement and scheduling so work can commence at the earliest without any delays.",
      notes: "This is your very first progress update — a small beginning to what will be a beautiful journey! You will receive detailed daily updates here as your project moves forward, complete with photos and task-wise breakdowns. We are excited to bring your vision to life. Welcome aboard!",
      images: WELCOME_IMAGES,
    });

    project.updates.push(welcomeUpdate._id);
    await project.save();

    sendEmail(
      { name: client.name, email: client.email, projectName, subject: `Welcome to ${brand.companyName} — your project is set up` },
      'welcome'
    ).catch(() => {});

    res.status(200).send(project);
  } catch (error) {
    console.error(error);
    res.status(500).send("Something went wrong");
  }
};

module.exports.projectUpdateController = async (req, res) => {
  const { id, estimatedEndDate, projectName, description, status } = req.body;
  if (!id) return res.status(400).send("Project id is required");
  if (status && !PROJECT_STATUSES.includes(status)) return res.status(400).send("Invalid status");

  try {
    const existing = await projectModel.findById(id);
    if (!existing) return res.status(404).send("Project does not exist");

    if (projectName && projectName !== existing.projectName && (await projectModel.exists({ projectName }))) {
      return res.status(400).send("A project with this name already exists");
    }

    const updateFields = {};
    if (estimatedEndDate) updateFields.estimatedEndDate = estimatedEndDate;
    if (projectName) updateFields.projectName = projectName;
    if (description) updateFields.description = description;
    if (status) updateFields.status = status;

    const project = await projectModel.findByIdAndUpdate(id, updateFields, { new: true });

    // Approvals denormalise the project name — keep them in sync.
    if (projectName && projectName !== existing.projectName) {
      await approvalModel.updateMany({ projectId: id }, { $set: { projectName } });
    }

    // Completed projects no longer need the support chat history.
    if (status === 'completed' && existing.status !== 'completed') {
      await directMessageModel.deleteMany({ projectId: id });
      console.log(`[PROJECT] Chat history cleared for completed project: ${id}`);
    }

    res.status(200).json({ message: 'Updated successfully', project });
  } catch (error) {
    console.error(error);
    return res.status(500).send("Something went wrong");
  }
};

module.exports.projectGetAllController = async (req, res) => {
  try {
    const projects = await projectModel
      .find(await projectScope(req.admin, '_id'))
      .populate('clientId', 'name email phone')
      .populate('team', 'name teamRole')
      .sort({ startDate: -1 })
      .lean();
    res.status(200).json({ projects });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

module.exports.projectDeleteController = async (req, res) => {
  const { id } = req.body;
  if (!id) return res.status(400).send("Project id is required");
  try {
    const project = await projectModel.findById(id);
    if (!project) return res.status(404).send("Project does not exist");
    await deleteProjectCascade(project);
    res.status(200).send("Project deleted");
  } catch (error) {
    console.error("[PROJECT DELETE ERROR]", error);
    res.status(500).send("Something went wrong");
  }
};

// ── Project specs + design files ────────────────────────────────────────────

module.exports.projectAdditionalInfoController = async (req, res) => {
  const { projectId, squareFeet, totalRooms } = req.body;
  if (!projectId || !squareFeet || !totalRooms) return res.status(400).send('Project, area and number of rooms are required');

  try {
    const project = await projectModel.findById(projectId);
    if (!project) return res.status(404).send('Project not found');

    const updateFields = { squareFeet: Number(squareFeet), totalRooms: Number(totalRooms) };
    const replacedUrls = [];

    const pdfFile = req.files?.designPdf?.[0];
    if (pdfFile) {
      updateFields.designPdfUrl = await uploadRawFile(pdfFile, 'design-pdfs', 'pdf');
      if (project.designPdfUrl) replacedUrls.push(project.designPdfUrl);
    }

    const glbFile = req.files?.designGlb?.[0];
    if (glbFile) {
      updateFields.modelGlbUrl = await uploadRawFile(glbFile, 'design-models', 'glb');
      if (project.modelGlbUrl) replacedUrls.push(project.modelGlbUrl);
    }

    await projectModel.findByIdAndUpdate(projectId, updateFields);
    deleteCloudinaryUrls(replacedUrls).catch(() => {});
    res.status(200).send('Additional info saved');
  } catch (error) {
    console.error(error);
    res.status(500).send('Something went wrong');
  }
};

// ── Client in-app notifications ─────────────────────────────────────────────

const findClientProjectId = async (email) => {
  const user = await userModel.findOne({ email }).select('_id').lean();
  if (!user) return null;
  const project = await projectModel.findOne({ clientId: user._id }).select('_id').lean();
  return project?._id || null;
};

module.exports.getNotificationsController = async (req, res) => {
  try {
    const projectId = await findClientProjectId(req.user.email);
    if (!projectId) return res.status(200).json({ notifications: [] });

    const project = await projectModel.findById(projectId, { notifications: 1 }).lean();
    // `url` is the same screen the matching push opens (utils/notify.js#CLIENT_ROUTES).
    const notifications = [...(project?.notifications || [])]
      .reverse()
      .map((n) => ({ ...n, url: CLIENT_ROUTES[n.type] || '/user/profile' }));
    res.status(200).json({ notifications });
  } catch (error) {
    console.error(error);
    res.status(500).send("Something went wrong");
  }
};

module.exports.clearNotificationsController = async (req, res) => {
  try {
    const projectId = await findClientProjectId(req.user.email);
    if (projectId) await projectModel.updateOne({ _id: projectId }, { $set: { notifications: [] } });
    res.status(200).send("Notifications cleared");
  } catch (error) {
    console.error(error);
    res.status(500).send("Something went wrong");
  }
};

module.exports.deleteNotificationController = async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) return res.status(400).send("Invalid notification id");
  try {
    const projectId = await findClientProjectId(req.user.email);
    if (!projectId) return res.status(404).send("Project not found");
    await projectModel.updateOne({ _id: projectId }, { $pull: { notifications: { _id: id } } });
    res.status(200).send("Notification deleted");
  } catch (error) {
    console.error(error);
    res.status(500).send("Something went wrong");
  }
};
