const express = require('express');
const {
  createPaymentPlanController,
  getPaymentPlanController,
  getAllPaymentPlansController,
  markInstallmentPaidController,
  updatePaymentPlanController,
  deletePaymentPlanController,
  editInstallmentController,
  getDueInstallmentsController,
  sendPaymentReminderController,
  addSpendingController,
  installmentDocumentController,
  myInstallmentDocumentController,
  getSpendingsController,
  deleteSpendingController,
  getMyPaymentPlanController,
} = require('../controllers/payment.controller');
const adminAuthentification = require('../middlewares/adminAuthentification');
const { requireCapability } = require('../utils/teamAccess');
// Payment plans, reminders and spendings are finance data: owners and managers only.
const finance = requireCapability('finance');
const userAuthentification = require('../middlewares/userAuthentification');
const route = express.Router();

// Client
route.get('/my', userAuthentification, getMyPaymentPlanController);
route.get('/my/document/:installmentId', userAuthentification, myInstallmentDocumentController);
route.get('/document/:planId/:installmentId', adminAuthentification, finance, installmentDocumentController);

// Admin
route.get('/all', adminAuthentification, finance, getAllPaymentPlansController);
route.get('/due', adminAuthentification, finance, getDueInstallmentsController);
route.get('/project/:projectId', adminAuthentification, finance, getPaymentPlanController);
route.post('/create', adminAuthentification, finance, createPaymentPlanController);
route.post('/mark-paid', adminAuthentification, finance, markInstallmentPaidController);
route.post('/update', adminAuthentification, finance, updatePaymentPlanController);
route.post('/delete', adminAuthentification, finance, deletePaymentPlanController);
route.post('/edit-installment', adminAuthentification, finance, editInstallmentController);
route.post('/send-reminder', adminAuthentification, finance, sendPaymentReminderController);

// Spending
route.get('/spendings', adminAuthentification, finance, getSpendingsController);
route.post('/spending', adminAuthentification, finance, addSpendingController);
route.delete('/spending/:id', adminAuthentification, finance, deleteSpendingController);

module.exports = route;
