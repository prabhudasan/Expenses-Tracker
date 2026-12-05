import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  formatINR,
  calculateAccountSummary,
  buildAccountStatement,
  getDateRangeForFilter,
  aggregateByCategory,
  aggregateMonthlyTrend,
  resolveAdvanceClassification,
  isFinalExpenditureTransaction,
  calculateAdvanceReconciliation,
  calculateDateWiseSummary,
  applyReportFilters,
  formatDisplayDate,
  formatDisplayMonth,
  formatFinancialYearLabel,
  filterExpensesByAppMode,
} from './calculations.ts';
import {
  createInitialEntryDraft,
  hasEntryFormUserInput,
  validateEntryFormDraft,
  buildContinuousNextDraft,
  buildClearedDraft,
} from './entryFormHelpers.ts';
import {
  buildItemizedExportRows,
  buildItemizedCSVContent,
  buildStatementExportRows,
  buildStatementCSVContent,
  buildStatementWorkbook,
  buildGroupedExportRows,
  buildCSVContent,
  getStatementExportFileName,
  workbookToUint8Array,
  exportStatementToExcel,
  exportStatementToCSV,
  triggerPrintStatement,
} from './exportUtils.ts';
import {
  formatPdfINR,
  buildStatementPdfDocument,
  buildStatementPdfBytes,
  buildGroupedReportPdfBytes,
  buildRegisterPdfBytes,
} from './pdfExport.ts';
import {
  uint8ArrayToBase64,
  exportBinaryOrTextFile,
  NativeShareAdapter,
} from './nativeExport.ts';
import { Directory, Encoding } from '@capacitor/filesystem';
import {
  buildBackupExcelWorkbook,
  parseAndValidateExcelImport,
  parseExcelDateValue,
  parseAccountTypeValue,
} from './excelImport.ts';
import {
  normalizeExpenseRecord,
  normalizeUserName,
  normalizeAppMode,
  normalizeCompanyInfo,
  normalizeFinancialYearStartMonth,
  getEffectiveAppMode,
  auditAndFixDefaultCategories,
  storage,
  STORAGE_KEYS,
  DEFAULT_SETTINGS,
} from '../services/storage.ts';
import {
  sha256Hex,
  computeBackupDataHash,
  validateBackupPayload,
} from './backupValidation.ts';
import {
  resolveEffectiveTheme,
  resolveThemeColorMeta,
  applyThemeToDocument,
} from './theme.ts';
import { Expense, Category, CompanyInfo } from '../types/index.ts';

test('formatINR formats currency according to Indian Rupee standards including negative balances', () => {
  assert.equal(formatINR(125000), '₹1,25,000.00');
  assert.equal(formatINR(5000), '₹5,000.00');
  assert.equal(formatINR(1234567.89), '₹12,34,567.89');
  assert.equal(formatINR(50), '₹50.00');
  assert.equal(formatINR(0), '₹0.00');
  assert.equal(formatINR(null), '₹0.00');
  assert.equal(formatINR(125000, false), '1,25,000.00');
  assert.equal(formatINR(-5000), '-₹5,000.00');
});

test('getDateRangeForFilter calculates accurate date and Indian Financial Year boundaries', () => {
  const refDateNov = new Date(2026, 10, 8);
  const fyNov = getDateRangeForFilter('financial_year', undefined, refDateNov);
  assert.equal(fyNov.startDate, '2026-04-01');
  assert.equal(fyNov.endDate, '2027-03-31');

  const refDateFeb = new Date(2027, 1, 15);
  const fyFeb = getDateRangeForFilter('financial_year', undefined, refDateFeb);
  assert.equal(fyFeb.startDate, '2026-04-01');
  assert.equal(fyFeb.endDate, '2027-03-31');

  const todayRange = getDateRangeForFilter('today', undefined, refDateNov);
  assert.equal(todayRange.startDate, '2026-11-08');
  assert.equal(todayRange.endDate, '2026-11-08');

  const thisMonthRange = getDateRangeForFilter('this_month', undefined, refDateNov);
  assert.equal(thisMonthRange.startDate, '2026-11-01');
  assert.equal(thisMonthRange.endDate, '2026-11-30');
});

test('calculateAccountSummary enforces strict Personal vs Official isolation and Opening + Received - Spent balance', () => {
  const txs: Expense[] = [
    // Prior period Personal: +50,000 received, -10,000 spent => Opening = +40,000
    {
      id: 'p-old-1',
      date: '2026-10-05',
      transactionType: 'received',
      type: 'personal',
      category: 'Salary',
      description: 'Oct Salary',
      amount: 50000,
      paymentMode: 'UPI',
      createdAt: '2026-10-05T09:00:00Z',
      updatedAt: '2026-10-05T09:00:00Z',
    },
    {
      id: 'p-old-2',
      date: '2026-10-20',
      transactionType: 'spent',
      type: 'personal',
      category: 'Household',
      description: 'Oct Rent',
      amount: 10000,
      paymentMode: 'UPI',
      createdAt: '2026-10-20T09:00:00Z',
      updatedAt: '2026-10-20T09:00:00Z',
    },
    // Prior period Official: +5,000 advance, -7,000 spent => Opening = -2,000 (negative permitted)
    {
      id: 'o-old-1',
      date: '2026-10-10',
      transactionType: 'received',
      type: 'official',
      category: 'Company Advance',
      description: 'Oct Advance',
      amount: 5000,
      paymentMode: 'UPI',
      createdAt: '2026-10-10T09:00:00Z',
      updatedAt: '2026-10-10T09:00:00Z',
    },
    {
      id: 'o-old-2',
      date: '2026-10-25',
      transactionType: 'spent',
      type: 'official',
      category: 'Site Expenses',
      description: 'Oct Site Tools',
      amount: 7000,
      paymentMode: 'Cash',
      createdAt: '2026-10-25T09:00:00Z',
      updatedAt: '2026-10-25T09:00:00Z',
    },
    // Current period (Nov 2026) Personal
    {
      id: 'p-nov-1',
      date: '2026-11-01',
      transactionType: 'received',
      type: 'personal',
      category: 'Salary',
      description: 'Nov Salary',
      amount: 60000,
      paymentMode: 'UPI',
      createdAt: '2026-11-01T10:00:00Z',
      updatedAt: '2026-11-01T10:00:00Z',
    },
    {
      id: 'p-nov-2',
      date: '2026-11-02',
      transactionType: 'received',
      type: 'personal',
      category: 'Other Receipts',
      description: 'Cash Refund',
      amount: 2000,
      paymentMode: 'Cash',
      createdAt: '2026-11-02T10:00:00Z',
      updatedAt: '2026-11-02T10:00:00Z',
    },
    {
      id: 'p-nov-3',
      date: '2026-11-05',
      transactionType: 'spent',
      type: 'personal',
      category: 'Food',
      description: 'Groceries',
      amount: 3500,
      paymentMode: 'UPI',
      createdAt: '2026-11-05T10:00:00Z',
      updatedAt: '2026-11-05T10:00:00Z',
    },
    {
      id: 'p-nov-4',
      date: '2026-11-06',
      transactionType: 'spent',
      type: 'personal',
      category: 'Travel',
      description: 'Auto',
      amount: 500,
      paymentMode: 'Cash',
      createdAt: '2026-11-06T10:00:00Z',
      updatedAt: '2026-11-06T10:00:00Z',
    },
    // Current period (Nov 2026) Official
    {
      id: 'o-nov-1',
      date: '2026-11-03',
      transactionType: 'received',
      type: 'official',
      category: 'Company Advance',
      description: 'Nov Imprest',
      amount: 15000,
      paymentMode: 'UPI',
      createdAt: '2026-11-03T10:00:00Z',
      updatedAt: '2026-11-03T10:00:00Z',
    },
    {
      id: 'o-nov-2',
      date: '2026-11-07',
      transactionType: 'spent',
      type: 'official',
      category: 'Material Purchase',
      description: 'Cement',
      amount: 4200,
      paymentMode: 'Cash',
      createdAt: '2026-11-07T10:00:00Z',
      updatedAt: '2026-11-07T10:00:00Z',
    },
  ];

  const novRange = { startDate: '2026-11-01', endDate: '2026-11-30' };
  const personalSummary = calculateAccountSummary(txs, 'personal', novRange);
  assert.equal(personalSummary.openingBalance, 40000);
  assert.equal(personalSummary.totalReceived, 62000);
  assert.equal(personalSummary.totalSpent, 4000);
  assert.equal(personalSummary.closingBalance, 98000);
  assert.equal(personalSummary.receivedCount, 2);
  assert.equal(personalSummary.spentCount, 2);

  const officialSummary = calculateAccountSummary(txs, 'official', novRange);
  assert.equal(officialSummary.openingBalance, -2000);
  assert.equal(officialSummary.totalReceived, 15000);
  assert.equal(officialSummary.totalSpent, 4200);
  assert.equal(officialSummary.closingBalance, 8800);
});

test('buildAccountStatement produces chronological ledger with running balances and category breakdowns', () => {
  const txs: Expense[] = [
    {
      id: '1',
      date: '2026-10-30',
      transactionType: 'received',
      type: 'official',
      category: 'Company Advance',
      description: 'Prior Advance',
      amount: 10000,
      paymentMode: 'UPI',
      createdAt: '2026-10-30T10:00:00Z',
      updatedAt: '2026-10-30T10:00:00Z',
    },
    {
      id: '2',
      date: '2026-11-05',
      transactionType: 'spent',
      type: 'official',
      category: 'Fuel',
      description: 'Diesel',
      amount: 12000, // causes running balance to dip to -2,000
      paymentMode: 'UPI',
      createdAt: '2026-11-05T10:00:00Z',
      updatedAt: '2026-11-05T10:00:00Z',
    },
    {
      id: '3',
      date: '2026-11-10',
      transactionType: 'received',
      type: 'official',
      category: 'Company Advance',
      description: 'Top-up Advance',
      amount: 15000,
      paymentMode: 'UPI',
      createdAt: '2026-11-10T10:00:00Z',
      updatedAt: '2026-11-10T10:00:00Z',
    },
    {
      id: '4',
      date: '2026-11-10',
      transactionType: 'spent',
      type: 'official',
      category: 'Site Expenses',
      description: 'Site Lunch',
      amount: 3000,
      paymentMode: 'Cash',
      createdAt: '2026-11-10T15:00:00Z',
      updatedAt: '2026-11-10T15:00:00Z',
    },
    {
      id: '5',
      date: '2026-11-08',
      transactionType: 'received',
      type: 'personal',
      category: 'Salary',
      description: 'Personal Salary (must not appear in Official Statement)',
      amount: 80000,
      paymentMode: 'UPI',
      createdAt: '2026-11-08T10:00:00Z',
      updatedAt: '2026-11-08T10:00:00Z',
    },
  ];

  const stmt = buildAccountStatement(txs, 'official', '2026-11-01', '2026-11-30');
  assert.equal(stmt.openingBalance, 10000);
  assert.equal(stmt.entries.length, 3);
  assert.equal(stmt.entries[0].transaction.id, '2');
  assert.equal(stmt.entries[0].runningBalance, -2000); // negative balance preserved
  assert.equal(stmt.entries[1].transaction.id, '3');
  assert.equal(stmt.entries[1].runningBalance, 13000);
  assert.equal(stmt.entries[2].transaction.id, '4');
  assert.equal(stmt.entries[2].runningBalance, 10000);
  assert.equal(stmt.totalReceived, 15000);
  assert.equal(stmt.totalSpent, 15000);
  assert.equal(stmt.closingBalance, 10000);
  assert.equal(stmt.expensesByCategory.length, 2);
  assert.equal(stmt.expensesByCategory[0].category, 'Fuel');
  assert.equal(stmt.expensesByCategory[0].percentage, 80);

  const exportRows = buildStatementExportRows(stmt);
  assert.equal(exportRows.length, 5); // Opening + 3 entries + Closing
  assert.equal(exportRows[0]['Transaction Type'], 'OPENING ADVANCE BALANCE');
  assert.equal(exportRows[0]['Running Balance (INR)'], 10000);
  assert.equal(exportRows[4]['Transaction Type'], 'CLOSING UNSETTLED ADVANCE BALANCE');
  assert.equal(exportRows[4]['Running Balance (INR)'], 10000);
});

