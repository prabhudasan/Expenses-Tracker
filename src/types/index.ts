/**
 * Personal & Office Expense Tracker - Core Types
 */

export type TransactionType = 'received' | 'spent';

export type ExpenseType = 'personal' | 'official';
export type AccountType = ExpenseType;

export type PaymentModeName = 'UPI' | 'Cash';

export type AdvanceClassification =
  | 'company_advance_received'
  | 'employee_advance'
  | 'actual_expense'
  | 'advance_settlement'
  | 'advance_refund';

export interface Expense {
  id: string;
  date: string; // YYYY-MM-DD internal storage key
  transactionType: TransactionType; // 'received' | 'spent'
  type: ExpenseType; // Account Type: 'personal' | 'official' (displayed as 'Personal' | 'Office')
  category: string;
  description: string;
  amount: number;
  /** Optional legacy metadata preserved only on historical records */
  remarks?: string;
  advanceClassification?: AdvanceClassification;
  /** Optional legacy metadata preserved only on historical records */
  paymentMode?: string;
  /** Optional legacy metadata preserved only on historical records */
  advancePartyName?: string;
  createdAt: string;
  updatedAt: string;
}

export type Transaction = Expense;

export interface Category {
  id: string;
  name: string;
  type: 'personal' | 'official' | 'both';
  transactionType: TransactionType;
  isDefault?: boolean;
}

export interface PaymentMode {
  id: string;
  name: PaymentModeName;
  isDefault?: boolean;
}

export type ThemePreference = 'light' | 'dark';

export type AppMode = 'personal' | 'official';

export interface CompanyInfo {
  companyName: string;
  address?: string;
  contactNumber?: string;
  email?: string;
  gstin?: string;
}

export interface AppSettings {
  appName: string;
  currency: string;
  currencySymbol: string;
  financialYearStartMonth: number; // 1..12, default 4 for April
  theme: ThemePreference;
  userName?: string;
  appMode?: AppMode;
  companyInfo?: CompanyInfo;
}

export type DateFilterType =
  | 'today'
  | 'this_week'
  | 'this_month'
  | 'prev_month'
  | 'financial_year'
  | 'custom';

export interface DateRange {
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
}

export interface AccountSummary {
  accountType: AccountType;
  openingBalance: number;
  totalReceived: number;
  totalSpent: number;
  closingBalance: number;
  receivedCount: number;
  spentCount: number;
}

export interface StatementEntry {
  transaction: Expense;
  received: number;
  spent: number;
  runningBalance: number;
}

export interface AccountStatement {
  accountType: AccountType;
  startDate: string;
  endDate: string;
  openingBalance: number;
  entries: StatementEntry[];
  totalReceived: number;
  totalSpent: number;
  closingBalance: number;
  receiptsByCategory: { category: string; total: number; count: number }[];
  expensesByCategory: { category: string; total: number; count: number; percentage: number }[];
}

export interface AdvancePartySummary {
  partyName: string;
  advancesReceived: number;
  employeeAdvancesGiven: number;
  expensesIncurred: number;
  advancesSettled: number;
  refundsReturned: number;
  refundsRecovered: number;
  netUnadjusted: number;
  transactionCount: number;
}

export interface AdvanceReconciliationSummary {
  accountType: AccountType;
  openingUnadjustedAdvance: number;
  advancesReceived: number;
  employeeAdvancesGiven: number;
  expensesIncurred: number;
  advancesSettled: number;
  refundsReturned: number;
  refundsRecovered: number;
  totalRefunds: number;
  otherIncomeReceipts: number;
  closingUnadjustedAdvance: number;
  byParty: AdvancePartySummary[];
}

export interface DailyExpenditurePoint {
  date: string;
  totalSpent: number;
  count: number;
}

export interface DateWiseExpenditureSummary {
  totalSpent: number;
  spendingDaysCount: number;
  averageDailyExpenditure: number;
  highestSpendingDay: DailyExpenditurePoint | null;
  dailyBreakdown: DailyExpenditurePoint[];
}

export interface ReportFilterOptions {
  accountType?: AccountType | 'all';
  startDate?: string;
  endDate?: string;
  transactionType?: TransactionType | 'all';
  category?: string;
}

export interface BackupPayload {
  version: string;
  appName: string;
  appId?: string;
  exportedAt: string;
  sha256?: string;
  expenses: Expense[];
  categories: Category[];
  paymentModes?: PaymentMode[];
  settings: AppSettings;
}

export interface BackupValidationResult {
  valid: boolean;
  error?: string;
  payload?: BackupPayload;
  summary?: {
    totalCount: number;
    personalCount: number;
    officialCount: number;
    receivedCount: number;
    spentCount: number;
    categoriesCount: number;
    exportedAt: string;
  };
}
