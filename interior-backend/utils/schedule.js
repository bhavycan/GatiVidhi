// Project schedule from the task list: which tasks are overdue or due soon, and whether the
// project is on track or delayed (and by how many days). Shared by the team's Task screen and
// dashboard and by the client's progress view (which gets it without assignee names).
const { istDayKey, dateOnlyKey, daysBetween } = require('./dates');

const DUE_SOON_DAYS = 3;

const taskView = (task, todayKey, { withAssignee }) => {
  const dueKey = dateOnlyKey(task.dueDate);
  const view = {
    name: task.name,
    status: task.status,
    plannedStart: dateOnlyKey(task.plannedStart),
    dueDate: dueKey,
    daysLeft: dueKey ? daysBetween(todayKey, dueKey) : null,
  };
  if (withAssignee) view.assigneeName = task.assigneeName || '';
  return view;
};

// tasks: taskList.tasks; project: { estimatedEndDate, status }.
const computeSchedule = (tasks = [], project = {}, { withAssignee = true, today = new Date() } = {}) => {
  const todayKey = istDayKey(today);
  const total = tasks.length;
  const completed = tasks.filter((t) => t.status === 'completed').length;
  const open = tasks.filter((t) => t.status !== 'completed');
  const scheduled = tasks.filter((t) => t.dueDate);

  const views = open.filter((t) => t.dueDate).map((t) => taskView(t, todayKey, { withAssignee }));
  const overdue = views.filter((v) => v.daysLeft < 0).sort((a, b) => a.daysLeft - b.daysLeft);
  const dueSoon = views.filter((v) => v.daysLeft >= 0 && v.daysLeft <= DUE_SOON_DAYS).sort((a, b) => a.daysLeft - b.daysLeft);
  const upcoming = views.filter((v) => v.daysLeft >= 0).sort((a, b) => a.daysLeft - b.daysLeft).slice(0, 5);

  const dueKeys = scheduled.map((t) => dateOnlyKey(t.dueDate)).filter(Boolean).sort();
  const plannedEnd = dueKeys.length ? dueKeys[dueKeys.length - 1] : null;
  const endKey = dateOnlyKey(project.estimatedEndDate);

  // Delay = the oldest overdue task, or the handover date passing with work still open.
  let delayDays = overdue.length ? -overdue[0].daysLeft : 0;
  if (endKey && open.length && daysBetween(endKey, todayKey) > delayDays) delayDays = daysBetween(endKey, todayKey);
  // The plan itself finishing after the promised handover date.
  const planSlipDays = plannedEnd && endKey ? Math.max(0, daysBetween(endKey, plannedEnd)) : 0;

  let state;
  if (total > 0 && completed === total) state = 'completed';
  else if (delayDays > 0) state = 'delayed';
  else if (!scheduled.length && !endKey) state = 'unplanned';
  else state = 'on-track';

  return {
    state,
    delayDays,
    planSlipDays,
    today: todayKey,
    plannedEnd,
    estimatedEndDate: endKey,
    totalCount: total,
    completedCount: completed,
    scheduledCount: scheduled.length,
    overdue,
    dueSoon,
    upcoming,
  };
};

module.exports = { computeSchedule, DUE_SOON_DAYS };
