import {
  Expense,
  AccountType,
  AppMode,
  AccountSummary,
  AccountStatement,
  StatementEntry,
  DateFilterType,
  DateRange,
  AdvanceClassification,
  AdvancePartySummary,
  AdvanceReconciliationSummary,
  DateWiseExpenditureSummary,
  DailyExpenditurePoint,
  ReportFilterOptions,
} from '../types/index.ts';

/**
 * Returns local calendar date in internal storage format YYYY-MM-DD.
 */
export function getTodayIsoDate(referenceDate: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${referenceDate.getFullYear()}-${pad(referenceDate.getMonth() + 1)}-${pad(referenceDate.getDate())}`;
}

/**
 * Formats an internal YYYY-MM-DD date string to DD-MM-YYYY for display across UI and reports.
 */
export function formatDisplayDate(dateStr?: string | null): string {
  if (!dateStr) return '-';
  const trimmed = dateStr.trim();
  if (!trimmed) return '-';

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    return `${isoMatch[3]}-${isoMatch[2]}-${isoMatch[1]}`;
  }

  return trimmed;
}

/**
 * Formats a YYYY-MM month key into readable label (e.g., "Nov 2026").
 */
export function formatDisplayMonth(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec((monthKey || '').trim());
  if (!match) return monthKey;
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthIdx = Number(match[2]) - 1;
  if (monthIdx < 0 || monthIdx > 11) return monthKey;
  return `${monthNames[monthIdx]} ${match[1]}`;
}

/**
 * Format a number into Indian Rupee format (e.g. ₹1,25,000.00 or -₹5,000.00)
 */
export function formatINR(amount: number | null | undefined, showSymbol: boolean = true): string {
  if (amount === null || amount === undefined || isNaN(amount)) {
    return showSymbol ? '₹0.00' : '0.00';
  }

  const isNegative = amount < 0;
  const absAmount = Math.abs(amount);
  const fixed = absAmount.toFixed(2);
  const [integerPart, decimalPart] = fixed.split('.');

  let result = '';
  if (integerPart.length <= 3) {
    result = integerPart;
  } else {
    const lastThree = integerPart.slice(-3);
    const remaining = integerPart.slice(0, -3);
    const withCommas = remaining.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    result = `${withCommas},${lastThree}`;
  }

  const formatted = `${result}.${decimalPart}`;
  const sign = isNegative ? '-' : '';
  return showSymbol ? `${sign}₹${formatted}` : `${sign}${formatted}`;
}

/**
 * Formats Financial Year label and cycle text based on start month (default 4 = April–March).
 */
export function formatFinancialYearLabel(
  financialYearStartMonth: number = 4,
  referenceDate: Date = new Date()
): { fyLabel: string; rangeLabel: string } {
  const startMonth =
    Number.isInteger(financialYearStartMonth) &&
    financialYearStartMonth >= 1 &&
    financialYearStartMonth <= 12
      ? financialYearStartMonth
      : 4;
  const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const startMonthIdx = startMonth - 1;
  const endMonthIdx = (startMonthIdx + 11) % 12;
  const currentYear = referenceDate.getFullYear();
  const currentMonthIdx = referenceDate.getMonth();

  if (startMonth === 1) {
    return {
      fyLabel: `FY ${currentYear}`,
      rangeLabel: 'Jan – Dec',
    };
  }

  const fyStartYear = currentMonthIdx >= startMonthIdx ? currentYear : currentYear - 1;
  const fyEndShort = String(fyStartYear + 1).slice(-2);
  return {
    fyLabel: `FY ${fyStartYear}–${fyEndShort}`,
    rangeLabel: `${shortMonths[startMonthIdx]} – ${shortMonths[endMonthIdx]}`,
  };
}

/**
 * Get the date range for standard financial year and filter presets.
 * Supports configurable financialYearStartMonth (default 4 = April 1 to March 31).
 */
export function getDateRangeForFilter(
  filterType: DateFilterType,
  customRange?: DateRange,
  referenceDate: Date = new Date(),
  financialYearStartMonth: number = 4
): DateRange {
  const pad = (n: number) => String(n).padStart(2, '0');
  const toDateString = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  const currentYear = referenceDate.getFullYear();
  const currentMonth = referenceDate.getMonth();

  switch (filterType) {
    case 'today': {
      const todayStr = toDateString(referenceDate);
      return { startDate: todayStr, endDate: todayStr };
    }

    case 'this_week': {
      const day = referenceDate.getDay();
      const diffToMonday = referenceDate.getDate() - (day === 0 ? 6 : day - 1);
      const monday = new Date(referenceDate);
      monday.setDate(diffToMonday);
      const sunday = new Date(monday);
      sunday.setDate(monday.getDate() + 6);
      return { startDate: toDateString(monday), endDate: toDateString(sunday) };
    }

    case 'this_month': {
      const firstDay = new Date(currentYear, currentMonth, 1);
      const lastDay = new Date(currentYear, currentMonth + 1, 0);
      return { startDate: toDateString(firstDay), endDate: toDateString(lastDay) };
    }

    case 'prev_month': {
      const firstDay = new Date(currentYear, currentMonth - 1, 1);
      const lastDay = new Date(currentYear, currentMonth, 0);
      return { startDate: toDateString(firstDay), endDate: toDateString(lastDay) };
    }

    case 'financial_year': {
      const startMonth =
        Number.isInteger(financialYearStartMonth) &&
        financialYearStartMonth >= 1 &&
        financialYearStartMonth <= 12
          ? financialYearStartMonth
          : 4;
      const startMonthIdx = startMonth - 1;
      if (startMonth === 1) {
        return {
          startDate: `${currentYear}-01-01`,
          endDate: `${currentYear}-12-31`,
        };
      }
      const fyStartYear = currentMonth >= startMonthIdx ? currentYear : currentYear - 1;
      const endMonthIdx = (startMonthIdx + 11) % 12;
      const fyEndYear = fyStartYear + 1;
      const endDay = new Date(fyEndYear, endMonthIdx + 1, 0).getDate();
      return {
        startDate: `${fyStartYear}-${pad(startMonth)}-01`,
        endDate: `${fyEndYear}-${pad(endMonthIdx + 1)}-${pad(endDay)}`,
      };
    }

    case 'custom': {
      if (customRange && customRange.startDate && customRange.endDate) {
        return customRange;
      }
      const firstDay = new Date(currentYear, currentMonth, 1);
      const lastDay = new Date(currentYear, currentMonth + 1, 0);
      return { startDate: toDateString(firstDay), endDate: toDateString(lastDay) };
    }
  }
}

/**
 * Filter a transaction list strictly by active single-mode application profile.
 */
export function filterExpensesByAppMode(
  expenses: Expense[],
  mode: AppMode
): Expense[] {
  return expenses.filter(exp => exp.type === mode);
}

/**
 * Filter a transaction list by a date range (inclusive)
 */
export function filterExpensesByDateRange(
  expenses: Expense[],
  startDate: string,
  endDate: string
): Expense[] {
  return expenses.filter(exp => {
    if (startDate && exp.date < startDate) return false;
    if (endDate && exp.date > endDate) return false;
    return true;
  });
}

/**
 * Strict account-isolated summary metrics for Personal or Office account.
 * Closing Balance = Opening Balance + Money Received - Money Spent.
 * Negative balances are permitted if expenditure exceeds receipts.
 */
export function calculateAccountSummary(
  allTransactions: Expense[],
  accountType: AccountType,
  dateRange: DateRange
): AccountSummary {
  const accountTxs = allTransactions.filter(t => t.type === accountType);

  let openingBalance = 0;
  let totalReceived = 0;
  let totalSpent = 0;
  let receivedCount = 0;
  let spentCount = 0;

  for (const tx of accountTxs) {
    const amt = Number(tx.amount) || 0;
    const isReceived = tx.transactionType === 'received';

    if (dateRange.startDate && tx.date < dateRange.startDate) {
      openingBalance += isReceived ? amt : -amt;
      continue;
    }

    if (dateRange.endDate && tx.date > dateRange.endDate) {
      continue;
    }

    if (isReceived) {
      totalReceived += amt;
      receivedCount += 1;
    } else {
      totalSpent += amt;
      spentCount += 1;
    }
  }

  const closingBalance = openingBalance + totalReceived - totalSpent;

  return {
    accountType,
    openingBalance,
    totalReceived,
    totalSpent,
    closingBalance,
    receivedCount,
    spentCount,
  };
}

export function resolveAdvanceClassification(
  tx: Expense
): AdvanceClassification | 'income_receipt' {
  if (
    tx.advanceClassification === 'company_advance_received' ||
    tx.advanceClassification === 'employee_advance' ||
    tx.advanceClassification === 'actual_expense' ||
    tx.advanceClassification === 'advance_settlement' ||
    tx.advanceClassification === 'advance_refund'
  ) {
    return tx.advanceClassification;
  }

  const lowerCat = (tx.category || '').trim().toLowerCase();
  if (tx.transactionType === 'received') {
    if (tx.type === 'official' && lowerCat.includes('company advance')) {
      return 'company_advance_received';
    }
    return 'income_receipt';
  }

  if (lowerCat.includes('employee advance')) return 'employee_advance';
  if (lowerCat.includes('advance settlement')) return 'advance_settlement';
  if (lowerCat.includes('advance refund')) return 'advance_refund';
  return 'actual_expense';
}

export function formatAdvanceClassificationLabel(
  classification: AdvanceClassification | 'income_receipt' | undefined
): string {
  switch (classification) {
    case 'company_advance_received':
      return 'Company Advance Received';
    case 'employee_advance':
      return 'Employee Advance';
    case 'actual_expense':
      return 'Actual Expense';
    case 'advance_settlement':
      return 'Advance Settlement';
    case 'advance_refund':
      return 'Advance Refund';
    case 'income_receipt':
      return 'Receipt / Income';
    default:
      return 'Standard';
  }
}

export function isFinalExpenditureTransaction(tx: Expense): boolean {
  if (tx.transactionType === 'received') return false;
  const cls = resolveAdvanceClassification(tx);
  return cls !== 'employee_advance' && cls !== 'advance_refund';
}

/**
 * Build chronological financial statement for Personal or Office account
 * with Opening Balance, running balance per entry, receipts/expenditure breakdowns,
 * and Closing Balance.
 */
export function buildAccountStatement(
  allTransactions: Expense[],
  accountType: AccountType,
  startDate: string,
  endDate: string
): AccountStatement {
  const accountTxs = allTransactions.filter(t => t.type === accountType);

  let openingBalance = 0;
  const periodTxs: Expense[] = [];

  for (const tx of accountTxs) {
    const amt = Number(tx.amount) || 0;
    if (startDate && tx.date < startDate) {
      openingBalance += tx.transactionType === 'received' ? amt : -amt;
    } else if (!endDate || tx.date <= endDate) {
      periodTxs.push(tx);
    }
  }

  // Chronological ascending order for ledger running balance
  periodTxs.sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    const createdCmp = (a.createdAt || '').localeCompare(b.createdAt || '');
    if (createdCmp !== 0) return createdCmp;
    return a.id.localeCompare(b.id);
  });

  let running = openingBalance;
  let totalReceived = 0;
  let totalSpent = 0;
  let totalFinalCategoryExpense = 0;
  const receiptCatMap = new Map<string, { total: number; count: number }>();
  const expenseCatMap = new Map<string, { total: number; count: number }>();

  const entries: StatementEntry[] = periodTxs.map((tx) => {
    const amt = Number(tx.amount) || 0;
    const isReceived = tx.transactionType === 'received';
    const received = isReceived ? amt : 0;
    const spent = isReceived ? 0 : amt;

    running = running + received - spent;

    if (isReceived) {
      totalReceived += amt;
      const cur = receiptCatMap.get(tx.category) || { total: 0, count: 0 };
      cur.total += amt;
      cur.count += 1;
      receiptCatMap.set(tx.category, cur);
    } else {
      totalSpent += amt;
      if (isFinalExpenditureTransaction(tx)) {
        totalFinalCategoryExpense += amt;
        const cur = expenseCatMap.get(tx.category) || { total: 0, count: 0 };
        cur.total += amt;
        cur.count += 1;
        expenseCatMap.set(tx.category, cur);
      }
    }

    return {
      transaction: tx,
      received,
      spent,
      runningBalance: running,
    };
  });

  const receiptsByCategory = Array.from(receiptCatMap.entries())
    .map(([category, data]) => ({
      category,
      total: data.total,
      count: data.count,
    }))
    .sort((a, b) => b.total - a.total);

  const expensesByCategory = Array.from(expenseCatMap.entries())
    .map(([category, data]) => ({
      category,
      total: data.total,
      count: data.count,
      percentage: totalFinalCategoryExpense > 0 ? (data.total / totalFinalCategoryExpense) * 100 : 0,
    }))
    .sort((a, b) => b.total - a.total);

  return {
    accountType,
    startDate,
    endDate,
    openingBalance,
    entries,
    totalReceived,
    totalSpent,
    closingBalance: openingBalance + totalReceived - totalSpent,
    receiptsByCategory,
    expensesByCategory,
  };
}

/**
 * Aggregate final Money Spent transactions by category
 * (money received, unsettled advance payments, and refunds are never counted as final expenses).
 */
export function aggregateByCategory(
  transactions: Expense[]
): { category: string; total: number; count: number; percentage: number }[] {
  const map = new Map<string, { total: number; count: number }>();
  let grandTotal = 0;

  for (const tx of transactions) {
    if (!isFinalExpenditureTransaction(tx)) continue;
    const amt = Number(tx.amount) || 0;
    const current = map.get(tx.category) || { total: 0, count: 0 };
    current.total += amt;
    current.count += 1;
    map.set(tx.category, current);
    grandTotal += amt;
  }

  const result = Array.from(map.entries()).map(([category, data]) => ({
    category,
    total: data.total,
    count: data.count,
    percentage: grandTotal > 0 ? (data.total / grandTotal) * 100 : 0,
  }));

  return result.sort((a, b) => b.total - a.total);
}

/**
 * Calculate Advance Tracking & Reconciliation Summary without double-counting:
 * - Company Advances Received increase unadjusted advance (never treated as income)
 * - Employee Advances paid out are tracked separately until settled (never counted as final expenses)
 * - Actual Expenses & Advance Settlements reduce unadjusted advance once
 * - Advance Refunds returned to company reduce unadjusted advance without increasing Expenses Incurred
 */
export function calculateAdvanceReconciliation(
  allTransactions: Expense[],
  accountType: AccountType,
  startDate: string,
  endDate: string
): AdvanceReconciliationSummary {
  const accountTxs = allTransactions.filter((t) => t.type === accountType);

  let openingUnadjustedAdvance = 0;
  let advancesReceived = 0;
  let employeeAdvancesGiven = 0;
  let expensesIncurred = 0;
  let advancesSettled = 0;
  let refundsReturned = 0;
  let refundsRecovered = 0;
  let otherIncomeReceipts = 0;

  const partyMap = new Map<string, AdvancePartySummary>();
  const ensureParty = (rawParty?: string): AdvancePartySummary => {
    const name = rawParty?.trim() || 'Unspecified / General';
    const existing = partyMap.get(name);
    if (existing) return existing;
    const fresh: AdvancePartySummary = {
      partyName: name,
      advancesReceived: 0,
      employeeAdvancesGiven: 0,
      expensesIncurred: 0,
      advancesSettled: 0,
      refundsReturned: 0,
      refundsRecovered: 0,
      netUnadjusted: 0,
      transactionCount: 0,
    };
    partyMap.set(name, fresh);
    return fresh;
  };

  for (const tx of accountTxs) {
    const amt = Number(tx.amount) || 0;
    const cls = resolveAdvanceClassification(tx);

    if (startDate && tx.date < startDate) {
      if (cls === 'company_advance_received') {
        openingUnadjustedAdvance += amt;
      } else if (cls === 'actual_expense' || cls === 'advance_settlement') {
        openingUnadjustedAdvance -= amt;
      } else if (cls === 'advance_refund' && tx.transactionType === 'spent') {
        openingUnadjustedAdvance -= amt;
      }
      continue;
    }

    if (endDate && tx.date > endDate) {
      continue;
    }

    const hasParty = Boolean(tx.advancePartyName && tx.advancePartyName.trim());
    const shouldTrackParty =
      hasParty ||
      cls === 'company_advance_received' ||
      cls === 'employee_advance' ||
      cls === 'advance_settlement' ||
      cls === 'advance_refund';

    const party = shouldTrackParty ? ensureParty(tx.advancePartyName) : null;
    if (party) {
      party.transactionCount += 1;
    }

    if (cls === 'company_advance_received') {
      advancesReceived += amt;
      if (party) {
        party.advancesReceived += amt;
        party.netUnadjusted += amt;
      }
    } else if (cls === 'employee_advance') {
      employeeAdvancesGiven += amt;
      if (party) {
        party.employeeAdvancesGiven += amt;
        party.netUnadjusted += amt;
      }
    } else if (cls === 'actual_expense') {
      expensesIncurred += amt;
      if (party) {
        party.expensesIncurred += amt;
        party.netUnadjusted -= amt;
      }
    } else if (cls === 'advance_settlement') {
      advancesSettled += amt;
      if (party) {
        party.advancesSettled += amt;
        party.netUnadjusted -= amt;
      }
    } else if (cls === 'advance_refund') {
      if (tx.transactionType === 'spent') {
        refundsReturned += amt;
        if (party) {
          party.refundsReturned += amt;
          party.netUnadjusted -= amt;
        }
      } else {
        refundsRecovered += amt;
        if (party) {
          party.refundsRecovered += amt;
          party.netUnadjusted -= amt;
        }
      }
    } else if (tx.transactionType === 'received') {
      otherIncomeReceipts += amt;
    }
  }

  const totalRefunds = refundsReturned + refundsRecovered;
  const closingUnadjustedAdvance =
    openingUnadjustedAdvance +
    advancesReceived -
    expensesIncurred -
    advancesSettled -
    refundsReturned;

  const byParty = Array.from(partyMap.values()).sort(
    (a, b) => Math.abs(b.netUnadjusted) - Math.abs(a.netUnadjusted)
  );

  return {
    accountType,
    openingUnadjustedAdvance,
    advancesReceived,
    employeeAdvancesGiven,
    expensesIncurred,
    advancesSettled,
    refundsReturned,
    refundsRecovered,
    totalRefunds,
    otherIncomeReceipts,
    closingUnadjustedAdvance,
    byParty,
  };
}

/**
 * Date-wise expenditure summary across final expense records:
 * Daily breakdown, Total Spending Days, Average Daily Expenditure, and Highest Spending Day.
 */
export function calculateDateWiseSummary(
  transactions: Expense[],
  startDate?: string,
  endDate?: string
): DateWiseExpenditureSummary {
  const dayMap = new Map<string, DailyExpenditurePoint>();
  let totalSpent = 0;

  for (const tx of transactions) {
    if (startDate && tx.date < startDate) continue;
    if (endDate && tx.date > endDate) continue;
    if (!isFinalExpenditureTransaction(tx)) continue;

    const amt = Number(tx.amount) || 0;
    totalSpent += amt;
    const existing = dayMap.get(tx.date) || { date: tx.date, totalSpent: 0, count: 0 };
    existing.totalSpent += amt;
    existing.count += 1;
    dayMap.set(tx.date, existing);
  }

  const dailyBreakdown = Array.from(dayMap.values()).sort((a, b) => a.date.localeCompare(b.date));
  const spendingDaysCount = dailyBreakdown.length;
  const averageDailyExpenditure = spendingDaysCount > 0 ? totalSpent / spendingDaysCount : 0;

  let highestSpendingDay: DailyExpenditurePoint | null = null;
  for (const day of dailyBreakdown) {
    if (!highestSpendingDay || day.totalSpent > highestSpendingDay.totalSpent) {
      highestSpendingDay = day;
    }
  }

  return {
    totalSpent,
    spendingDaysCount,
    averageDailyExpenditure,
    highestSpendingDay,
    dailyBreakdown,
  };
}

/**
 * Apply unified Report Filters (Account, Date Range, Transaction Type, Category).
 */
export function applyReportFilters(
  transactions: Expense[],
  filters: ReportFilterOptions
): Expense[] {
  return transactions.filter((tx) => {
    if (filters.accountType && filters.accountType !== 'all' && tx.type !== filters.accountType) {
      return false;
    }
    if (filters.startDate && tx.date < filters.startDate) {
      return false;
    }
    if (filters.endDate && tx.date > filters.endDate) {
      return false;
    }
    if (
      filters.transactionType &&
      filters.transactionType !== 'all' &&
      tx.transactionType !== filters.transactionType
    ) {
      return false;
    }
    if (filters.category && filters.category !== 'all' && tx.category !== filters.category) {
      return false;
    }
    return true;
  });
}

/**
 * Aggregate monthly Money Received vs Money Spent trend for a specific account (or all if omitted).
 */
export function aggregateMonthlyTrend(
  transactions: Expense[],
  accountType?: AccountType,
  monthsCount: number = 6,
  referenceDate: Date = new Date()
): {
  monthKey: string; // YYYY-MM
  label: string; // "Jan 2026"
  received: number;
  spent: number;
  net: number;
}[] {
  const months: { monthKey: string; label: string; received: number; spent: number; net: number }[] = [];
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  for (let i = monthsCount - 1; i >= 0; i--) {
    const d = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - i, 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const key = `${y}-${m}`;
    const label = `${monthNames[d.getMonth()]} ${y}`;
    months.push({
      monthKey: key,
      label,
      received: 0,
      spent: 0,
      net: 0,
    });
  }

  const monthLookup = new Map(months.map(m => [m.monthKey, m]));

  for (const tx of transactions) {
    if (accountType && tx.type !== accountType) continue;
    const amt = Number(tx.amount) || 0;
    const txMonth = tx.date.substring(0, 7);
    const target = monthLookup.get(txMonth);
    if (target) {
      if (tx.transactionType === 'received') {
        target.received += amt;
      } else {
        target.spent += amt;
      }
      target.net = target.received - target.spent;
    }
  }

  return months;
}
