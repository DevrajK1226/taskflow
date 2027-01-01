import { Router } from 'express';
import {
  createInvite,
  listInvites,
  acceptInvite,
  previewInvite,
} from '../controllers/invite.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { requireOrg } from '../middleware/org.js';
import { requirePermission } from '../middleware/requirePermission.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { createInviteSchema, acceptInviteSchema } from '../validators/invite.validators.js';

const router = Router();

// Public: shows what an invite is for, before anyone logs in. The secret token is the proof.
router.post('/preview', validate(acceptInviteSchema), asyncHandler(previewInvite));

// Accepting only needs a login: the user is not a member of the organization yet.
router.post('/accept', requireAuth, validate(acceptInviteSchema), asyncHandler(acceptInvite));

// Everything below needs: logged in -> member of the active org -> the right permission.
// These routes must stay BELOW the two routes above.
router.use(requireAuth, requireOrg);

router.post('/', requirePermission('invites:create'), validate(createInviteSchema), asyncHandler(createInvite));
router.get('/', requirePermission('invites:list'), asyncHandler(listInvites));

export default router;
