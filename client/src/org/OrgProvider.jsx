import { useCallback, useEffect, useMemo, useState } from 'react';
import { OrgContext } from './OrgContext.js';
import { orgStore } from './orgStore.js';
import { api } from '../api/client.js';
import { useAuth } from '../auth/useAuth.js';

export default function OrgProvider({ children }) {
  const { user, loading: authLoading } = useAuth();
  const userId = user?.id ?? null;

  // The list is tagged with the user it belongs to, so a new login never shows old data
  const [loaded, setLoaded] = useState({ userId: null, list: [] });
  const [activeId, setActiveId] = useState(() => orgStore.getActive());
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Load the organizations this user belongs to
  useEffect(() => {
    if (!userId) return;
    let ignore = false;

    api
      .get('/api/orgs')
      .then(({ organizations }) => {
        if (ignore) return;
        // Never trust the saved id: keep it only if the user really belongs to that org
        const saved = orgStore.getActive();
        const valid = organizations.some((m) => m.organization.id === saved);
        const next = valid ? saved : (organizations[0]?.organization.id ?? null);
        orgStore.setActive(next);
        setActiveId(next);
        setLoaded({ userId, list: organizations });
        setError(null);
      })
      .catch((err) => {
        if (!ignore) setError(err);
      });

    return () => {
      ignore = true;
    };
  }, [userId, reloadKey]);

  // Logged out (and auth has finished checking): forget the active org
  useEffect(() => {
    if (!authLoading && !user) orgStore.clear();
  }, [authLoading, user]);

  const switchOrg = useCallback((id) => {
    orgStore.setActive(id);
    setActiveId(id);
  }, []);

  const createOrg = useCallback(async (name) => {
    const data = await api.post('/api/orgs', { name });
    const membership = { organization: data.organization, role: data.role };
    setLoaded((prev) => ({ ...prev, list: [...prev.list, membership] }));
    orgStore.setActive(data.organization.id);
    setActiveId(data.organization.id);
    return data;
  }, []);

  // Used after accepting an invite: add the new membership and make it the active one
  const addMembership = useCallback((organization, role) => {
    setLoaded((prev) => {
      const exists = prev.list.some((m) => m.organization.id === organization.id);
      return { ...prev, list: exists ? prev.list : [...prev.list, { organization, role }] };
    });
    orgStore.setActive(organization.id);
    setActiveId(organization.id);
  }, []);

  const refresh = useCallback(() => {
    setError(null);
    setReloadKey((k) => k + 1);
  }, []);

  const memberships = loaded.userId === userId ? loaded.list : null;
  const loading = Boolean(userId) && memberships === null && !error;
  const activeMembership = memberships?.find((m) => m.organization.id === activeId) ?? null;
  const activeOrg = activeMembership?.organization ?? null;
  const role = activeMembership?.role ?? null;

  const value = useMemo(
    () => ({
      memberships,
      activeOrg,
      role,
      loading,
      error,
      switchOrg,
      createOrg,
      addMembership,
      refresh,
    }),
    [memberships, activeOrg, role, loading, error, switchOrg, createOrg, addMembership, refresh]
  );

  return <OrgContext.Provider value={value}>{children}</OrgContext.Provider>;
}
