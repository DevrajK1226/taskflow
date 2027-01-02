import { AppError } from '../utils/AppError.js';
import { PERMISSIONS, can } from '../constants/permissions.js';

// Must run AFTER requireOrg, which sets req.membership
export const requirePermission = (permission) => {
  // A typo in a route fails at startup instead of silently allowing or blocking access
  if (!PERMISSIONS[permission]) {
    throw new Error(`Unknown permission: ${permission}`);
  }

  const guard = (req, _res, next) => {
    if (!req.membership || !can(req.membership.role, permission)) {
      return next(new AppError('You do not have permission to do this', 403));
    }
    next();
  };

  // Tagged so the route-safety tests can see which permission each route requires
  guard.permission = permission;
  return guard;
};
