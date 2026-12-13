import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { api, rupees, litres, monthLabel, todayKey, shiftMonth } from '../api.js';

export default function CustomerPortalPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [view, setView] = useState(() => {
    const [y, m] = todayKey().split('-').map(Number);
    return { year: y, month: m };
  });
  const [data, setData] = useState(null);
  const [payments, setPayments] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [issueForm, setIssueForm] = useState({ date: todayKey(), description: '' });
  const [reporting, setReporting] = useState(false);

  // Earliest month the customer exists in (populated from first API response).
  const [earliestMonth, setEarliestMonth] = useState(null);

  useEffect(() => {
    (async () => {
      setError('');
      try {
        const [v, p] = await Promise.all([
          api.portalMonthly(view.month, view.year),
          api.portalPayments(),
        ]);
        setData(v);
        setPayments(p.payments);
        // Set earliest month once from first response.
        if (!earliestMonth && v.customerCreatedAt) {
          const d = new Date(v.customerCreatedAt);
          setEarliestMonth({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 });
        }
      } catch (err) {
        setError(err.message);
      }
    })();
  }, [view]);

  async function submitIssue(e) {
    e.preventDefault();
    setError(''); setNotice('');
    setReporting(true);
    try {
      await api.portalReportIssue(issueForm.date, issueForm.description.trim());
      setIssueForm({ date: todayKey(), description: '' });
      setNotice('Thank you — your report has been sent to the dairy owner. They will check and confirm.');
    } catch (err) {
      setError(err.message);
    } finally {
      setReporting(false);
    }
  }

  if (!data) return <div className="center-note">{error || 'Loading your records…'}</div>;

  return (
    <div className="portal">
      <header className="portal-header">
        <div>
          <div className="brand">🥛 DairyDesk</div>
          <div className="muted">Namaste, {user?.name}</div>
        </div>
        <button className="btn" onClick={async () => { await logout(); navigate('/login'); }}>Logout</button>
      </header>

      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-ok">{notice}</div>}

      <section className="card balance-card">
        {data.balancePaise < 0 ? (
          <>
            <div className="stat-label">You have credit (advance)</div>
            <div className="stat-value">{rupees(-data.balancePaise)}</div>
            <p className="muted">This credit will reduce your next bill automatically.</p>
          </>
        ) : (
          <>
            <div className="stat-label">Current outstanding amount</div>
            <div className="stat-value">{rupees(data.currentOutstandingPaise)}</div>
          </>
        )}
      </section>

      <div className="row-between">
        <h2>{monthLabel(view.month, view.year)}</h2>
        <div className="btn-row">
          <button
            className="btn"
            onClick={() => setView(shiftMonth(view.year, view.month, -1))}
            disabled={earliestMonth && (view.year < earliestMonth.year || (view.year === earliestMonth.year && view.month <= earliestMonth.month))}
          >← Previous month</button>
          <button
            className="btn"
            onClick={() => setView(shiftMonth(view.year, view.month, 1))}
            disabled={(() => { const [ty, tm] = todayKey().split('-').map(Number); return view.year > ty || (view.year === ty && view.month >= tm); })()}
          >Next month →</button>
        </div>
      </div>

      <section className="card">
        <h3>Bill summary</h3>
        <div className="kv-grid">
          <div><span>Opening balance</span><strong>{rupees(data.bill.openingOutstandingPaise)}</strong></div>
          <div><span>Milk charges this month</span><strong>{rupees(data.bill.milkChargesPaise)}</strong></div>
          <div><span>Payments received</span><strong>{rupees(data.bill.paymentsPaise)}</strong></div>
          <div>
            <span>Closing balance</span>
            <strong>
              {data.bill.closingOutstandingPaise < 0
                ? `${rupees(-data.bill.closingOutstandingPaise)} credit`
                : rupees(data.bill.closingOutstandingPaise)}
              {data.bill.provisional && <span className="badge badge-warn">month in progress</span>}
            </strong>
          </div>
        </div>
      </section>

      <section className="card">
        <h3>Daily milk records</h3>
        <div className="table-scroll">
          <table>
            <thead>
              <tr><th>Date</th><th>Morning</th><th>Evening</th><th>Total</th><th>Rate ₹/L</th><th>Amount</th></tr>
            </thead>
            <tbody>
              {data.days.map((d) => (
                <tr key={d.date}>
                  <td>{d.date}</td>
                  <td>{d.morningMilliLitres ? litres(d.morningMilliLitres) : '–'}</td>
                  <td>{d.eveningMilliLitres ? litres(d.eveningMilliLitres) : '–'}</td>
                  <td>{d.totalMilliLitres ? litres(d.totalMilliLitres) : '–'}</td>
                  <td>{(d.ratePaise / 100).toFixed(2)}</td>
                  <td>{d.amountPaise ? rupees(d.amountPaise) : '–'}</td>
                </tr>
              ))}
              <tr className="total-row">
                <td>Month total</td>
                <td>{litres(data.totals.morningMilliLitres)}</td>
                <td>{litres(data.totals.eveningMilliLitres)}</td>
                <td>{litres(data.totals.totalMilliLitres)}</td>
                <td />
                <td>{rupees(data.totals.amountPaise)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <div className="two-col">
        <section className="card">
          <h3>Payment history</h3>
          {payments.length === 0 ? <p className="muted">No payments recorded yet.</p> : (
            <ul className="plain-list">
              {payments.map((p) => (
                <li key={p.id}>{p.date} — {rupees(p.amountPaise)} ({p.method}){p.remarks ? ` · ${p.remarks}` : ''}</li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <h3>Report an incorrect entry</h3>
          <p className="hint">If any date above looks wrong, tell us — the owner will check and correct it. Your records stay as they are until then.</p>
          <form onSubmit={submitIssue} className="stack-form">
            <label>Date of the entry
              <input type="date" required value={issueForm.date} onChange={(e) => setIssueForm({ ...issueForm, date: e.target.value })} />
            </label>
            <label>What looks wrong?
              <textarea required rows={3} value={issueForm.description} onChange={(e) => setIssueForm({ ...issueForm, description: e.target.value })} placeholder="e.g. Evening milk shows 0.5 L but I received 1 L" />
            </label>
            <button className="btn btn-primary" disabled={reporting}>{reporting ? 'Sending…' : 'Send report to owner'}</button>
          </form>
        </section>
      </div>
    </div>
  );
}
