import { ROLES } from './roles.js';

const { OWNER, ADMIN, MEMBER } = ROLES;

// The single place that says who may do what. Anything not listed is denied.
export const PERMISSIONS = {
  'org:view': [OWNER, ADMIN, MEMBER],
  'org:update': [OWNER],
  'org:delete': [OWNER],
  'billing:manage': [OWNER],
  'members:list': [OWNER, ADMIN, MEMBER],
  'members:update-role': [OWNER, ADMIN],
  'members:remove': [OWNER, ADMIN],
  'invites:create': [OWNER, ADMIN],
  'invites:list': [OWNER, ADMIN],
};

export const ROLE_RANK = { [MEMBER]: 1, [ADMIN]: 2, [OWNER]: 3 };

export function can(role, permission) {
  return PERMISSIONS[permission]?.includes(role) ?? false;
}

// True only when the actor is strictly higher than the target
export function outranks(actorRole, targetRole) {
  const actor = ROLE_RANK[actorRole];
  const target = ROLE_RANK[targetRole];
  return actor !== undefined && target !== undefined && actor > target;
}

// True only when the new role is not higher than the actor's own role
export function canGrant(actorRole, newRole) {
  const actor = ROLE_RANK[actorRole];
  const next = ROLE_RANK[newRole];
  return actor !== undefined && next !== undefined && next <= actor;
}
