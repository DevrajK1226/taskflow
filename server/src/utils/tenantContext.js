import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage();

// Everything that runs inside fn (including its awaits) can ask "which organization is active?"
export function runWithTenant(orgId, fn) {
  return storage.run({ orgId: String(orgId) }, fn);
}

export function getTenant() {
  return storage.getStore();
}
