const BASE = '/api';

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.details = data?.details;
    throw err;
  }
  return data;
}

export const api = {
  // auth (1-4)
  ownerLogin: (email, password) => request('/auth/login', { method: 'POST', body: { email, password } }),
  customerLogin: (mobile, password) => request('/auth/customer-login', { method: 'POST', body: { mobile, password } }),
  me: () => request('/auth/me'),
  logout: () => request('/auth/logout', { method: 'POST' }),

  // customers (5-11) + adjustments (12-13)
  setLoginAccess: (id, enabled) => request(`/customers/${id}/login-access`, { method: 'PATCH', body: { enabled } }),
  resetPassword: (id, password) => request(`/customers/${id}/reset-password`, { method: 'POST', body: { password } }),
  listCustomers: (status) => request(`/customers${status ? `?status=${status}` : ''}`),
  getCustomer: (id) => request(`/customers/${id}`),
  createCustomer: (body) => request('/customers', { method: 'POST', body }),
  updateCustomer: (id, body) => request(`/customers/${id}`, { method: 'PUT', body }),
  setCustomerStatus: (id, status) => request(`/customers/${id}/status`, { method: 'PATCH', body: { status } }),
  createAdjustment: (body) => request('/adjustments', { method: 'POST', body }),
  listAdjustments: (customerId) => request(`/adjustments${customerId ? `?customerId=${customerId}` : ''}`),

  // daily sales (14-15)
  entriesByDate: (date) => request(`/daily-sales/by-date/${date}`),
  saveDailyBulk: (date, entries) => request('/daily-sales/bulk', { method: 'POST', body: { date, entries } }),

  // dashboard + monthly records (16-18)
  dashboardStats: () => request('/dashboard/stats'),
  dashboardMatrix: (month, year) => request(`/dashboard/matrix?month=${month}&year=${year}`),
  monthlyRecords: (customerId, month, year) => request(`/monthly-records/customer/${customerId}?month=${month}&year=${year}`),

  // bills (19-22)
  generateMonth: (month, year) => request('/bills/generate-month', { method: 'POST', body: { month, year } }),
  listBills: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/bills${qs ? `?${qs}` : ''}`);
  },
  getBill: (id) => request(`/bills/${id}`),
  finalizeBill: (id) => request(`/bills/${id}/finalize`, { method: 'POST' }),

  // payments (23-24)
  savePaymentsBulk: (body) => request('/payments/bulk', { method: 'POST', body }),
  listPayments: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/payments${qs ? `?${qs}` : ''}`);
  },
  paymentSummary: () => request('/payments/summary'),

  // customer portal (25-28)
  portalMonthly: (month, year) => request(`/customer/monthly-view?month=${month}&year=${year}`),
  portalPayments: () => request('/customer/payments'),
  portalBalance: () => request('/customer/balance'),
  portalReportIssue: (date, description) => request('/customer/issues', { method: 'POST', body: { date, description } }),

  // owner issues (29-30)
  listIssues: (status) => request(`/issues${status ? `?status=${status}` : ''}`),
  resolveIssue: (id, body) => request(`/issues/${id}/resolve`, { method: 'PUT', body }),
};

export function rupees(paise) {
  const v = (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `₹${v}`;
}

export function litres(ml) {
  return `${(ml / 1000).toLocaleString('en-IN', { maximumFractionDigits: 3 })} L`;
}

export function monthLabel(month, year) {
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${names[month - 1]} ${year}`;
}

export function todayKey() {
  // IST date key, matching the server's Asia/Kolkata calendar dates.
  const now = new Date();
  const shifted = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function keyToMonthYear(key) {
  const [y, m] = key.split('-').map(Number);
  return { year: y, month: m };
}

export function shiftMonth(year, month, delta) {
  let y = year; let m = month + delta;
  while (m > 12) { m -= 12; y += 1; }
  while (m < 1) { m += 12; y -= 1; }
  return { year: y, month: m };
}
