const KEY = 'tf_active_org';

function safe(fn, fallback = null) {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export const orgStore = {
  getActive: () => safe(() => localStorage.getItem(KEY)),
  setActive: (id) =>
    safe(() => (id ? localStorage.setItem(KEY, id) : localStorage.removeItem(KEY))),
  clear: () => safe(() => localStorage.removeItem(KEY)),
};
