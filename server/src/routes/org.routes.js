import { Router } from 'express';
import {
  createOrganization,
  listMyOrganizations,
  getCurrentOrganization,
} from '../controllers/org.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { requireOrg } from '../middleware/org.js';
import { requirePermission } from '../middleware/requirePermission.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { createOrgSchema } from '../validators/org.validators.js';

const router = Router();

// Login only: these work across all of your organizations
router.get('/', requireAuth, asyncHandler(listMyOrganizations));
router.post('/', requireAuth, validate(createOrgSchema), asyncHandler(createOrganization));

// Needs an active organization and the right to view it
router.get(
  '/current',
  requireAuth,
  requireOrg,
  requirePermission('org:view'),
  asyncHandler(getCurrentOrganization)
);

export default router;
