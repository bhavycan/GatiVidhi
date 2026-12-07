const express = require('express');
const { createCommentController, getAllCommentsController, getMyCommentsController, resolveCommentController } = require('../controllers/comment.controller');
const adminAuthentification = require('../middlewares/adminAuthentification');
const { commentModel } = require('../models/commentModel');
const { requireProjectAccess, fromDocument } = require('../utils/teamAccess');
const userAuthentification = require('../middlewares/userAuthentification');
const route = express.Router();

route.post('/create', userAuthentification, createCommentController);
route.get('/all', adminAuthentification, getAllCommentsController);
route.get('/my', userAuthentification, getMyCommentsController);
route.patch('/:id/resolve', adminAuthentification, requireProjectAccess(fromDocument(commentModel, 'params', 'id')), resolveCommentController);

module.exports = route;
