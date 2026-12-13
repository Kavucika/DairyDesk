import { Customer } from '../models/Customer.js';
import { MonthlyBill } from '../models/MonthlyBill.js';
import { CustomerIssueReport } from '../models/CustomerIssueReport.js';
import { getCustomerMonthlyRecords } from './dashboardService.js';
import { listPayments } from './paymentService.js';
import { computeMonthFigures, getCustomerBalancePaise } from './balanceService.js';
import { parseMonthQuery, currentMonth, isValidDateKey } from '../utils/dates.js';
import { badRequest, HttpError } from '../utils/errors.js';

/**
 * The portal customer is ALWAYS resolved from the authenticated session
 * (req.user.customerId set at login). Any customer ID supplied by the
 * frontend - query, body or headers - is ignored entirely.
 */
export async function resolvePortalCustomer(req) {
  const customerId = req.user?.customerId;
  if (!customerId) throw new HttpError(403, 'This login is not linked to a customer account.');
  const customer = await Customer.findById(customerId);
  if (!customer) throw new HttpError(403, 'Customer account not found for this login.');
  return customer;
}

export async function getPortalMonthlyView(req) {
  const customer = await resolvePortalCustomer(req);
  const parsed = parseMonthQuery(req.query);
  const { year, month } = parsed || currentMonth();

  const records = await getCustomerMonthlyRecords(customer, year, month);
  const balancePaise = await getCustomerBalancePaise(customer._id);

  // Bill summary: the finalized bill if one exists for the month, else the
  // same derivation the batch would use (clearly provisional).
  let bill = await MonthlyBill.findOne({
    customer: customer._id, month, year,
  }).lean();
  let billProvisional = false;
  if (!bill) {
    const figures = await computeMonthFigures(customer._id, year, month);
    bill = {
      month, year,
      openingOutstandingPaise: figures.openingPaise,
      milkChargesPaise: figures.chargesPaise,
      paymentsPaise: figures.paymentsPaise,
      closingOutstandingPaise: figures.closingPaise,
      status: 'pending',
    };
    billProvisional = true;
  } else if (bill.status === 'pending') {
    billProvisional = true;
  }

  return {
    customer: records.customer,
    year,
    month,
    days: records.days,
    totals: records.totals,
    bill: {
      month: bill.month,
      year: bill.year,
      openingOutstandingPaise: bill.openingOutstandingPaise,
      milkChargesPaise: bill.milkChargesPaise,
      paymentsPaise: bill.paymentsPaise,
      closingOutstandingPaise: bill.closingOutstandingPaise,
      isCredit: bill.closingOutstandingPaise < 0,
      status: bill.status,
      provisional: billProvisional,
    },
    currentOutstandingPaise: Math.max(balancePaise, 0),
    currentCreditPaise: Math.max(-balancePaise, 0),
    balancePaise,
    customerCreatedAt: customer.createdAt,
  };
}

export async function getPortalPayments(req) {
  const customer = await resolvePortalCustomer(req);
  return listPayments({ customerId: customer._id.toString() });
}

export async function getPortalBalance(req) {
  const customer = await resolvePortalCustomer(req);
  const balancePaise = await getCustomerBalancePaise(customer._id);
  return {
    customerId: customer._id.toString(),
    balancePaise,
    outstandingPaise: Math.max(balancePaise, 0),
    creditPaise: Math.max(-balancePaise, 0),
  };
}

export async function submitPortalIssue(req) {
  const customer = await resolvePortalCustomer(req);
  const { date, description } = req.body || {};
  if (!isValidDateKey(date)) throw badRequest('date (YYYY-MM-DD) is required.');
  if (!description || !String(description).trim()) throw badRequest('description is required.');
  const report = await CustomerIssueReport.create({
    customer: customer._id,
    reportedDate: date,
    description: String(description).trim().slice(0, 1000),
    status: 'Open',
  });
  return report.toJSONView(customer);
}
