import mongoose from 'mongoose';
import { INVITABLE_ROLES } from '../constants/roles.js';
import { cleanToJSON } from '../utils/cleanToJSON.js';
import { tenantPlugin } from '../utils/tenantScope.js';

const THIRTY_DAYS = 60 * 60 * 24 * 30;

const inviteSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    role: { type: String, enum: INVITABLE_ROLES, required: true },
    tokenHash: { type: String, required: true, unique: true, select: false },
    invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    expiresAt: { type: Date, required: true },
    acceptedAt: { type: Date, default: null },
    acceptedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// "Pending invites for this email in this org"
inviteSchema.index({ orgId: 1, email: 1 });
// MongoDB deletes an invite 30 days after it expired
inviteSchema.index({ expiresAt: 1 }, { expireAfterSeconds: THIRTY_DAYS });

inviteSchema.set('toJSON', {
  transform: (doc, ret) => {
    cleanToJSON(doc, ret);
    delete ret.tokenHash;
    return ret;
  },
});
inviteSchema.plugin(tenantPlugin);

export default mongoose.model('Invite', inviteSchema);
