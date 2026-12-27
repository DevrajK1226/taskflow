export const ROLES = {
  OWNER: 'owner',
  ADMIN: 'admin',
  MEMBER: 'member',
};

export const ROLE_VALUES = Object.values(ROLES);

// Roles that can be given through an invite (an invite can never create an owner)
export const INVITABLE_ROLES = [ROLES.ADMIN, ROLES.MEMBER];

// Roles allowed to manage members and invites
export const MANAGER_ROLES = [ROLES.OWNER, ROLES.ADMIN];
