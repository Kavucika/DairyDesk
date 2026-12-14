import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, rupees, monthLabel, todayKey } from '../api.js';

export default function BillsPage() {
  const [curYear, curMonth] = todayKey().split('-').map(Number);
  const [month, setMonth] = useState({ year: curYear, month: curMonth });
  const [statusFilter, setStatusFilter] = useState('pending');
  const [bills, setBills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [appStartMonth, setAppStartMonth] = useState(null);

  // Fetch appStartMonth once from dashboardStats.
  useEffect(() => {
    api.dashboardStats()
      .then((r) => setAppStartMonth(r.stats.appStartMonth))
      .catch(() => setAppStartMonth({ year: curYear, month: curMonth }));
  }, []);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const params = { month: month.month, year: month.year };
      if (statusFilter) params.status = statusFilter;
      const res = await api.listBills(params);
      setBills(res.bills);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [month, statusFilter]);

  async function generate() {
    setBusy(true); setError(''); setNotice('');
    try {
      const res = await api.generateMonth(month.month, month.year);
      setNotice(
        res.created > 0
          ? `Generated ${res.created} new pending bill(s) for ${monthLabel(month.month, month.year)}. Review and finalize each one.`
          : `No new bills needed for ${monthLabel(month.month, month.year)} (${res.existing} already exist).`
      );
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function finalize(id) {
    setBusy(true); setError(''); setNotice('');
    try {
      await api.finalizeBill(id);
      setNotice('Bill finalized. It can no longer be changed — corrections go in as adjustments.');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function shift(delta) {
    setMonth((prev) => {
      let y = prev.year; let m = prev.month + delta;
      while (m > 12) { m -= 12; y += 1; }
      while (m < 1) { m += 12; y -= 1; }
      return { year: y, month: m };
    });
  }

  const canGoPrev = appStartMonth
    ? (month.year > appStartMonth.year || (month.year === appStartMonth.year && month.month > appStartMonth.month))
    : true;
  const canGoNext = month.year < curYear || (month.year === curYear && month.month < curMonth);

  return (
    <div>
      <div className="row-between">
        <h1>Monthly bills</h1>
        <div className="btn-row">
          <button className="btn" onClick={() => shift(-1)} disabled={!canGoPrev}>← Prev</button>
          <strong>{monthLabel(month.month, month.year)}</strong>
          <button className="btn" onClick={() => shift(1)} disabled={!canGoNext}>Next →</button>
        </div>
      </div>
      <p className="hint">
        Bills are generated automatically at month-end (and recovered on startup if the server was offline).
        They stay <strong>pending</strong> until you review and finalize them. Finalized bills never change —
        later corrections are recorded as adjustments.
      </p>

      <div className="card toolbar">
        <label>
          Status
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All</option>
            <option value="pending">Pending review</option>
            <option value="finalized">Finalized</option>
          </select>
        </label>
        <button className="btn btn-primary" onClick={generate} disabled={busy}>
          {busy ? 'Working…' : `Generate ${monthLabel(month.month, month.year)} bills`}
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-ok">{notice}</div>}
      {loading && <div className="center-note">Loading bills…</div>}

      {!loading && (
        <div className="table-scroll">
          <table>
            <thead>
              <tr><th>Customer</th><th>Opening</th><th>Milk charges</th><th>Payments</th><th>Adjustments</th><th>Closing</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {bills.map((b) => (
                <tr key={b.id}>
                  <td><Link to={`/customers/${b.customerId}`}>{b.customerName}</Link></td>
                  <td>{rupees(b.openingOutstandingPaise)}</td>
                  <td>{rupees(b.milkChargesPaise)}</td>
                  <td>{rupees(b.paymentsPaise)}</td>
                  <td>{b.adjustmentsPaise != null && b.adjustmentsPaise !== 0 ? (b.adjustmentsPaise > 0 ? `+${rupees(b.adjustmentsPaise)}` : `−${rupees(-b.adjustmentsPaise)}`) : '—'}</td>
                  <td>{b.closingOutstandingPaise < 0 ? `${rupees(-b.closingOutstandingPaise)} credit` : rupees(b.closingOutstandingPaise)}</td>
                  <td><span className={`badge ${b.status === 'pending' ? 'badge-warn' : ''}`}>{b.status}</span></td>
                  <td className="btn-row">
                    <Link className="btn btn-small" to={`/bills/${b.id}/print`}>View / print</Link>
                    {b.status === 'pending' && (
                      <button className="btn btn-small btn-primary" onClick={() => finalize(b.id)} disabled={busy}>Finalize</button>
                    )}
                  </td>
                </tr>
              ))}
              {bills.length === 0 && <tr><td colSpan={7} className="muted">No bills for this month yet.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
