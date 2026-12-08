const express = require('express');
const requireRole = require('../middlewares/requireRole');
const { pushConfigController, subscribeController, unsubscribeController, testPushController, pushSeenController } = require('../controllers/push.controller');

const route = express.Router();

// The same browser can be logged in as client and admin at once, so the caller says which
// role it subscribes as; the role's own cookie then proves it.
const roleFromBody = (req, res, next) => {
  const role = req.body?.role;
  if (!['user', 'admin', 'worker'].includes(role)) return res.status(400).send('role must be user, admin or worker');
  return requireRole(role)(req, res, next);
};

route.get('/config', pushConfigController);
route.post('/subscribe', roleFromBody, subscribeController);
route.post('/unsubscribe', unsubscribeController);
route.post('/test', roleFromBody, testPushController);
route.post('/seen', roleFromBody, pushSeenController);

module.exports = route;
