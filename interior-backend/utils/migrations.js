// Small, idempotent data migrations run on every boot (after the database connects).
const { workerModel } = require('../models/workerModel');

// Workers used to have one assignedProjectId (+ assignedClientId); they now have a list.
const migrateWorkerAssignments = async () => {
  const result = await workerModel.collection.updateMany(
    { assignedProjectId: { $exists: true } },
    [
      {
        $set: {
          assignedProjectIds: {
            $cond: [
              { $eq: [{ $ifNull: ['$assignedProjectId', null] }, null] },
              { $ifNull: ['$assignedProjectIds', []] },
              { $setUnion: [{ $ifNull: ['$assignedProjectIds', []] }, ['$assignedProjectId']] },
            ],
          },
        },
      },
      { $unset: ['assignedProjectId', 'assignedClientId'] },
    ]
  );
  if (result.modifiedCount) console.log(`[MIGRATION] moved ${result.modifiedCount} worker assignment(s) to assignedProjectIds`);
};

const runMigrations = async () => {
  try {
    await migrateWorkerAssignments();
  } catch (error) {
    console.error('[MIGRATION] failed:', error.message);
  }
};

module.exports = { runMigrations, migrateWorkerAssignments };
