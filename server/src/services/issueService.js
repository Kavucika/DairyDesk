import { CustomerIssueReport } from '../models/CustomerIssueReport.js';
import { Customer } from '../models/Customer.js';
import { createAdjustment } from './adjustmentService.js';
import { getCustomerOr404 } from './customerService.js';
import { badRequest, notFound, HttpError } from '../utils/errors.js';
import { monthOfDateKey } from '../utils/dates.js';

export async function listIssues({ status } = {}) {
  const filter = {};
  if (status === 'Open' || status === 'Resolved') filter.status = status;
  const docs = await CustomerIssueReport.find(filter).sort({ createdAt: -1 }).lean();
  const out = [];
  for (const d of docs) {
    const customer = await Customer.findById(d.customer).select('name').lean();
    out.push({
      id: d._id.toString(),
      customerId: d.customer.toString(),
      customerName: customer ? customer.name : null,
      reportedDate: d.reportedDate,
      description: d.description,
      status: d.status,
      resolutionNote: d.resolutionNote || '',
      submittedAt: d.createdAt,
      resolvedAt: d.resolvedAt,
    });
  }
  return out;
}

/**
 * Resolve an issue. Optionally applies a correction:
 *  - correction: { deltaPaise, reason } recorded as an Adjustment effective
 *    in the reported month (finalized months are never rewritten), or
 *  - correction: { correctedValuePaise, reason } for opening-balance issues.
 * The original entry/bill is preserved either way; the report is then marked
 * Resolved with resolvedAt/resolvedBy and an optional note.
 */
export async function resolveIssue(ownerUser, id, body = {}) {
  const report = await CustomerIssueReport.findById(id);
  if (!report) throw notFound('Issue report');
  if (report.status === 'Resolved') {
    throw new HttpError(409, 'This report is already resolved.');
  }

  const customer = await getCustomerOr404(report.customer);
  let adjustment = null;

  if (body.correction && typeof body.correction === 'object') {
    const { deltaPaise, correctedValuePaise, reason, entityType } = body.correction;
    if (!reason || !String(reason).trim()) {
      throw badRequest('A reason is required when applying a correction.');
    }
    const reportedMonth = monthOfDateKey(report.reportedDate);
    adjustment = await createAdjustment(ownerUser, {
      customerId: customer._id.toString(),
      entityType: entityType || 'daily-sale',
      entityId: body.correction.entityId || null,
      effectiveMonth: reportedMonth?.month,
      effectiveYear: reportedMonth?.year,
      deltaPaise,
      correctedValuePaise,
      reason: String(reason).trim(),
    });
  }

  report.status = 'Resolved';
  report.resolutionNote = typeof body.resolutionNote === 'string' ? body.resolutionNote.trim().slice(0, 500) : '';
  report.resolvedAt = new Date();
  report.resolvedBy = ownerUser._id;
  await report.save();

  return {
    issue: report.toJSONView(customer),
    adjustment: adjustment ? adjustment.toJSONView() : null,
  };
}
