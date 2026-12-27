import { z } from 'zod';
import { INVITABLE_ROLES } from '../constants/roles.js';

export const createInviteSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  role: z.enum(INVITABLE_ROLES).default('member'),
});
