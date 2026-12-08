const { avatarControllers } = require('../utils/avatar');
const { adminModel } = require('../models/adminModel');
const upload = require('../config/multer');
const express = require("express");
const { adminLogInController, adminLogOutController, adminNotificationsController, markNotificationsSeenController, dismissActivityController, clearActivityController, adminProfileInfoController, updateAdminSelfController, sendAdminOtpController, verifyAdminOtpChangePasswordController, adminForgotPasswordSendOtpController, adminForgotPasswordResetController, dashboardStatsController } = require("../controllers/admin.controller");
const adminAuthentification = require("../middlewares/adminAuthentification");
const { listTeamController, inviteMemberController, updateMemberController, resendCredentialsController, removeMemberController } = require("../controllers/team.controller");
const { requireCapability } = require("../utils/teamAccess");
const route = express.Router();

route.get('/',(req,res)=>{
    res.send("Route connected")
})


route.post("/login",adminLogInController );
route.post('/forgot-password', adminForgotPasswordSendOtpController)
route.post('/reset-password', adminForgotPasswordResetController)
route.post('/logout',adminAuthentification,adminLogOutController)
route.get('/notifications', adminAuthentification, adminNotificationsController)
route.post('/notifications/mark-seen', adminAuthentification, markNotificationsSeenController)
route.post('/notifications/activity/clear', adminAuthentification, clearActivityController)
route.delete('/notifications/activity/:id', adminAuthentification, dismissActivityController)
route.get('/dashboard-stats', adminAuthentification, dashboardStatsController)
route.get('/profile-info', adminAuthentification, adminProfileInfoController)
route.post('/update-self', adminAuthentification, updateAdminSelfController)
route.post('/send-otp', adminAuthentification, sendAdminOtpController)
route.post('/verify-change-password', adminAuthentification, verifyAdminOtpChangePasswordController)

// Team accounts: managers can see the team, only owners change it.
route.get('/team', adminAuthentification, requireCapability('allProjects'), listTeamController)
route.post('/team', adminAuthentification, requireCapability('manageTeam'), inviteMemberController)
route.patch('/team/:id', adminAuthentification, requireCapability('manageTeam'), updateMemberController)
route.post('/team/:id/reset-password', adminAuthentification, requireCapability('manageTeam'), resendCredentialsController)
route.delete('/team/:id', adminAuthentification, requireCapability('manageTeam'), removeMemberController)

// Profile photo (utils/avatar.js)
const adminAvatar = avatarControllers(adminModel, (req) => ({ email: req.admin.email }), 'ADMIN');
route.post('/avatar', adminAuthentification, upload.single('avatar'), adminAvatar.upload);
route.delete('/avatar', adminAuthentification, adminAvatar.remove);

module.exports = route;




