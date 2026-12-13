import { Customer } from '../models/Customer.js';
import { User } from '../models/User.js';
import { OpeningBalance } from '../models/OpeningBalance.js';
import { getOpeningAmountPaise, getCustomerBalancePaise } from './balanceService.js';
import { HttpError, badRequest, notFound } from '../utils/errors.js';
import { rupeesToPaise, paiseToRupees } from '../utils/money.js';
import { currentMonth, monthKeyOf } from '../utils/dates.js';

const MOBILE_RE = /^[0-9]{10,15}$/;

export function normalizeMobile(mobile) {
  return typeof mobile === 'string' ? mobile.replace(/[\s-]/g, '') : '';
}

export function validateMobile(mobile) {
  const normalized = normalizeMobile(mobile);
  if (!MOBILE_RE.test(normalized)) {
    throw badRequest('Mobile number must be 10-15 digits.');
  }
  return normalized;
}

export function parseRatePaise(milkRateRupees) {
  const paise = rupeesToPaise(milkRateRupees);
  if (paise === null || paise < 0) {
    throw badRequest('Milk rate must be a valid number of rupees per litre (0 or more).');
  }
  return paise;
}

export async function getCustomerOr404(id) {
  const customer = await Customer.findById(id);
  if (!customer) throw notFound('Customer');
  return customer;
}

export function customerView(customer, extra = {}) {
  return {
    ...customer.toJSONView(),
    milkRate: paiseToRupees(customer.milkRatePaise),
    ...extra,
  };
}

export async function customerWithBalance(customer) {
  const balancePaise = await getCustomerBalancePaise(customer._id);
  const ob = await OpeningBalance.findOne({ customer: customer._id }).lean();
  let opening = null;
  if (ob) {
    opening = {
      amountPaise: await getOpeningAmountPaise(customer._id),
      originalAmountPaise: ob.amountPaise,
      effectiveMonth: ob.effectiveMonth,
      effectiveYear: ob.effectiveYear,
      effectiveMonthKey: monthKeyOf(ob.effectiveYear, ob.effectiveMonth),
    };
  }
  return customerView(customer, {
    balancePaise,
    outstandingPaise: Math.max(balancePaise, 0),
    creditPaise: Math.max(-balancePaise, 0),
    openingBalance: opening,
  });
}

/**
 * Create a customer. Optionally with:
 *  - openingBalance: { amount (rupees), effectiveMonth, effectiveYear } -> immutable OpeningBalances record
 *  - password: creates the customer's login (mobile + this password)
 *  - loginEnabled: whether login access starts enabled (default true)
 */
export async function createCustomer(ownerUser, body) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) throw badRequest('Customer name is required.');
  const mobile = validateMobile(body.mobile || '');
  const milkRatePaise = parseRatePaise(body.milkRate);
  const status = body.status === 'inactive' ? 'inactive' : 'active';
  const loginEnabled = body.loginEnabled !== false;

  const dup = await Customer.findOne({ mobile });
  if (dup) throw new HttpError(409, 'A customer with this mobile number already exists.');

  let opening = null;
  if (body.openingBalance && typeof body.openingBalance === 'object') {
    const amountPaise = rupeesToPaise(body.openingBalance.amount);
    if (amountPaise === null || amountPaise < 0) {
      throw badRequest('Opening balance amount must be 0 or more.');
    }
    const now = currentMonth();
    const effectiveMonth = Number(body.openingBalance.effectiveMonth ?? now.month);
    const effectiveYear = Number(body.openingBalance.effectiveYear ?? now.year);
    if (!Number.isInteger(effectiveMonth) || effectiveMonth < 1 || effectiveMonth > 12 || !Number.isInteger(effectiveYear)) {
      throw badRequest('Opening balance effective month/year is invalid.');
    }
    opening = { amountPaise, effectiveMonth, effectiveYear };
  }

  const customer = await Customer.create({
    name, mobile, milkRatePaise, status, loginEnabled,
  });

  try {
    if (opening) {
      await OpeningBalance.create({
        customer: customer._id,
        amountPaise: opening.amountPaise,
        effectiveMonth: opening.effectiveMonth,
        effectiveYear: opening.effectiveYear,
        createdBy: ownerUser._id,
      });
    }
    if (body.password) {
      if (String(body.password).length < 6) throw badRequest('Customer password must be at least 6 characters.');
      const user = new User({
        name, mobile, role: 'customer', customerId: customer._id, loginEnabled,
      });
      await user.setPassword(String(body.password));
      await user.save();
      customer.userId = user._id;
      await customer.save();
    }
  } catch (err) {
    // Roll back the half-created customer so no orphan remains.
    await Customer.deleteOne({ _id: customer._id });
    await OpeningBalance.deleteOne({ customer: customer._id });
    if (err instanceof HttpError) throw err;
    throw err;
  }

  return customerWithBalance(customer);
}

