import Membership from '../models/Membership.js';
import { ROLES } from '../constants/roles.js';
import { ROLE_RANK, outranks, canGrant } from '../constants/permissions.js';
import { AppError } from '../utils/AppError.js';
import { scoped } from '../utils/tenantScope.js';

function toMemberDto(m) {
  return {
    id: m._id.toString(),
    userId: m.userId._id.toString(),
    name: m.userId.name,
    email: m.userId.email,
    role: m.role,
    joinedAt: m.createdAt,
  };
}

// scoped(): a membership id from another org looks like "not found"
async function findTarget(req) {
  const target = await scoped(Membership, req.orgId).findById(req.params.membershipId);
  if (!target) throw new AppError('Member not found', 404);
  return target;
}

// The hierarchy rules, shared by "change role" and "remove"
function assertCanManage(actor, target) {
  if (actor._id.toString() === target._id.toString()) {
    throw new AppError('You cannot change your own membership', 403);
  }
  if (target.role === ROLES.OWNER) {
    throw new AppError('The owner cannot be changed or removed', 403);
  }
  if (!outranks(actor.role, target.role)) {
    throw new AppError('You can only manage members with a lower role than yours', 403);
  }
}

export async function listMembers(req, res) {
  const memberships = await scoped(Membership, req.orgId).find().populate('userId', 'name email');

  const members = memberships
    .filter((m) => m.userId) // skip memberships whose user no longer exists
    .map(toMemberDto)
    .sort((a, b) => ROLE_RANK[b.role] - ROLE_RANK[a.role] || a.name.localeCompare(b.name));

  res.json({ members });
}

export async function updateMemberRole(req, res) {
  const target = await findTarget(req);
  assertCanManage(req.membership, target);

  const { role } = req.body;
  if (!canGrant(req.membership.role, role)) {
    throw new AppError('You cannot grant a role higher than your own', 403);
  }

  target.role = role;
  await target.save();
  await target.populate('userId', 'name email');

  res.json({ member: toMemberDto(target) });
}

export async function removeMember(req, res) {
  const target = await findTarget(req);
  assertCanManage(req.membership, target);

  await scoped(Membership, req.orgId).deleteOne({ _id: target._id });
  res.status(204).end();
}
