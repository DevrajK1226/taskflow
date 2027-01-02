import { requireAuth } from '../src/middleware/auth.js';
import { requireOrg } from '../src/middleware/org.js';
import { mounts } from '../src/routes/index.js';

const joinPath = (base, sub) => (base + (sub === '/' ? '' : sub)) || '/';

// Reads every router and describes each route: its method, full path and the guards that run for it
export function buildRouteManifest() {
  const routes = [];

  for (const { path: base, router } of mounts) {
    const inherited = []; // router-level guards (router.use) seen so far apply to the routes AFTER them

    for (const layer of router.stack) {
      if (!layer.route) {
        if (layer.handle?.stack) {
          throw new Error(`Nested router under ${base}: register it in routes/index.js instead`);
        }
        inherited.push(layer.handle);
        continue;
      }

      if (typeof layer.route.path !== 'string') {
        throw new Error(`Route path under ${base} must be a plain string`);
      }

      const handlers = [...inherited, ...layer.route.stack.map((l) => l.handle)];
      const methods = Object.keys(layer.route.methods).filter((m) => layer.route.methods[m]);
      if (methods.includes('_all')) {
        throw new Error(`router.all() under ${base} hides which methods exist: use explicit methods`);
      }

      const iAuth = handlers.indexOf(requireAuth);
      const iOrg = handlers.indexOf(requireOrg);
      const iPerms = handlers.map((h, i) => (h.permission ? i : -1)).filter((i) => i >= 0);

      for (const method of methods) {
        routes.push({
          method: method.toUpperCase(),
          path: joinPath(base, layer.route.path),
          auth: iAuth >= 0,
          org: iOrg >= 0,
          permissions: handlers.filter((h) => h.permission).map((h) => h.permission),
          orderOk: iAuth >= 0 && iOrg > iAuth && iPerms.every((i) => i > iOrg),
        });
      }
    }
  }

  return routes;
}
