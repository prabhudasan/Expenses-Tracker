import * as XLSX from 'xlsx';
import {
  Expense,
  Category,
  AppSettings,
  AccountType,
  TransactionType,
} from '../types/index.ts';
import { exportBinaryOrTextFile, ExportResult } from './nativeExport.ts';
import { calculateAccountSummary, formatDisplayDate } from './calculations.ts';

export const EXCEL_TRANSACTION_HEADERS = [
  'Transaction ID',
  'Transaction Type',
  'Account Type',
  'Date',
  'Category',
  'Description',
  'Amount',
] as const;

export interface ExcelInvalidRow {
  rowNumber: number;
  transactionId: string;
  reason: string;
}

export interface ExcelDuplicateRow {
  rowNumber: number;
  transactionId: string;
  description: string;
  amount: number;
  date: string;
  reason: string;
}

export interface ExcelImportPreview {
  isValidWorkbook: boolean;
  workbookError?: string;
  sheetName?: string;
  totalFound: number;
  personalCount: number;
  officialCount: number;
  receivedCount: number;
  spentCount: number;
  newCount: number;
  duplicateCount: number;
  invalidCount: number;
  validNewTransactions: Expense[];
  duplicateRows: ExcelDuplicateRow[];
  invalidRows: ExcelInvalidRow[];
  categoriesToMerge: Category[];
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

export function parseExcelDateValue(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;

  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 61) {
    const wholeDays = Math.floor(raw);
    const utcDate = new Date((wholeDays - 25569) * 86400 * 1000);
    const y = utcDate.getUTCFullYear();
    const m = utcDate.getUTCMonth() + 1;
    const d = utcDate.getUTCDate();
    if (isValidCalendarDate(y, m, d)) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    return null;
  }

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = raw.getMonth() + 1;
    const d = raw.getDate();
    if (!isValidCalendarDate(y, m, d)) return null;
    return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (isoMatch) {
      const y = Number(isoMatch[1]);
      const m = Number(isoMatch[2]);
      const d = Number(isoMatch[3]);
      return isValidCalendarDate(y, m, d) ? trimmed : null;
    }
    const dmyMatch = /^(\d{2})-(\d{2})-(\d{4})$/.exec(trimmed);
    if (dmyMatch) {
      const d = Number(dmyMatch[1]);
      const m = Number(dmyMatch[2]);
      const y = Number(dmyMatch[3]);
      return isValidCalendarDate(y, m, d)
        ? `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`
        : null;
    }
    return null;
  }

  return null;
}

export function parseTransactionTypeValue(raw: unknown): TransactionType | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'money received' || normalized === 'received') return 'received';
  if (normalized === 'money spent' || normalized === 'spent') return 'spent';
  return null;
}

export function parseAccountTypeValue(raw: unknown): AccountType | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'personal') return 'personal';
  if (normalized === 'office' || normalized === 'official') return 'official';
  return null;
}

export function parsePositiveAmountValue(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  let num: number;
  if (typeof raw === 'number') {
    num = raw;
  } else if (typeof raw === 'string') {
    const cleaned = raw.trim().replace(/[₹,\s]/g, '');
    if (!cleaned) return null;
    num = Number(cleaned);
  } else {
    return null;
  }

  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100) / 100;
}

