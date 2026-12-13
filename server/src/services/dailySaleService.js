import { DailySale } from '../models/DailySale.js';
import { Customer } from '../models/Customer.js';
import { badRequest, notFound } from '../utils/errors.js';
import { isValidDateKey, toDateKey } from '../utils/dates.js';
import { litresToMilliLitres } from '../utils/money.js';

const MAX_MILLI_LITRES_PER_SESSION = 200 * 1000; // sanity cap: 200 litres per session

function parseQuantityMl(value, fieldLabel) {
  if (value === undefined || value === null || value === '') return null; // "not supplied"
  const litres = typeof value === 'string' ? Number(value) : value;
  if (typeof litres !== 'number' || !Number.isFinite(litres)) {
    throw badRequest(`${fieldLabel} must be a number.`);
  }
  const ml = litresToMilliLitres(litres);
  if (ml < 0) throw badRequest(`${fieldLabel} cannot be negative.`);
  if (ml > MAX_MILLI_LITRES_PER_SESSION) throw badRequest(`${fieldLabel} looks too large (max 200 litres).`);
  return ml;
}

/**
 * Bulk-save changed fields for one date.
 *
 * Data-safety contract (plan Phase 3):
 *  - A field ABSENT from an entry is left exactly as previously saved.
 *  - A field present (including an explicit 0) is written.
 *  - Blank/null on a genuinely NEW record means 0 for that field.
 *  - Saving therefore can never accidentally overwrite an existing quantity
 *    with zero just because a field was left untouched.
 *
 * Inactive customers cannot receive new entries.
 */
export async function bulkSaveDailyEntries(date, entries) {
  if (!isValidDateKey(date)) throw badRequest('date must be a valid YYYY-MM-DD date.');
  if (!Array.isArray(entries)) throw badRequest('entries must be an array.');

  const results = [];
  for (const entry of entries) {
    const customerId = entry.customerId;
    if (!customerId) throw badRequest('Each entry needs a customerId.');

    const customer = await Customer.findById(customerId);
    if (!customer) throw notFound('Customer');
    if (customer.status !== 'active') {
      throw badRequest(`Customer "${customer.name}" is inactive and cannot get new milk entries.`);
    }

    const morningMl = parseQuantityMl(entry.morning, 'Morning quantity');
    const eveningMl = parseQuantityMl(entry.evening, 'Evening quantity');

    const existing = await DailySale.findOne({ customer: customer._id, date });

    if (!existing) {
      // Genuinely new entry: blank means zero. A row with no quantities at all
      // creates no record (it displays as zero supply).
      if (morningMl === null && eveningMl === null) {
        results.push({ customerId: customer._id.toString(), skipped: true });
        continue;
      }
      const created = await DailySale.create({
        customer: customer._id,
        date,
        morningMilliLitres: morningMl ?? 0,
        eveningMilliLitres: eveningMl ?? 0,
        ratePaise: customer.milkRatePaise, // rate snapshot at save time
      });
      results.push({ customerId: customer._id.toString(), sale: created.toJSONView() });
      continue;
    }

    // Existing record: apply only the supplied fields; preserve the rest.
    let changed = false;
    if (morningMl !== null && morningMl !== existing.morningMilliLitres) {
      existing.morningMilliLitres = morningMl;
      changed = true;
    }
    if (eveningMl !== null && eveningMl !== existing.eveningMilliLitres) {
      existing.eveningMilliLitres = eveningMl;
      changed = true;
    }
    if (changed) {
      // The owner deliberately changed this record: refresh its rate snapshot
      // to the customer's current rate. Untouched records keep their snapshot.
      existing.ratePaise = customer.milkRatePaise;
      await existing.save();
    }
    results.push({ customerId: customer._id.toString(), sale: existing.toJSONView(), changed });
  }
  return results;
}

export async function getEntriesForDate(date) {
  if (!isValidDateKey(date)) throw badRequest('date must be a valid YYYY-MM-DD date.');
  const sales = await DailySale.find({ date }).lean();
  const byCustomer = new Map(sales.map((s) => [s.customer.toString(), s]));
  return sales.map((s) => ({
    id: s._id.toString(),
    customerId: s.customer.toString(),
    date: s.date,
    morningMilliLitres: s.morningMilliLitres,
    eveningMilliLitres: s.eveningMilliLitres,
    totalMilliLitres: s.morningMilliLitres + s.eveningMilliLitres,
    ratePaise: s.ratePaise,
    amountPaise: Math.round(((s.morningMilliLitres + s.eveningMilliLitres) * s.ratePaise) / 1000),
  }));
}

export async function getTodayEntries() {
  return getEntriesForDate(toDateKey());
}

// Exported for tests / reuse.
export { parseQuantityMl };
