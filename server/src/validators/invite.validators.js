import { z } from 'zod';
import { INVITABLE_ROLES } from '../constants/roles.js';

export const createInviteSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  role: z.enum(INVITABLE_ROLES).default('member'),
});

export const acceptInviteSchema = z.object({
  token: z
    .string()
    .trim()
    .min(20, 'Invalid invite token')
    .max(100, 'Invalid invite token')
    .regex(/^[A-Za-z0-9_-]+$/, 'Invalid invite token'),
});
