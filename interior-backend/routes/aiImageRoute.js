const express = require('express');
const adminAuthentification = require('../middlewares/adminAuthentification');
const {
  listAiImagesController,
  generateAiImageController,
  createAiImageController,
  updateAiImageController,
  deleteAiImageController,
} = require('../controllers/aiImage.controller');

// AI Aspiration library — every team role may use it; edits are limited in the controller.
const route = express.Router();

route.get('/', adminAuthentification, listAiImagesController);
route.post('/generate', adminAuthentification, generateAiImageController);
route.post('/', adminAuthentification, createAiImageController);
route.patch('/:id', adminAuthentification, updateAiImageController);
route.delete('/:id', adminAuthentification, deleteAiImageController);

module.exports = route;
