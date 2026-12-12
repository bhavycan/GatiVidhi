const express = require('express');
const adminAuthentification = require('../middlewares/adminAuthentification');
const { requireProjectAccess, fromRequest } = require('../utils/teamAccess');
const bodyProject = requireProjectAccess(fromRequest('body', 'projectId'));
const userAuthentification = require('../middlewares/userAuthentification');
const { taskCreateController, taskUpdateController, taskDeleteController, taskGetController, taskStaleController, taskGetAllController, taskGetForClientController, taskAssigneesController, taskScheduleOverviewController } = require('../controllers/task.controller');

const route = express.Router();

route.get('/all', adminAuthentification, taskGetAllController);
route.get('/stale', adminAuthentification, taskStaleController);
route.get('/schedule-overview', adminAuthentification, taskScheduleOverviewController);
route.get('/assignees/:projectId', adminAuthentification, requireProjectAccess(fromRequest('params', 'projectId')), taskAssigneesController);
route.get('/client/:projectId', userAuthentification, taskGetForClientController);
route.get('/:projectId', adminAuthentification, requireProjectAccess(fromRequest('params', 'projectId')), taskGetController);
route.post('/create', adminAuthentification, bodyProject, taskCreateController);
route.post('/update', adminAuthentification, bodyProject, taskUpdateController);
route.post('/delete', adminAuthentification, bodyProject, taskDeleteController);

module.exports = route;
