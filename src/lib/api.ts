// src/lib/api.ts
// API client for the Al Tahan Group backend

// Declare window type for TypeScript
declare global {
  interface Window {
    API_URL?: string;
  }
}

const BASE = typeof window !== "undefined" && window.API_URL
  ? window.API_URL
  : "http://localhost:3001/api";

async function req<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || "Request failed");
  }
  const data = await res.json();
  // Any save/edit/delete may move money: tell the header to refresh the wallet.
  if (options?.method && options.method !== "GET") {
    window.dispatchEvent(new Event("app:data-changed"));
  }
  return data;
}

// ── Date Filter Helpers ───────────────────────────────────────────────────────
export interface DateFilter {
  period?: 'last_month' | 'last_3_months' | 'last_6_months';
  from?: string;
  to?: string;
  category?: string;
}

function buildDateParams(params: URLSearchParams, filter?: DateFilter) {
  if (!filter) return;
  if (filter.period) params.append('period', filter.period);
  if (filter.from) params.append('from', filter.from);
  if (filter.to) params.append('to', filter.to);
  if (filter.category) params.append('category', filter.category);
}

// ── Customers ──────────────────────────────────────────────────────────────
export const CustomersAPI = {
  list: () => req<Customer[]>("/customers"),
  add: (data: Omit<Customer, "id" | "balance">) => req<Customer>("/customers", { method: "POST", body: JSON.stringify(data) }),
  update: (id: string, data: Partial<Customer>) => req<void>(`/customers/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  delete: (id: string) => req<void>(`/customers/${id}`, { method: "DELETE" }),
};

// ── Suppliers ──────────────────────────────────────────────────────────────
export const SuppliersAPI = {
  list: () => req<Supplier[]>("/suppliers"),
  add: (data: Omit<Supplier, "id" | "balance">) => req<Supplier>("/suppliers", { method: "POST", body: JSON.stringify(data) }),
  update: (id: string, data: Partial<Supplier>) => req<void>(`/suppliers/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  delete: (id: string) => req<void>(`/suppliers/${id}`, { method: "DELETE" }),
};

// ── Inventory ──────────────────────────────────────────────────────────────
export const InventoryAPI = {
  list: () => req<InventoryItem[]>("/inventory"),
  add: (data: Omit<InventoryItem, "id">) => req<InventoryItem>("/inventory", { method: "POST", body: JSON.stringify(data) }),
  update: (id: string, data: Partial<InventoryItem>) => req<void>(`/inventory/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  deductStock: (items: { productId: string; quantity: number }[]) =>
    req<void>("/inventory/deduct", { method: "PATCH", body: JSON.stringify({ items }) }),
  delete: (id: string) => req<void>(`/inventory/${id}`, { method: "DELETE" }),
};

// ── Invoices ───────────────────────────────────────────────────────────────
export const InvoicesAPI = {
  list: (filter?: DateFilter & { entityId?: string }) => {
    const params = new URLSearchParams();
    buildDateParams(params, filter);
    if (filter?.entityId) params.append('entityId', filter.entityId);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return req<Invoice[]>(`/invoices${qs}`);
  },
  getNextNumber: (type: "sale" | "purchase") => req<{ number: number }>(`/invoices/next-number/${type}`),
  getDetails: (id: string) => req<Invoice & { totalDebt: number }>(`/invoices/${id}/details`),
  getReturnSummary: (id: string) => req<ReturnSummary>(`/invoices/${id}/return-summary`),
  add: (data: Omit<Invoice, "id">) => req<Invoice>("/invoices", { method: "POST", body: JSON.stringify(data) }),
  delete: (id: string) => req<void>(`/invoices/${id}`, { method: "DELETE" }),
  // Edit a normal sale/purchase invoice (see backend invoicesController.update).
  getEditInfo: (id: string) => req<InvoiceEditInfo>(`/invoices/${id}/edit-info`),
  update: (id: string, data: InvoiceEditData) => req<Invoice>(`/invoices/${id}`, { method: "PUT", body: JSON.stringify(data) }),
};

// ── Payments ───────────────────────────────────────────────────────────────
export interface PaymentsFilter {
  sort?: 'desc' | 'asc';
  clientId?: string;
  supplierId?: string;
  period?: string;
  from?: string;
  to?: string;
}

export const PaymentsAPI = {
  list: (params?: PaymentsFilter) => {
    const queryParams = new URLSearchParams();
    if (params?.sort) queryParams.append('sort', params.sort);
    if (params?.clientId) queryParams.append('clientId', params.clientId);
    if (params?.supplierId) queryParams.append('supplierId', params.supplierId);
    if (params?.period) queryParams.append('period', params.period);
    if (params?.from) queryParams.append('from', params.from);
    if (params?.to) queryParams.append('to', params.to);

    const queryString = queryParams.toString() ? `?${queryParams.toString()}` : '';
    return req<Payment[]>(`/payments${queryString}`);
  },
  add: (data: Omit<Payment, "id">) => req<Payment>("/payments", { method: "POST", body: JSON.stringify(data) }),
  remove: (id: string) => req<{ success: boolean; message: string }>(`/payments/${id}`, { method: "DELETE" }),
};

// ── Wallet ─────────────────────────────────────────────────────────────────
export interface WalletInfo {
  id: number; name: string; balance: number;
}

export interface WalletStatementEntry {
  id: string;
  date: string;
  type: string;
  source: string;
  typeLabel: string;
  description: string;
  amount: number;
  direction: '+' | '-';
  runningBalance: number;
}

export interface WalletStatement {
  balance: number;
  startBalance: number;
  transactions: WalletStatementEntry[];
}

export const WalletAPI = {
  get: () => req<WalletInfo>("/wallet"),
  getStatement: (filter?: DateFilter) => {
    const params = new URLSearchParams();
    buildDateParams(params, filter);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return req<WalletStatement>(`/wallet/statement${qs}`);
  },
  getTransactions: () => req<WalletTransaction[]>('/wallet/transactions'),
  adjust: (newBalance: number, note: string, password: string) =>
    req<{ success: boolean; balance: number; difference: number }>('/wallet/adjust', { method: 'POST', body: JSON.stringify({ newBalance, note, password }) }),
};

// ── Personal Accounts ──────────────────────────────────────────────────────
export const PersonalAccountsAPI = {
  list: () => req<PersonalAccount[]>("/personal-accounts"),
  getById: (id: string) => req<PersonalAccount>(`/personal-accounts/${id}`),
  add: (data: { name: string }) => req<PersonalAccount>("/personal-accounts", { method: "POST", body: JSON.stringify(data) }),
  update: (id: string, data: { name: string }) => req<void>(`/personal-accounts/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  delete: (id: string) => req<void>(`/personal-accounts/${id}`, { method: "DELETE" }),
  deposit: (data: { personId: string; amount: number; note?: string; date?: string }) =>
    req<PersonalAccount>("/personal-accounts/deposit", { method: "POST", body: JSON.stringify(data) }),
  withdraw: (data: { personId: string; amount: number; note?: string; date?: string }) =>
    req<PersonalAccount>("/personal-accounts/withdraw", { method: "POST", body: JSON.stringify(data) }),
  getStatement: (id: string, filter?: DateFilter) => {
    const params = new URLSearchParams();
    buildDateParams(params, filter);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return req<PersonalStatement>(`/personal-accounts/${id}/statement${qs}`);
  },
};

// ── Settings ───────────────────────────────────────────────────────────────
export const SettingsAPI = {
  getCompany: () => req<CompanySettings>("/settings/company"),
  updateCompany: (data: Partial<CompanySettings>) => req<CompanySettings>("/settings/company", { method: "PUT", body: JSON.stringify(data) }),
  backup: (extraDir?: string) => req<{ success: boolean; message: string; filename: string; copiedTo?: string }>("/settings/backup", { method: "POST", body: JSON.stringify({ extraDir }) }),
  resetSystem: (password: string) => req<{ success: boolean; message: string }>("/settings/reset-system", { method: "POST", body: JSON.stringify({ password }) }),
  exportCustomersUrl: `${BASE}/settings/export/customers`,
  exportSuppliersUrl: `${BASE}/settings/export/suppliers`,
};

// ── Expenses ───────────────────────────────────────────────────────────────
export const ExpensesAPI = {
  list: (filter?: DateFilter) => {
    const params = new URLSearchParams();
    buildDateParams(params, filter);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return req<Expense[]>(`/expenses${qs}`);
  },
  report: (filter?: DateFilter) => {
    const params = new URLSearchParams();
    buildDateParams(params, filter);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return req<ExpenseReport>(`/expenses/report${qs}`);
  },
  add: (data: { category: string; amount: number; note?: string }) =>
    req<Expense>("/expenses", { method: "POST", body: JSON.stringify(data) }),
  delete: (id: string) => req<void>(`/expenses/${id}`, { method: "DELETE" }),
};

// ── Profit ─────────────────────────────────────────────────────────────────
export const ProfitAPI = {
  report: (filter?: DateFilter) => {
    const params = new URLSearchParams();
    buildDateParams(params, filter);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return req<ProfitReport>(`/profit/report${qs}`);
  },
};

// ── Types ──────────────────────────────────────────────────────────────────
export interface Customer {
  id: string; name: string; phone: string; address: string; balance: number;
  opening_balance: number;
}
export interface SupplierProduct {
  id: string; name: string; purchasePrice: number;
}
export interface Supplier {
  id: string; name: string; phone: string; address: string; balance: number; products: SupplierProduct[];
  opening_balance: number;
}
export interface InventoryItem {
  id: string; name: string; quantity: number; purchasePrice: number; salePrice: number;
}
export interface InvoiceItem {
  productId: string; productName: string; quantity: number; unitPrice: number; total: number;
}
export interface Invoice {
  id: string; number: number; type: "sale" | "purchase"; date: string;
  entityId: string; entityName: string; items: InvoiceItem[];
  total: number; subtotal: number; discount: number;
  paid: number; paidFromCredit: number; remaining: number; status: string;
  paymentSource?: "wallet" | "external";
  originalInvoiceId?: string | null;
  paymentTerm?: "cash" | "credit" | null;
}
export interface InvoiceEditInfo {
  canEdit: boolean; reason: string | null;
  paidCash: number; paidFromCredit: number; paymentSource: "wallet" | "external" | null;
}
export interface InvoiceEditData {
  items: { productId: string; productName: string; quantity: number; unitPrice: number }[];
  discount: number; paidCash: number;
  paymentTerm?: "cash" | "credit"; paymentSource?: "wallet" | "external";
}
export interface Payment {
  id: string; date: string; entityType: "customer" | "supplier";
  entityId: string; entityName: string; amount: number; note?: string;
  paymentSource?: "wallet" | "external";
}
export interface Expense {
  id: string; category: string; amount: number; note?: string; created_at: string;
}
export interface ExpenseReport {
  categories: { category: string; count: number; total: number }[];
  grandTotal: number;
}
export interface ProfitProductRow {
  productId: string;
  productName: string;
  qtySold: number;
  totalSell: number;
  totalCost: number;
  avgBuyPrice: number;
  avgSellPrice: number;
  profit: number;
}
export interface ProfitReport {
  products: ProfitProductRow[];
  summary: {
    totalSell: number;
    totalCost: number;
    grossProfit: number;
    totalExpenses: number;
    netProfit: number;
  };
}
export interface WalletTransaction {
  id: string; wallet_id: number; type: string; amount: number;
  source: string; reference_id?: string; created_at: string;
}

// ── Return Summary ─────────────────────────────────────────────────────────
export interface ReturnSummaryItem {
  productId: string;
  productName: string;
  originalQty: number;
  returnedQty: number;
  maxReturnable: number;
  unitPrice: number;       // full pre-discount price
  effectivePrice: number;  // actual price paid (after proportional discount)
  total: number;
}
export interface ReturnSummary {
  invoiceId: string;
  invoiceNumber: number;
  discountRatio: number;
  isFullyReturned: boolean;
  items: ReturnSummaryItem[];
}
export interface PersonalAccount {
  id: string; name: string; balance: number;
}
export interface PersonalTransactionEntry {
  id: string;
  date: string;
  type: 'deposit' | 'withdrawal';
  typeLabel: string;
  amount: number;
  note: string;
  runningBalance: number;
}
export interface PersonalStatement {
  person: PersonalAccount;
  startBalance: number;
  transactions: PersonalTransactionEntry[];
}

// ── Quotation Types ────────────────────────────────────────────────────────
export interface QuotationItem {
  id?: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  total: number;
}
export interface Quotation {
  id: string;
  number: number;
  date: string;
  customer_name: string;
  total: number;
  subtotal: number;
  discount: number;
  note: string;
  items: QuotationItem[];
}

// ── Quotations API ─────────────────────────────────────────────────────────
export const QuotationsAPI = {
  list: () => req<Quotation[]>('/quotations'),
  add: (data: { customer_name?: string; items: QuotationItem[]; note?: string; subtotal?: number; discount?: number }) =>
    req<Quotation>('/quotations', { method: 'POST', body: JSON.stringify(data) }),
  delete: (id: string) => req<void>(`/quotations/${id}`, { method: 'DELETE' }),
};

// ── Action Logs (Global Undo) ──────────────────────────────────────────────
export interface ActionLog {
  hasAction: boolean;
  id?: string;
  action_type?: 'sale' | 'purchase' | 'expense' | 'payment' | 'personal_deposit' | 'personal_withdraw';
  reference_id?: string;
  created_at?: string;
}

export const ActionLogsAPI = {
  getLast: () => req<ActionLog>('/action-logs/last'),
  undo: () => req<{ success: boolean; message: string }>('/action-logs/undo', { method: 'POST' }),
};
export interface CompanySettings {
  name: string;
  address: string;
  phones: string;
  extra: string;   // e.g. commercial register / tax card, printed under the phones
  footer: string;  // line printed at the bottom of invoices
  banner: string;  // data URL; empty means the built-in Al Tahan banner
  invoicePaper?: string; // 'A5' | 'A4'; empty means A5
}
