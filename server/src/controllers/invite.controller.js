import mongoose from 'mongoose';
import Invite from '../models/Invite.js';
import User from '../models/User.js';
import Membership from '../models/Membership.js';
import Organization from '../models/Organization.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { generateInviteToken, hashToken } from '../utils/inviteToken.js';
import { scoped, unscoped } from '../utils/tenantScope.js';

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export async function createInvite(req, res) {
  const { email, role } = req.body;
  const members = scoped(Membership, req.orgId);
  const invites = scoped(Invite, req.orgId);

  // Already in this organization? Then there is nothing to invite.
  const existingUser = await User.findOne({ email });
  if (existingUser) {
    const alreadyMember = await members.exists({ userId: existingUser._id });
    if (alreadyMember) {
      throw new AppError('This person is already a member of the organization', 409);
    }
  }

  // One live link per person: revoke earlier pending invites for this email
  await invites.updateMany(
    { email, acceptedAt: null, revokedAt: null },
    { revokedAt: new Date() }
  );

  const { token, tokenHash } = generateInviteToken();
  const invite = await invites.create({
    email,
    role,
    tokenHash,
    invitedBy: req.user._id,
    expiresAt: new Date(Date.now() + INVITE_TTL_MS),
  });

  // The raw token exists only in this response
  res.status(201).json({ invite, inviteUrl: `${env.clientUrl}/invite/${token}` });
}

export async function listInvites(req, res) {
  const invites = await scoped(Invite, req.orgId)
    .find({
      acceptedAt: null,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    })
    .sort({ createdAt: -1 });

  res.json({ invites });
}

function assertUsable(invite) {
  if (invite.acceptedAt) throw new AppError('This invite has already been used', 410);
  if (invite.revokedAt) throw new AppError('This invite is no longer valid', 410);
  if (invite.expiresAt <= new Date()) throw new AppError('This invite has expired', 410);
}

export async function acceptInvite(req, res) {
  // Deliberately cross-tenant: the secret token itself identifies the organization
  const invite = await unscoped(Invite.findOne({ tokenHash: hashToken(req.body.token) }));
  if (!invite) throw new AppError('Invite not found', 404);

  // Clear errors first (these are re-checked atomically inside the transaction)
  assertUsable(invite);

  // The invite belongs to one email address; a forwarded link is useless to anyone else
  if (invite.email !== req.user.email) {
    throw new AppError('This invite was sent to a different email address', 403);
  }

  const alreadyMember = await Membership.exists({ userId: req.user._id, orgId: invite.orgId });
  if (alreadyMember) {
    throw new AppError('You are already a member of this organization', 409);
  }

  const session = await mongoose.startSession();
  try {
    // All or nothing: claim the invite and create the membership together
    await session.withTransaction(async () => {
      // Compare-and-set: only succeeds if the invite is STILL unused, active and unexpired
      const claimed = await Invite.findOneAndUpdate(
        {
          _id: invite._id,
          orgId: invite.orgId,
          acceptedAt: null,
          revokedAt: null,
          expiresAt: { $gt: new Date() },
        },
        { acceptedAt: new Date(), acceptedBy: req.user._id },
        { session }
      );
      if (!claimed) throw new AppError('This invite is no longer valid', 410);

      await Membership.create(
        [{ userId: req.user._id, orgId: invite.orgId, role: invite.role }],
        { session }
      );
    });
  } finally {
    await session.endSession();
  }

  const organization = await Organization.findById(invite.orgId);
  res.status(201).json({ organization, role: invite.role });
}

function maskEmail(email) {
  const [local, domain] = email.split('@');
  if (local.length <= 2) return `${local[0]}***@${domain}`;
  return `${local[0]}${'*'.repeat(Math.min(local.length - 2, 6))}${local.slice(-1)}@${domain}`;
}

// Public on purpose: the secret token itself is the proof.
// It reveals only what the person needs to see before logging in.
export async function previewInvite(req, res) {
  // Deliberately cross-tenant: the secret token identifies the organization
  const invite = await unscoped(Invite.findOne({ tokenHash: hashToken(req.body.token) }));
  if (!invite) throw new AppError('Invite not found', 404);

  const organization = await Organization.findById(invite.orgId);
  if (!organization) throw new AppError('Invite not found', 404);

  let status = 'valid';
  if (invite.acceptedAt) status = 'used';
  else if (invite.revokedAt) status = 'revoked';
  else if (invite.expiresAt <= new Date()) status = 'expired';

  res.json({
    status,
    organizationName: organization.name,
    role: invite.role,
    emailHint: maskEmail(invite.email),
    expiresAt: invite.expiresAt,
  });
}
