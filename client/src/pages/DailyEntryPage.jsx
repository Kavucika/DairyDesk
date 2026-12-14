import { useEffect, useMemo, useState } from 'react';
import { api, rupees, todayKey } from '../api.js';

/**
 * Fast bulk daily entry with the plan's data-safety rules:
 *  - inputs are prefilled with saved values,
 *  - ONLY fields the owner actually changed are sent to the server,
 *  - untouched fields therefore keep their saved values and can never be
 *    accidentally overwritten with zero,
 *  - explicitly clearing a field to 0 sends a deliberate 0,
 *  - blank fields on brand-new entries simply are not sent (server treats
 *    a brand-new record with no quantities as "no record" = zero supply).
 */
export default function DailyEntryPage() {
  const [date, setDate] = useState(todayKey());
  const [customers, setCustomers] = useState([]);
  const [saved, setSaved] = useState({});
  const [draft, setDraft] = useState({});
  const [rates, setRates] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [minDate, setMinDate] = useState('2000-01-01');

  // Fetch app start month to set the minimum allowed date.
  useEffect(() => {
    api.dashboardStats()
      .then((r) => {
        const s = r.stats.appStartMonth;
        setMinDate(`${s.year}-${String(s.month).padStart(2, '0')}-01`);
      })
      .catch(() => {}); // fail silently; minDate stays permissive
  }, []);

  async function load(forDate) {
    setLoading(true);
    setError('');
    try {
      const [custRes, entriesRes] = await Promise.all([
        api.listCustomers('active'),
        api.entriesByDate(forDate),
      ]);
      setCustomers(custRes.customers);
      const savedMap = {};
      const draftMap = {};
      const rateMap = {};
      for (const c of custRes.customers) {
        rateMap[c.id] = c.milkRatePaise;
        const e = entriesRes.entries.find((x) => x.customerId === c.id);
        if (e) {
          savedMap[c.id] = { morning: e.morningMilliLitres, evening: e.eveningMilliLitres, ratePaise: e.ratePaise };
          draftMap[c.id] = {
            morning: e.morningMilliLitres ? String(e.morningMilliLitres / 1000) : '',
            evening: e.eveningMilliLitres ? String(e.eveningMilliLitres / 1000) : '',
          };
          rateMap[c.id] = e.ratePaise;
        } else {
          savedMap[c.id] = null;
          draftMap[c.id] = { morning: '', evening: '' };
        }
      }
      setSaved(savedMap);
      setDraft(draftMap);
      setRates(rateMap);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(date); }, [date]);

  // Dirty = current text differs from the saved rendering. Explicit "0" counts
  // as a deliberate change; untouched fields match saved text exactly.
  const dirtyCustomerIds = useMemo(() => {
    const ids = [];
    for (const c of customers) {
      const s = saved[c.id];
      const d = draft[c.id] || { morning: '', evening: '' };
      const savedMorning = s && s.morning ? String(s.morning / 1000) : '';
      const savedEvening = s && s.evening ? String(s.evening / 1000) : '';
      if (d.morning !== savedMorning || d.evening !== savedEvening) ids.push(c.id);
    }
    return ids;
  }, [customers, saved, draft]);

  function setField(customerId, field, value) {
    setDraft((prev) => ({ ...prev, [customerId]: { ...prev[customerId], [field]: value } }));
    setNotice('');
  }

  function rowAmount(c) {
    const d = draft[c.id] || {};
    const morning = d.morning === '' ? 0 : Number(d.morning) || 0;
    const evening = d.evening === '' ? 0 : Number(d.evening) || 0;
    return Math.round((morning + evening) * (rates[c.id] ?? c.milkRatePaise));
  }

  const dayTotalMl = useMemo(() => {
    let total = 0;
    for (const c of customers) {
      const d = draft[c.id] || {};
      total += (d.morning === '' ? 0 : Number(d.morning) || 0) * 1000;
      total += (d.evening === '' ? 0 : Number(d.evening) || 0) * 1000;
    }
    return Math.round(total);
  }, [customers, draft]);

  async function save() {
    setError('');
    setNotice('');
    const entries = [];
    for (const customerId of dirtyCustomerIds) {
      const s = saved[customerId];
      const d = draft[customerId];
      const entry = { customerId };
      const savedMorning = s && s.morning ? String(s.morning / 1000) : '';
      const savedEvening = s && s.evening ? String(s.evening / 1000) : '';
      if (d.morning !== savedMorning) entry.morning = d.morning === '' ? 0 : Number(d.morning);
      if (d.evening !== savedEvening) entry.evening = d.evening === '' ? 0 : Number(d.evening);
      entries.push(entry);
    }
    if (entries.length === 0) {
      setNotice('Nothing changed — there is nothing to save.');
      return;
    }
    setSaving(true);
    try {
      await api.saveDailyBulk(date, entries);
      setNotice(`Saved ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'} for ${date}.`);
      await load(date);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="center-note">Loading entries…</div>;

  return (
    <div>
      <h1>Daily milk entry</h1>
      <div className="card toolbar">
        <label>
          Date
          <input type="date" value={date} min={minDate} max={todayKey()} onChange={(e) => { if (e.target.value >= minDate && e.target.value <= todayKey()) setDate(e.target.value); }} />
        </label>
        <div className="toolbar-stats">
          <span>Day total: <strong>{(dayTotalMl / 1000).toLocaleString('en-IN', { maximumFractionDigits: 3 })} L</strong></span>
          {dirtyCustomerIds.length > 0 && (
            <span className="badge badge-warn">{dirtyCustomerIds.length} unsaved change{dirtyCustomerIds.length === 1 ? '' : 's'}</span>
          )}
        </div>
        <button className="btn btn-primary" onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Save entries'}
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-ok">{notice}</div>}

      <p className="hint">
        Only fields you change are saved — untouched quantities stay exactly as they were. Leave a new customer blank for no supply; type 0 to record a deliberate zero.
      </p>

      <div className="table-scroll">
        <table>
          <thead>
            <tr><th>Customer</th><th>Rate (₹/L)</th><th>Morning (L)</th><th>Evening (L)</th><th>Total (L)</th><th>Amount</th><th>Status</th></tr>
          </thead>
          <tbody>
            {customers.map((c) => {
              const d = draft[c.id] || { morning: '', evening: '' };
              const total = (Number(d.morning) || 0) + (Number(d.evening) || 0);
              const dirty = dirtyCustomerIds.includes(c.id);
              return (
                <tr key={c.id} className={dirty ? 'row-dirty' : ''}>
                  <td>{c.name}</td>
                  <td>{((rates[c.id] ?? c.milkRatePaise) / 100).toFixed(2)}</td>
                  <td><input className="qty" type="number" min="0" step="0.25" inputMode="decimal" value={d.morning} onChange={(e) => setField(c.id, 'morning', e.target.value)} placeholder="0" /></td>
                  <td><input className="qty" type="number" min="0" step="0.25" inputMode="decimal" value={d.evening} onChange={(e) => setField(c.id, 'evening', e.target.value)} placeholder="0" /></td>
                  <td>{total ? total : '–'}</td>
                  <td>{total ? rupees(rowAmount(c)) : '–'}</td>
                  <td>{saved[c.id] ? <span className="badge">saved</span> : <span className="muted">new</span>}{dirty && <span className="badge badge-warn">changed</span>}</td>
                </tr>
              );
            })}
            {customers.length === 0 && (
              <tr><td colSpan={7} className="muted">No active customers. Add customers first.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
