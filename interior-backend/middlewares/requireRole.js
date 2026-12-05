const { ROLES, AuthError, verifyRoleToken } = require('../utils/authTokens');

// Builds an Express middleware that only lets a logged-in `role` through.
// On success the decoded JWT is exposed as req.user / req.admin / req.worker.
// Any auth failure is a 401 so the app can redirect to the matching login page.
const requireRole = (role) => async (req, res, next) => {
  try {
    req[role] = await verifyRoleToken(role, req.cookies?.[ROLES[role].cookie]);
    next();
  } catch (error) {
    if (error instanceof AuthError) return res.status(401).send(error.message);
    console.error(`[AUTH:${role}]`, error);
    res.status(500).send('Something went wrong');
  }
};

module.exports = requireRole;
