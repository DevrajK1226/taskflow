export const ROLES = {
  OWNER: 'owner',
  ADMIN: 'admin',
  MEMBER: 'member',
};

export const ROLE_VALUES = Object.values(ROLES);

// Roles that can be handed out (through an invite or a role change).
// Nobody can be made owner this way.
export const ASSIGNABLE_ROLES = [ROLES.ADMIN, ROLES.MEMBER];
export const INVITABLE_ROLES = ASSIGNABLE_ROLES;
