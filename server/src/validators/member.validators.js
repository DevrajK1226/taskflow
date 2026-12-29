import { z } from 'zod';
import { ASSIGNABLE_ROLES } from '../constants/roles.js';

export const updateRoleSchema = z.object({
  role: z.enum(ASSIGNABLE_ROLES),
});
