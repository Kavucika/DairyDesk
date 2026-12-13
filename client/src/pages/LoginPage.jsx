import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';

export default function LoginPage() {
  const { loginOwner, loginCustomer } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState('owner'); // 'owner' | 'customer'
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'owner') {
        await loginOwner(email.trim(), password);
        navigate('/');
      } else {
        await loginCustomer(mobile.trim(), password);
        navigate('/my');
      }
    } catch (err) {
      setError(err.message || 'Login failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <form className="card login-card" onSubmit={submit}>
        <h1>🥛 DairyDesk</h1>
        <div className="tabs">
          <button type="button" className={mode === 'owner' ? 'tab active' : 'tab'} onClick={() => setMode('owner')}>Owner</button>
          <button type="button" className={mode === 'customer' ? 'tab active' : 'tab'} onClick={() => setMode('customer')}>Customer</button>
        </div>
        {mode === 'owner' ? (
          <label>
            Email
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" />
          </label>
        ) : (
          <label>
            Mobile number
            <input type="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} required autoComplete="username" placeholder="Your registered mobile number" />
          </label>
        )}
        <label>
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
        </label>
        {error && <div className="alert alert-error">{error}</div>}
        <button className="btn btn-primary btn-block" disabled={busy} type="submit">
          {busy ? 'Logging in…' : 'Login'}
        </button>
        <p className="hint">Customers: use the mobile number and password given by the dairy owner.</p>
      </form>
    </div>
  );
}