test('aggregateByCategory excludes Money Received and aggregateMonthlyTrend computes received vs spent per account', () => {
  const txs: Expense[] = [
    {
      id: '1',
      date: '2026-11-01',
      transactionType: 'received',
      type: 'personal',
      category: 'Salary',
      description: 'Salary',
      amount: 50000,
      paymentMode: 'UPI',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: '2',
      date: '2026-11-02',
      transactionType: 'spent',
      type: 'personal',
      category: 'Food',
      description: 'Groceries',
      amount: 600,
      paymentMode: 'Cash',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: '3',
      date: '2026-11-03',
      transactionType: 'spent',
      type: 'personal',
      category: 'Fuel',
      description: 'Petrol',
      amount: 400,
      paymentMode: 'UPI',
      createdAt: '',
      updatedAt: '',
    },
  ];

  // Money Received must NOT be counted as an expense
  const catAgg = aggregateByCategory(txs);
  assert.equal(catAgg.length, 2);
  assert.equal(catAgg.some(c => c.category === 'Salary'), false);
  assert.equal(catAgg[0].category, 'Food');
  assert.equal(catAgg[0].percentage, 60);

  const trend = aggregateMonthlyTrend(txs, 'personal', 6, new Date(2026, 10, 8));
  assert.equal(trend.length, 6);
  const novBucket = trend[trend.length - 1];
  assert.equal(novBucket.monthKey, '2026-11');
  assert.equal(novBucket.received, 50000);
  assert.equal(novBucket.spent, 1000);
  assert.equal(novBucket.net, 49000);
});

test('buildItemizedExportRows separates Total Received, Total Spent, and Net Balance accurately', () => {
  const txs: Expense[] = [
    {
      id: '1',
      date: '2026-11-01',
      transactionType: 'received',
      type: 'personal',
      category: 'Salary',
      description: 'Salary Credit',
      amount: 5000,
      paymentMode: 'UPI',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: '2',
      date: '2026-11-02',
      transactionType: 'spent',
      type: 'official',
      category: 'Travel & Conveyance',
      description: 'Cab fare',
      amount: 1250,
      paymentMode: 'Cash',
      createdAt: '',
      updatedAt: '',
    },
  ];

  const { rows, totalReceived, totalSpent, netBalance } = buildItemizedExportRows(txs);
  assert.equal(totalReceived, 5000);
  assert.equal(totalSpent, 1250);
  assert.equal(netBalance, 3750);
  assert.equal(rows.length, 5);
  assert.equal(rows[0]['Transaction Type'], 'Money Received');
  assert.equal(rows[0]['Account Type'], 'Personal');
  assert.equal(rows[2]['Date'], 'TOTAL RECEIVED');
  assert.equal(rows[2]['Amount (INR)'], 5000);
  assert.equal(rows[3]['Date'], 'TOTAL SPENT');
  assert.equal(rows[3]['Amount (INR)'], 1250);
  assert.equal(rows[4]['Date'], 'NET BALANCE');
  assert.equal(rows[4]['Amount (INR)'], 3750);

  assert.equal('Remarks' in rows[0], false);

  const csv = buildCSVContent(
    ['Date', 'Transaction Type', 'Account Type', 'Category', 'Description', 'Amount (INR)'],
    rows.map(r => [
      r['Date'],
      r['Transaction Type'],
      r['Account Type'],
      r['Category'],
      r['Description'],
      r['Amount (INR)'],
    ])
  );
  assert.equal(rows[0]['Date'], '01-11-2026');
  assert.match(csv, /"TOTAL RECEIVED","","","","Received Entries: 1",5000/);

  const itemizedCsv = buildItemizedCSVContent(txs);
  assert.equal(itemizedCsv.split('\r\n')[0].includes('Remarks'), false);

  const grouped = buildGroupedExportRows({
    title: 'Monthly Expenses',
    dateRangeText: '2026-11-01 to 2026-11-30',
    columns: [
      { key: 'month', header: 'Month' },
      { key: 'count', header: 'Records' },
      { key: 'total', header: 'Monthly Total (INR)' },
    ],
    rows: [{ month: '2026-11', count: 2, total: 1000 }],
    totalRow: { month: 'TOTAL', count: 2, total: 1000 },
  });
  assert.equal(grouped.length, 2);
  assert.equal(grouped[1]['Month'], 'TOTAL');
});

test('v4 migration preserves existing expenses as Money Spent without inventing receipts and restores backups cleanly', async () => {
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => { store.clear(); },
  };

  (globalThis as any).window = {};
  (globalThis as any).localStorage = mockLocalStorage;

  try {
    // 1. Fresh launch starts empty with received & spent default categories
    await storage.initDatabase();
    assert.equal(storage.getExpenses().length, 0);
    const cats = storage.getCategories();
    assert.equal(cats.some(c => c.type === 'personal' && c.transactionType === 'received' && c.name === 'Salary'), true);
    assert.equal(cats.some(c => c.type === 'official' && c.transactionType === 'received' && c.name === 'Company Advance'), true);

    // 2. Existing v2/v3 installation with existing Personal & Official expenses (no transactionType field)
    store.clear();
    const legacyExpenses = [
      {
        id: 'exp-legacy-1',
        date: '2026-10-12',
        type: 'official',
        category: 'Site Expenses',
        description: 'Existing Official Expense',
        amount: 4500,
        paymentMode: 'Cash',
        remarks: 'Keep me',
        createdAt: '2026-10-12T08:00:00Z',
        updatedAt: '2026-10-12T08:00:00Z',
      },
      {
        id: 'exp-legacy-2',
        date: '2026-10-13',
        type: 'personal',
        category: 'Food',
        description: 'Existing Personal Expense',
        amount: 950,
        paymentMode: 'UPI',
        createdAt: '2026-10-13T08:00:00Z',
        updatedAt: '2026-10-13T08:00:00Z',
      },
    ];
    const legacyCategories = [
      { id: 'cat-1', name: 'Food', type: 'personal', isDefault: true },
      { id: 'cat-2', name: 'Site Expenses', type: 'official', isDefault: true },
    ];
    store.set(STORAGE_KEYS.INITIALIZED, 'true');
    store.set(STORAGE_KEYS.MIGRATED_V2, 'true');
    store.set(STORAGE_KEYS.DEMO_CLEANED_V3, 'true');
    store.set(STORAGE_KEYS.EXPENSES, JSON.stringify(legacyExpenses));
    store.set(STORAGE_KEYS.CATEGORIES, JSON.stringify(legacyCategories));

    await storage.initDatabase();

    // Verify existing records migrated to transactionType: 'spent' and NO fake receipts invented
    const migratedExpenses = storage.getExpenses();
    assert.equal(migratedExpenses.length, 2);
    assert.equal(migratedExpenses[0].transactionType, 'spent');
    assert.equal(migratedExpenses[1].transactionType, 'spent');
    assert.equal(migratedExpenses.filter(e => e.transactionType === 'received').length, 0);

    // Verify legacy categories got transactionType: 'spent' AND received defaults were appended
    const migratedCats = storage.getCategories();
    assert.equal(migratedCats.some(c => c.name === 'Food' && c.transactionType === 'spent'), true);
    assert.equal(migratedCats.some(c => c.name === 'Salary' && c.transactionType === 'received'), true);
    assert.equal(migratedCats.some(c => c.name === 'Company Advance' && c.transactionType === 'received'), true);

    // 3. Save a Money Received transaction & backup/restore both received + spent
    storage.saveExpense({
      date: '2026-11-01',
      transactionType: 'received',
      type: 'official',
      category: 'Company Advance',
      description: 'Site Advance Transfer',
      amount: 20000,
      paymentMode: 'UPI',
    });

    const backupJson = storage.createBackupDump();
    const parsedBackup = JSON.parse(backupJson);
    assert.equal(parsedBackup.expenses.length, 3);
    assert.equal(parsedBackup.expenses.filter((e: any) => e.transactionType === 'received').length, 1);

    store.clear();
    const restoreRes = storage.restoreBackup(backupJson);
    assert.equal(restoreRes.success, true);
    assert.equal(restoreRes.count, 3);
    assert.equal(storage.getExpenses().filter(e => e.transactionType === 'received').length, 1);
    assert.equal(storage.getExpenses().filter(e => e.transactionType === 'spent').length, 2);

    // Also verify normalizeExpenseRecord directly & historical remarks preservation across edits
    const normalized = normalizeExpenseRecord(legacyExpenses[0]);
    assert.equal(normalized.transactionType, 'spent');
    assert.equal(normalized.amount, 4500);
    assert.equal(normalized.remarks, 'Keep me');

    const editedLegacy = storage.saveExpense({
      id: 'exp-legacy-1',
      date: '2026-10-12',
      transactionType: 'spent',
      type: 'official',
      category: 'Site Expenses',
      description: 'Updated Official Description',
      amount: 4600,
    });
    assert.equal(editedLegacy.description, 'Updated Official Description');
    assert.equal(editedLegacy.remarks, 'Keep me');
  } finally {
    delete (globalThis as any).window;
    delete (globalThis as any).localStorage;
  }
});

