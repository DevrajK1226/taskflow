const ACCESS = 'tf_access';
const REFRESH = 'tf_refresh';

// localStorage can throw (private mode, blocked storage), so every call is guarded
function safe(fn, fallback = null) {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export const tokenStore = {
  getAccess: () => safe(() => localStorage.getItem(ACCESS)),
  getRefresh: () => safe(() => localStorage.getItem(REFRESH)),
  setAccess: (token) => safe(() => localStorage.setItem(ACCESS, token)),
  setTokens: ({ accessToken, refreshToken }) =>
    safe(() => {
      localStorage.setItem(ACCESS, accessToken);
      localStorage.setItem(REFRESH, refreshToken);
    }),
  clear: () =>
    safe(() => {
      localStorage.removeItem(ACCESS);
      localStorage.removeItem(REFRESH);
    }),
};
