import { Router } from 'express';
import { listMembers, updateMemberRole, removeMember } from '../controllers/member.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { requireOrg } from '../middleware/org.js';
import { requirePermission } from '../middleware/requirePermission.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { updateRoleSchema } from '../validators/member.validators.js';

const router = Router();

// Logged in -> member of the active organization; then each route checks its own permission
router.use(requireAuth, requireOrg);

router.get('/', requirePermission('members:list'), asyncHandler(listMembers));

router.patch(
  '/:membershipId',
  requirePermission('members:update-role'),
  validateObjectId('membershipId'),
  validate(updateRoleSchema),
  asyncHandler(updateMemberRole)
);

router.delete(
  '/:membershipId',
  requirePermission('members:remove'),
  validateObjectId('membershipId'),
  asyncHandler(removeMember)
);

export default router;
