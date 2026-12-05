const { taskListModel } = require('../models/taskListModel');
const { projectModel } = require('../models/projectModel');
const { userModel } = require('../models/userModel');

const VALID_STATUSES = ['not started', 'ongoing', 'completed'];


module.exports.taskGetAllController = async (req, res) => {
  try {
    const taskLists = await taskListModel
      .find({})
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
    const taskList = await taskListModel.findOne({ projectId }).lean();
    if (!taskList) return res.status(404).json({ message: 'TaskList not found' });
    res.status(200).json(taskList);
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
    const project = await projectModel.findOne({ clientId: user._id }).select('_id').lean();
    if (!project) return res.status(404).json({ message: 'No project found' });
    if (req.params.projectId && req.params.projectId !== String(project._id)) {
      return res.status(403).json({ message: 'Not your project' });
    }

    const taskList = await taskListModel.findOne({ projectId: project._id }).lean();
    if (!taskList) return res.status(404).json({ message: 'TaskList not found' });
    res.status(200).json(taskList);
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


// Save the full tasks array for a project (upsert)
module.exports.taskUpdateController = async (req, res) => {
  const { projectId, tasks } = req.body;

  if (!projectId) return res.status(400).json({ message: 'projectId is required' });
  if (!Array.isArray(tasks)) return res.status(400).json({ message: 'tasks must be an array' });

  for (const t of tasks) {
    if (!t.name || typeof t.name !== 'string') {
      return res.status(400).json({ message: 'Each task must have a name' });
    }
    if (t.status && !VALID_STATUSES.includes(t.status)) {
      return res.status(400).json({ message: `Invalid status: ${t.status}` });
    }
  }

  try {
    let taskList = await taskListModel.findOne({ projectId });

    // `date` marks when a task was started/completed. Keep it when the status is
    // unchanged so re-saving the list does not reset every date to "now".
    const previous = new Map((taskList?.tasks || []).map(t => [t.name, t]));
    const now = new Date();

    const mappedTasks = tasks.map(t => {
      const status = t.status || 'not started';
      const before = previous.get(t.name);
      let date = null;
      if (status !== 'not started') {
        date = before && before.status === status && before.date ? before.date : (t.date ? new Date(t.date) : now);
      }
      return { name: t.name, status, date };
    });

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
      await projectModel.updateOne(
        { _id: projectId },
        {
          $push: {
            notifications: {
              type: 'task',
              message: `Task(s) marked as completed: ${newlyCompleted.join(', ')}`,
            },
          },
        }
      );
    }

    res.status(200).json(taskList);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Something went wrong' });
  }
};


module.exports.taskStaleController = async (req, res) => {
  try {
    const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    const staleLists = await taskListModel
      .find({ lastUpdated: { $lt: threeDaysAgo } })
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
