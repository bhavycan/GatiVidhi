const express = require('express');
const { reportCreateController, reportGetAllController, reportGetAllAdminController, reportDeleteController } = require('../controllers/report.controller');
const userAuthentification = require('../middlewares/userAuthentification');
const adminAuthentification = require('../middlewares/adminAuthentification');

const route = express.Router();

route.get('/all', userAuthentification, reportGetAllController)
route.get('/admin-all', adminAuthentification, reportGetAllAdminController)
route.post('/create/:id', adminAuthentification, reportCreateController)
route.delete('/:id', adminAuthentification, reportDeleteController)

module.exports = route