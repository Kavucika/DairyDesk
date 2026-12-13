import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, rupees, todayKey } from '../api.js';

export default function CustomersPage() {
  const [customers, setCustomers] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', mobile: '', milkRate: '', password: '', openingAmount: '', loginEnabled: true });
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await api.listCustomers(statusFilter || undefined);
      setCustomers(res.customers);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [statusFilter]);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const body = {
        name: form.name.trim(),
        mobile: form.mobile.trim(),
        milkRate: Number(form.milkRate),
        loginEnabled: form.loginEnabled,
      };
      if (form.password) body.password = form.password;
      if (form.openingAmount !== '') {
        const istKey = todayKey(); // "YYYY-MM-DD" in Asia/Kolkata
        const [istYear, istMonth] = istKey.split('-').map(Number);
        body.openingBalance = {
          amount: Number(form.openingAmount),
          effectiveMonth: istMonth,
          effectiveYear: istYear,
        };
      }
      await api.createCustomer(body);
      setShowForm(false);
      setForm({ name: '', mobile: '', milkRate: '', password: '', openingAmount: '', loginEnabled: true });
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(c) {
    try {
      await api.setCustomerStatus(c.id, c.status === 'active' ? 'inactive' : 'active');
      await load();
    } catch (err) { setError(err.message); }
  }

  if (loading) return <div className="center-note">Loading customers…</div>;

  return (
    <div>
      <div className="row-between">
        <h1>Customers</h1>
        <button className="btn btn-primary" onClick={() => setShowForm((v) => !v)}>{showForm ? 'Cancel' : '+ Add customer'}</button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {showForm && (
        <form className="card form-grid" onSubmit={submit}>
          <label>Name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>Mobile number<input required value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} inputMode="tel" /></label>
          <label>Milk rate (₹/litre)<input required type="number" min="0" step="0.25" value={form.milkRate} onChange={(e) => setForm({ ...form, milkRate: e.target.value })} /></label>
          <label>Login password (optional)<input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Leave blank for no login yet" /></label>
          <label>Opening balance ₹ (optional)<input type="number" min="0" step="0.01" value={form.openingAmount} onChange={(e) => setForm({ ...form, openingAmount: e.target.value })} placeholder="Existing due brought into DairyDesk" /></label>
          <label className="check">
            <input type="checkbox" checked={form.loginEnabled} onChange={(e) => setForm({ ...form, loginEnabled: e.target.checked })} />
            Login access enabled
          </label>
          <button className="btn btn-primary" disabled={saving}>{saving ? 'Adding…' : 'Add customer'}</button>
        </form>
      )}

      <div className="toolbar">
        <label>
          Show
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All customers</option>
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
          </select>
        </label>
      </div>

      <div className="table-scroll">
        <table>
          <thead>
            <tr><th>Name</th><th>Mobile</th><th>Rate ₹/L</th><th>Status</th><th>Login</th><th>Balance</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {customers.map((c) => (
              <tr key={c.id}>
                <td><Link to={`/customers/${c.id}`}>{c.name}</Link></td>
                <td>{c.mobile}</td>
                <td>{(c.milkRatePaise / 100).toFixed(2)}</td>
                <td><span className={`badge ${c.status === 'active' ? '' : 'badge-warn'}`}>{c.status}</span></td>
                <td>{c.hasLogin ? (c.loginEnabled ? 'enabled' : 'disabled') : 'no login'}</td>
                <td>{c.balancePaise < 0 ? `${rupees(-c.balancePaise)} credit` : rupees(c.balancePaise)}</td>
                <td>
                  <button className="btn btn-small" onClick={() => toggleStatus(c)}>
                    {c.status === 'active' ? 'Deactivate' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
            {customers.length === 0 && <tr><td colSpan={7} className="muted">No customers found.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="hint">Deactivating a customer hides them from new entry screens. Their sales, bills and payments are always kept.</p>
    </div>
  );
}
