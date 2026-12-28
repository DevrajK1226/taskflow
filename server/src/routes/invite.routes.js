import { Router } from 'express';
import { createInvite, listInvites, acceptInvite } from '../controllers/invite.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { requireOrg } from '../middleware/org.js';
import { requireRole } from '../middleware/requireRole.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { createInviteSchema, acceptInviteSchema } from '../validators/invite.validators.js';
import { MANAGER_ROLES } from '../constants/roles.js';

const router = Router();

// Accepting only needs a login: the user is not a member of the organization yet.
// This route must stay ABOVE the router.use(...) line below.
router.post('/accept', requireAuth, validate(acceptInviteSchema), asyncHandler(acceptInvite));

// Everything below needs: logged in -> member of the active org -> owner/admin
router.use(requireAuth, requireOrg, requireRole(...MANAGER_ROLES));

router.post('/', validate(createInviteSchema), asyncHandler(createInvite));
router.get('/', asyncHandler(listInvites));

export default router;
