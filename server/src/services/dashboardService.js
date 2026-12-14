import { Customer } from '../models/Customer.js';
import { DailySale } from '../models/DailySale.js';
import { Payment } from '../models/Payment.js';
import { saleAmountPaise, getCustomerBalancePaise, computeMonthFigures } from './balanceService.js';
import {
  toDateKey, allDateKeysOfMonth, monthKeyOf, previousMonth,
} from '../utils/dates.js';

function monthRange(year, month) {
  const from = `${monthKeyOf(year, month)}-01`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const to = `${monthKeyOf(year, month)}-${String(lastDay).padStart(2, '0')}`;
  return { from, to };
}

/** The eight owner dashboard statistics, computed from database records.
 *  "Month" stats refer to the PREVIOUS calendar month so the owner always
 *  sees a complete, settled picture rather than a partial running total.
 *  Outstanding is split: prevMonth closing due + currentMonth running charges.
 *  appStartMonth = month of the earliest customer record (navigation lower bound).
 */
export async function getDashboardStats() {
  const todayKey = toDateKey();
  const today = new Date();
  const curYear = today.getUTCFullYear();
  const curMonth = today.getUTCMonth() + 1;

  // Previous month is the reference for milk/charges/payments stats.
  const prev = previousMonth(curYear, curMonth);
  const { from: prevFrom, to: prevTo } = monthRange(prev.year, prev.month);
  const { from: curFrom, to: curTo } = monthRange(curYear, curMonth);

  const activeCustomerCount = await Customer.countDocuments({ status: 'active' });

  const todaySales = await DailySale.find({ date: todayKey }).lean();
  const todayMorningMl = todaySales.reduce((s, x) => s + x.morningMilliLitres, 0);
  const todayEveningMl = todaySales.reduce((s, x) => s + x.eveningMilliLitres, 0);

  const prevMonthSales = await DailySale.find({ date: { $gte: prevFrom, $lte: prevTo } }).lean();
  const prevMonthQuantityMl = prevMonthSales.reduce((s, x) => s + x.morningMilliLitres + x.eveningMilliLitres, 0);
  const prevMonthChargesPaise = prevMonthSales.reduce((s, x) => s + saleAmountPaise(x), 0);

  const prevMonthPayments = await Payment.find({ date: { $gte: prevFrom, $lte: prevTo } }).lean();
  const prevMonthPaymentsPaise = prevMonthPayments.reduce((s, p) => s + p.amountPaise, 0);

  // Split outstanding: prev-month closing dues vs current-month running total.
  const customers = await Customer.find({}).select('_id').lean();
  let prevMonthOutstandingPaise = 0;   // dues up to end of prev month
  let currentMonthChargesRunningPaise = 0; // current month charges so far
  let totalOutstandingPaise = 0;

  for (const c of customers) {
    // Prev month closing balance
    const prevFigures = await computeMonthFigures(c._id, prev.year, prev.month);
    if (prevFigures.closingPaise > 0) prevMonthOutstandingPaise += prevFigures.closingPaise;

    // Current month charges so far (sales only, no payments deducted — this is the running charge)
    const curSales = await DailySale.find({ customer: c._id, date: { $gte: curFrom, $lte: curTo } }).lean();
    currentMonthChargesRunningPaise += curSales.reduce((s, x) => s + saleAmountPaise(x), 0);

    // Total derived balance (what they actually owe right now)
    const balance = await getCustomerBalancePaise(c._id);
    if (balance > 0) totalOutstandingPaise += balance;
  }

  // App start month: month of the earliest customer created in the system.
  const earliestCustomer = await Customer.findOne({}).sort({ createdAt: 1 }).lean();
  const appStartMonth = earliestCustomer
    ? { year: earliestCustomer.createdAt.getFullYear(), month: earliestCustomer.createdAt.getMonth() + 1 }
    : { year: curYear, month: curMonth };

  return {
    activeCustomerCount,
    todayMorningMilliLitres: todayMorningMl,
    todayEveningMilliLitres: todayEveningMl,
    todayTotalMilliLitres: todayMorningMl + todayEveningMl,
    prevMonthQuantityMilliLitres: prevMonthQuantityMl,
    prevMonthChargesPaise,
    prevMonthPaymentsPaise,
    prevMonth: prev,
    prevMonthOutstandingPaise,
    currentMonthChargesRunningPaise,
    totalOutstandingPaise,
    appStartMonth,
    todayDate: todayKey,
    monthKey: monthKeyOf(prev.year, prev.month),
  };
}

