const express = require('express');
const adminAuthentification = require('../middlewares/adminAuthentification');
const { requireCapability } = require('../utils/teamAccess');
const { budgetOverviewController, budgetProjectController, setCostBudgetController } = require('../controllers/budget.controller');

// Costs, margins and profit: owners and managers only (they see every project).
const route = express.Router();
route.use(adminAuthentification, requireCapability('finance'));

route.get('/overview', budgetOverviewController);
route.get('/project/:projectId', budgetProjectController);
route.put('/project/:projectId', setCostBudgetController);

module.exports = route;
