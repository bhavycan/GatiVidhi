const express = require('express');
const adminAuthentification = require('../middlewares/adminAuthentification');
const { requireCapability } = require('../utils/teamAccess');
const {
  listVendorsController,
  createVendorController,
  updateVendorController,
  deleteVendorController,
  listOrdersController,
  getOrderController,
  createOrderController,
  updateOrderController,
  setOrderStatusController,
  deleteOrderController,
  orderDocumentController,
  quotationItemsController,
} = require('../controllers/purchase.controller');

// Vendors and purchase orders carry cost prices: owners and managers only.
const route = express.Router();
route.use(adminAuthentification, requireCapability('finance'));

route.get('/vendors', listVendorsController);
route.post('/vendors', createVendorController);
route.put('/vendors/:id', updateVendorController);
route.delete('/vendors/:id', deleteVendorController);

route.get('/orders', listOrdersController);
route.post('/orders', createOrderController);
route.get('/orders/:id', getOrderController);
route.put('/orders/:id', updateOrderController);
route.post('/orders/:id/status', setOrderStatusController);
route.delete('/orders/:id', deleteOrderController);
route.get('/orders/:id/document', orderDocumentController);

route.get('/quotation-items/:projectId', quotationItemsController);

module.exports = route;