/**
 * Monthly customer matrix: every date of the month x customers.
 * Columns are the active customers, plus inactive customers who have sales
 * in this (past) month so their history stays visible.
 */
export async function getMonthlyMatrix(year, month) {
  const dates = allDateKeysOfMonth(year, month);
  const { from, to } = monthRange(year, month);

  const active = await Customer.find({ status: 'active' }).sort({ name: 1 }).lean();
  const sales = await DailySale.find({ date: { $gte: from, $lte: to } }).lean();
  const customerIdsWithSales = new Set(sales.map((s) => s.customer.toString()));
  const activeIds = new Set(active.map((c) => c._id.toString()));

  const extraIds = [...customerIdsWithSales].filter((id) => !activeIds.has(id));
  const extras = extraIds.length
    ? await Customer.find({ _id: { $in: extraIds } }).lean()
    : [];

  const customers = [...active, ...extras]
    .map((c) => ({
      id: c._id.toString(),
      name: c.name,
      status: c.status,
      milkRatePaise: c.milkRatePaise,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const byCustomerDate = new Map();
  const totalsByCustomer = new Map();
  for (const s of sales) {
    const cid = s.customer.toString();
    byCustomerDate.set(`${cid}|${s.date}`, s);
    const prev = totalsByCustomer.get(cid) || { morningMl: 0, eveningMl: 0, amountPaise: 0 };
    prev.morningMl += s.morningMilliLitres;
    prev.eveningMl += s.eveningMilliLitres;
    prev.amountPaise += saleAmountPaise(s);
    totalsByCustomer.set(cid, prev);
  }

  const rows = dates.map((date) => ({
    date,
    day: Number(date.slice(8, 10)),
    cells: customers.map((c) => {
      const s = byCustomerDate.get(`${c.id}|${date}`);
      return s
        ? { morningMilliLitres: s.morningMilliLitres, eveningMilliLitres: s.eveningMilliLitres }
        : { morningMilliLitres: 0, eveningMilliLitres: 0 };
    }),
  }));

  return {
    year,
    month,
    monthKey: monthKeyOf(year, month),
    customers,
    dates,
    rows,
    totals: customers.map((c) => {
      const t = totalsByCustomer.get(c.id) || { morningMl: 0, eveningMl: 0, amountPaise: 0 };
      return {
        customerId: c.id,
        morningMilliLitres: t.morningMl,
        eveningMilliLitres: t.eveningMl,
        totalMilliLitres: t.morningMl + t.eveningMl,
        amountPaise: t.amountPaise,
      };
    }),
  };
}

/** One customer's complete monthly table (all dates, rate snapshot, amount, totals). */
export async function getCustomerMonthlyRecords(customer, year, month) {
  const dates = allDateKeysOfMonth(year, month);
  const { from, to } = monthRange(year, month);
  const sales = await DailySale.find({
    customer: customer._id,
    date: { $gte: from, $lte: to },
  }).lean();
  const byDate = new Map(sales.map((s) => [s.date, s]));

  let mMorning = 0; let mEvening = 0; let mAmount = 0;
  const days = dates.map((date) => {
    const s = byDate.get(date);
    const morning = s ? s.morningMilliLitres : 0;
    const evening = s ? s.eveningMilliLitres : 0;
    const ratePaise = s ? s.ratePaise : customer.milkRatePaise;
    const amountPaise = s ? saleAmountPaise(s) : 0;
    mMorning += morning; mEvening += evening; mAmount += amountPaise;
    return {
      date,
      day: Number(date.slice(8, 10)),
      morningMilliLitres: morning,
      eveningMilliLitres: evening,
      totalMilliLitres: morning + evening,
      ratePaise,
      amountPaise,
    };
  });

  return {
    customer: {
      id: customer._id.toString(),
      name: customer.name,
      mobile: customer.mobile,
      status: customer.status,
      milkRatePaise: customer.milkRatePaise,
    },
    year,
    month,
    monthKey: monthKeyOf(year, month),
    days,
    totals: {
      morningMilliLitres: mMorning,
      eveningMilliLitres: mEvening,
      totalMilliLitres: mMorning + mEvening,
      amountPaise: mAmount,
    },
  };
}
