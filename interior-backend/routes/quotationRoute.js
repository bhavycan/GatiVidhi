const express = require('express');
const adminAuthentification = require('../middlewares/adminAuthentification');
const userAuthentification = require('../middlewares/userAuthentification');
const { quotationModel } = require('../models/quotationModel');
const { requireProjectAccess, fromRequest, fromDocument } = require('../utils/teamAccess');
const {
  quotationDefaultsController,
  listQuotationsController,
  getQuotationController,
  createQuotationController,
  updateQuotationController,
  sendQuotationController,
  reviseQuotationController,
  deleteQuotationController,
  quotationPdfController,
  myQuotationsController,
  myQuotationPdfController,
  acceptQuotationController,
  declineQuotationController,
} = require('../controllers/quotation.controller');

const route = express.Router();
const quotationProject = requireProjectAccess(fromDocument(quotationModel, 'params', 'id'));

// Client
route.get('/my', userAuthentification, myQuotationsController);
route.get('/my/:id/pdf', userAuthentification, myQuotationPdfController);
route.post('/my/:id/accept', userAuthentification, acceptQuotationController);
route.post('/my/:id/decline', userAuthentification, declineQuotationController);

// Team (designers: only quotations of their projects)
route.get('/defaults', adminAuthentification, quotationDefaultsController);
route.get('/all', adminAuthentification, listQuotationsController);
route.post('/', adminAuthentification, requireProjectAccess(fromRequest('body', 'projectId')), createQuotationController);
route.get('/:id', adminAuthentification, quotationProject, getQuotationController);
route.put('/:id', adminAuthentification, quotationProject, updateQuotationController);
route.post('/:id/send', adminAuthentification, quotationProject, sendQuotationController);
route.post('/:id/revise', adminAuthentification, quotationProject, reviseQuotationController);
route.delete('/:id', adminAuthentification, quotationProject, deleteQuotationController);
route.get('/:id/pdf', adminAuthentification, quotationProject, quotationPdfController);

module.exports = route;
