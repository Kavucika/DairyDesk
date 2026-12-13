import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api, rupees, monthLabel } from '../api.js';

export default function BillPrintPage() {
  const { id } = useParams();
  const [bill, setBill] = useState(null);
  const [customer, setCustomer] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const res = await api.getBill(id);
        setBill(res.bill);
        if (res.bill.customerId) {
          const c = await api.getCustomer(res.bill.customerId);
          setCustomer(c.customer);
        }
      } catch (err) { setError(err.message); }
    })();
  }, [id]);

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!bill) return <div className="center-note">Loading bill…</div>;

  return (
    <div>
      <div className="no-print row-between">
        <Link to="/bills" className="back">← All bills</Link>
        <button className="btn btn-primary" onClick={() => window.print()}>Print / download</button>
      </div>
      <div className="card printable">
        <h1>DairyDesk — Monthly Bill</h1>
        <p className="muted">{monthLabel(bill.month, bill.year)} · Status: {bill.status}{bill.finalizedAt ? ` · finalized ${new Date(bill.finalizedAt).toLocaleString('en-IN')}` : ''}</p>
        <div className="kv-grid">
          <div><span>Customer</span><strong>{bill.customerName || customer?.name}</strong></div>
          <div><span>Mobile</span><strong>{customer?.mobile || '—'}</strong></div>
          <div><span>Opening outstanding</span><strong>{rupees(bill.openingOutstandingPaise)}</strong></div>
          <div><span>Milk charges this month</span><strong>{rupees(bill.milkChargesPaise)}</strong></div>
          <div><span>Payments received</span><strong>{rupees(bill.paymentsPaise)}</strong></div>
          {bill.adjustmentsPaise != null && bill.adjustmentsPaise !== 0 && (
            <div>
              <span>Adjustments</span>
              <strong>{bill.adjustmentsPaise > 0 ? `+${rupees(bill.adjustmentsPaise)}` : `−${rupees(-bill.adjustmentsPaise)}`}</strong>
            </div>
          )}
          <div>
            <span>Closing balance</span>
            <strong>
              {bill.closingOutstandingPaise < 0
                ? `${rupees(-bill.closingOutstandingPaise)} credit (advance)`
                : `${rupees(bill.closingOutstandingPaise)} due`}
            </strong>
          </div>
        </div>
        <p className="hint">
          Opening + milk charges − payments ± adjustments = closing. A credit balance reduces next month's bill automatically.
        </p>
      </div>
    </div>
  );
}
