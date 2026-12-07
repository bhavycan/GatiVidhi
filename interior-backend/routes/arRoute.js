const express = require('express');
const adminAuthentification = require('../middlewares/adminAuthentification');
const { arDesignModel } = require('../models/arDesignModel');
const { requireProjectAccess, fromRequest, fromDocument } = require('../utils/teamAccess');
const designProject = requireProjectAccess(fromDocument(arDesignModel, 'params', 'id'));
const userAuthentification = require('../middlewares/userAuthentification');
const upload = require('../config/multer');
const {
  uploadArDesignController,
  getArDesignsByProjectController,
  getMyArDesignsController,
  replaceArDesignController,
  deleteArDesignController
} = require('../controllers/ar.controller');

const route = express.Router();

route.post('/upload', adminAuthentification, upload.single('glbFile'), requireProjectAccess(fromRequest('body', 'projectId')), uploadArDesignController);
route.get('/project/:projectId', adminAuthentification, requireProjectAccess(fromRequest('params', 'projectId')), getArDesignsByProjectController);
route.get('/my', userAuthentification, getMyArDesignsController);
route.patch('/replace/:id', adminAuthentification, designProject, upload.single('glbFile'), replaceArDesignController);
route.delete('/:id', adminAuthentification, designProject, deleteArDesignController);

module.exports = route;
