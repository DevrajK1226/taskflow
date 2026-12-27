import { AppError } from '../utils/AppError.js';

// Must run AFTER requireOrg, which sets req.membership
export const requireRole =
  (...allowedRoles) =>
  (req, _res, next) => {
    if (!req.membership || !allowedRoles.includes(req.membership.role)) {
      return next(new AppError('You do not have permission to do this', 403));
    }
    next();
  };