export function buildBackupExcelWorkbook(
  expenses: Expense[],
  categories: Category[],
  settings: AppSettings
): XLSX.WorkBook {
  const txRows = expenses.map((e) => ({
    'Transaction ID': e.id,
    'Transaction Type': e.transactionType === 'received' ? 'Money Received' : 'Money Spent',
    'Account Type': e.type === 'personal' ? 'Personal' : 'Office',
    'Date': formatDisplayDate(e.date),
    'Category': e.category,
    'Description': e.description,
    'Amount': Number((Number(e.amount) || 0).toFixed(2)),
  }));

  const txSheet =
    txRows.length > 0
      ? XLSX.utils.json_to_sheet(txRows, { header: [...EXCEL_TRANSACTION_HEADERS] })
      : XLSX.utils.aoa_to_sheet([[...EXCEL_TRANSACTION_HEADERS]]);

  txSheet['!cols'] = [
    { wch: 24 }, // Transaction ID
    { wch: 16 }, // Transaction Type
    { wch: 14 }, // Account Type
    { wch: 13 }, // Date (DD-MM-YYYY)
    { wch: 24 }, // Category
    { wch: 42 }, // Description
    { wch: 14 }, // Amount
  ];

  const allTimeRange = { startDate: '', endDate: '' };
  const personalSummary = calculateAccountSummary(expenses, 'personal', allTimeRange);
  const officialSummary = calculateAccountSummary(expenses, 'official', allTimeRange);

  const summaryRows = [
    {
      'Account Type': 'Personal',
      'Total Money Received (INR)': personalSummary.totalReceived,
      'Total Money Spent (INR)': personalSummary.totalSpent,
      'Closing Balance (INR)': personalSummary.closingBalance,
      'Received Entries': personalSummary.receivedCount,
      'Spent Entries': personalSummary.spentCount,
    },
    {
      'Account Type': 'Office',
      'Total Money Received (INR)': officialSummary.totalReceived,
      'Total Money Spent (INR)': officialSummary.totalSpent,
      'Closing Balance (INR)': officialSummary.closingBalance,
      'Received Entries': officialSummary.receivedCount,
      'Spent Entries': officialSummary.spentCount,
    },
    {
      'Account Type': 'Combined Total',
      'Total Money Received (INR)': Number((personalSummary.totalReceived + officialSummary.totalReceived).toFixed(2)),
      'Total Money Spent (INR)': Number((personalSummary.totalSpent + officialSummary.totalSpent).toFixed(2)),
      'Closing Balance (INR)': Number((personalSummary.closingBalance + officialSummary.closingBalance).toFixed(2)),
      'Received Entries': personalSummary.receivedCount + officialSummary.receivedCount,
      'Spent Entries': personalSummary.spentCount + officialSummary.spentCount,
    },
  ];

  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  summarySheet['!cols'] = [
    { wch: 16 },
    { wch: 24 },
    { wch: 22 },
    { wch: 20 },
    { wch: 16 },
    { wch: 14 },
  ];

  const catRows = categories.map((c) => ({
    'Category ID': c.id,
    'Category Name': c.name,
    'Account Type': c.type === 'both' ? 'Both' : c.type === 'official' ? 'Office' : 'Personal',
    'Transaction Type': c.transactionType === 'received' ? 'Money Received' : 'Money Spent',
    'Default': c.isDefault ? 'Yes' : 'No',
  }));
  const catHeaders = ['Category ID', 'Category Name', 'Account Type', 'Transaction Type', 'Default'];
  const catSheet =
    catRows.length > 0
      ? XLSX.utils.json_to_sheet(catRows, { header: catHeaders })
      : XLSX.utils.aoa_to_sheet([catHeaders]);
  catSheet['!cols'] = [
    { wch: 22 },
    { wch: 26 },
    { wch: 14 },
    { wch: 18 },
    { wch: 10 },
  ];

  const settingsRows = [
    { 'Setting': 'appName', 'Value': settings.appName },
    { 'Setting': 'appMode', 'Value': settings.appMode || 'official' },
    ...(settings.companyInfo?.companyName
      ? [{ 'Setting': 'companyName', 'Value': settings.companyInfo.companyName }]
      : []),
    { 'Setting': 'currency', 'Value': settings.currency },
    { 'Setting': 'currencySymbol', 'Value': settings.currencySymbol },
    { 'Setting': 'financialYearStartMonth', 'Value': String(settings.financialYearStartMonth) },
    { 'Setting': 'schemaVersion', 'Value': '4.0' },
    { 'Setting': 'exportedAt', 'Value': new Date().toISOString() },
  ];
  const settingsSheet = XLSX.utils.json_to_sheet(settingsRows);
  settingsSheet['!cols'] = [{ wch: 26 }, { wch: 32 }];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, txSheet, 'Transactions');
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Account Summary');
  XLSX.utils.book_append_sheet(workbook, catSheet, 'Categories');
  XLSX.utils.book_append_sheet(workbook, settingsSheet, 'Settings');

  return workbook;
}

export async function exportBackupToExcel(
  expenses: Expense[],
  categories: Category[],
  settings: AppSettings,
  fileName: string = `Expense_Tracker_Backup_${new Date().toISOString().slice(0, 10)}.xlsx`
): Promise<ExportResult> {
  const workbook = buildBackupExcelWorkbook(expenses, categories, settings);
  const out = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
  const bytes =
    out instanceof Uint8Array
      ? out
      : out instanceof ArrayBuffer
        ? new Uint8Array(out)
        : new Uint8Array(out as ArrayLike<number>);

  return exportBinaryOrTextFile({
    fileName,
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    bytes,
    shareTitle: 'Expense Tracker – Complete Excel Backup',
    shareText: `Full workbook backup (${expenses.length} transactions)`,
  });
}

function findHeaderColumnIndex(normalizedHeaders: string[], aliases: string[]): number {
  for (const alias of aliases) {
    const idx = normalizedHeaders.indexOf(alias);
    if (idx !== -1) return idx;
  }
  return -1;
}