test('Excel backup export and import support full Personal/Official transfer, duplicate prevention, merge mode, validation, and rollback', async () => {
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => { store.clear(); },
  };

  (globalThis as any).window = {};
  (globalThis as any).localStorage = mockLocalStorage;

  try {
    // 1. Create source phone records (Personal & Official, Money Received & Money Spent, UPI & Cash)
    await storage.initDatabase();
    const pSalary = storage.saveExpense({
      id: 'tx_personal_sal_1',
      date: '2026-11-01',
      transactionType: 'received',
      type: 'personal',
      category: 'Salary',
      description: 'November Salary',
      amount: 75000,
      paymentMode: 'UPI',
      remarks: 'HDFC NEFT',
    });
    const pGroceries = storage.saveExpense({
      id: 'tx_personal_exp_1',
      date: '2026-11-03',
      transactionType: 'spent',
      type: 'personal',
      category: 'Food',
      description: 'Weekly groceries',
      amount: 2450,
      paymentMode: 'Cash',
    });
    const oAdvance = storage.saveExpense({
      id: 'tx_official_adv_1',
      date: '2026-11-02',
      transactionType: 'received',
      type: 'official',
      category: 'Company Advance',
      description: 'Site Travel Imprest',
      amount: 15000,
      paymentMode: 'UPI',
    });
    const oHotel = storage.saveExpense({
      id: 'tx_official_exp_1',
      date: '2026-11-04',
      transactionType: 'spent',
      type: 'official',
      category: 'Travel & Conveyance',
      description: 'Client visit cab & stay',
      amount: 3800,
      paymentMode: 'UPI',
      remarks: 'Bill attached',
    });
    storage.addCategory('Project Bonus', 'personal', 'received');

    const sourceExpenses = [pSalary, pGroceries, oAdvance, oHotel];
    const sourceCategories = storage.getCategories();

    // Export workbook and serialize to Uint8Array (.xlsx binary)
    const wb = buildBackupExcelWorkbook(sourceExpenses, sourceCategories, DEFAULT_SETTINGS);
    assert.deepEqual(wb.SheetNames, ['Transactions', 'Account Summary', 'Categories', 'Settings']);
    const xlsxBytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    // Verify both new "Office" and legacy "Official" labels map cleanly to internal account type 'official'
    assert.equal(parseAccountTypeValue('Office'), 'official');
    assert.equal(parseAccountTypeValue('Official'), 'official');

    // 2. Preview & Validate Workbook on target phone
    store.clear();
    await storage.initDatabase();
    assert.equal(storage.getExpenses().length, 0);

    const preview1 = parseAndValidateExcelImport(xlsxBytes, storage.getExpenses());
    assert.equal(preview1.isValidWorkbook, true);
    assert.equal(preview1.totalFound, 4);
    assert.equal(preview1.personalCount, 2);
    assert.equal(preview1.officialCount, 2);
    assert.equal(preview1.receivedCount, 2);
    assert.equal(preview1.spentCount, 2);
    assert.equal(preview1.newCount, 4);
    assert.equal(preview1.duplicateCount, 0);
    assert.equal(preview1.invalidCount, 0);

    const commit1 = storage.commitExcelImport(preview1);
    assert.equal(commit1.success, true);
    assert.equal(commit1.importedCount, 4);
    assert.equal(commit1.skippedDuplicatesCount, 0);
    assert.equal(commit1.rejectedInvalidCount, 0);

    const importedExpenses = storage.getExpenses();
    assert.equal(importedExpenses.length, 4);
    const allTimeRange = { startDate: '', endDate: '' };
    const personalBal = calculateAccountSummary(importedExpenses, 'personal', allTimeRange);
    assert.equal(personalBal.totalReceived, 75000);
    assert.equal(personalBal.totalSpent, 2450);
    assert.equal(personalBal.closingBalance, 72550);

    const officialBal = calculateAccountSummary(importedExpenses, 'official', allTimeRange);
    assert.equal(officialBal.totalReceived, 15000);
    assert.equal(officialBal.totalSpent, 3800);
    assert.equal(officialBal.closingBalance, 11200);
    assert.equal(storage.getCategories().some(c => c.name === 'Project Bonus' && c.transactionType === 'received'), true);

    // 3. Re-import the exact same .xlsx file twice -> 0 duplicates added, existing untouched
    const preview2 = parseAndValidateExcelImport(xlsxBytes, storage.getExpenses());
    assert.equal(preview2.isValidWorkbook, true);
    assert.equal(preview2.newCount, 0);
    assert.equal(preview2.duplicateCount, 4);
    const commit2 = storage.commitExcelImport(preview2);
    assert.equal(commit2.success, true);
    assert.equal(commit2.importedCount, 0);
    assert.equal(commit2.skippedDuplicatesCount, 4);
    assert.equal(storage.getExpenses().length, 4);

    // 4. Merge Mode with pre-existing transaction on target device + 1 new + 1 duplicate
    store.clear();
    await storage.initDatabase();
    const existingTargetTx = storage.saveExpense({
      id: 'tx_existing_target_99',
      date: '2026-11-05',
      transactionType: 'spent',
      type: 'personal',
      category: 'Food',
      description: 'Existing Phone Entry',
      amount: 500,
      paymentMode: 'Cash',
    });
    storage.saveExpense({
      id: 'tx_personal_sal_1', // collides with Excel row
      date: '2026-11-01',
      transactionType: 'received',
      type: 'personal',
      category: 'Salary',
      description: 'Existing Salary Copy (must NOT be overwritten)',
      amount: 70000, // intentionally different to prove no overwrite
      paymentMode: 'UPI',
    });

    const previewMerge = parseAndValidateExcelImport(xlsxBytes, storage.getExpenses());
    assert.equal(previewMerge.newCount, 3);
    assert.equal(previewMerge.duplicateCount, 1);

    const commitMerge = storage.commitExcelImport(previewMerge);
    assert.equal(commitMerge.success, true);
    assert.equal(commitMerge.importedCount, 3);
    assert.equal(commitMerge.skippedDuplicatesCount, 1);

    const mergedList = storage.getExpenses();
    assert.equal(mergedList.length, 5);
    assert.equal(mergedList.find(e => e.id === existingTargetTx.id)?.description, 'Existing Phone Entry');
    assert.equal(mergedList.find(e => e.id === 'tx_personal_sal_1')?.amount, 70000); // untouched!

    // 5. Invalid workbook missing required columns
    const badColWb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      badColWb,
      XLSX.utils.json_to_sheet([{ Date: '2026-11-01', Amount: 100 }]),
      'Transactions'
    );
    const badColBytes = XLSX.write(badColWb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const badColPreview = parseAndValidateExcelImport(badColBytes, []);
    assert.equal(badColPreview.isValidWorkbook, false);
    assert.match(badColPreview.workbookError || '', /Missing required column/i);

    // 6. Mixed valid & invalid rows (missing ID, invalid date, negative amount, intra-file duplicate, Excel numeric date, DD-MM-YYYY)
    assert.equal(parseExcelDateValue(46334), '2026-11-08');
    assert.equal(parseExcelDateValue('08-11-2026'), '2026-11-08');
    const mixedWb = XLSX.utils.book_new();
    const mixedRows = [
      ['Transaction ID', 'Transaction Type', 'Account Type', 'Date', 'Category', 'Description', 'Amount'],
      ['tx_valid_serial_1', 'Money Spent', 'Personal', 46334, 'Food', 'Valid Excel Serial Date', 250],
      ['tx_valid_ddmmyyyy', 'Money Received', 'Office', '15-11-2026', 'Company Advance', 'Valid DD-MM-YYYY Date', 1000],
      ['', 'Money Spent', 'Personal', '2026-11-08', 'Food', 'Missing ID Row', 100],
      ['tx_bad_date', 'Money Spent', 'Personal', '2026-02-30', 'Food', 'Bad Calendar Date', 100],
      ['tx_neg_amt', 'Money Spent', 'Office', '2026-11-08', 'Fuel', 'Zero Amount', 0],
      ['tx_valid_serial_1', 'Money Spent', 'Personal', '2026-11-08', 'Food', 'Intra-file Duplicate ID', 250],
    ];
    assert.equal(
      XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets['Transactions']).some((r) => 'Remarks' in r),
      false
    );
    XLSX.utils.book_append_sheet(mixedWb, XLSX.utils.aoa_to_sheet(mixedRows), 'Transactions');
    const mixedBytes = XLSX.write(mixedWb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const mixedPreview = parseAndValidateExcelImport(mixedBytes, []);
    assert.equal(mixedPreview.isValidWorkbook, true);
    assert.equal(mixedPreview.totalFound, 6);
    assert.equal(mixedPreview.newCount, 2);
    assert.equal(mixedPreview.duplicateCount, 1);
    assert.equal(mixedPreview.invalidCount, 3);
    assert.equal(mixedPreview.validNewTransactions[0].date, '2026-11-08');
    assert.equal(mixedPreview.validNewTransactions[1].date, '2026-11-15');
    assert.equal(mixedPreview.validNewTransactions[1].type, 'official');
    assert.match(mixedPreview.invalidRows[0].reason, /Missing Transaction ID/);

    // 7. Interrupted import rollback verification
    const beforeRollbackExpenses = localStorage.getItem(STORAGE_KEYS.EXPENSES);
    const beforeRollbackCats = localStorage.getItem(STORAGE_KEYS.CATEGORIES);
    const failedCommit = storage.commitExcelImport(mixedPreview, { simulateWriteError: true });
    assert.equal(failedCommit.success, false);
    assert.equal(failedCommit.rolledBack, true);
    assert.equal(localStorage.getItem(STORAGE_KEYS.EXPENSES), beforeRollbackExpenses);
    assert.equal(localStorage.getItem(STORAGE_KEYS.CATEGORIES), beforeRollbackCats);
  } finally {
    delete (globalThis as any).window;
    delete (globalThis as any).localStorage;
  }
});

