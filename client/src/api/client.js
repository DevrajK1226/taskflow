import { tokenStore } from '../auth/tokenStore.js';
import { orgStore } from '../org/orgStore.js';

const BASE = import.meta.env.VITE_API_URL;

export class ApiError extends Error {
  constructor(message, status, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

// One refresh at a time, even if several requests fail together
let refreshPromise = null;

async function refreshAccessToken() {
  const refreshToken = tokenStore.getRefresh();
  if (!refreshToken) return false;

  if (!refreshPromise) {
    refreshPromise = fetch(`${BASE}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    })
      .then(async (res) => {
        if (!res.ok) return false;
        const data = await res.json();
        tokenStore.setAccess(data.accessToken);
        return true;
      })
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

// org: true adds the x-org-id header (the active organization) for tenant routes
async function request(
  path,
  { method = 'GET', body, auth = true, org = false, headers = {} } = {},
  retried = false
) {
  const h = { 'Content-Type': 'application/json', ...headers };
  const access = tokenStore.getAccess();
  if (auth && access) h.Authorization = `Bearer ${access}`;
  if (org) {
    const orgId = orgStore.getActive();
    if (orgId) h['x-org-id'] = orgId;
  }

  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: h,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Cannot reach the server. Is the backend running?', 0);
  }

  // Access token expired: refresh once, then retry the same request
  if (res.status === 401 && auth && !retried && tokenStore.getRefresh()) {
    if (await refreshAccessToken()) {
      return request(path, { method, body, auth, org, headers }, true);
    }
    tokenStore.clear();
    window.dispatchEvent(new Event('auth:expired'));
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data?.error?.message || 'Request failed', res.status, data?.error?.details);
  }
  return data;
}

export const api = {
  get: (path, options) => request(path, { ...options }),
  post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
  patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
  delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
};
