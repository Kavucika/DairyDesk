import { useEffect, useMemo, useRef, useState } from 'react';
import { api, rupees, todayKey } from '../api.js';

export default function PaymentsPage() {
  const [customers, setCustomers] = useState([]);
  const [date, setDate] = useState(todayKey());
  const [amounts, setAmounts] = useState({}); // customerId -> string
  const [methods, setMethods] = useState({}); // customerId -> method
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [lastKey, setLastKey] = useState(null);
  const keyRef = useRef(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await api.listCustomers('active');
        setCustomers(res.customers);
        const m = {};
        for (const c of res.customers) m[c.id] = 'Cash';
        setMethods(m);
      } catch (err) { setError(err.message); }
    })();
  }, []);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) => c.name.toLowerCase().includes(q) || c.mobile.includes(q));
  }, [customers, search]);

  const filledCount = customers.filter((c) => Number(amounts[c.id]) > 0).length;

  function newKey() {
    const key = `pay-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    keyRef.current = key;
    setLastKey(key);
    return key;
  }

  async function saveAll() {
    setError(''); setNotice('');
    const payments = [];
    for (const c of customers) {
      const amt = Number(amounts[c.id]);
      if (amt > 0) payments.push({ customerId: c.id, amount: amt, method: methods[c.id] || 'Cash' });
    }
    if (payments.length === 0) {
      setNotice('Enter an amount beside at least one customer name.');
      return;
    }
    setSaving(true);
    try {
      // Reuse the same idempotency key on retry so a double-click or a lost
      // response can never create duplicate payments.
      const key = keyRef.current || newKey();
      const res = await api.savePaymentsBulk({ date, payments, clientRequestId: key });
      keyRef.current = null;
      setLastKey(null);
      setAmounts({});
      setNotice(
        res.duplicatesPrevented
          ? 'This payment batch was already saved — no duplicates were created.'
          : `Saved ${res.payments.length} payment${res.payments.length === 1 ? '' : 's'} for ${date}.`
      );
      // Refresh customer list so the Outstanding column shows updated balances.
      const refreshed = await api.listCustomers('active');
      setCustomers(refreshed.customers);
      const m = {};
      for (const c of refreshed.customers) m[c.id] = methods[c.id] || 'Cash';
      setMethods(m);
    } catch (err) {
      setError(`${err.message} Nothing was saved — please fix and save again.`);
      // Keep keyRef so a retry of the same batch stays duplicate-proof.
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <h1>Record payments</h1>
      <p className="hint">Type the amount beside each customer's name and pick how they paid. One Save stores everything together — either all payments are saved, or none are.</p>

      <div className="card toolbar">
        <label>
          Payment date
          <input type="date" value={date} max={todayKey()} onChange={(e) => { if (e.target.value <= todayKey()) setDate(e.target.value); }} />
        </label>
        <label className="grow">
          Search customer
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or mobile…" />
        </label>
        <button className="btn btn-primary" onClick={saveAll} disabled={saving}>
          {saving ? 'Saving…' : `Save ${filledCount ? filledCount : ''} payment${filledCount === 1 ? '' : 's'}`}
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-ok">{notice}</div>}
      {lastKey && <div className="hint">A failed save keeps its batch key ({lastKey}) so retrying cannot duplicate payments.</div>}

      <div className="table-scroll">
        <table>
          <thead><tr><th>Customer</th><th>Outstanding</th><th>Amount received (₹)</th><th>Method</th></tr></thead>
          <tbody>
            {visible.map((c) => (
              <tr key={c.id}>
                <td>{c.name}</td>
                <td>{c.balancePaise < 0 ? `${rupees(-c.balancePaise)} credit` : rupees(c.balancePaise)}</td>
                <td>
                  <input
                    className="qty"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={amounts[c.id] || ''}
                    onChange={(e) => setAmounts((prev) => ({ ...prev, [c.id]: e.target.value }))}
                    placeholder="0"
                  />
                </td>
                <td>
                  <select value={methods[c.id] || 'Cash'} onChange={(e) => setMethods((prev) => ({ ...prev, [c.id]: e.target.value }))}>
                    <option>Cash</option>
                    <option>UPI</option>
                    <option>Bank Transfer</option>
                  </select>
                </td>
              </tr>
            ))}
            {visible.length === 0 && <tr><td colSpan={4} className="muted">No active customers match.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="hint">Inactive customers do not appear here, but their old payments remain in their history. Payments above the outstanding amount become customer credit automatically.</p>
    </div>
  );
}
