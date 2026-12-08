const path = require('path');
const { approvalModel } = require('../models/approvalModel');
const { projectModel } = require('../models/projectModel');
const { userModel } = require('../models/userModel');
const { uploadMediaFiles } = require('../utils/cloudinary');
const sendEmail = require('../utils/emailNotification');
const brand = require('../config/brand');
const { notifyClient, notifyTeam } = require('../utils/notify');
const { projectScope } = require('../utils/teamAccess');

// POST /approval/create
module.exports.createApprovalController = async (req, res) => {
  const { projectId, title, date, priority, note } = req.body;

  if (!projectId || !title || !date || !priority) {
    return res.status(400).json({ message: 'projectId, title, date, and priority are required' });
  }

  try {
    const project = await projectModel.findById(projectId);
    if (!project) return res.status(404).json({ message: 'Project not found' });

    const imageUrls = await uploadMediaFiles(req.files, 'approvals');

    const approval = await approvalModel.create({
      projectId,
      projectName: project.projectName,
      title,
      date: new Date(date),
      priority: priority.toLowerCase(),
      images: imageUrls,
      note: note || '',
    });

    await notifyClient(projectId, 'approval', `Approval required: ${title}`);

    console.log(`[APPROVAL CREATED] project: "${project.projectName}" | title: "${title}" | priority: "${priority}" | id: ${approval._id}`);

    // Email the client in the background — the request does not wait for SMTP.
    userModel.findById(project.clientId).select('name email').lean()
      .then((clientUser) => {
        if (!clientUser?.email) return;
        const approvalDate = new Date(date);
        return sendEmail(
          {
            name: clientUser.name || 'Client',
            email: clientUser.email,
            subject: `Approval needed: ${title} — ${project.projectName}`,
            projectName: project.projectName,
            title,
            priority: priority.toLowerCase(),
            note: note || '',
            date: !isNaN(approvalDate)
              ? approvalDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
              : 'N/A',
          },
          'approval'
        );
      })
      .catch((emailError) => console.error('[APPROVAL CREATE EMAIL ERROR]', emailError.message || emailError));

    return res.status(201).json({ approval });
  } catch (error) {
    console.error('[APPROVAL CREATE ERROR]', error);
    return res.status(500).json({ message: 'Something went wrong' });
  }
};

// GET /approval/by-project/:projectId
module.exports.getApprovalsByProjectController = async (req, res) => {
  const { projectId } = req.params;

  if (!projectId) return res.status(400).json({ message: 'projectId is required' });

  try {
    const approvals = await approvalModel
      .find({ projectId })
      .sort({ createdAt: -1 });

    // Return client contact info so the frontend can offer a Call button
    let clientPhone = null;
    let clientName = null;
    const project = await projectModel.findById(projectId).select('clientId');
    if (project) {
      const user = await userModel.findById(project.clientId).select('phone name');
      if (user) {
        clientPhone = user.phone;
        clientName = user.name;
      }
    }

    return res.status(200).json({ approvals, clientPhone, clientName });
  } catch (error) {
    console.error('[APPROVAL FETCH ERROR]', error);
    return res.status(500).json({ message: 'Something went wrong' });
  }
};

// POST /approval/remind/:id
module.exports.sendApprovalReminderController = async (req, res) => {
  const { id } = req.params;

  try {
    const approval = await approvalModel.findById(id);
    if (!approval) return res.status(404).json({ message: 'Approval not found' });
    if (approval.status === 'approved') return res.status(400).json({ message: 'Approval already approved' });

    const project = await projectModel.findById(approval.projectId);
    if (!project) return res.status(404).json({ message: 'Project not found' });

    const user = await userModel.findById(project.clientId);
    if (!user) return res.status(404).json({ message: 'Client not found for this project' });
    if (!user.email) return res.status(400).json({ message: 'Client has no email address on record' });

    const approvalDate = approval.date ? new Date(approval.date) : null;
    const formattedDate = approvalDate && !isNaN(approvalDate)
      ? approvalDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
      : 'N/A';

    const userDetail = {
      name: user.name || 'Client',
      email: user.email,
      subject: `Reminder: approval needed for ${project.projectName} — ${brand.companyName}`,
      projectName: project.projectName,
      title: approval.title || 'Untitled',
      priority: approval.priority || 'low',
      note: approval.note || '',
      date: formattedDate,
    };

    console.log(`[APPROVAL EMAIL] Attempting to send reminder to: ${user.email} | approval: ${approval._id}`);

    try {
      await sendEmail({ ...userDetail, isReminder: true }, 'approval');
      console.log(`[APPROVAL EMAIL] Successfully sent to: ${user.email}`);
    } catch (emailError) {
      console.error('[APPROVAL EMAIL SEND FAILED]', emailError.message || emailError);
      return res.status(500).json({
        message: 'Failed to send email',
        detail: emailError.message || String(emailError),
      });
    }

    approval.reminderSentAt = new Date();
    await approval.save();

    console.log(`[APPROVAL REMINDER SENT] approval: ${approval._id} | client: ${user.email}`);

    return res.status(200).json({ message: 'Reminder sent successfully' });
  } catch (error) {
    console.error('[APPROVAL REMIND ERROR]', error);
    return res.status(500).json({ message: 'Something went wrong', detail: error.message });
  }
};