export async function listCustomers({ status } = {}) {
  const filter = {};
  if (status === 'active' || status === 'inactive') filter.status = status;
  const customers = await Customer.find(filter).sort({ name: 1 }).lean();
  const views = [];
  for (const c of customers) {
    const doc = await Customer.findById(c._id);
    views.push(await customerWithBalance(doc));
  }
  return views;
}

export async function updateCustomer(id, body) {
  const customer = await getCustomerOr404(id);
  if (body.name !== undefined) {
    const name = String(body.name).trim();
    if (!name) throw badRequest('Customer name is required.');
    customer.name = name;
  }
  if (body.mobile !== undefined) {
    const mobile = validateMobile(body.mobile);
    const dup = await Customer.findOne({ mobile, _id: { $ne: customer._id } });
    if (dup) throw new HttpError(409, 'A customer with this mobile number already exists.');
    customer.mobile = mobile;
    if (customer.userId) {
      await User.updateOne({ _id: customer.userId }, { mobile, name: customer.name });
    }
  }
  if (body.milkRate !== undefined) {
    // Rate changes apply only to future sales. Saved DailySale records keep
    // their snapshot rate and are never touched.
    customer.milkRatePaise = parseRatePaise(body.milkRate);
  }
  if (body.status === 'active' || body.status === 'inactive') {
    customer.status = body.status;
  }
  if (typeof body.loginEnabled === 'boolean') {
    customer.loginEnabled = body.loginEnabled;
    if (customer.userId) await User.updateOne({ _id: customer.userId }, { loginEnabled: body.loginEnabled });
  }
  await customer.save();
  return customerWithBalance(customer);
}

/**
 * Activate/deactivate. There is deliberately NO hard-delete path: a customer
 * with transaction history must keep it forever, so deactivation is the only
 * way to retire a customer, and it changes nothing historical.
 */
export async function setCustomerStatus(id, status) {
  if (status !== 'active' && status !== 'inactive') {
    throw badRequest("Status must be 'active' or 'inactive'.");
  }
  const customer = await getCustomerOr404(id);
  customer.status = status;
  await customer.save();
  return customerWithBalance(customer);
}

/** Enable/disable login access. Never deletes the customer or any records. */
export async function setLoginAccess(id, enabled) {
  if (typeof enabled !== 'boolean') throw badRequest('enabled must be true or false.');
  const customer = await getCustomerOr404(id);
  customer.loginEnabled = enabled;
  await customer.save();
  if (customer.userId) {
    await User.updateOne({ _id: customer.userId }, { loginEnabled: enabled });
  }
  return customerWithBalance(customer);
}

/** Set (create if needed) the customer's login password. Owner-assigned only. */
export async function resetCustomerPassword(id, password) {
  if (!password || String(password).length < 6) {
    throw badRequest('Password must be at least 6 characters.');
  }
  const customer = await getCustomerOr404(id);
  let user = customer.userId ? await User.findById(customer.userId) : null;
  if (!user) {
    user = new User({
      name: customer.name,
      mobile: customer.mobile,
      role: 'customer',
      customerId: customer._id,
      loginEnabled: customer.loginEnabled,
    });
    customer.userId = user._id;
  }
  await user.setPassword(String(password));
  await user.save();
  await customer.save();
  return customerWithBalance(customer);
}