test('Dark Mode toggle defaults to Light Mode, normalizes legacy system preference, persists across restarts/backups, and preserves transaction data', async () => {
  // 1. Resolution logic (Light Mode default, Dark Mode explicit)
  assert.equal(resolveEffectiveTheme('light'), 'light');
  assert.equal(resolveEffectiveTheme('dark'), 'dark');
  assert.equal(resolveEffectiveTheme(undefined), 'light');

  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => { store.clear(); },
  };

  (globalThis as any).window = {};
  (globalThis as any).localStorage = mockLocalStorage;

  try {
    await storage.initDatabase();
    assert.equal(storage.getSettings().theme, 'light');

    // Legacy 'system' preference stored before update normalizes safely to Light Mode default
    store.set(STORAGE_KEYS.SETTINGS, JSON.stringify({ ...DEFAULT_SETTINGS, theme: 'system' }));
    assert.equal(storage.getSettings().theme, 'light');

    // Add real Personal + Official transactions before toggling Dark Mode
    const tx1 = storage.saveExpense({
      date: '2026-11-10',
      transactionType: 'received',
      type: 'personal',
      category: 'Salary',
      description: 'Monthly Salary',
      amount: 55000,
      paymentMode: 'UPI',
    });
    const tx2 = storage.saveExpense({
      date: '2026-11-11',
      transactionType: 'spent',
      type: 'official',
      category: 'Fuel',
      description: 'Diesel',
      amount: 1800,
      paymentMode: 'Cash',
    });

    // Enable Dark Mode and verify transaction preservation
    storage.saveSettings({ theme: 'dark' });
    assert.equal(storage.getSettings().theme, 'dark');
    assert.equal(storage.getExpenses().length, 2);

    // Simulate app reopen / APK upgrade initDatabase call
    await storage.initDatabase();
    assert.equal(storage.getSettings().theme, 'dark');
    assert.equal(storage.getExpenses().find(e => e.id === tx1.id)?.amount, 55000);
    assert.equal(storage.getExpenses().find(e => e.id === tx2.id)?.amount, 1800);

    // Verify Dark Mode preference persists across local JSON backup/restore
    const dump = storage.createBackupDump();
    store.clear();
    const restoreRes = storage.restoreBackup(dump);
    assert.equal(restoreRes.success, true);
    assert.equal(storage.getSettings().theme, 'dark');
    assert.equal(storage.getExpenses().length, 2);

    // Toggle back to Light Mode and verify balances remain exact
    storage.saveSettings({ theme: 'light' });
    assert.equal(storage.getSettings().theme, 'light');
    const summaryPersonal = calculateAccountSummary(storage.getExpenses(), 'personal', { startDate: '', endDate: '' });
    assert.equal(summaryPersonal.closingBalance, 55000);
    const summaryOfficial = calculateAccountSummary(storage.getExpenses(), 'official', { startDate: '', endDate: '' });
    assert.equal(summaryOfficial.closingBalance, -1800);
  } finally {
    delete (globalThis as any).window;
    delete (globalThis as any).localStorage;
  }
});

test('v5 category mapping audit fixes misclassified defaults while preserving user categories and historical records', async () => {
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => { store.clear(); },
  };
  (globalThis as any).window = {};
  (globalThis as any).localStorage = mockLocalStorage;

  try {
    const misconfiguredCategories: Category[] = [
      { id: 'cat-r-p-1', name: 'Salary', type: 'official', transactionType: 'spent', isDefault: true },
      { id: 'cat-r-o-1', name: 'Company Advance', type: 'personal', transactionType: 'spent', isDefault: true },
      { id: 'cat-custom-user', name: 'Client Dinner Bonus', type: 'official', transactionType: 'received', isDefault: false },
    ];
    const historicalTx: Expense = {
      id: 'tx-hist-1',
      date: '2026-10-01',
      transactionType: 'spent',
      type: 'personal',
      category: 'Food',
      description: 'Historical record',
      amount: 320,
      paymentMode: 'UPI',
      createdAt: '2026-10-01T10:00:00Z',
      updatedAt: '2026-10-01T10:00:00Z',
    };

    store.set(STORAGE_KEYS.INITIALIZED, 'true');
    store.set(STORAGE_KEYS.MIGRATED_V2, 'true');
    store.set(STORAGE_KEYS.DEMO_CLEANED_V3, 'true');
    store.set(STORAGE_KEYS.MIGRATED_V4, 'true');
    store.set(STORAGE_KEYS.CATEGORIES, JSON.stringify(misconfiguredCategories));
    store.set(STORAGE_KEYS.EXPENSES, JSON.stringify([historicalTx]));

    await storage.initDatabase();

    const audited = storage.getCategories();
    const salaryCat = audited.find((c) => c.id === 'cat-r-p-1');
    const advanceCat = audited.find((c) => c.id === 'cat-r-o-1');
    const customCat = audited.find((c) => c.id === 'cat-custom-user');

    assert.equal(salaryCat?.type, 'personal');
    assert.equal(salaryCat?.transactionType, 'received');
    assert.equal(advanceCat?.type, 'official');
    assert.equal(advanceCat?.transactionType, 'received');
    assert.equal(customCat?.name, 'Client Dinner Bonus');
    assert.equal(customCat?.type, 'official');
    assert.equal(storage.getExpenses().length, 1);
    assert.equal(storage.getExpenses()[0].id, 'tx-hist-1');
  } finally {
    delete (globalThis as any).window;
    delete (globalThis as any).localStorage;
  }
});

test('local backup payload validation, SHA-256 deduplication, and pre-restore safety snapshot work offline', async () => {
  const hash1 = sha256Hex('expense-manager-test');
  assert.equal(hash1.length, 64);

  const baseData = {
    expenses: [
      {
        id: 'tx-1',
        date: '2026-11-10',
        transactionType: 'received' as const,
        type: 'personal' as const,
        category: 'Salary',
        description: 'Nov Salary',
        amount: 60000,
        paymentMode: 'UPI',
        createdAt: '2026-11-10T09:00:00Z',
        updatedAt: '2026-11-10T09:00:00Z',
      },
    ],
    categories: [],
    paymentModes: [],
    settings: DEFAULT_SETTINGS,
  };
  const dataHashA = computeBackupDataHash(baseData);
  const dataHashB = computeBackupDataHash(baseData);
  assert.equal(dataHashA, dataHashB);

  const validCheck = validateBackupPayload(
    JSON.stringify({ version: '3.1', expenses: baseData.expenses, categories: [] })
  );
  assert.equal(validCheck.valid, true);
  assert.equal(validCheck.summary?.totalCount, 1);
  assert.equal(validCheck.summary?.personalCount, 1);
  assert.equal(validCheck.summary?.receivedCount, 1);

  assert.equal(validateBackupPayload('').valid, false);
  assert.equal(validateBackupPayload('{bad json').valid, false);
  assert.equal(validateBackupPayload(JSON.stringify({ expenses: 'not-array' })).valid, false);

  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => { store.clear(); },
  };
  (globalThis as any).window = {};
  (globalThis as any).localStorage = mockLocalStorage;

  try {
    await storage.initDatabase();
    storage.saveExpense({
      id: 'tx_local_p1',
      date: '2026-11-12',
      transactionType: 'received',
      type: 'personal',
      category: 'Salary',
      description: 'Salary Transfer',
      amount: 80000,
      paymentMode: 'UPI',
    });
    storage.saveExpense({
      id: 'tx_local_o1',
      date: '2026-11-13',
      transactionType: 'spent',
      type: 'official',
      category: 'Fuel',
      description: 'Site Diesel',
      amount: 2500,
      paymentMode: 'Cash',
    });

    const dump = storage.createBackupDump();
    storage.saveExpense({
      id: 'temp_before_restore',
      date: '2026-11-17',
      transactionType: 'spent',
      type: 'personal',
      category: 'Food',
      description: 'Local entry before restore',
      amount: 100,
      paymentMode: 'Cash',
    });

    storage.createPreRestoreSafetySnapshot();
    assert.ok(localStorage.getItem(STORAGE_KEYS.PRE_RESTORE_SAFETY_BACKUP));

    const restoreRes = storage.restoreBackup(dump);
    assert.equal(restoreRes.success, true);
    assert.equal(restoreRes.count, 2);
    const restoredExpenses = storage.getExpenses();
    assert.equal(restoredExpenses.some((e) => e.id === 'tx_local_p1' && e.type === 'personal'), true);
    assert.equal(restoredExpenses.some((e) => e.id === 'tx_local_o1' && e.type === 'official'), true);
  } finally {
    delete (globalThis as any).window;
    delete (globalThis as any).localStorage;
  }
});

test('personalized userName setup trims spaces, rejects empty values, preserves records on edit, and protects other device profiles on restore', async () => {
  assert.equal(normalizeUserName('   '), undefined);
  assert.equal(normalizeUserName(''), undefined);
  assert.equal(normalizeUserName(null), undefined);
  assert.equal(normalizeUserName('  Aarav Sharma  '), 'Aarav Sharma');

  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => { store.clear(); },
  };
  (globalThis as any).window = {};
  (globalThis as any).localStorage = mockLocalStorage;

  try {
    // 1. Fresh install has no predefined or hardcoded userName
    await storage.initDatabase();
    assert.equal(storage.getSettings().userName, undefined);

    // 2. Reject empty/whitespace save, accept trimmed name
    storage.saveSettings({ userName: '   ' });
    assert.equal(storage.getSettings().userName, undefined);

    storage.saveSettings({ userName: '  Karthik Nair  ' });
    assert.equal(storage.getSettings().userName, 'Karthik Nair');

    // Add real transactions before editing name
    storage.saveExpense({
      id: 'tx_user_1',
      date: '2026-11-15',
      transactionType: 'received',
      type: 'personal',
      category: 'Salary',
      description: 'Monthly Salary',
      amount: 90000,
      paymentMode: 'UPI',
    });

    // 3. Reopen / migrate preserves saved userName & never overwrites it
    await storage.initDatabase();
    assert.equal(storage.getSettings().userName, 'Karthik Nair');

    // 4. Editing name in Settings preserves existing transactions & balances
    storage.saveSettings({ userName: '  Karthik K. Nair  ' });
    assert.equal(storage.getSettings().userName, 'Karthik K. Nair');
    assert.equal(storage.getExpenses().length, 1);
    const personalSummary = calculateAccountSummary(storage.getExpenses(), 'personal', { startDate: '', endDate: '' });
    assert.equal(personalSummary.closingBalance, 90000);

    // 5. Backup contains userName
    const backupFromKarthik = storage.createBackupDump();
    const parsedDump = JSON.parse(backupFromKarthik);
    assert.equal(parsedDump.settings.userName, 'Karthik K. Nair');

    // 6. Restoring onto a device that ALREADY has its own user profile preserves that device's existing profile
    store.clear();
    await storage.initDatabase();
    storage.saveSettings({ userName: 'Meera Iyer' });
    const restoreToMeera = storage.restoreBackup(backupFromKarthik);
    assert.equal(restoreToMeera.success, true);
    assert.equal(storage.getSettings().userName, 'Meera Iyer');
    assert.equal(storage.getExpenses().length, 1);

    // 7. Restoring onto a brand-new device with no user profile yet adopts the backup userName cleanly
    store.clear();
    await storage.initDatabase();
    assert.equal(storage.getSettings().appName, 'Expense Tracker');
    assert.equal(storage.getSettings().userName, undefined);
    const restoreToBlankDevice = storage.restoreBackup(backupFromKarthik);
    assert.equal(restoreToBlankDevice.success, true);
    assert.equal(storage.getSettings().userName, 'Karthik K. Nair');

    // 8. Legacy stored appName 'Expense Manager' migrates cleanly to 'Expense Tracker' without losing userName or records
    store.set(
      STORAGE_KEYS.SETTINGS,
      JSON.stringify({ ...DEFAULT_SETTINGS, appName: 'Expense Manager', userName: 'Karthik K. Nair' })
    );
    assert.equal(storage.getSettings().appName, 'Expense Tracker');
    assert.equal(storage.getSettings().userName, 'Karthik K. Nair');
  } finally {
    delete (globalThis as any).window;
    delete (globalThis as any).localStorage;
  }
});

