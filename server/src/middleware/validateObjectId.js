import { AppError } from '../utils/AppError.js';

const OBJECT_ID = /^[a-f0-9]{24}$/i;

export const validateObjectId = (param) => (req, _res, next) => {
  if (!OBJECT_ID.test(req.params[param])) {
    return next(new AppError('Invalid id', 400));
  }
  next();
};
