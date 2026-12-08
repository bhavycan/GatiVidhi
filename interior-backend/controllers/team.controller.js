// Team accounts — the studio owner invites colleagues as owner, manager or designer
// and decides which projects each designer works on (project.team).
const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const { adminModel, TEAM_ROLES } = require('../models/adminModel');
const { projectModel } = require('../models/projectModel');
const sendEmail = require('../utils/emailNotification');
const generatePassword = require('../utils/passwordGenerator');
const brand = require('../config/brand');
const { removeSubscriptionsOf } = require('../utils/push');
const { adminNotificationModel } = require('../models/adminNotificationModel');
const { deleteCloudinaryUrls } = require('../utils/cloudinary');

const ROLE_LABELS = { owner: 'Owner', manager: 'Project manager', designer: 'Designer' };
const normalizeEmail = (email) => String(email || '').trim().toLowerCase();
const hashPassword = async (plain) => bcrypt.hash(plain, await bcrypt.genSalt(10));
const isPrimaryOwnerEmail = (email) => email === normalizeEmail(process.env.ADMIN_EMAIL);

// Emails the login details. If email is not configured or fails, the temporary password
// is returned to the owner instead so they can share it themselves.
const deliverCredentials = async (member, password) => {
  try {
    await sendEmail(
      {
        name: member.name,
        email: member.email,
        password,
        role: 'team',
        teamRoleLabel: ROLE_LABELS[member.teamRole],
        loginUrl: brand.appLink('/admin/login'),
        subject: `You're invited to ${brand.companyName} on ${brand.appName}`,
      },
      'credentials'
    );
    return { emailSent: true };
  } catch (error) {
    console.error('[TEAM CREDENTIALS EMAIL]', error.message || error);
    return { emailSent: false, temporaryPassword: password };
  }
};

const serialize = (member, projectsByMember) => ({
  _id: member._id,
  name: member.name,
  email: member.email,
  phone: member.phone || '',
  teamRole: isPrimaryOwnerEmail(member.email) ? 'owner' : member.teamRole,
  isPrimaryOwner: isPrimaryOwnerEmail(member.email),
  lastLoginAt: member.lastLoginAt || null,
  createdAt: member.createdAt || null,
  projects: projectsByMember.get(String(member._id)) || [],
});

const loadMember = async (id) => (mongoose.isValidObjectId(id) ? adminModel.findById(id) : null);

// GET /admin/team — owners and managers
module.exports.listTeamController = async (req, res) => {
  try {
    const [members, projects] = await Promise.all([
      adminModel.find({}).select('-password').sort({ createdAt: 1, _id: 1 }).lean(),
      projectModel.find({ 'team.0': { $exists: true } }).select('projectName status team').lean(),
    ]);
    const projectsByMember = new Map();
    projects.forEach((p) =>
      p.team.forEach((memberId) => {
        const key = String(memberId);
        if (!projectsByMember.has(key)) projectsByMember.set(key, []);
        projectsByMember.get(key).push({ _id: p._id, projectName: p.projectName, status: p.status });
      })
    );
    res.status(200).json({ members: members.map((m) => serialize(m, projectsByMember)), roles: ROLE_LABELS });
  } catch (error) {
    console.error('[TEAM LIST]', error);
    res.status(500).send('Something went wrong');
  }
};

// POST /admin/team — owner invites a colleague
module.exports.inviteMemberController = async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = normalizeEmail(req.body.email);
  const teamRole = req.body.teamRole || 'designer';
  const phone = String(req.body.phone || '').trim();
  if (!name || !email) return res.status(400).send('Name and email are required');
  if (!TEAM_ROLES.includes(teamRole)) return res.status(400).send('Choose a valid role');

  try {
    if (await adminModel.exists({ email })) return res.status(400).send('A team member with this email already exists');
    const password = generatePassword();
    const member = await adminModel.create({ name, email, phone, teamRole, password: await hashPassword(password) });
    const delivery = await deliverCredentials(member, password);
    res.status(201).json({ member: serialize(member.toObject(), new Map()), ...delivery });
  } catch (error) {
    if (error.name === 'ValidationError') return res.status(400).send(Object.values(error.errors)[0]?.message || 'Invalid entry');
    if (error.code === 11000) return res.status(400).send('A team member with this email already exists');
    console.error('[TEAM INVITE]', error);
    res.status(500).send('Something went wrong');
  }
};