function parseCategoriesWorksheet(workbook: XLSX.WorkBook): Category[] {
  const sheetName = workbook.SheetNames.find((n) => n.trim().toLowerCase() === 'categories');
  if (!sheetName) return [];
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) return [];

  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', blankrows: false });
  if (!matrix || matrix.length < 2) return [];

  const headers = matrix[0].map((h) => String(h ?? '').trim().toLowerCase());
  const idIdx = findHeaderColumnIndex(headers, ['category id', 'id']);
  const nameIdx = findHeaderColumnIndex(headers, ['category name', 'name', 'category']);
  const acctIdx = findHeaderColumnIndex(headers, ['account type', 'type']);
  const txTypeIdx = findHeaderColumnIndex(headers, ['transaction type']);
  const defIdx = findHeaderColumnIndex(headers, ['default', 'is default']);

  if (nameIdx === -1 || acctIdx === -1 || txTypeIdx === -1) return [];

  const out: Category[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i];
    if (!Array.isArray(row)) continue;
    const name = String(row[nameIdx] ?? '').trim();
    if (!name) continue;

    const rawAcct = String(row[acctIdx] ?? '').trim().toLowerCase();
    const type: 'personal' | 'official' | 'both' =
      rawAcct === 'both'
        ? 'both'
        : rawAcct === 'office' || rawAcct === 'official'
          ? 'official'
          : 'personal';
    const txType = parseTransactionTypeValue(String(row[txTypeIdx] ?? ''));
    if (!txType) continue;

    const idVal = idIdx !== -1 ? String(row[idIdx] ?? '').trim() : '';
    const isDefVal = defIdx !== -1 ? String(row[defIdx] ?? '').trim().toLowerCase() === 'yes' : false;

    out.push({
      id: idVal || `cat_imp_${i}_${name.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
      name,
      type,
      transactionType: txType,
      isDefault: isDefVal,
    });
  }

  return out;
}

export function parseAndValidateExcelImport(
  data: ArrayBuffer | Uint8Array,
  existingExpenses: Expense[]
): ExcelImportPreview {
  const emptyPreview = (workbookError: string): ExcelImportPreview => ({
    isValidWorkbook: false,
    workbookError,
    totalFound: 0,
    personalCount: 0,
    officialCount: 0,
    receivedCount: 0,
    spentCount: 0,
    newCount: 0,
    duplicateCount: 0,
    invalidCount: 0,
    validNewTransactions: [],
    duplicateRows: [],
    invalidRows: [],
    categoriesToMerge: [],
  });

  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(data, { type: 'array', cellDates: false });
  } catch {
    return emptyPreview('Unable to read Excel file. Please select a valid .xlsx workbook exported by Expense Tracker.');
  }

  if (!workbook || !Array.isArray(workbook.SheetNames) || workbook.SheetNames.length === 0) {
    return emptyPreview('The selected Excel workbook contains no worksheets.');
  }

  // Locate Transactions sheet (prefer explicit "Transactions" sheet, otherwise fall back to first sheet)
  const targetSheetName =
    workbook.SheetNames.find((name) => name.trim().toLowerCase() === 'transactions') ||
    workbook.SheetNames[0];

  const sheet = workbook.Sheets[targetSheetName];
  if (!sheet) {
    return emptyPreview('Could not read the Transactions worksheet.');
  }

  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  if (!matrix || matrix.length === 0) {
    return emptyPreview(`Worksheet "${targetSheetName}" is empty.`);
  }

  const headerRow = (matrix[0] || []).map((cell) => String(cell ?? '').trim().toLowerCase());

  const colIdx = {
    id: findHeaderColumnIndex(headerRow, ['transaction id', 'id']),
    transactionType: findHeaderColumnIndex(headerRow, ['transaction type']),
    accountType: findHeaderColumnIndex(headerRow, ['account type']),
    date: findHeaderColumnIndex(headerRow, ['date']),
    category: findHeaderColumnIndex(headerRow, ['category']),
    description: findHeaderColumnIndex(headerRow, ['description']),
    amount: findHeaderColumnIndex(headerRow, ['amount', 'amount (inr)']),
    paymentMode: findHeaderColumnIndex(headerRow, ['payment mode']),
    remarks: findHeaderColumnIndex(headerRow, ['remarks']),
  };

  const requiredMissing: string[] = [];
  if (colIdx.id === -1) requiredMissing.push('Transaction ID');
  if (colIdx.transactionType === -1) requiredMissing.push('Transaction Type');
  if (colIdx.accountType === -1) requiredMissing.push('Account Type');
  if (colIdx.date === -1) requiredMissing.push('Date');
  if (colIdx.category === -1) requiredMissing.push('Category');
  if (colIdx.description === -1) requiredMissing.push('Description');
  if (colIdx.amount === -1) requiredMissing.push('Amount');

  if (requiredMissing.length > 0) {
    return emptyPreview(
      `Missing required column(s) in "${targetSheetName}": ${requiredMissing.join(', ')}. Expected columns: ${EXCEL_TRANSACTION_HEADERS.join(', ')}.`
    );
  }

  const existingIds = new Set(existingExpenses.map((e) => e.id.trim()));
  const seenInFileIds = new Set<string>();

  const validNewTransactions: Expense[] = [];
  const duplicateRows: ExcelDuplicateRow[] = [];
  const invalidRows: ExcelInvalidRow[] = [];

  let totalFound = 0;
  let personalCount = 0;
  let officialCount = 0;
  let receivedCount = 0;
  let spentCount = 0;

  const nowIso = new Date().toISOString();

  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i];
    if (!Array.isArray(row)) continue;

    const isBlankRow = row.every((cell) => String(cell ?? '').trim() === '');
    if (isBlankRow) continue;

    totalFound++;
    const excelRowNumber = i + 1;

    const rawId = String(row[colIdx.id] ?? '').trim();
    const rawTxType = row[colIdx.transactionType];
    const rawAccountType = row[colIdx.accountType];
    const rawDate = row[colIdx.date];
    const rawCategory = String(row[colIdx.category] ?? '').trim();
    const rawDescription = String(row[colIdx.description] ?? '').trim();
    const rawAmount = row[colIdx.amount];
    const rawLegacyPaymentMode =
      colIdx.paymentMode !== -1 ? String(row[colIdx.paymentMode] ?? '').trim() : '';
    const rawRemarks = colIdx.remarks !== -1 ? String(row[colIdx.remarks] ?? '').trim() : '';

    const parsedTxType = parseTransactionTypeValue(rawTxType);
    const parsedAccountType = parseAccountTypeValue(rawAccountType);
    const parsedDate = parseExcelDateValue(rawDate);
    const parsedAmount = parsePositiveAmountValue(rawAmount);

    if (parsedAccountType === 'personal') personalCount++;
    else if (parsedAccountType === 'official') officialCount++;

    if (parsedTxType === 'received') receivedCount++;
    else if (parsedTxType === 'spent') spentCount++;

    const rowErrors: string[] = [];
    if (!rawId) rowErrors.push('Missing Transaction ID');
    if (!parsedTxType) rowErrors.push(`Invalid Transaction Type ("${String(rawTxType ?? '').trim() || 'empty'}")`);
    if (!parsedAccountType) rowErrors.push(`Invalid Account Type ("${String(rawAccountType ?? '').trim() || 'empty'}")`);
    if (!parsedDate) rowErrors.push(`Invalid Date ("${String(rawDate ?? '').trim() || 'empty'}", expected DD-MM-YYYY or YYYY-MM-DD)`);
    if (!rawCategory) rowErrors.push('Missing Category');
    if (!rawDescription) rowErrors.push('Missing Description');
    if (parsedAmount === null) rowErrors.push(`Invalid Amount ("${String(rawAmount ?? '').trim() || 'empty'}", must be > 0)`);

    if (rowErrors.length > 0) {
      invalidRows.push({
        rowNumber: excelRowNumber,
        transactionId: rawId || '(missing)',
        reason: rowErrors.join('; '),
      });
      continue;
    }

    if (existingIds.has(rawId) || seenInFileIds.has(rawId)) {
      duplicateRows.push({
        rowNumber: excelRowNumber,
        transactionId: rawId,
        description: rawDescription,
        amount: parsedAmount!,
        date: parsedDate!,
        reason: existingIds.has(rawId)
          ? 'Already exists in device database'
          : 'Duplicate Transaction ID in Excel file',
      });
      continue;
    }

    seenInFileIds.add(rawId);
    validNewTransactions.push({
      id: rawId,
      date: parsedDate!,
      transactionType: parsedTxType!,
      type: parsedAccountType!,
      category: rawCategory,
      description: rawDescription,
      amount: parsedAmount!,
      ...(rawLegacyPaymentMode ? { paymentMode: rawLegacyPaymentMode } : {}),
      remarks: rawRemarks || undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  const categoriesToMerge = parseCategoriesWorksheet(workbook);

  return {
    isValidWorkbook: true,
    sheetName: targetSheetName,
    totalFound,
    personalCount,
    officialCount,
    receivedCount,
    spentCount,
    newCount: validNewTransactions.length,
    duplicateCount: duplicateRows.length,
    invalidCount: invalidRows.length,
    validNewTransactions,
    duplicateRows,
    invalidRows,
    categoriesToMerge,
  };
}
