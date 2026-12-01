import common from '../utils/common.js';

// Only lets the listed roles through. Must run after authenticate:
//   router.get('/x', authenticate, authorize('admin'), controller);
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user)
      return common.sendError(res, 401, 'Unauthorized. Please login first.');

    if (!roles.includes(req.user.role))
      return common.sendError(res, 403, 'You do not have permission to perform this action.');

    next();
  };
};

export default authorize;
