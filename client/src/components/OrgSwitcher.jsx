import { useNavigate } from 'react-router-dom';
import { useOrg } from '../org/useOrg.js';

const NEW_ORG = '__new__';

export default function OrgSwitcher() {
  const { memberships, activeOrg, switchOrg } = useOrg();
  const navigate = useNavigate();

  if (!memberships) return null;

  function handleChange(e) {
    const value = e.target.value;
    if (value === NEW_ORG) {
      navigate('/orgs/new');
      return;
    }
    switchOrg(value);
  }

  return (
    <label className="switcher">
      <span className="sr-only">Active organization</span>
      <select value={activeOrg?.id ?? ''} onChange={handleChange}>
        {!activeOrg && (
          <option value="" disabled>
            No organization
          </option>
        )}
        {memberships.map(({ organization, role }) => (
          <option key={organization.id} value={organization.id}>
            {organization.name} - {role}
          </option>
        ))}
        <option value={NEW_ORG}>+ New organization</option>
      </select>
    </label>
  );
}
