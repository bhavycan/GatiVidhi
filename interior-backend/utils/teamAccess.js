// Team accounts: what each admin role may do and which projects it may see.
//
// Every admin request carries req.admin = { _id, email, name, teamRole } (see utils/authTokens.js).
// Owners and managers work on every project; designers only on projects whose `team` lists them.
// Routes guard whole features with requireCapability(...) and single projects with
// requireProjectAccess(...); list endpoints narrow their queries with projectScope(...).
const mongoose = require('mongoose');
const { projectModel } = require('../models/projectModel');

const CAPABILITIES = {
  owner: { allProjects: true, manageTeam: true, finance: true, manageClients: true, manageWorkers: true },
  manager: { allProjects: true, manageTeam: false, finance: true, manageClients: true, manageWorkers: true },
  designer: { allProjects: false, manageTeam: false, finance: false, manageClients: false, manageWorkers: false },
};

const capabilitiesOf = (admin) => CAPABILITIES[admin?.teamRole] || CAPABILITIES.designer;
const can = (admin, capability) => Boolean(capabilitiesOf(admin)[capability]);
const hasAllProjects = (admin) => can(admin, 'allProjects');

// null = every project; otherwise the ids of the projects this admin is on (cached per request).
const accessibleProjectIds = async (admin) => {
  if (hasAllProjects(admin)) return null;
  if (!admin._projectIds) {
    admin._projectIds = await projectModel.find({ team: admin._id }).distinct('_id');
  }
  return admin._projectIds;
};

// Query filter limiting `field` to the admin's projects ({} for full access).
const projectScope = async (admin, field = 'projectId') => {
  const ids = await accessibleProjectIds(admin);
  return ids ? { [field]: { $in: ids } } : {};
};

const canAccessProject = async (admin, projectId) => {
  if (hasAllProjects(admin)) return true;
  if (!projectId || !mongoose.isValidObjectId(String(projectId))) return false;
  const ids = await accessibleProjectIds(admin);
  return ids.some((id) => String(id) === String(projectId));
};

const FORBIDDEN = "Your team role doesn't allow this";

// Route guard: the admin's role must have `capability`.
const requireCapability = (capability) => (req, res, next) =>
  can(req.admin, capability) ? next() : res.status(403).send(FORBIDDEN);

// Route guard for one project. `resolveProjectId(req)` may be async and may look the
// project up from another document (approval, report, ...). Full-access roles skip the
// lookup entirely; for designers a missing document is a 404 and a foreign project a 403.
const requireProjectAccess = (resolveProjectId) => async (req, res, next) => {
  if (hasAllProjects(req.admin)) return next();
  try {
    const projectId = await resolveProjectId(req);
    if (!projectId) return res.status(404).send('Not found');
    if (!(await canAccessProject(req.admin, projectId))) {
      return res.status(403).send('You are not on the team for this project');
    }
    next();
  } catch (error) {
    console.error('[TEAM ACCESS]', error);
    res.status(500).send('Something went wrong');
  }
};

// Helpers for resolveProjectId: read a field from the request, or look a document up by id.
const fromRequest = (source, key) => (req) => req[source]?.[key];
const fromDocument = (model, source, key, field = 'projectId') => async (req) => {
  const id = req[source]?.[key];
  if (!id || !mongoose.isValidObjectId(String(id))) return null;
  const doc = await model.findById(id).select(field).lean();
  return doc?.[field] || null;
};

// The project of a client id (clients have exactly one project).
const fromClient = (source, key) => async (req) => {
  const clientId = req[source]?.[key];
  if (!clientId || !mongoose.isValidObjectId(String(clientId))) return null;
  return (await projectModel.findOne({ clientId }).select('_id').lean())?._id || null;
};

// Daily updates name their project instead of sending its id.
const fromProjectName = (source, key) => async (req) => {
  const projectName = req[source]?.[key];
  if (!projectName || typeof projectName !== 'string') return null;
  return (await projectModel.findOne({ projectName }).select('_id').lean())?._id || null;
};

module.exports = {
  CAPABILITIES,
  capabilitiesOf,
  can,
  hasAllProjects,
  accessibleProjectIds,
  projectScope,
  canAccessProject,
  requireCapability,
  requireProjectAccess,
  fromRequest,
  fromDocument,
  fromClient,
  fromProjectName,
};