test('Statement Excel (.xlsx) and CSV exports produce genuine workbooks, exact CSV headings, and escaped UTF-8 output', () => {
  const txs: Expense[] = [
    {
      id: 'st-1',
      date: '2026-01-05',
      transactionType: 'received',
      type: 'personal',
      category: 'Salary',
      description: 'January "Net" Salary, ACME Corp',
      amount: 125000,
      paymentMode: 'UPI',
      remarks: 'Line1\nLine2',
      createdAt: '2026-01-05T09:00:00Z',
      updatedAt: '2026-01-05T09:00:00Z',
    },
    {
      id: 'st-2',
      date: '2026-02-10',
      transactionType: 'spent',
      type: 'personal',
      category: 'Food',
      description: 'Groceries, Fruits & Vegetables',
      amount: 3450.5,
      paymentMode: 'Cash',
      createdAt: '2026-02-10T12:00:00Z',
      updatedAt: '2026-02-10T12:00:00Z',
    },
  ];

  const stmt = buildAccountStatement(txs, 'personal', '2026-01-01', '2026-11-17');
  assert.equal(
    getStatementExportFileName(stmt, 'xlsx'),
    'Personal_Statement_2026-01-01_to_2026-11-17.xlsx'
  );
  assert.equal(
    getStatementExportFileName(stmt, 'csv'),
    'Personal_Statement_2026-01-01_to_2026-11-17.csv'
  );
  assert.equal(
    getStatementExportFileName(stmt, 'pdf'),
    'Personal_Statement_2026-01-01_to_2026-11-17.pdf'
  );

  // Genuine .xlsx binary roundtrip via XLSX.read
  const wb = buildStatementWorkbook(stmt);
  assert.deepEqual(wb.SheetNames, [
    'Personal Financial Statement',
    'Statement Summary',
    'Receipts Summary',
    'Category Expenditure',
  ]);
  const xlsxBytes = workbookToUint8Array(wb);
  assert.ok(xlsxBytes.byteLength > 1000);
  // ZIP PK header for .xlsx
  assert.equal(xlsxBytes[0], 0x50);
  assert.equal(xlsxBytes[1], 0x4b);

  const parsedWb = XLSX.read(xlsxBytes, { type: 'array' });
  const parsedLedger = XLSX.utils.sheet_to_json<Record<string, any>>(
    parsedWb.Sheets['Personal Financial Statement']
  );
  assert.equal(parsedLedger.length, 4); // Opening + 2 rows + Closing
  assert.equal('Remarks' in parsedLedger[1], false);
  assert.equal(parsedLedger[1]['Received (INR)'], 125000);
  assert.equal(parsedLedger[2]['Spent (INR)'], 3450.5);
  assert.equal(parsedLedger[3]['Running Balance (INR)'], 121549.5);

  const parsedReceipts = XLSX.utils.sheet_to_json<Record<string, any>>(
    parsedWb.Sheets['Receipts Summary']
  );
  assert.equal(parsedReceipts[0]['Receipt Category'], 'Salary');
  assert.equal(parsedReceipts[0]['Total Received (INR)'], 125000);

  // Statement CSV headings & proper escaping
  const csv = buildStatementCSVContent(stmt);
  const lines = csv.split('\r\n');
  assert.equal(
    lines[0],
    '"Date","Type","Category","Description","Received","Spent","Running Balance"'
  );
  assert.match(csv, /"05-01-2026"/);
  assert.match(csv, /"January ""Net"" Salary, ACME Corp"/);
  assert.match(csv, /"Groceries, Fruits & Vegetables"/);
  assert.match(csv, /125000/);
  assert.match(csv, /3450\.5/);
  assert.match(csv, /121549\.5/);
});

test('PDF generator creates valid multi-page A4 Landscape PDFs for Personal, Official, Empty, Grouped, and Register views', () => {
  assert.equal(formatPdfINR(125000), 'Rs. 1,25,000.00');
  assert.equal(formatPdfINR(-5000), '-Rs. 5,000.00');
  assert.equal(formatPdfINR(0), 'Rs. 0.00');

  // 1. Empty Official statement must still generate valid PDF cleanly
  const emptyOfficial = buildAccountStatement([], 'official', '2026-04-01', '2026-11-17');
  const emptyPdfBytes = buildStatementPdfBytes(emptyOfficial, new Date('2026-11-17T10:30:00Z'));
  const emptyHeader = new TextDecoder().decode(emptyPdfBytes.slice(0, 5));
  assert.equal(emptyHeader, '%PDF-');
  assert.ok(emptyPdfBytes.byteLength > 1500);

  // 2. Large multi-page Personal statement (75 transactions => >= 2 pages with headers & page footers)
  const manyTxs: Expense[] = Array.from({ length: 75 }, (_, i) => ({
    id: `pdf-tx-${i + 1}`,
    date: `2026-05-${String((i % 28) + 1).padStart(2, '0')}`,
    transactionType: i % 5 === 0 ? 'received' : 'spent',
    type: 'personal',
    category: i % 5 === 0 ? 'Salary' : 'Food',
    description: `Transaction entry #${i + 1} – ₹${(i + 1) * 100} paid`,
    amount: (i + 1) * 100,
    paymentMode: i % 2 === 0 ? 'UPI' : 'Cash',
    remarks: i % 3 === 0 ? 'Sample verified remark' : undefined,
    createdAt: '',
    updatedAt: '',
  }));

  const multiStmt = buildAccountStatement(manyTxs, 'personal', '2026-05-01', '2026-05-31');
  const doc = buildStatementPdfDocument(multiStmt, new Date('2026-11-17T11:00:00Z'));
  assert.ok(doc.getNumberOfPages() >= 2, `Expected >= 2 PDF pages, got ${doc.getNumberOfPages()}`);
  const multiBytes = new Uint8Array(doc.output('arraybuffer'));
  assert.equal(new TextDecoder().decode(multiBytes.slice(0, 5)), '%PDF-');

  // 3. Grouped report PDF & Register PDF
  const groupedBytes = buildGroupedReportPdfBytes({
    title: 'Monthly Expenses',
    dateRangeText: '2026-01-01 to 2026-11-17',
    summaryCards: [{ label: 'Total Spent', value: 'Rs. 12,500.00' }],
    columns: [
      { key: 'month', header: 'Month' },
      { key: 'count', header: 'Records', align: 'center' },
      { key: 'total', header: 'Monthly Spent (INR)', align: 'right', isCurrency: true },
    ],
    rows: [{ month: '2026-11', count: 5, total: 12500 }],
    totalRow: { month: 'TOTAL', count: 5, total: 12500 },
  });
  assert.equal(new TextDecoder().decode(groupedBytes.slice(0, 5)), '%PDF-');

  const registerBytes = buildRegisterPdfBytes('Transaction Register', 'All to Present', manyTxs.slice(0, 10));
  assert.equal(new TextDecoder().decode(registerBytes.slice(0, 5)), '%PDF-');
});

test('Android Capacitor native export bridge writes XLSX, CSV, and PDF to Cache, opens Share sheet, handles cancellation, and surfaces errors', async () => {
  // Base64 helper matches Node Buffer for arbitrary bytes
  const sampleBytes = new Uint8Array([0, 1, 2, 127, 128, 254, 255, 80, 75, 3, 4]);
  assert.equal(uint8ArrayToBase64(sampleBytes), Buffer.from(sampleBytes).toString('base64'));

  const writes: Array<{ path: string; data: string; encoding?: Encoding; directory: Directory }> = [];
  const sharedPayloads: Array<{ files?: string[]; title?: string }> = [];

  const mockNativeAdapter: NativeShareAdapter = {
    isNativePlatform: () => true,
    writeFile: async (opts) => {
      writes.push({
        path: opts.path,
        data: opts.data,
        encoding: opts.encoding,
        directory: opts.directory,
      });
      return { uri: `file:///cache/${opts.path}` };
    },
    getUri: async ({ path }) => ({ uri: `file:///cache/${path}` }),
    share: async (opts) => {
      sharedPayloads.push({ files: opts.files, title: opts.title });
      return { activityType: 'android.intent.action.SEND' };
    },
  };

  const stmt = buildAccountStatement(
    [
      {
        id: 'n-1',
        date: '2026-11-10',
        transactionType: 'received',
        type: 'official',
        category: 'Company Advance',
        description: 'Site Advance',
        amount: 20000,
        paymentMode: 'UPI',
        createdAt: '',
        updatedAt: '',
      },
    ],
    'official',
    '2026-01-01',
    '2026-11-17'
  );

  // 1. Native XLSX write (binary base64, no encoding) + Share
  const xlsxRes = await exportStatementToExcel(stmt, undefined, mockNativeAdapter);
  assert.equal(xlsxRes.success, true);
  assert.equal(xlsxRes.nativeShared, true);
  assert.equal(xlsxRes.fileName, 'Office_Statement_2026-01-01_to_2026-11-17.xlsx');
  assert.equal(writes[0].directory, Directory.Cache);
  assert.equal(writes[0].encoding, undefined);
  assert.equal(sharedPayloads[0].files?.[0], 'file:///cache/exports/Office_Statement_2026-01-01_to_2026-11-17.xlsx');

  // 2. Native CSV write (UTF-8 encoding) + Share
  const csvRes = await exportStatementToCSV(stmt, undefined, mockNativeAdapter);
  assert.equal(csvRes.success, true);
  assert.equal(writes[1].encoding, Encoding.UTF8);
  assert.match(writes[1].data, /"Date","Type","Category","Description","Received","Spent","Running Balance"/);

  // 3. Native PDF write (binary base64, starts with JVBERi0 = "%PDF-") + Share
  const pdfRes = await triggerPrintStatement(stmt, undefined, mockNativeAdapter);
  assert.equal(pdfRes.success, true);
  assert.equal(writes[2].encoding, undefined);
  assert.ok(writes[2].data.startsWith('JVBERi0'), 'Expected base64-encoded %PDF- header');

  // 4. User closing Android Share dialog cleanly reports canceled without throwing error
  const cancelAdapter: NativeShareAdapter = {
    ...mockNativeAdapter,
    share: async () => {
      throw new Error('Share canceled');
    },
  };
  const cancelRes = await exportBinaryOrTextFile(
    { fileName: 'Test.pdf', mimeType: 'application/pdf', bytes: new Uint8Array([37, 80, 68, 70]) },
    cancelAdapter
  );
  assert.equal(cancelRes.success, true);
  assert.equal(cancelRes.canceled, true);

  // 5. Storage failure produces explicit error message (never fails silently)
  const failingAdapter: NativeShareAdapter = {
    ...mockNativeAdapter,
    writeFile: async () => {
      throw new Error('Disk quota exceeded');
    },
  };
  const failRes = await exportBinaryOrTextFile(
    { fileName: 'Test.xlsx', mimeType: 'application/octet-stream', bytes: new Uint8Array([1, 2, 3]) },
    failingAdapter
  );
  assert.equal(failRes.success, false);
  assert.match(failRes.message, /Disk quota exceeded/);
});

