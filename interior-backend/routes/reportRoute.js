const express = require('express');
const { reportCreateController, reportGetAllController, reportGetAllAdminController, reportDeleteController } = require('../controllers/report.controller');
const userAuthentification = require('../middlewares/userAuthentification');
const adminAuthentification = require('../middlewares/adminAuthentification');
const { reportModel } = require('../models/reportModel');
const { requireProjectAccess, fromRequest, fromDocument } = require('../utils/teamAccess');

const route = express.Router();

route.get('/all', userAuthentification, reportGetAllController)
route.get('/admin-all', adminAuthentification, reportGetAllAdminController)
route.post('/create/:id', adminAuthentification, requireProjectAccess(fromRequest('params', 'id')), reportCreateController)
route.delete('/:id', adminAuthentification, requireProjectAccess(fromDocument(reportModel, 'params', 'id')), reportDeleteController)

module.exports = route