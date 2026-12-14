import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, rupees, litres, monthLabel, todayKey, shiftMonth } from '../api.js';

export default function OwnerDashboard() {
  const navigate = useNavigate();
  const [stats, setStats] = useState(null);
  const [matrix, setMatrix] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const [curYear, curMonth] = todayKey().split('-').map(Number);

  const [view, setView] = useState({ year: curYear, month: curMonth });

  useEffect(() => {
    (async () => {
      try {
        const [s, mx] = await Promise.all([api.dashboardStats(), api.dashboardMatrix(view.month, view.year)]);
        setStats(s.stats);
        setMatrix(mx.matrix);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    })();
  }, [view]);

  // Re-fetch only matrix when month changes after initial load.
  const [matrixLoading, setMatrixLoading] = useState(false);
  useEffect(() => {
    if (!stats) return; // initial load handles both together
    setMatrixLoading(true);
    api.dashboardMatrix(view.month, view.year)
      .then((mx) => setMatrix(mx.matrix))
      .catch((e) => setError(e.message))
      .finally(() => setMatrixLoading(false));
  }, [view]);

  const totalRow = useMemo(() => {
    if (!matrix) return null;
    return matrix.customers.map((_, ci) => matrix.totals[ci]);
  }, [matrix]);

  if (loading) return <div className="center-note">Loading dashboard…</div>;
  if (error) return <div className="alert alert-error">{error}</div>;

  const startMonth = stats.appStartMonth;

  function canGoPrev() {
    if (view.year > startMonth.year) return true;
    return view.month > startMonth.month;
  }
  function canGoNext() {
    if (view.year < curYear) return true;
    return view.month < curMonth;
  }

  return (
    <div>
      <h1>Dashboard</h1>

      <section className="stat-grid">
        <Stat label="Active customers" value={stats.activeCustomerCount} />
        <Stat label="Today — morning milk" value={litres(stats.todayMorningMilliLitres)} />
        <Stat label="Today — evening milk" value={litres(stats.todayEveningMilliLitres)} />
        <Stat label="Today — total milk" value={litres(stats.todayTotalMilliLitres)} />
        <Stat label={`${monthLabel(stats.prevMonth.month, stats.prevMonth.year)} milk`} value={litres(stats.prevMonthQuantityMilliLitres)} />
        <Stat label={`${monthLabel(stats.prevMonth.month, stats.prevMonth.year)} charges`} value={rupees(stats.prevMonthChargesPaise)} />
        <Stat label={`${monthLabel(stats.prevMonth.month, stats.prevMonth.year)} payments`} value={rupees(stats.prevMonthPaymentsPaise)} />
      </section>

      {/* Outstanding split into two cards */}
      <section className="stat-grid outstanding-grid">
        <Stat
          label={`Outstanding up to ${monthLabel(stats.prevMonth.month, stats.prevMonth.year)}`}
          value={rupees(stats.prevMonthOutstandingPaise)}
          highlight
        />
        <Stat
          label={`${monthLabel(curMonth, curYear)} charges so far (unpaid)`}
          value={rupees(stats.currentMonthChargesRunningPaise)}
          highlight
        />
        <Stat
          label="Total outstanding (all time)"
          value={rupees(stats.totalOutstandingPaise)}
          highlight
        />
      </section>

      <div className="row-between">
        <h2>Monthly milk matrix — {monthLabel(view.month, view.year)}</h2>
        <div className="btn-row">
          <button className="btn" onClick={() => setView(shiftMonth(view.year, view.month, -1))} disabled={!canGoPrev()}>← Prev month</button>
          <button className="btn" onClick={() => setView(shiftMonth(view.year, view.month, 1))} disabled={!canGoNext()}>Next month →</button>
        </div>
      </div>
      <p className="hint">Each customer has Morning and Evening quantity columns. Click a customer name to see their detailed monthly table.</p>

      {matrixLoading && <div className="center-note">Loading matrix…</div>}

      {!matrixLoading && matrix && (matrix.customers.length === 0 ? (
        <div className="empty">No customers yet. Add customers first, then record daily milk.</div>
      ) : (
        <div className="table-scroll">
          <table className="matrix">
            <thead>
              <tr>
                <th className="sticky-col">Date</th>
                {matrix.customers.map((c) => (
                  <th key={c.id} colSpan={2} className="cust-head">
                    <button className="linklike" onClick={() => navigate(`/customers/${c.id}`)}>{c.name}</button>
                    {c.status === 'inactive' && <span className="badge">inactive</span>}
                  </th>
                ))}
              </tr>
              <tr>
                <th className="sticky-col" />
                {matrix.customers.map((c) => (
                  <>
                    <th key={`${c.id}-m`}>Morning</th>
                    <th key={`${c.id}-e`}>Evening</th>
                  </>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.rows.map((row) => (
                <tr key={row.date}>
                  <td className="sticky-col date-cell">{row.date.slice(8, 10)} <span className="muted">{monthLabel(view.month, view.year).split(' ')[0]}</span></td>
                  {row.cells.map((cell, ci) => (
                    <>
                      <td key={`${ci}-m`}>{cell.morningMilliLitres ? (cell.morningMilliLitres / 1000) : '–'}</td>
                      <td key={`${ci}-e`}>{cell.eveningMilliLitres ? (cell.eveningMilliLitres / 1000) : '–'}</td>
                    </>
                  ))}
                </tr>
              ))}
              <tr className="total-row">
                <td className="sticky-col">Total (L)</td>
                {totalRow.map((t, ci) => (
                  <>
                    <td key={`${ci}-m`}>{t.morningMilliLitres ? t.morningMilliLitres / 1000 : 0}</td>
                    <td key={`${ci}-e`}>{t.eveningMilliLitres ? t.eveningMilliLitres / 1000 : 0}</td>
                  </>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

function Stat({ label, value, highlight }) {
  return (
    <div className={`card stat ${highlight ? 'stat-highlight' : ''}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
    </div>
  );
}