test('Advance tracking & reconciliation isolates company advances, prevents double-counting employee advances, handles refunds & negative closing balances, and tracks per-party balances', () => {
  const txs: Expense[] = [
    // Opening prior-period company advance = +10,000, prior expense = 4,000 => Opening Unadjusted = +6,000
    {
      id: 'adv-open-1',
      date: '2026-09-25',
      transactionType: 'received',
      type: 'official',
      category: 'Company Advance',
      description: 'September Float',
      amount: 10000,
      paymentMode: 'Bank Transfer',
      advanceClassification: 'company_advance_received',
      advancePartyName: 'HQ Finance',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'adv-open-2',
      date: '2026-09-28',
      transactionType: 'spent',
      type: 'official',
      category: 'Site Expenses',
      description: 'Site Survey Fee',
      amount: 4000,
      paymentMode: 'Cash',
      advanceClassification: 'actual_expense',
      createdAt: '',
      updatedAt: '',
    },
    // Current period transactions (2026-10-01 to 2026-10-31):
    // 1. Company advance received: +25,000 (not treated as regular income)
    {
      id: 'adv-cur-1',
      date: '2026-10-02',
      transactionType: 'received',
      type: 'official',
      category: 'Company Advance',
      description: 'October Advance Tranche',
      amount: 25000,
      paymentMode: 'Bank Transfer',
      advanceClassification: 'company_advance_received',
      advancePartyName: 'HQ Finance',
      createdAt: '',
      updatedAt: '',
    },
    // 2. Non-advance official reimbursement/other receipt: +3,000 (tracked in otherIncomeReceipts)
    {
      id: 'adv-cur-2',
      date: '2026-10-04',
      transactionType: 'received',
      type: 'official',
      category: 'Other Income',
      description: 'Scrap Sale Proceeds',
      amount: 3000,
      paymentMode: 'UPI',
      advancePartyName: 'Vendor Scrap',
      createdAt: '',
      updatedAt: '',
    },
    // 3. Employee advance paid out to Suresh: 5,000 (must NOT be in expensesIncurred or category expenditure yet!)
    {
      id: 'adv-cur-3',
      date: '2026-10-06',
      transactionType: 'spent',
      type: 'official',
      category: 'Site Expenses',
      description: 'Advance to Suresh for field trip',
      amount: 5000,
      paymentMode: 'Cash',
      advanceClassification: 'employee_advance',
      advancePartyName: 'Suresh',
      createdAt: '',
      updatedAt: '',
    },
    // 4. Actual expense incurred: 8,000 via Bank Transfer
    {
      id: 'adv-cur-4',
      date: '2026-10-10',
      transactionType: 'spent',
      type: 'official',
      category: 'Fuel',
      description: 'Diesel Refill',
      amount: 8000,
      paymentMode: 'Bank Transfer',
      advanceClassification: 'actual_expense',
      createdAt: '',
      updatedAt: '',
    },
    // 5. Settlement against Suresh advance: 3,500 (actual settled expense)
    {
      id: 'adv-cur-5',
      date: '2026-10-12',
      transactionType: 'spent',
      type: 'official',
      category: 'Travel',
      description: 'Suresh Bill Settlement',
      amount: 3500,
      paymentMode: 'Cash',
      advanceClassification: 'advance_settlement',
      advancePartyName: 'Suresh',
      createdAt: '',
      updatedAt: '',
    },
    // 6. Refund returned to company: 2,000 (reduces closing unadjusted without adding to expenses)
    {
      id: 'adv-cur-6',
      date: '2026-10-15',
      transactionType: 'spent',
      type: 'official',
      category: 'Site Expenses',
      description: 'Unused Advance Returned to HQ',
      amount: 2000,
      paymentMode: 'UPI',
      advanceClassification: 'advance_refund',
      advancePartyName: 'HQ Finance',
      createdAt: '',
      updatedAt: '',
    },
    // Personal transaction must remain isolated from Official reconciliation
    {
      id: 'pers-ignore-1',
      date: '2026-10-10',
      transactionType: 'spent',
      type: 'personal',
      category: 'Food',
      description: 'Lunch',
      amount: 999,
      paymentMode: 'UPI',
      createdAt: '',
      updatedAt: '',
    },
  ];

  assert.equal(resolveAdvanceClassification(txs[2]), 'company_advance_received');
  assert.equal(resolveAdvanceClassification(txs[3]), 'income_receipt');
  assert.equal(isFinalExpenditureTransaction(txs[4]), false); // employee_advance excluded
  assert.equal(isFinalExpenditureTransaction(txs[5]), true);  // actual_expense included
  assert.equal(isFinalExpenditureTransaction(txs[6]), true);  // advance_settlement included
  assert.equal(isFinalExpenditureTransaction(txs[7]), false); // advance_refund excluded

  const rec = calculateAdvanceReconciliation(txs, 'official', '2026-10-01', '2026-10-31');
  assert.equal(rec.openingUnadjustedAdvance, 6000);
  assert.equal(rec.advancesReceived, 25000);
  assert.equal(rec.otherIncomeReceipts, 3000);
  assert.equal(rec.employeeAdvancesGiven, 5000);
  assert.equal(rec.expensesIncurred, 8000);
  assert.equal(rec.advancesSettled, 3500);
  assert.equal(rec.refundsReturned, 2000);
  // Closing Unadjusted = 6000 + 25000 - 8000 - 3500 - 2000 = 17500
  assert.equal(rec.closingUnadjustedAdvance, 17500);

  // Per-party reconciliation
  const suresh = rec.byParty.find((p) => p.partyName === 'Suresh');
  assert.ok(suresh);
  assert.equal(suresh.employeeAdvancesGiven, 5000);
  assert.equal(suresh.advancesSettled, 3500);
  assert.equal(suresh.netUnadjusted, 1500); // 5000 advanced - 3500 settled

  // Statement ledger totalSpent reflects full cash outflow (5000 + 8000 + 3500 + 2000 = 18500) for running balance,
  // while expensesByCategory strictly excludes employee_advance (5000) & refund (2000), keeping Fuel (8000) + Travel (3500) = 11500
  const stmt = buildAccountStatement(txs, 'official', '2026-10-01', '2026-10-31');
  assert.equal(stmt.totalSpent, 18500);
  const categorySum = stmt.expensesByCategory.reduce((s, c) => s + c.total, 0);
  assert.equal(categorySum, 11500);
  assert.equal(stmt.expensesByCategory.find((c) => c.category === 'Fuel')?.total, 8000);
  assert.equal(stmt.expensesByCategory.find((c) => c.category === 'Travel')?.total, 3500);
  assert.equal(stmt.expensesByCategory.find((c) => c.category === 'Site Expenses'), undefined);

  // Overspend scenario => negative Closing Unadjusted Advance (reimbursement due)
  const overspentTxs: Expense[] = [
    {
      id: 'ov-1',
      date: '2026-11-01',
      transactionType: 'received',
      type: 'official',
      category: 'Company Advance',
      description: 'Initial Float',
      amount: 5000,
      paymentMode: 'UPI',
      advanceClassification: 'company_advance_received',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'ov-2',
      date: '2026-11-03',
      transactionType: 'spent',
      type: 'official',
      category: 'Travel',
      description: 'Flight Booking',
      amount: 12000,
      paymentMode: 'Bank Transfer',
      advanceClassification: 'actual_expense',
      createdAt: '',
      updatedAt: '',
    },
  ];
  const ovRec = calculateAdvanceReconciliation(overspentTxs, 'official', '2026-11-01', '2026-11-30');
  assert.equal(ovRec.closingUnadjustedAdvance, -7000);
});

test('calculateDateWiseSummary and applyReportFilters compute exact summaries without paymentMode', () => {
  const txs: Expense[] = [
    {
      id: 'dw-1',
      date: '2026-11-01',
      transactionType: 'received',
      type: 'official',
      category: 'Company Advance',
      description: 'Advance',
      amount: 30000,
      advanceClassification: 'company_advance_received',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'dw-2',
      date: '2026-11-02',
      transactionType: 'spent',
      type: 'official',
      category: 'Fuel',
      description: 'Diesel',
      amount: 1500,
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'dw-3',
      date: '2026-11-02',
      transactionType: 'spent',
      type: 'official',
      category: 'Food',
      description: 'Team Meals',
      amount: 2500,
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'dw-4',
      date: '2026-11-05',
      transactionType: 'spent',
      type: 'official',
      category: 'Rent & Utilities',
      description: 'Site Office Rent',
      amount: 8000,
      createdAt: '',
      updatedAt: '',
    },
    // Employee advance must not distort daily spending days/average
    {
      id: 'dw-5',
      date: '2026-11-06',
      transactionType: 'spent',
      type: 'official',
      category: 'Site Expenses',
      description: 'Staff Imprest',
      amount: 10000,
      advanceClassification: 'employee_advance',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'dw-6',
      date: '2026-11-05',
      transactionType: 'spent',
      type: 'personal',
      category: 'Food',
      description: 'Personal Dinner',
      amount: 600,
      createdAt: '',
      updatedAt: '',
    },
  ];

  // Filter Official only
  const officialOnly = applyReportFilters(txs, { accountType: 'official' });
  assert.equal(officialOnly.length, 5);

  // Filter Rent & Utilities spent only
  const rentSpent = applyReportFilters(txs, {
    accountType: 'official',
    transactionType: 'spent',
    category: 'Rent & Utilities',
  });
  assert.equal(rentSpent.length, 1);
  assert.equal(rentSpent[0].amount, 8000);

  // Date-wise expenditure summary (Official): 2026-11-02 (4000), 2026-11-05 (8000) => 2 spending days, total 12000, avg 6000, highest 2026-11-05
  const dw = calculateDateWiseSummary(officialOnly);
  assert.equal(dw.totalSpent, 12000);
  assert.equal(dw.spendingDaysCount, 2);
  assert.equal(dw.averageDailyExpenditure, 6000);
  assert.equal(dw.highestSpendingDay?.date, '2026-11-05');
  assert.equal(dw.highestSpendingDay?.totalSpent, 8000);
});

