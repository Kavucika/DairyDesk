import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api, rupees, litres, monthLabel, todayKey, shiftMonth } from '../api.js';

export default function CustomerDetailPage() {
  const { id } = useParams();
  const [customer, setCustomer] = useState(null);
  const [records, setRecords] = useState(null);
  const [payments, setPayments] = useState([]);
  const [bills, setBills] = useState([]);
  const [adjustments, setAdjustments] = useState([]);
  const [curYear, curMonth] = todayKey().split('-').map(Number);
  const [view, setView] = useState({ year: curYear, month: curMonth });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({ name: '', mobile: '', milkRate: '' });
  const [newPassword, setNewPassword] = useState('');
  const [adjForm, setAdjForm] = useState({ correctedRupees: '', reason: '' });

  async function load() {
    setError('');
    try {
      const [cust, rec, pays, billRes, adjRes] = await Promise.all([
        api.getCustomer(id),
        api.monthlyRecords(id, view.month, view.year),
        api.listPayments({ customerId: id }),
        api.listBills({ customerId: id }),
        api.listAdjustments(id),
      ]);
      setCustomer(cust.customer);
      setRecords(rec.records);
      setPayments(pays.payments);
      setBills(billRes.bills);
      setAdjustments(adjRes.adjustments);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => { load(); }, [id, view]);

  if (!customer || !records) return <div className="center-note">{error || 'Loading…'}</div>;

  async function saveEdit(e) {
    e.preventDefault();
    setError(''); setNotice('');
    try {
      await api.updateCustomer(id, {
        name: editForm.name.trim(),
        mobile: editForm.mobile.trim(),
        milkRate: Number(editForm.milkRate),
      });
      setEditing(false);
      setNotice('Customer updated. The new rate applies to future entries only.');
      await load();
    } catch (err) { setError(err.message); }
  }

  async function toggleStatus() {
    try {
      await api.setCustomerStatus(id, customer.status === 'active' ? 'inactive' : 'active');
      await load();
    } catch (err) { setError(err.message); }
  }

  async function toggleLogin() {
    try {
      await api.setLoginAccess(id, !customer.loginEnabled);
      setNotice(customer.loginEnabled ? 'Login disabled — history kept, customer can no longer sign in.' : 'Login enabled.');
      await load();
    } catch (err) { setError(err.message); }
  }

  async function submitPassword(e) {
    e.preventDefault();
    setError(''); setNotice('');
    try {
      await api.resetPassword(id, newPassword);
      setNewPassword('');
      setNotice('Password set. The customer signs in with their mobile number and this password.');
      await load();
    } catch (err) { setError(err.message); }
  }

  async function submitOpeningCorrection(e) {
    e.preventDefault();
    setError(''); setNotice('');
    try {
      await api.createAdjustment({
        customerId: id,
        entityType: 'opening-balance',
        correctedValuePaise: Math.round(Number(adjForm.correctedRupees) * 100),
        reason: adjForm.reason.trim(),
      });
      setAdjForm({ correctedRupees: '', reason: '' });
      setNotice('Correction recorded as an adjustment. The original opening balance is preserved.');
      await load();
    } catch (err) { setError(err.message); }
  }

  return (
    <div>
      <Link to="/customers" className="back">← All customers</Link>
      <div className="row-between">
        <h1>{customer.name}</h1>
        <div className="btn-row">
          <button className="btn" onClick={() => { setEditForm({ name: customer.name, mobile: customer.mobile, milkRate: customer.milkRatePaise / 100 }); setEditing(!editing); }}>
            {editing ? 'Cancel edit' : 'Edit details'}
          </button>
          <button className="btn" onClick={toggleStatus}>{customer.status === 'active' ? 'Deactivate' : 'Activate'}</button>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-ok">{notice}</div>}

      <section className="card">
        <div className="kv-grid">
          <div><span>Mobile</span><strong>{customer.mobile}</strong></div>
          <div><span>Milk rate</span><strong>₹{(customer.milkRatePaise / 100).toFixed(2)} / L</strong></div>
          <div><span>Status</span><strong>{customer.status}</strong></div>
          <div><span>Login</span><strong>{customer.hasLogin ? (customer.loginEnabled ? 'enabled' : 'disabled') : 'not set up'}</strong></div>
          <div><span>Balance</span><strong>{customer.balancePaise < 0 ? `${rupees(-customer.balancePaise)} credit` : rupees(customer.balancePaise)}</strong></div>
          <div>
            <span>Opening balance</span>
            <strong>
              {customer.openingBalance
                ? `${rupees(customer.openingBalance.amountPaise)} (from ${monthLabel(customer.openingBalance.effectiveMonth, customer.openingBalance.effectiveYear)})`
                : 'none recorded'}
            </strong>
          </div>
        </div>

        {editing && (
          <form className="form-grid" onSubmit={saveEdit}>
            <label>Name<input value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} required /></label>
            <label>Mobile<input value={editForm.mobile} onChange={(e) => setEditForm({ ...editForm, mobile: e.target.value })} required /></label>
            <label>Milk rate ₹/L<input type="number" min="0" step="0.25" value={editForm.milkRate} onChange={(e) => setEditForm({ ...editForm, milkRate: e.target.value })} required /></label>
            <button className="btn btn-primary">Save changes</button>
          </form>
        )}

        <div className="detail-actions">
          <form className="inline-form" onSubmit={submitPassword}>
            <label>{customer.hasLogin ? 'Reset login password' : 'Set login password'}
              <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={6} placeholder="min 6 characters" />
            </label>
            <button className="btn">Save password</button>
          </form>
          <button className="btn" onClick={toggleLogin}>{customer.hasLogin ? (customer.loginEnabled ? 'Disable login' : 'Enable login') : 'Login not set up'}</button>
        </div>

        {customer.openingBalance && (
          <form className="inline-form" onSubmit={submitOpeningCorrection}>
            <label>Correct opening balance (₹)
              <input type="number" min="0" step="0.01" value={adjForm.correctedRupees} onChange={(e) => setAdjForm({ ...adjForm, correctedRupees: e.target.value })} required placeholder={`currently ${rupees(customer.openingBalance.amountPaise)}`} />
            </label>
            <label>Reason
              <input value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} required placeholder="Why is this being corrected?" />
            </label>
            <button className="btn">Record correction</button>
          </form>
        )}
        <p className="hint">Corrections never edit the original records — they are saved as adjustment entries with your name, the reason and the time.</p>
      </section>

      <section className="card">
        <div className="row-between">
          <h2>Monthly records — {monthLabel(view.month, view.year)}</h2>
          <div className="btn-row">
            {(() => {
              const startYear = customer.createdAt ? new Date(customer.createdAt).getFullYear() : curYear;
              const startMon = customer.createdAt ? new Date(customer.createdAt).getMonth() + 1 : curMonth;
              const canPrev = view.year > startYear || (view.year === startYear && view.month > startMon);
              const canNext = view.year < curYear || (view.year === curYear && view.month < curMonth);
              return (
                <>
                  <button className="btn" onClick={() => setView(shiftMonth(view.year, view.month, -1))} disabled={!canPrev}>← Prev</button>
                  <button className="btn" onClick={() => setView(shiftMonth(view.year, view.month, 1))} disabled={!canNext}>Next →</button>
                </>
              );
            })()}
          </div>
        </div>
        <div className="table-scroll">
          <table>
            <thead><tr><th>Date</th><th>Morning (L)</th><th>Evening (L)</th><th>Total (L)</th><th>Rate ₹/L</th><th>Amount</th></tr></thead>
            <tbody>
              {records.days.map((d) => (
                <tr key={d.date}>
                  <td>{d.date}</td>
                  <td>{d.morningMilliLitres ? d.morningMilliLitres / 1000 : '–'}</td>
                  <td>{d.eveningMilliLitres ? d.eveningMilliLitres / 1000 : '–'}</td>
                  <td>{d.totalMilliLitres ? d.totalMilliLitres / 1000 : '–'}</td>
                  <td>{(d.ratePaise / 100).toFixed(2)}</td>
                  <td>{d.amountPaise ? rupees(d.amountPaise) : '–'}</td>
                </tr>
              ))}
              <tr className="total-row">
                <td>Month total</td>
                <td>{litres(records.totals.morningMilliLitres)}</td>
                <td>{litres(records.totals.eveningMilliLitres)}</td>
                <td>{litres(records.totals.totalMilliLitres)}</td>
                <td />
                <td>{rupees(records.totals.amountPaise)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <div className="two-col">
        <section className="card">
          <h2>Bills</h2>
          {bills.length === 0 ? <p className="muted">No bills yet. Month-end generation creates pending bills for review.</p> : (
            <ul className="plain-list">
              {bills.map((b) => (
                <li key={b.id}>
                  <Link to={`/bills/${b.id}/print`}>{monthLabel(b.month, b.year)}</Link>
                  {' '}— {rupees(b.milkChargesPaise)} charges, {rupees(b.paymentsPaise)} paid,
                  closing {b.closingOutstandingPaise < 0 ? `${rupees(-b.closingOutstandingPaise)} credit` : rupees(b.closingOutstandingPaise)}
                  {' '}<span className="badge">{b.status}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <h2>Payment history</h2>
          {payments.length === 0 ? <p className="muted">No payments recorded yet.</p> : (
            <ul className="plain-list">
              {payments.map((p) => (
                <li key={p.id}>{p.date} — {rupees(p.amountPaise)} ({p.method}){p.remarks ? ` · ${p.remarks}` : ''}</li>
              ))}
            </ul>
          )}
          <h2>Corrections (adjustments)</h2>
          {adjustments.length === 0 ? <p className="muted">No corrections recorded.</p> : (
            <ul className="plain-list">
              {adjustments.map((a) => (
                <li key={a.id}>
                  {monthLabel(a.effectiveMonth, a.effectiveYear)} · {a.entityType} ·
                  {a.deltaPaise >= 0 ? ` +${rupees(a.deltaPaise)}` : ` −${rupees(-a.deltaPaise)}`} — {a.reason}
                  <span className="muted"> ({new Date(a.createdAt).toLocaleString('en-IN')})</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
