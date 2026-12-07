const express = require('express')
const {
  getAllConversationsController,
  getChatHistoryController,
  getDMConversationsController,
  getDMHistoryController,
  getMyDMHistoryController,
  uploadDMImagesController,
} = require('../controllers/chat.controller')
const adminAuthentification = require('../middlewares/adminAuthentification')
const { requireProjectAccess, fromClient } = require('../utils/teamAccess')
const clientProject = requireProjectAccess(fromClient('params', 'clientId'))
const userAuthentification = require('../middlewares/userAuthentification')
const upload = require('../config/multer')
const route = express.Router()

// Direct client-admin messaging
route.post('/dm/upload', userAuthentification, upload.array('images', 5), uploadDMImagesController)
route.get('/dm/conversations', adminAuthentification, getDMConversationsController)
route.get('/dm/my', userAuthentification, getMyDMHistoryController)
route.get('/dm/history/:clientId', adminAuthentification, clientProject, getDMHistoryController)

// AI chatbot logs (admin)
route.get('/conversations', adminAuthentification, getAllConversationsController)
route.get('/history/:clientId', adminAuthentification, clientProject, getChatHistoryController)

module.exports = route
