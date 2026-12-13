import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, rupees } from '../api.js';

export default function IssuesPage() {
  const [issues, setIssues] = useState([]);
  const [filter, setFilter] = useState('Open');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [openId, setOpenId] = useState(null);
  const [drafts, setDrafts] = useState({}); // id -> {note, deltaRupees, reason}

  async function load() {
    setLoading(true);
    try {
      const res = await api.listIssues(filter || undefined);
      setIssues(res.issues);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [filter]);

  async function resolve(issue) {
    setError(''); setNotice('');
    const d = drafts[issue.id] || {};
    const body = { resolutionNote: (d.note || '').trim() };
    if (d.deltaRupees !== '' && d.deltaRupees !== undefined && Number(d.deltaRupees) !== 0) {
      if (!d.reason || !d.reason.trim()) {
        setError('A correction needs a reason (it becomes part of the permanent audit trail).');
        return;
      }
      body.correction = {
        entityType: 'daily-sale',
        deltaPaise: Math.round(Number(d.deltaRupees) * 100),
        reason: d.reason.trim(),
      };
    }
    try {
      await api.resolveIssue(issue.id, body);
      setNotice('Report resolved. ' + (body.correction ? 'The correction was recorded as an adjustment — the original bill/entry is preserved.' : ''));
      setOpenId(null);
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  if (loading) return <div className="center-note">Loading reports…</div>;

  return (
    <div>
      <h1>Customer reports</h1>
      <p className="hint">Customers report incorrect milk entries from their portal. Review the entry, and if a correction is needed, record it — for finalized months it becomes an adjustment and the original bill stays untouched.</p>

      <div className="toolbar">
        <label>
          Status
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">All</option>
            <option value="Open">Open</option>
            <option value="Resolved">Resolved</option>
          </select>
        </label>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-ok">{notice}</div>}

      {issues.length === 0 ? (
        <div className="empty">No reports with this status.</div>
      ) : (
        <div className="card-list">
          {issues.map((i) => {
            const d = drafts[i.id] || { note: '', deltaRupees: '', reason: '' };
            const open = openId === i.id;
            return (
              <div className="card" key={i.id}>
                <div className="row-between">
                  <strong>{i.customerName}</strong>
                  <span className={`badge ${i.status === 'Open' ? 'badge-warn' : ''}`}>{i.status}</span>
                </div>
                <div className="muted">
                  Reported date: {i.reportedDate} · submitted {new Date(i.submittedAt).toLocaleString('en-IN')}
                </div>
                <p>{i.description}</p>
                {i.status === 'Resolved' && (
                  <p className="muted">Resolved {i.resolvedAt ? new Date(i.resolvedAt).toLocaleString('en-IN') : ''}{i.resolutionNote ? ` — ${i.resolutionNote}` : ''}</p>
                )}
                {i.status === 'Open' && (
                  <>
                    <div className="btn-row">
                      <Link className="btn btn-small" to={`/customers/${i.customerId}`}>View customer records</Link>
                      <button className="btn btn-small" onClick={() => setOpenId(open ? null : i.id)}>{open ? 'Close' : 'Review & resolve'}</button>
                    </div>
                    {open && (
                      <div className="resolve-box">
                        <label>Optional correction (₹, signed — e.g. +25 or −10)
                          <input
                            type="number" step="0.01"
                            value={d.deltaRupees}
                            onChange={(e) => setDrafts((prev) => ({ ...prev, [i.id]: { ...d, deltaRupees: e.target.value } }))}
                            placeholder="Leave blank if no money correction is needed"
                          />
                        </label>
                        <label>Reason for correction (required if correcting)
                          <input
                            value={d.reason}
                            onChange={(e) => setDrafts((prev) => ({ ...prev, [i.id]: { ...d, reason: e.target.value } }))}
                            placeholder="e.g. Morning short-recorded by 0.5 L"
                          />
                        </label>
                        <label>Resolution note
                          <input
                            value={d.note}
                            onChange={(e) => setDrafts((prev) => ({ ...prev, [i.id]: { ...d, note: e.target.value } }))}
                            placeholder="What you checked / told the customer"
                          />
                        </label>
                        <button className="btn btn-primary" onClick={() => resolve(i)}>Mark resolved</button>
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
