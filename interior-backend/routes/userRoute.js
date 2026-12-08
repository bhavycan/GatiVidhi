const { avatarControllers } = require('../utils/avatar');
const { userModel } = require('../models/userModel');
const upload = require('../config/multer');
const express = require('express');
const { userCreateController, userProfileController, userLogInController, userLogOutController, userGetAllController, userUpdateController, userDeleteController, sendOtpController, verifyOtpChangePasswordController, updateSelfController, forgotPasswordSendOtpController, forgotPasswordResetController, userTourSeenController } = require('../controllers/user.controller');
const userAuthentification = require('../middlewares/userAuthentification');
const adminAuthentification = require('../middlewares/adminAuthentification');
const { requireCapability } = require('../utils/teamAccess');
const manageClients = requireCapability('manageClients');

const route = express.Router();


route.get('/',(req,res)=>{
    res.send("This is th userIndex Page")
})

route.get('/all', adminAuthentification, userGetAllController)
route.post("/create", adminAuthentification, manageClients, userCreateController)
route.post('/update', adminAuthentification, manageClients, userUpdateController)
route.post('/delete', adminAuthentification, manageClients, userDeleteController)
route.post('/login',userLogInController)
route.post('/forgot-password', forgotPasswordSendOtpController)
route.post('/reset-password', forgotPasswordResetController)
route.post('/logout',userAuthentification,userLogOutController)
route.get('/profile',userAuthentification,userProfileController);
route.post('/send-otp', userAuthentification, sendOtpController);
route.post('/verify-change-password', userAuthentification, verifyOtpChangePasswordController);
route.post('/update-self', userAuthentification, updateSelfController);
route.post('/tour-seen', userAuthentification, userTourSeenController);

// Profile photo (utils/avatar.js)
const userAvatar = avatarControllers(userModel, (req) => ({ email: req.user.email }), 'USER');
route.post('/avatar', userAuthentification, upload.single('avatar'), userAvatar.upload);
route.delete('/avatar', userAuthentification, userAvatar.remove);

module.exports = route