test('Multi-page PDF renders dynamic userName and Page X of Y headers/footers on every page without clipping', () => {
  const dynamicUser = 'Meera Nair';
  const manyOfficialTxs: Expense[] = Array.from({ length: 65 }, (_, i) => ({
    id: `off-pdf-${i + 1}`,
    date: `2026-06-${String((i % 28) + 1).padStart(2, '0')}`,
    transactionType: i % 8 === 0 ? 'received' : 'spent',
    type: 'official',
    category: i % 8 === 0 ? 'Company Advance' : i % 2 === 0 ? 'Travel' : 'Fuel',
    description: `Official field entry #${i + 1} with longer description text for wrapping verification`,
    amount: (i + 1) * 150,
    advanceClassification: i % 8 === 0 ? 'company_advance_received' : 'actual_expense',
    remarks: i % 4 === 0 ? 'Verified voucher attached' : undefined,
    createdAt: '',
    updatedAt: '',
  }));

  const officialStmt = buildAccountStatement(manyOfficialTxs, 'official', '2026-06-01', '2026-06-30');
  const advRec = calculateAdvanceReconciliation(manyOfficialTxs, 'official', '2026-06-01', '2026-06-30');
  const dwSummary = calculateDateWiseSummary(officialStmt.entries.map((e) => e.transaction));

  const doc = buildStatementPdfDocument(officialStmt, new Date('2026-11-18T12:00:00Z'), {
    userName: dynamicUser,
    filterSummary: 'Account: Office | Category: All',
    advanceReconciliation: advRec,
    dateWiseSummary: dwSummary,
  });

  const totalPages = doc.getNumberOfPages();
  assert.ok(totalPages >= 2, `Expected multi-page Official PDF (>=2 pages), got ${totalPages}`);

  for (let p = 1; p <= totalPages; p++) {
    const pageEntry = doc.internal.pages[p];
    const rawPageContent = Array.isArray(pageEntry) ? pageEntry.join('\n') : String(pageEntry ?? '');
    assert.ok(
      rawPageContent.includes(dynamicUser),
      `Expected page ${p} of ${totalPages} to contain dynamic userName "${dynamicUser}"`
    );
    assert.ok(
      rawPageContent.includes(`Page ${p} of ${totalPages}`),
      `Expected page ${p} to contain "Page ${p} of ${totalPages}"`
    );
  }
});

test('formatDisplayDate, formatDisplayMonth, and entryFormHelpers enforce continuous session rules and clean validation', () => {
  assert.equal(formatDisplayDate('2026-11-17'), '17-11-2026');
  assert.equal(formatDisplayDate(''), '-');
  assert.equal(formatDisplayDate('17-11-2026'), '17-11-2026');
  assert.equal(formatDisplayMonth('2026-11'), 'Nov 2026');

  const sampleCats: Category[] = [
    { id: 'c1', name: 'Food', type: 'personal', transactionType: 'spent', isDefault: true },
    { id: 'c2', name: 'Salary', type: 'personal', transactionType: 'received', isDefault: true },
    { id: 'c3', name: 'Fuel', type: 'official', transactionType: 'spent', isDefault: true },
    { id: 'c4', name: 'Company Advance', type: 'official', transactionType: 'received', isDefault: true },
  ];

  // Initial Personal draft defaults cleanly without payment mode or party fields
  const draft = createInitialEntryDraft('personal', sampleCats, null, '2026-12-01');
  assert.equal(draft.accountType, 'personal');
  assert.equal(draft.transactionType, 'spent');
  assert.equal(draft.category, 'Food');
  assert.equal(draft.date, '2026-12-01');
  assert.equal(hasEntryFormUserInput(draft), false);

  // Empty draft fails validation cleanly
  const emptyCheck = validateEntryFormDraft(draft);
  assert.equal(emptyCheck.isValid, false);
  assert.ok(emptyCheck.errors.amount);
  assert.ok(emptyCheck.errors.description);

  // Entered draft passes validation & triggers dirty state
  const dirtyDraft = {
    ...draft,
    amountStr: '450.75',
    description: 'Lunch Box',
  };
  assert.equal(hasEntryFormUserInput(dirtyDraft), true);
  const validCheck = validateEntryFormDraft(dirtyDraft);
  assert.equal(validCheck.isValid, true);
  assert.equal(validCheck.numericAmount, 450.75);

  // Save & New preserves fixed accountType, transactionType, selected date, and category; clears amount and description
  const nextDraft = buildContinuousNextDraft(
    { ...dirtyDraft, date: '2026-11-20' },
    sampleCats,
    '2026-12-01'
  );
  assert.equal(nextDraft.accountType, 'personal');
  assert.equal(nextDraft.transactionType, 'spent');
  assert.equal(nextDraft.category, 'Food');
  assert.equal(nextDraft.date, '2026-11-20');
  assert.equal(nextDraft.amountStr, '');
  assert.equal(nextDraft.description, '');
  assert.equal('remarks' in nextDraft, false);
  assert.equal(hasEntryFormUserInput(nextDraft), false);

  // Consecutive Save & New keeps retaining the selected date and category until manually changed
  const nextDraft2 = buildContinuousNextDraft(
    { ...nextDraft, amountStr: '210', description: 'Coffee & Snacks' },
    sampleCats,
    '2026-12-01'
  );
  assert.equal(nextDraft2.date, '2026-11-20');
  assert.equal(nextDraft2.category, 'Food');
  assert.equal(nextDraft2.amountStr, '');
  assert.equal(nextDraft2.description, '');

  // Manual date update followed by another Save & New retains the newly selected date
  const nextDraft3 = buildContinuousNextDraft(
    { ...nextDraft2, date: '2026-11-22', amountStr: '99', description: 'Bus Fare' },
    sampleCats,
    '2026-12-01'
  );
  assert.equal(nextDraft3.date, '2026-11-22');

  // Clear retains selected Office account and resets date & category back to defaults
  const clearedOffice = buildClearedDraft('official', sampleCats, 'received', '2026-12-01');
  assert.equal(clearedOffice.accountType, 'official');
  assert.equal(clearedOffice.transactionType, 'received');
  assert.equal(clearedOffice.date, '2026-12-01');
  assert.equal(clearedOffice.category, 'Company Advance');
  assert.equal(clearedOffice.amountStr, '');
});

test('storage.saveExpense writes modern records without paymentMode/advancePartyName while reading legacy records safely', async () => {
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => { store.clear(); },
  };
  (globalThis as any).window = {};
  (globalThis as any).localStorage = mockLocalStorage;

  try {
    await storage.initDatabase();
    const saved = storage.saveExpense({
      date: '2026-12-01',
      transactionType: 'spent',
      type: 'official',
      category: 'Fuel',
      description: 'Diesel Refill',
      amount: 2200,
    });
    assert.equal(saved.paymentMode, undefined);
    assert.equal(saved.advancePartyName, undefined);
    assert.equal(saved.type, 'official');

    const legacyLoaded = normalizeExpenseRecord({
      id: 'leg-compat-1',
      date: '2026-10-05',
      transactionType: 'spent',
      type: 'personal',
      category: 'Food',
      description: 'Legacy entry',
      amount: 350,
      paymentMode: 'UPI',
      advancePartyName: 'Legacy Party',
    });
    assert.equal(legacyLoaded.id, 'leg-compat-1');
    assert.equal(legacyLoaded.paymentMode, 'UPI');
    assert.equal(legacyLoaded.advancePartyName, 'Legacy Party');
  } finally {
    delete (globalThis as any).window;
    delete (globalThis as any).localStorage;
  }
});

test('Single-mode onboarding normalization, strict mode switching isolation, and dynamic FY cycles', async () => {
  // 1. Normalization never invents defaults
  assert.equal(normalizeAppMode('personal'), 'personal');
  assert.equal(normalizeAppMode('official'), 'official');
  assert.equal(normalizeAppMode('other'), undefined);
  assert.equal(DEFAULT_SETTINGS.appMode, undefined);
  assert.equal(DEFAULT_SETTINGS.companyInfo, undefined);
  assert.equal(DEFAULT_SETTINGS.userName, undefined);

  assert.equal(normalizeCompanyInfo(undefined), undefined);
  assert.equal(normalizeCompanyInfo({ companyName: '   ', gstin: '' }), undefined);
  const cleanedCo = normalizeCompanyInfo({
    companyName: '  Apex Infra Pvt Ltd  ',
    address: '  Pune  ',
    gstin: ' 27AAACA1234A1Z5 ',
  });
  assert.deepEqual(cleanedCo, {
    companyName: 'Apex Infra Pvt Ltd',
    address: 'Pune',
    gstin: '27AAACA1234A1Z5',
  });
  assert.equal(normalizeFinancialYearStartMonth(4), 4);
  assert.equal(normalizeFinancialYearStartMonth(1), 1);
  assert.equal(normalizeFinancialYearStartMonth(99), 4);
  assert.equal(getEffectiveAppMode({ appMode: 'personal' }), 'personal');
  assert.equal(getEffectiveAppMode({ appMode: 'official' }), 'official');

  // 2. Dynamic Financial Year labels and date boundaries
  assert.deepEqual(formatFinancialYearLabel(1, new Date(2026, 5, 15)), {
    fyLabel: 'FY 2026',
    rangeLabel: 'Jan – Dec',
  });
  assert.deepEqual(formatFinancialYearLabel(4, new Date(2026, 10, 8)), {
    fyLabel: 'FY 2026–27',
    rangeLabel: 'Apr – Mar',
  });
  assert.deepEqual(formatFinancialYearLabel(7, new Date(2026, 2, 10)), {
    fyLabel: 'FY 2025–26',
    rangeLabel: 'Jul – Jun',
  });
  const janFyRange = getDateRangeForFilter('financial_year', undefined, new Date(2026, 5, 15), 1);
  assert.deepEqual(janFyRange, { startDate: '2026-01-01', endDate: '2026-12-31' });
  const julFyRange = getDateRangeForFilter('financial_year', undefined, new Date(2026, 2, 10), 7);
  assert.deepEqual(julFyRange, { startDate: '2025-07-01', endDate: '2026-06-30' });

  // 3. Strict mode filtering & switchAppMode isolation in storage
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => { store.clear(); },
  };
  (globalThis as any).window = {};
  (globalThis as any).localStorage = mockLocalStorage;

  try {
    await storage.initDatabase();
    storage.saveSettings({ userName: 'Ananya', appMode: 'personal', financialYearStartMonth: 4 });

    storage.saveExpense({
      id: 'iso-p-1',
      date: '2026-11-01',
      transactionType: 'received',
      type: 'personal',
      category: 'Salary',
      description: 'Personal Income',
      amount: 80000,
    });
    storage.saveExpense({
      id: 'iso-o-1',
      date: '2026-11-02',
      transactionType: 'spent',
      type: 'official',
      category: 'Fuel',
      description: 'Site Diesel',
      amount: 4500,
    });

    const allBeforeSwitch = storage.getExpenses();
    const personalOnly = filterExpensesByAppMode(allBeforeSwitch, 'personal');
    const officialOnly = filterExpensesByAppMode(allBeforeSwitch, 'official');
    assert.equal(personalOnly.length, 1);
    assert.equal(personalOnly[0].id, 'iso-p-1');
    assert.equal(officialOnly.length, 1);
    assert.equal(officialOnly[0].id, 'iso-o-1');

    // Switch Personal -> Official with mandatory CompanyInfo
    const updatedOfficial = storage.switchAppMode('official', {
      companyName: 'Apex Infra Pvt Ltd',
      gstin: '27AAACA1234A1Z5',
    });
    assert.equal(updatedOfficial.appMode, 'official');
    assert.equal(updatedOfficial.companyInfo?.companyName, 'Apex Infra Pvt Ltd');
    assert.equal(storage.getExpenses().length, 2);

    // Switch Official -> Personal without overwriting existing companyInfo or deleting Official txs
    const backToPersonal = storage.switchAppMode('personal');
    assert.equal(backToPersonal.appMode, 'personal');
    assert.equal(backToPersonal.companyInfo?.companyName, 'Apex Infra Pvt Ltd');
    assert.equal(storage.getExpenses().length, 2);
  } finally {
    delete (globalThis as any).window;
    delete (globalThis as any).localStorage;
  }
});