// PUT /approval/edit/:id  — admin edits a rejected approval and resubmits (resets to pending)
module.exports.editApprovalController = async (req, res) => {
  const { id } = req.params;
  const { title, date, priority, note } = req.body;

  if (!title || !date || !priority) {
    return res.status(400).json({ message: 'title, date, and priority are required' });
  }

  try {
    const approval = await approvalModel.findById(id);
    if (!approval) return res.status(404).json({ message: 'Approval not found' });

    const newImageUrls = await uploadMediaFiles(req.files, 'approvals');

    approval.title = title;
    approval.date = new Date(date);
    approval.priority = priority.toLowerCase();
    approval.note = note || '';
    if (newImageUrls.length > 0) {
      approval.images = [...approval.images, ...newImageUrls];
    }
    approval.status = 'pending';
    approval.respondedAt = null;
    approval.adminSeen = false;
    await approval.save();

    await notifyClient(approval.projectId, 'approval', `Approval updated and needs your review: ${title}`);

    console.log(`[APPROVAL EDITED] approval: ${approval._id} | new status: pending`);

    return res.status(200).json({ approval });
  } catch (error) {
    console.error('[APPROVAL EDIT ERROR]', error);
    return res.status(500).json({ message: 'Something went wrong' });
  }
};

// GET /approval/my  — client fetches all approvals for their project
module.exports.getApprovalsForClientController = async (req, res) => {
  try {
    const user = await userModel.findOne({ email: req.user.email }).select('_id');
    if (!user) return res.status(404).json({ message: 'User not found' });

    const project = await projectModel.findOne({ clientId: user._id }).select('_id projectName');
    if (!project) return res.status(404).json({ message: 'No project found for this client' });

    const approvals = await approvalModel
      .find({ projectId: project._id })
      .sort({ createdAt: -1 });

    return res.status(200).json({ approvals, projectName: project.projectName });
  } catch (error) {
    console.error('[CLIENT APPROVAL FETCH ERROR]', error);
    return res.status(500).json({ message: 'Something went wrong' });
  }
};

// Shared by approve/reject: the client may only respond to pending approvals on their own project.
const respondToApproval = (status) => async (req, res) => {
  const { id } = req.params;
  const { clientNote } = req.body;

  try {
    const user = await userModel.findOne({ email: req.user.email }).select('_id');
    if (!user) return res.status(404).json({ message: 'User not found' });

    const approval = await approvalModel.findById(id);
    if (!approval) return res.status(404).json({ message: 'Approval not found' });

    const project = await projectModel.findOne({ _id: approval.projectId, clientId: user._id }).select('_id');
    if (!project) return res.status(403).json({ message: 'This approval does not belong to your project' });
    if (approval.status !== 'pending') return res.status(400).json({ message: `Approval was already ${approval.status}` });

    approval.status = status;
    approval.clientNote = (clientNote || '').slice(0, 1000);
    approval.respondedAt = new Date();
    approval.adminSeen = false;
    await approval.save();

    console.log(`[APPROVAL ${status.toUpperCase()}] approval: ${approval._id}`);
    notifyTeam(approval.projectId, {
      title: `Approval ${status} · ${approval.projectName}`,
      body: `"${approval.title}" was ${status} by the client${approval.clientNote ? `: ${approval.clientNote.slice(0, 120)}` : ''}`,
      url: '/admin/approval',
      tag: `approval-${approval._id}`,
      inApp: false, // listed in the admin panel as an unseen client response
    });
    return res.status(200).json({ approval });
  } catch (error) {
    console.error(`[APPROVAL ${status.toUpperCase()} ERROR]`, error);
    return res.status(500).json({ message: 'Something went wrong' });
  }
};

// POST /approval/approve/:id  (client approves with optional note)
module.exports.approveApprovalController = respondToApproval('approved');

// POST /approval/reject/:id  (client rejects with optional note)
module.exports.rejectApprovalController = respondToApproval('rejected');

// GET /approval/all — admin gets all approvals across all projects
module.exports.getAllApprovalsController = async (req, res) => {
  try {
    const approvals = await approvalModel.find(await projectScope(req.admin)).sort({ createdAt: -1 }).lean();
    return res.status(200).json({ approvals });
  } catch (error) {
    console.error('[APPROVAL GET ALL ERROR]', error);
    return res.status(500).json({ message: 'Something went wrong' });
  }
};

// POST /approval/admin-clear — mark all responded approvals as seen by admin
module.exports.markAdminSeenController = async (req, res) => {
  try {
    await approvalModel.updateMany(
      { status: { $in: ['approved', 'rejected'] }, adminSeen: false, ...(await projectScope(req.admin)) },
      { $set: { adminSeen: true } }
    );
    return res.status(200).json({ message: 'Marked as seen' });
  } catch (error) {
    console.error('[APPROVAL MARK SEEN ERROR]', error);
    return res.status(500).json({ message: 'Something went wrong' });
  }
};
