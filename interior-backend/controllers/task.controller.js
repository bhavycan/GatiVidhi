const mongoose = require('mongoose');
const { taskListModel } = require('../models/taskListModel');
const { projectModel } = require('../models/projectModel');
const { userModel } = require('../models/userModel');
const { adminModel } = require('../models/adminModel');
const { workerModel } = require('../models/workerModel');
const { notifyClient, notifyAdmin, notifyWorker } = require('../utils/notify');
const { projectScope, accessibleProjectIds } = require('../utils/teamAccess');
const { computeSchedule } = require('../utils/schedule');
const { dateOnlyKey } = require('../utils/dates');

const VALID_STATUSES = ['not started', 'ongoing', 'completed'];


module.exports.taskGetAllController = async (req, res) => {
  try {
    const taskLists = await taskListModel
      .find(await projectScope(req.admin))
      .populate('projectId', 'projectName')
      .lean();
    return res.status(200).json({ taskLists });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

module.exports.taskGetController = async (req, res) => {
  const { projectId } = req.params;
  if (!projectId) return res.status(400).json({ message: 'projectId is required' });

  try {
    const [taskList, project] = await Promise.all([
      taskListModel.findOne({ projectId }).lean(),
      projectModel.findById(projectId).select('estimatedEndDate status').lean(),
    ]);
    if (!taskList) return res.status(404).json({ message: 'TaskList not found' });
    res.status(200).json({ ...taskList, schedule: computeSchedule(taskList.tasks, project || {}) });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Something went wrong' });
  }
};


// Client view: the task list of the logged-in client's own project only.
module.exports.taskGetForClientController = async (req, res) => {
  try {
    const user = await userModel.findOne({ email: req.user.email }).select('_id').lean();
    if (!user) return res.status(404).json({ message: 'User not found' });
    const project = await projectModel.findOne({ clientId: user._id }).select('_id estimatedEndDate status').lean();
    if (!project) return res.status(404).json({ message: 'No project found' });
    if (req.params.projectId && req.params.projectId !== String(project._id)) {
      return res.status(403).json({ message: 'Not your project' });
    }

    const taskList = await taskListModel.findOne({ projectId: project._id }).lean();
    if (!taskList) return res.status(404).json({ message: 'TaskList not found' });
    // Who does what is internal to the firm: the client sees dates and progress only.
    const tasks = taskList.tasks.map(({ assigneeType: _t, assigneeId: _i, assigneeName: _n, ...task }) => task);
    res.status(200).json({ ...taskList, tasks, schedule: computeSchedule(taskList.tasks, project, { withAssignee: false }) });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Something went wrong' });
  }
};


module.exports.taskCreateController = async (req, res) => {
  const { projectId } = req.body;
  if (!projectId) return res.status(400).json({ message: 'projectId is required' });

  try {
    const existing = await taskListModel.findOne({ projectId });
    if (existing) return res.status(400).json({ message: 'TaskList already exists for this project' });

    const taskList = await taskListModel.create({ projectId, tasks: [] });
    res.status(201).json(taskList);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Something went wrong' });
  }
};


// Date-only input ('YYYY-MM-DD' or an ISO string) → UTC midnight Date; '' / null → null; bad → undefined.
const parseDay = (value) => {
  if (value === null || value === '') return null;
  const key = dateOnlyKey(value);
  return key ? new Date(`${key}T00:00:00.000Z`) : undefined;
};

// Who may be put on a task of this project: owners/managers, the project's team, and its workers.
const loadAssignees = async (projectId) => {
  const project = await projectModel.findById(projectId).select('team').lean();
  const [team, workers] = await Promise.all([
    adminModel
      .find({ $or: [{ teamRole: { $in: ['owner', 'manager'] } }, { _id: { $in: project?.team || [] } }] })
      .select('name teamRole')
      .sort({ name: 1 })
      .lean(),
    workerModel.find({ assignedProjectIds: projectId }).select('name').sort({ name: 1 }).lean(),
  ]);
  return { team, workers };
};

// Save the full tasks array for a project (upsert).
// Each task: { name, status, plannedStart?, dueDate?, assigneeType?: 'admin'|'worker'|null, assigneeId? }.
// Schedule fields left out of a task (undefined) keep their saved value, so screens that only
// change statuses don't wipe dates; null clears them.
module.exports.taskUpdateController = async (req, res) => {
  const { projectId, tasks } = req.body;

  if (!projectId) return res.status(400).json({ message: 'projectId is required' });
  if (!Array.isArray(tasks)) return res.status(400).json({ message: 'tasks must be an array' });
  if (tasks.length > 300) return res.status(400).json({ message: 'A task list can have at most 300 tasks' });

  const seen = new Set();
  for (const t of tasks) {
    if (!t.name || typeof t.name !== 'string' || !t.name.trim()) {
      return res.status(400).json({ message: 'Each task must have a name' });
    }
    const key = t.name.trim().toLowerCase();
    if (seen.has(key)) return res.status(400).json({ message: `Task "${t.name}" is listed twice` });
    seen.add(key);
    if (t.status && !VALID_STATUSES.includes(t.status)) {
      return res.status(400).json({ message: `Invalid status: ${t.status}` });
    }
    for (const field of ['plannedStart', 'dueDate']) {
      if (t[field] !== undefined && parseDay(t[field]) === undefined) {
        return res.status(400).json({ message: `Invalid date for "${t.name}"` });
      }
    }
    if (t.assigneeType !== undefined && t.assigneeType !== null && !['admin', 'worker'].includes(t.assigneeType)) {
      return res.status(400).json({ message: `Invalid assignee for "${t.name}"` });
    }
  }

  try {
    let taskList = await taskListModel.findOne({ projectId });
    const project = await projectModel.findById(projectId).select('projectName estimatedEndDate status').lean();
    if (!project) return res.status(404).json({ message: 'Project not found' });

    // `date` marks when a task was started/completed. Keep it when the status is
    // unchanged so re-saving the list does not reset every date to "now".
    const previous = new Map((taskList?.tasks || []).map(t => [t.name, t]));
    const now = new Date();

    const needsAssignees = tasks.some((t) => t.assigneeType);
    const assignees = needsAssignees ? await loadAssignees(projectId) : { team: [], workers: [] };
    const findAssignee = (type, id) => {
      const list = type === 'admin' ? assignees.team : assignees.workers;
      return list.find((a) => String(a._id) === String(id));
    };

    const mappedTasks = [];
    for (const t of tasks) {
      const name = t.name.trim();
      const status = t.status || 'not started';
      const before = previous.get(name);
      let date = null;
      if (status !== 'not started') {
        date = before && before.status === status && before.date ? before.date : (t.date ? new Date(t.date) : now);
      }

      const plannedStart = t.plannedStart !== undefined ? parseDay(t.plannedStart) : before?.plannedStart || null;
      const dueDate = t.dueDate !== undefined ? parseDay(t.dueDate) : before?.dueDate || null;
      if (plannedStart && dueDate && plannedStart > dueDate) {
        return res.status(400).json({ message: `"${name}" starts after it is due` });
      }

      let assigneeType = before?.assigneeType || null;
      let assigneeId = before?.assigneeId || null;
      let assigneeName = before?.assigneeName || '';
      if (t.assigneeType !== undefined) {
        if (!t.assigneeType) {
          assigneeType = null; assigneeId = null; assigneeName = '';
        } else {
          if (!mongoose.isValidObjectId(String(t.assigneeId || ''))) {
            return res.status(400).json({ message: `Choose who does "${name}"` });
          }
          const person = findAssignee(t.assigneeType, t.assigneeId);
          if (!person) {
            return res.status(400).json({ message: `The person chosen for "${name}" is not on this project` });
          }
          assigneeType = t.assigneeType; assigneeId = person._id; assigneeName = person.name;
        }
      }

      mappedTasks.push({ name, status, date, plannedStart, dueDate, assigneeType, assigneeId, assigneeName });
    }

    if (!taskList) {
      taskList = await taskListModel.create({ projectId, tasks: mappedTasks, lastUpdated: now });
    } else {
      taskList.tasks = mappedTasks;
      taskList.lastUpdated = now;
      await taskList.save();
    }

    // Only tell the client about tasks that became completed in this save.
    const newlyCompleted = mappedTasks
      .filter(t => t.status === 'completed' && previous.get(t.name)?.status !== 'completed')
      .map(t => t.name);
    if (newlyCompleted.length) {
      await notifyClient(projectId, 'task', `Completed: ${newlyCompleted.join(', ')}`);
    }

    // Tell people about tasks newly put on them (not the person saving).
    const due = (d) => (d ? ` (due ${new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })})` : '');
    mappedTasks
      .filter((t) => t.assigneeId && t.status !== 'completed' && String(previous.get(t.name)?.assigneeId || '') !== String(t.assigneeId))
      .forEach((t) => {
        if (t.assigneeType === 'worker') {
          notifyWorker(t.assigneeId, `New task on ${project.projectName}: ${t.name}${due(t.dueDate)}`);
        } else if (String(t.assigneeId) !== String(req.admin?._id)) {
          notifyAdmin(t.assigneeId, projectId, {
            title: `Task for you · ${project.projectName}`,
            body: `${t.name}${due(t.dueDate)}`,
            url: `/admin/task?section=schedule&projectId=${projectId}`,
            tag: `task-${projectId}`,
          });
        }
      });

    const saved = taskList.toObject();
    res.status(200).json({ ...saved, schedule: computeSchedule(saved.tasks, project) });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Something went wrong' });
  }
};


// GET /task/assignees/:projectId — the people a task of this project can be given to.
module.exports.taskAssigneesController = async (req, res) => {
  try {
    res.status(200).json(await loadAssignees(req.params.projectId));
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Something went wrong' });
  }
};


// GET /task/schedule-overview — on track / delayed for every ongoing project this admin can see.
module.exports.taskScheduleOverviewController = async (req, res) => {
  try {
    const ids = await accessibleProjectIds(req.admin);
    const projects = await projectModel
      .find({ status: 'ongoing', ...(ids ? { _id: { $in: ids } } : {}) })
      .select('projectName estimatedEndDate status')
      .lean();
    const lists = await taskListModel.find({ projectId: { $in: projects.map((p) => p._id) } }).lean();
    const byProject = new Map(lists.map((l) => [String(l.projectId), l]));
    const rows = projects
      .map((p) => ({ projectId: p._id, projectName: p.projectName, ...computeSchedule(byProject.get(String(p._id))?.tasks || [], p) }))
      .sort((a, b) => b.delayDays - a.delayDays || b.overdue.length - a.overdue.length || a.projectName.localeCompare(b.projectName));
    res.status(200).json({ projects: rows });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Something went wrong' });
  }
};


module.exports.taskStaleController = async (req, res) => {
  try {
    const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    const staleLists = await taskListModel
      .find({ lastUpdated: { $lt: threeDaysAgo }, ...(await projectScope(req.admin)) })
      .populate('projectId', 'projectName')
      .lean();

    const result = staleLists.filter(t => t.projectId).map(t => ({
      projectId: t.projectId._id,
      projectName: t.projectId.projectName,
      lastUpdated: t.lastUpdated,
    }));

    res.status(200).json(result);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Something went wrong' });
  }
};


module.exports.taskDeleteController = async (req, res) => {
  const { projectId } = req.body;
  if (!projectId) return res.status(400).json({ message: 'projectId is required' });

  try {
    const taskList = await taskListModel.findOneAndDelete({ projectId });
    if (!taskList) return res.status(404).json({ message: 'TaskList not found for this project' });

    res.status(200).json({ message: 'TaskList deleted successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Something went wrong' });
  }
};
