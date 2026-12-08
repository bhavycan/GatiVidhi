const { avatarControllers } = require('../utils/avatar');
const { workerModel } = require('../models/workerModel');
const express = require('express');
const adminAuthentification = require('../middlewares/adminAuthentification');
const { workerUpdateModel } = require('../models/workerUpdateModel');
const { requireCapability, requireProjectAccess, fromRequest, fromDocument } = require('../utils/teamAccess');
const manageWorkers = requireCapability('manageWorkers');
const submissionProject = requireProjectAccess(fromDocument(workerUpdateModel, 'params', 'updateId'));
const workerAuthentification = require('../middlewares/workerAuthentification');
const upload = require('../config/multer');
const {
  createWorkerController,
  getAllWorkersController,
  assignProjectController,
  deleteWorkerController,
  workerLoginController,
  workerProfileController,
  workerSubmitUpdateController,
  workerTodayUpdateController,
  getWorkerUpdatesForProjectController,
  getRecentWorkerImagesController,
  useWorkerUpdateController,
  retakeWorkerUpdateController,
  workerNotificationsController,
  markWorkerNotificationsReadController,
  workerLogoutController,
  updateWorkerSelfController,
  sendWorkerOtpController,
  verifyWorkerOtpChangePasswordController,
  workerForgotPasswordSendOtpController,
  workerForgotPasswordResetController,
} = require('../controllers/worker.controller');

const route = express.Router();

// Worker auth
route.post('/login', workerLoginController);
route.post('/forgot-password', workerForgotPasswordSendOtpController);
route.post('/reset-password', workerForgotPasswordResetController);
route.post('/logout', workerAuthentification, workerLogoutController);
route.get('/profile', workerAuthentification, workerProfileController);
route.post('/update', workerAuthentification, upload.array('updateImages'), workerSubmitUpdateController);
route.get('/today-update/:projectId', workerAuthentification, workerTodayUpdateController);
route.get('/notifications', workerAuthentification, workerNotificationsController);
route.post('/notifications/read', workerAuthentification, markWorkerNotificationsReadController);
route.post('/update-self', workerAuthentification, updateWorkerSelfController);
route.post('/send-otp', workerAuthentification, sendWorkerOtpController);
route.post('/verify-change-password', workerAuthentification, verifyWorkerOtpChangePasswordController);

// Admin auth
route.post('/create', adminAuthentification, manageWorkers, createWorkerController);
route.get('/all', adminAuthentification, getAllWorkersController);
route.post('/assign-project', adminAuthentification, manageWorkers, assignProjectController);
route.post('/delete', adminAuthentification, manageWorkers, deleteWorkerController);
route.get('/updates/:projectId', adminAuthentification, requireProjectAccess(fromRequest('params', 'projectId')), getWorkerUpdatesForProjectController);
route.get('/recent-images', adminAuthentification, getRecentWorkerImagesController);
route.post('/use/:updateId', adminAuthentification, submissionProject, useWorkerUpdateController);
route.post('/retake/:updateId', adminAuthentification, submissionProject, retakeWorkerUpdateController);

// Profile photo (utils/avatar.js)
const workerAvatar = avatarControllers(workerModel, (req) => ({ email: req.worker.email }), 'WORKER');
route.post('/avatar', workerAuthentification, upload.single('avatar'), workerAvatar.upload);
route.delete('/avatar', workerAuthentification, workerAvatar.remove);

module.exports = route;
