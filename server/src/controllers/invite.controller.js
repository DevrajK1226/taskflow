import Invite from '../models/Invite.js';
import User from '../models/User.js';
import Membership from '../models/Membership.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { generateInviteToken } from '../utils/inviteToken.js';

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export async function createInvite(req, res) {
  const { email, role } = req.body;

  // Already in this organization? Then there is nothing to invite.
  const existingUser = await User.findOne({ email });
  if (existingUser) {
    const alreadyMember = await Membership.exists({
      userId: existingUser._id,
      orgId: req.orgId,
    });
    if (alreadyMember) {
      throw new AppError('This person is already a member of the organization', 409);
    }
  }

  // One live link per person: revoke earlier pending invites for this email
  await Invite.updateMany(
    { orgId: req.orgId, email, acceptedAt: null, revokedAt: null },
    { revokedAt: new Date() }
  );

  const { token, tokenHash } = generateInviteToken();
  const invite = await Invite.create({
    orgId: req.orgId,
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
  const invites = await Invite.find({
    orgId: req.orgId,
    acceptedAt: null,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  }).sort({ createdAt: -1 });

  res.json({ invites });
}
