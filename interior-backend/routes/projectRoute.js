const express = require("express");
const adminAuthentification = require("../middlewares/adminAuthentification");
const { requireCapability, requireProjectAccess, fromRequest } = require("../utils/teamAccess");
const manageClients = requireCapability('manageClients');
const userAuthentification = require("../middlewares/userAuthentification");
const upload = require('../config/multer');
const { projectCreateController, projectUpdateController, projectDeleteController, deleteNotificationController, projectGetAllController, getNotificationsController, clearNotificationsController, projectAdditionalInfoController } = require("../controllers/project.controller");

const route = express.Router();

route.get("/", async(req, res) => {
  res.send("You are at Project route");
});

route.post("/create", adminAuthentification, manageClients, projectCreateController);
route.post('/update', adminAuthentification, requireProjectAccess(fromRequest('body', 'id')), projectUpdateController)
route.post('/delete', adminAuthentification, manageClients, projectDeleteController)
route.get('/all', adminAuthentification, projectGetAllController)
route.get('/notifications', userAuthentification, getNotificationsController);
route.post('/notifications/clear', userAuthentification, clearNotificationsController);
route.delete('/notifications/:id', userAuthentification, deleteNotificationController);
route.post('/additional-info', adminAuthentification, upload.fields([{ name: 'designPdf', maxCount: 1 }, { name: 'designGlb', maxCount: 1 }]), requireProjectAccess(fromRequest('body', 'projectId')), projectAdditionalInfoController);
module.exports = route;
