import crypto from 'node:crypto';

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// The raw token is shown once (in the invite link); only its hash is stored
export function generateInviteToken() {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, tokenHash: hashToken(token) };
}