// PATCH /admin/team/:id — owner changes name, phone, role and/or project assignments
module.exports.updateMemberController = async (req, res) => {
  const { name, phone, teamRole, projectIds } = req.body;
  try {
    const member = await loadMember(req.params.id);
    if (!member) return res.status(404).send('Team member not found');

    if (teamRole !== undefined && teamRole !== member.teamRole) {
      if (!TEAM_ROLES.includes(teamRole)) return res.status(400).send('Choose a valid role');
      if (isPrimaryOwnerEmail(member.email)) return res.status(400).send("The studio's main owner account always stays an owner");
      if (String(member._id) === req.admin.id) return res.status(400).send('You cannot change your own role');
      member.teamRole = teamRole;
    }
    if (name !== undefined) {
      if (!String(name).trim()) return res.status(400).send('Name cannot be empty');
      member.name = String(name).trim();
    }
    if (phone !== undefined) member.phone = String(phone).trim();
    await member.save();

    if (projectIds !== undefined) {
      if (!Array.isArray(projectIds) || !projectIds.every((id) => mongoose.isValidObjectId(id))) {
        return res.status(400).send('projectIds must be a list of project ids');
      }
      await Promise.all([
        projectModel.updateMany({ _id: { $in: projectIds } }, { $addToSet: { team: member._id } }),
        projectModel.updateMany({ _id: { $nin: projectIds }, team: member._id }, { $pull: { team: member._id } }),
      ]);
    }

    const projects = await projectModel.find({ team: member._id }).select('projectName status').lean();
    res.status(200).json({ member: serialize(member.toObject(), new Map([[String(member._id), projects]])) });
  } catch (error) {
    console.error('[TEAM UPDATE]', error);
    res.status(500).send('Something went wrong');
  }
};

// POST /admin/team/:id/reset-password — owner sends fresh login details
module.exports.resendCredentialsController = async (req, res) => {
  try {
    const member = await loadMember(req.params.id);
    if (!member) return res.status(404).send('Team member not found');
    if (String(member._id) === req.admin.id) return res.status(400).send('Use My Profile → Change password for your own account');
    const password = generatePassword();
    member.password = await hashPassword(password);
    await member.save();
    res.status(200).json(await deliverCredentials(member, password));
  } catch (error) {
    console.error('[TEAM RESET]', error);
    res.status(500).send('Something went wrong');
  }
};

// DELETE /admin/team/:id — owner removes a colleague (their sessions end immediately)
module.exports.removeMemberController = async (req, res) => {
  try {
    const member = await loadMember(req.params.id);
    if (!member) return res.status(404).send('Team member not found');
    if (isPrimaryOwnerEmail(member.email)) return res.status(400).send("The studio's main owner account cannot be removed");
    if (String(member._id) === req.admin.id) return res.status(400).send('You cannot remove yourself');

    await Promise.all([
      projectModel.updateMany({ team: member._id }, { $pull: { team: member._id } }),
      adminModel.deleteOne({ _id: member._id }),
      removeSubscriptionsOf('admin', member._id),
      adminNotificationModel.deleteMany({ adminId: member._id }),
    ]);
    if (member.avatarUrl) deleteCloudinaryUrls([member.avatarUrl]).catch(() => {});
    res.status(200).send('Team member removed');
  } catch (error) {
    console.error('[TEAM REMOVE]', error);
    res.status(500).send('Something went wrong');
  }
};
