import { Adjustment, ADJUSTMENT_ENTITY_TYPES } from '../models/Adjustment.js';
import { OpeningBalance } from '../models/OpeningBalance.js';
import { getCustomerOr404 } from './customerService.js';
import { getOpeningAmountPaise } from './balanceService.js';
import { badRequest } from '../utils/errors.js';
import { currentMonth } from '../utils/dates.js';

/**
 * Create an append-only correction record. Originals (opening balances,
 * sales, payments, finalized bills) are never edited - adjustments are how
 * every correction is expressed, with original value, corrected value or
 * signed delta, reason, timestamp and responsible owner.
 *
 * Body:
 *  - customerId, entityType, reason (required)
 *  - effectiveMonth/effectiveYear (defaults to current month)
 *  - For opening-balance corrections: correctedValuePaise (required) - the
 *    delta is computed against the current effective opening amount.
 *  - For other types: deltaPaise (required), originalValuePaise/correctedValuePaise optional.
 */
export async function createAdjustment(ownerUser, body) {
  const { customerId, entityType, reason } = body || {};
  if (!customerId) throw badRequest('customerId is required.');
  if (!ADJUSTMENT_ENTITY_TYPES.includes(entityType)) {
    throw badRequest(`entityType must be one of: ${ADJUSTMENT_ENTITY_TYPES.join(', ')}.`);
  }
  if (!reason || !String(reason).trim()) throw badRequest('A reason for the correction is required.');

  const customer = await getCustomerOr404(customerId);
  const now = currentMonth();
  const effectiveMonth = Number(body.effectiveMonth ?? now.month);
  const effectiveYear = Number(body.effectiveYear ?? now.year);
  if (!Number.isInteger(effectiveMonth) || effectiveMonth < 1 || effectiveMonth > 12 || !Number.isInteger(effectiveYear)) {
    throw badRequest('Effective month/year is invalid.');
  }

  let originalValuePaise = body.originalValuePaise ?? null;
  let correctedValuePaise = body.correctedValuePaise ?? null;
  let deltaPaise;

  if (entityType === 'opening-balance') {
    const ob = await OpeningBalance.findOne({ customer: customer._id });
    if (!ob) throw badRequest('This customer has no opening balance to correct.');
    if (correctedValuePaise === null) {
      throw badRequest('correctedValuePaise is required for an opening-balance correction.');
    }
    if (!Number.isInteger(correctedValuePaise)) throw badRequest('correctedValuePaise must be an integer (paise).');
    originalValuePaise = await getOpeningAmountPaise(customer._id);
    deltaPaise = correctedValuePaise - originalValuePaise;
    // The correction takes effect in the opening balance's own month so it is
    // counted exactly once, inside that first bill.
    return Adjustment.create({
      customer: customer._id,
      entityType,
      entityId: ob._id,
      effectiveMonth: ob.effectiveMonth,
      effectiveYear: ob.effectiveYear,
      originalValuePaise,
      correctedValuePaise,
      deltaPaise,
      reason: String(reason).trim(),
      createdBy: ownerUser._id,
    });
  }

  deltaPaise = body.deltaPaise;
  if (!Number.isInteger(deltaPaise)) {
    throw badRequest('deltaPaise (signed integer, paise) is required.');
  }
  if (originalValuePaise !== null && correctedValuePaise === null && Number.isInteger(originalValuePaise)) {
    correctedValuePaise = originalValuePaise + deltaPaise;
  }

  return Adjustment.create({
    customer: customer._id,
    entityType,
    entityId: body.entityId || null,
    effectiveMonth,
    effectiveYear,
    originalValuePaise,
    correctedValuePaise,
    deltaPaise,
    reason: String(reason).trim(),
    createdBy: ownerUser._id,
  });
}

export async function listAdjustments(customerId) {
  const filter = customerId ? { customer: customerId } : {};
  const docs = await Adjustment.find(filter).sort({ createdAt: -1 }).lean();
  return docs.map((d) => ({
    id: d._id.toString(),
    customerId: d.customer.toString(),
    entityType: d.entityType,
    entityId: d.entityId ? d.entityId.toString() : null,
    effectiveMonth: d.effectiveMonth,
    effectiveYear: d.effectiveYear,
    originalValuePaise: d.originalValuePaise,
    correctedValuePaise: d.correctedValuePaise,
    deltaPaise: d.deltaPaise,
    reason: d.reason,
    createdBy: d.createdBy.toString(),
    createdAt: d.createdAt,
  }));
}
