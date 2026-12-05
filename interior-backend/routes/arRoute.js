const express = require('express');
const adminAuthentification = require('../middlewares/adminAuthentification');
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

route.post('/upload', adminAuthentification, upload.single('glbFile'), uploadArDesignController);
route.get('/project/:projectId', adminAuthentification, getArDesignsByProjectController);
route.get('/my', userAuthentification, getMyArDesignsController);
route.patch('/replace/:id', adminAuthentification, upload.single('glbFile'), replaceArDesignController);
route.delete('/:id', adminAuthentification, deleteArDesignController);

module.exports = route;