test('Single-mode Excel and PDF exports omit cross-account columns and embed Company Info in Official reports', () => {
  const personalTxs: Expense[] = [
    {
      id: 'sm-p-1',
      date: '2026-11-05',
      transactionType: 'received',
      type: 'personal',
      category: 'Salary',
      description: 'Monthly Salary',
      amount: 50000,
      createdAt: '',
      updatedAt: '',
    },
  ];
  const { rows: singlePersonalRows } = buildItemizedExportRows(personalTxs, 'personal');
  assert.equal('Account Type' in singlePersonalRows[0], false);

  const officialTxs: Expense[] = [
    {
      id: 'sm-o-1',
      date: '2026-11-06',
      transactionType: 'received',
      type: 'official',
      category: 'Company Advance',
      description: 'Project Advance',
      amount: 25000,
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'sm-o-2',
      date: '2026-11-07',
      transactionType: 'spent',
      type: 'official',
      category: 'Fuel',
      description: 'Site Generator Fuel',
      amount: 3200,
      createdAt: '',
      updatedAt: '',
    },
  ];
  const companyInfo: CompanyInfo = {
    companyName: 'Apex Infra Pvt Ltd',
    address: 'Pune, MH',
    contactNumber: '9876543210',
    email: 'accounts@apexinfra.in',
    gstin: '27AAACA1234A1Z5',
  };

  const officialStmt = buildAccountStatement(officialTxs, 'official', '2026-11-01', '2026-11-30');
  const wb = buildStatementWorkbook(officialStmt, 'Ananya', companyInfo);
  const summaryRows = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets['Statement Summary']);
  assert.equal(
    summaryRows.some((r) => r['Particulars'] === 'Company Name' && r['Details / Amount (INR)'] === 'Apex Infra Pvt Ltd'),
    true
  );
  assert.equal(
    summaryRows.some((r) => r['Particulars'] === 'GSTIN' && r['Details / Amount (INR)'] === '27AAACA1234A1Z5'),
    true
  );

  const personalRegisterBytes = buildRegisterPdfBytes(
    'Personal Transaction Register',
    'All Dates',
    personalTxs,
    new Date('2026-11-18T10:00:00Z'),
    { appMode: 'personal', userName: 'Ananya' }
  );
  assert.equal(new TextDecoder().decode(personalRegisterBytes.slice(0, 5)), '%PDF-');

  const officialPdfDoc = buildStatementPdfDocument(officialStmt, new Date('2026-11-18T10:00:00Z'), {
    userName: 'Ananya',
    appMode: 'official',
    companyInfo,
  });
  const officialRaw = Array.isArray(officialPdfDoc.internal.pages[1])
    ? officialPdfDoc.internal.pages[1].join('\n')
    : String(officialPdfDoc.internal.pages[1] ?? '');
  assert.equal(officialRaw.includes('Apex Infra Pvt Ltd'), true);
});

test('Dedicated Money Spent vs Money Received drafts filter categories, enforce continuous entry, and reject zero/negative amounts', () => {
  const mixedCats: Category[] = [
    { id: 'c1', name: 'Food', type: 'personal', transactionType: 'spent', isDefault: true },
    { id: 'c2', name: 'Salary', type: 'personal', transactionType: 'received', isDefault: true },
    { id: 'c3', name: 'Freelance', type: 'personal', transactionType: 'received', isDefault: true },
    { id: 'c4', name: 'Site Expenses', type: 'official', transactionType: 'spent', isDefault: true },
    { id: 'c5', name: 'Company Advance', type: 'official', transactionType: 'received', isDefault: true },
  ];

  // Personal Money Spent vs Money Received auto-select appropriate categories
  const personalSpent = createInitialEntryDraft('personal', mixedCats, null, '2026-12-01', 'spent');
  assert.equal(personalSpent.transactionType, 'spent');
  assert.equal(personalSpent.category, 'Food');

  const personalReceived = createInitialEntryDraft('personal', mixedCats, null, '2026-12-01', 'received');
  assert.equal(personalReceived.transactionType, 'received');
  assert.equal(personalReceived.category, 'Salary');

  // Official Money Received auto-selects income category only
  const officialReceived = createInitialEntryDraft('official', mixedCats, null, '2026-12-01', 'received');
  assert.equal(officialReceived.transactionType, 'received');
  assert.equal(officialReceived.category, 'Company Advance');

  // Validation rejects 0 and negative amounts while keeping form fields intact in caller state
  const zeroCheck = validateEntryFormDraft({
    ...personalReceived,
    amountStr: '0',
    description: 'Zero test',
  });
  assert.equal(zeroCheck.isValid, false);
  assert.ok(zeroCheck.errors.amount);

  const negativeCheck = validateEntryFormDraft({
    ...personalReceived,
    amountStr: '-100',
    description: 'Negative test',
  });
  assert.equal(negativeCheck.isValid, false);
  assert.ok(negativeCheck.errors.amount);

  // Continuous Save & New on Money Received preserves 'received', selected date, & last-used income category & clears fields
  const nextReceivedDraft = buildContinuousNextDraft(
    {
      ...personalReceived,
      category: 'Freelance',
      date: '2026-11-25',
      amountStr: '15000',
      description: 'UI Design Milestone',
    },
    mixedCats,
    '2026-12-01'
  );
  assert.equal(nextReceivedDraft.accountType, 'personal');
  assert.equal(nextReceivedDraft.transactionType, 'received');
  assert.equal(nextReceivedDraft.category, 'Freelance');
  assert.equal(nextReceivedDraft.date, '2026-11-25');
  assert.equal(nextReceivedDraft.amountStr, '');
  assert.equal(nextReceivedDraft.description, '');

  // Second consecutive Save & New on Money Received continues retaining '2026-11-25' and 'Freelance'
  const secondReceivedDraft = buildContinuousNextDraft(
    {
      ...nextReceivedDraft,
      amountStr: '8500',
      description: 'Second Milestone',
    },
    mixedCats,
    '2026-12-01'
  );
  assert.equal(secondReceivedDraft.date, '2026-11-25');
  assert.equal(secondReceivedDraft.category, 'Freelance');
  assert.equal(secondReceivedDraft.amountStr, '');
  assert.equal(secondReceivedDraft.description, '');
});

test('applyThemeToDocument activates Personal Blue vs Official Deep Teal & Graphite classes independently in Light and Dark themes', () => {
  assert.equal(resolveThemeColorMeta('light', 'personal'), '#0A66E5');
  assert.equal(resolveThemeColorMeta('dark', 'personal'), '#090E1A');
  assert.equal(resolveThemeColorMeta('light', 'official'), '#0F766E');
  assert.equal(resolveThemeColorMeta('dark', 'official'), '#090D0F');

  const classes = new Set<string>();
  const attrs = new Map<string, string>();
  let metaColor = '';
  const rootMock = {
    style: { colorScheme: '' },
    classList: {
      add: (c: string) => { classes.add(c); },
      remove: (c: string) => { classes.delete(c); },
      toggle: (c: string, force?: boolean) => {
        if (force === undefined) {
          if (classes.has(c)) classes.delete(c);
          else classes.add(c);
        } else if (force) {
          classes.add(c);
        } else {
          classes.delete(c);
        }
      },
      contains: (c: string) => classes.has(c),
    },
    setAttribute: (k: string, v: string) => { attrs.set(k, v); },
    getAttribute: (k: string) => attrs.get(k) ?? null,
  };
  const metaMock = {
    setAttribute: (_k: string, v: string) => { metaColor = v; },
  };
  (globalThis as any).document = {
    documentElement: rootMock,
    querySelector: (sel: string) => (sel === 'meta[name="theme-color"]' ? metaMock : null),
  };

  try {
    // 1. Personal Light
    assert.equal(applyThemeToDocument('light', 'personal'), 'light');
    assert.equal(classes.has('dark'), false);
    assert.equal(classes.has('mode-official'), false);
    assert.equal(attrs.get('data-app-mode'), 'personal');
    assert.equal(metaColor, '#0A66E5');

    // 2. Official Light
    assert.equal(applyThemeToDocument('light', 'official'), 'light');
    assert.equal(classes.has('dark'), false);
    assert.equal(classes.has('mode-official'), true);
    assert.equal(attrs.get('data-app-mode'), 'official');
    assert.equal(metaColor, '#0F766E');

    // 3. Official Dark
    assert.equal(applyThemeToDocument('dark', 'official'), 'dark');
    assert.equal(classes.has('dark'), true);
    assert.equal(classes.has('mode-official'), true);
    assert.equal(attrs.get('data-app-mode'), 'official');
    assert.equal(metaColor, '#090D0F');

    // 4. Switch back to Personal Dark
    assert.equal(applyThemeToDocument('dark', 'personal'), 'dark');
    assert.equal(classes.has('dark'), true);
    assert.equal(classes.has('mode-official'), false);
    assert.equal(attrs.get('data-app-mode'), 'personal');
    assert.equal(metaColor, '#090E1A');
  } finally {
    delete (globalThis as any).document;
  }
});
