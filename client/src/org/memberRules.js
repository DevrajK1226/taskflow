const RANK = { member: 1, admin: 2, owner: 3 };

export const ASSIGNABLE_ROLES = ['admin', 'member'];

export const canManageMembers = (role) => role === 'owner' || role === 'admin';

// Mirrors the server rules so the screen can hide actions you are not allowed to use.
// The server still enforces every rule; this only keeps the screen tidy.
export function canManageMember(actorRole, target, isSelf) {
  if (!canManageMembers(actorRole)) return false;
  if (isSelf) return false;
  if (target.role === 'owner') return false;
  return RANK[actorRole] > RANK[target.role];
}
