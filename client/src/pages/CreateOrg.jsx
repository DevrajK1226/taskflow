import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useOrg } from '../org/useOrg.js';
import FormError from '../components/FormError.jsx';

export default function CreateOrg() {
  const { createOrg } = useOrg();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await createOrg(name);
      navigate('/');
    } catch (err) {
      setError(err);
      setSubmitting(false);
    }
  }

  return (
    <main className="page">
      <form className="card form-stack" onSubmit={handleSubmit}>
        <h1>Create an organization</h1>
        <p className="muted">You will become its owner.</p>
        <FormError error={error} />

        <label>
          Organization name
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            required
          />
        </label>

        <div className="row">
          <button type="submit" disabled={submitting}>
            {submitting ? 'Creating...' : 'Create organization'}
          </button>
          <Link to="/">Cancel</Link>
        </div>
      </form>
    </main>
  );
}
