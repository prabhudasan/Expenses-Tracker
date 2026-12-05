import * as XLSX from 'xlsx';
import { Expense, AccountStatement, AppMode, CompanyInfo } from '../types/index.ts';
import {
  exportBinaryOrTextFile,
  ExportResult,
  NativeShareAdapter,
  sanitizeFileName,
} from './nativeExport.ts';
import {
  buildStatementPdfBytes,
  buildGroupedReportPdfBytes,
  buildRegisterPdfBytes,
  PdfReportOptions,
} from './pdfExport.ts';
import { formatDisplayDate } from './calculations.ts';

export type { ExportResult } from './nativeExport.ts';

export const MIME_XLSX =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const MIME_CSV = 'text/csv;charset=utf-8;';
export const MIME_PDF = 'application/pdf';

export interface GroupedExportColumn {
  key: string;
  header: string;
  align?: 'left' | 'center' | 'right';
  width?: number;
  isCurrency?: boolean;
}

export interface GroupedExportPayload {
  title: string;
  dateRangeText: string;
  columns: GroupedExportColumn[];
  rows: Record<string, string | number>[];
  totalRow?: Record<string, string | number>;
  summaryCards?: { label: string; value: string }[];
  userName?: string;
  appMode?: AppMode;
  companyInfo?: CompanyInfo;
  filterSummary?: string;
}

export function buildItemizedExportRows(
  expenses: Expense[],
  singleMode?: AppMode
): {
  rows: Record<string, string | number>[];
  totalReceived: number;
  totalSpent: number;
  netBalance: number;
} {
  let totalReceived = 0;
  let totalSpent = 0;
  const includeAccountCol = !singleMode;

  const rows: Record<string, string | number>[] = expenses.map((e) => {
    const amt = Number(e.amount) || 0;
    const isReceived = e.transactionType === 'received';
    if (isReceived) totalReceived += amt;
    else totalSpent += amt;

    return {
      'Date': formatDisplayDate(e.date),
      'Transaction Type': isReceived ? 'Money Received' : 'Money Spent',
      ...(includeAccountCol
        ? { 'Account Type': e.type === 'personal' ? 'Personal' : 'Official' }
        : {}),
      'Category': e.category,
      'Description': e.description,
      'Amount (INR)': amt,
    };
  });

  const netBalance = totalReceived - totalSpent;

  rows.push({
    'Date': 'TOTAL RECEIVED',
    'Transaction Type': '',
    ...(includeAccountCol ? { 'Account Type': '' } : {}),
    'Category': '',
    'Description': `Received Entries: ${expenses.filter((e) => e.transactionType === 'received').length}`,
    'Amount (INR)': Number(totalReceived.toFixed(2)),
  });

  rows.push({
    'Date': 'TOTAL SPENT',
    'Transaction Type': '',
    ...(includeAccountCol ? { 'Account Type': '' } : {}),
    'Category': '',
    'Description': `Spent Entries: ${expenses.filter((e) => e.transactionType !== 'received').length}`,
    'Amount (INR)': Number(totalSpent.toFixed(2)),
  });

  rows.push({
    'Date': 'NET BALANCE',
    'Transaction Type': '',
    ...(includeAccountCol ? { 'Account Type': '' } : {}),
    'Category': '',
    'Description': `Total Records: ${expenses.length} (Received - Spent)`,
    'Amount (INR)': Number(netBalance.toFixed(2)),
  });

  return {
    rows,
    totalReceived: Number(totalReceived.toFixed(2)),
    totalSpent: Number(totalSpent.toFixed(2)),
    netBalance: Number(netBalance.toFixed(2)),
  };
}

export function buildGroupedExportRows(
  payload: GroupedExportPayload
): Record<string, string | number>[] {
  const formattedRows = payload.rows.map((row) => {
    const out: Record<string, string | number> = {};
    for (const col of payload.columns) {
      out[col.header] = row[col.key] ?? '';
    }
    return out;
  });

  if (payload.totalRow) {
    const outTotal: Record<string, string | number> = {};
    for (const col of payload.columns) {
      outTotal[col.header] = payload.totalRow[col.key] ?? '';
    }
    formattedRows.push(outTotal);
  }

  return formattedRows;
}

const escapeCSV = (val: string | number | null | undefined): string => {
  if (val === null || val === undefined) return '""';
  if (typeof val === 'number') return String(val);
  const str = String(val).replace(/"/g, '""');
  return `"${str}"`;
};

export function buildCSVContent(
  headers: string[],
  rowValues: (string | number)[][]
): string {
  return [
    headers.map((h) => escapeCSV(h)).join(','),
    ...rowValues.map((r) => r.map((v) => escapeCSV(v)).join(',')),
  ].join('\r\n');
}

export function workbookToUint8Array(workbook: XLSX.WorkBook): Uint8Array {
  const out = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
  if (out instanceof Uint8Array) return out;
  if (out instanceof ArrayBuffer) return new Uint8Array(out);
  return new Uint8Array(out as ArrayLike<number>);
}

export function getStatementExportFileName(
  statement: AccountStatement,
  ext: 'xlsx' | 'csv' | 'pdf'
): string {
  const prefix =
    statement.accountType === 'official' ? 'Office_Statement' : 'Personal_Statement';
  const start = statement.startDate || 'All';
  const end = statement.endDate || 'Present';
  return sanitizeFileName(`${prefix}_${start}_to_${end}.${ext}`);
}

export function buildItemizedWorkbook(
  expenses: Expense[],
  sheetTitle: string = 'Transactions',
  singleMode?: AppMode
): XLSX.WorkBook {
  const { rows } = buildItemizedExportRows(expenses, singleMode);
  const worksheet = XLSX.utils.json_to_sheet(rows);

  worksheet['!cols'] = singleMode
    ? [
        { wch: 15 },
        { wch: 16 },
        { wch: 24 },
        { wch: 44 },
        { wch: 16 },
      ]
    : [
        { wch: 15 },
        { wch: 16 },
        { wch: 13 },
        { wch: 24 },
        { wch: 44 },
        { wch: 16 },
      ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetTitle.slice(0, 31));
  return workbook;
}

export function buildItemizedCSVContent(expenses: Expense[], singleMode?: AppMode): string {
  const { rows } = buildItemizedExportRows(expenses, singleMode);
  const headers = singleMode
    ? [
        'Date',
        'Transaction Type',
        'Category',
        'Description',
        'Amount (INR)',
      ]
    : [
        'Date',
        'Transaction Type',
        'Account Type',
        'Category',
        'Description',
        'Amount (INR)',
      ];
  const matrix = rows.map((r) => headers.map((h) => r[h]));
  return buildCSVContent(headers, matrix);
}

export async function exportExpensesToExcel(
  expenses: Expense[],
  fileName: string = 'Transaction_Register.xlsx',
  sheetTitle: string = 'Transactions',
  adapter?: NativeShareAdapter,
  singleMode?: AppMode
): Promise<ExportResult> {
  const workbook = buildItemizedWorkbook(expenses, sheetTitle, singleMode);
  const bytes = workbookToUint8Array(workbook);
  return exportBinaryOrTextFile(
    {
      fileName,
      mimeType: MIME_XLSX,
      bytes,
      shareTitle: 'Expense Tracker – Excel Export',
      shareText: `Transaction Register (${expenses.length} records)`,
    },
    adapter
  );
}

export async function exportExpensesToCSV(
  expenses: Expense[],
  fileName: string = 'Transaction_Register.csv',
  adapter?: NativeShareAdapter,
  singleMode?: AppMode
): Promise<ExportResult> {
  const csvContent = buildItemizedCSVContent(expenses, singleMode);
  return exportBinaryOrTextFile(
    {
      fileName,
      mimeType: MIME_CSV,
      utf8Text: csvContent,
      shareTitle: 'Expense Tracker – CSV Export',
      shareText: `Transaction Register CSV (${expenses.length} records)`,
    },
    adapter
  );
}

export function buildStatementExportRows(
  statement: AccountStatement
): Record<string, string | number>[] {
  const isOfficial = statement.accountType === 'official';
  const openingLabel = isOfficial ? 'OPENING ADVANCE BALANCE' : 'OPENING BALANCE';
  const closingLabel = isOfficial
    ? 'CLOSING UNSETTLED ADVANCE BALANCE'
    : 'CLOSING BALANCE';

  const rows: Record<string, string | number>[] = [
    {
      'Date': statement.startDate ? formatDisplayDate(statement.startDate) : '-',
      'Transaction Type': openingLabel,
      'Category': '',
      'Description': 'Balance carried forward before period start',
      'Received (INR)': '',
      'Spent (INR)': '',
      'Running Balance (INR)': Number(statement.openingBalance.toFixed(2)),
    },
    ...statement.entries.map((entry) => ({
      'Date': formatDisplayDate(entry.transaction.date),
      'Transaction Type':
        entry.transaction.transactionType === 'received'
          ? 'Money Received'
          : 'Money Spent',
      'Category': entry.transaction.category,
      'Description': entry.transaction.description,
      'Received (INR)': entry.received > 0 ? Number(entry.received.toFixed(2)) : '',
      'Spent (INR)': entry.spent > 0 ? Number(entry.spent.toFixed(2)) : '',
      'Running Balance (INR)': Number(entry.runningBalance.toFixed(2)),
    })),
    {
      'Date': statement.endDate ? formatDisplayDate(statement.endDate) : '-',
      'Transaction Type': closingLabel,
      'Category': '',
      'Description': `Total Entries: ${statement.entries.length}`,
      'Received (INR)': Number(statement.totalReceived.toFixed(2)),
      'Spent (INR)': Number(statement.totalSpent.toFixed(2)),
      'Running Balance (INR)': Number(statement.closingBalance.toFixed(2)),
    },
  ];

  return rows;
}

export function buildStatementCSVContent(statement: AccountStatement): string {
  const isOfficial = statement.accountType === 'official';
  const openingLabel = isOfficial ? 'OPENING ADVANCE BALANCE' : 'OPENING BALANCE';
  const closingLabel = isOfficial
    ? 'CLOSING UNSETTLED ADVANCE BALANCE'
    : 'CLOSING BALANCE';

  const headers = [
    'Date',
    'Type',
    'Category',
    'Description',
    'Received',
    'Spent',
    'Running Balance',
  ];

  const matrix: (string | number)[][] = [
    [
      statement.startDate ? formatDisplayDate(statement.startDate) : '-',
      openingLabel,
      '',
      'Balance carried forward before period start',
      '',
      '',
      Number(statement.openingBalance.toFixed(2)),
    ],
    ...statement.entries.map((entry) => [
      formatDisplayDate(entry.transaction.date),
      entry.transaction.transactionType === 'received'
        ? 'Money Received'
        : 'Money Spent',
      entry.transaction.category,
      entry.transaction.description,
      entry.received > 0 ? Number(entry.received.toFixed(2)) : '',
      entry.spent > 0 ? Number(entry.spent.toFixed(2)) : '',
      Number(entry.runningBalance.toFixed(2)),
    ]),
    [
      statement.endDate ? formatDisplayDate(statement.endDate) : '-',
      closingLabel,
      '',
      `Total Entries: ${statement.entries.length}`,
      Number(statement.totalReceived.toFixed(2)),
      Number(statement.totalSpent.toFixed(2)),
      Number(statement.closingBalance.toFixed(2)),
    ],
  ];

  return buildCSVContent(headers, matrix);
}

export function buildStatementWorkbook(
  statement: AccountStatement,
  userName?: string,
  companyInfo?: CompanyInfo
): XLSX.WorkBook {
  const isOfficial = statement.accountType === 'official';
  const title = isOfficial
    ? 'Office Advance Statement'
    : 'Personal Financial Statement';

  const ledgerRows = buildStatementExportRows(statement);
  const ledgerSheet = XLSX.utils.json_to_sheet(ledgerRows);
  ledgerSheet['!cols'] = [
    { wch: 13 },
    { wch: 30 },
    { wch: 24 },
    { wch: 44 },
    { wch: 16 },
    { wch: 16 },
    { wch: 20 },
  ];

  const summaryRows = [
    ...(isOfficial && companyInfo?.companyName?.trim()
      ? [
          {
            'Particulars': 'Company Name',
            'Details / Amount (INR)': companyInfo.companyName.trim(),
          },
        ]
      : []),
    ...(isOfficial && companyInfo?.gstin?.trim()
      ? [
          {
            'Particulars': 'GSTIN',
            'Details / Amount (INR)': companyInfo.gstin.trim(),
          },
        ]
      : []),
    ...(userName?.trim()
      ? [
          {
            'Particulars': 'Prepared By / User',
            'Details / Amount (INR)': userName.trim(),
          },
        ]
      : []),
    {
      'Particulars': 'Account Mode',
      'Details / Amount (INR)': isOfficial ? 'Official / Business' : 'Personal',
    },
    {
      'Particulars': 'Statement Period',
      'Details / Amount (INR)': `${statement.startDate ? formatDisplayDate(statement.startDate) : 'Beginning'} to ${statement.endDate ? formatDisplayDate(statement.endDate) : 'Present'}`,
    },
    {
      'Particulars': 'Generated On',
      'Details / Amount (INR)': new Date().toLocaleString('en-IN'),
    },
    {
      'Particulars': isOfficial ? 'Opening Company Advance Balance' : 'Opening Balance',
      'Details / Amount (INR)': Number(statement.openingBalance.toFixed(2)),
    },
    {
      'Particulars': isOfficial
        ? 'Company Advances & Other Official Receipts'
        : 'Salary & Other Receipts',
      'Details / Amount (INR)': Number(statement.totalReceived.toFixed(2)),
    },
    {
      'Particulars': isOfficial ? 'Total Official Money Spent' : 'Total Personal Money Spent',
      'Details / Amount (INR)': Number(statement.totalSpent.toFixed(2)),
    },
    {
      'Particulars': isOfficial ? 'Closing Unsettled Advance Balance' : 'Closing Balance',
      'Details / Amount (INR)': Number(statement.closingBalance.toFixed(2)),
    },
  ];
  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  summarySheet['!cols'] = [{ wch: 44 }, { wch: 28 }];

  const receiptRows = statement.receiptsByCategory.map((r) => ({
    'Receipt Category': r.category,
    'Entries': r.count,
    'Total Received (INR)': Number(r.total.toFixed(2)),
  }));
  receiptRows.push({
    'Receipt Category': 'TOTAL RECEIPTS',
    'Entries': statement.receiptsByCategory.reduce((s, r) => s + r.count, 0),
    'Total Received (INR)': Number(statement.totalReceived.toFixed(2)),
  });
  const receiptSheet = XLSX.utils.json_to_sheet(receiptRows);
  receiptSheet['!cols'] = [{ wch: 28 }, { wch: 12 }, { wch: 20 }];

  const catExpRows = statement.expensesByCategory.map((c) => ({
    'Expense Category': c.category,
    'Entries': c.count,
    'Share (%)': Number(c.percentage.toFixed(1)),
    'Total Spent (INR)': Number(c.total.toFixed(2)),
  }));
  catExpRows.push({
    'Expense Category': 'TOTAL EXPENDITURE',
    'Entries': statement.expensesByCategory.reduce((s, c) => s + c.count, 0),
    'Share (%)': statement.expensesByCategory.length > 0 ? 100 : 0,
    'Total Spent (INR)': Number(statement.totalSpent.toFixed(2)),
  });
  const catSheet = XLSX.utils.json_to_sheet(catExpRows);
  catSheet['!cols'] = [{ wch: 28 }, { wch: 12 }, { wch: 12 }, { wch: 20 }];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, ledgerSheet, title.slice(0, 31));
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Statement Summary');
  XLSX.utils.book_append_sheet(workbook, receiptSheet, 'Receipts Summary');
  XLSX.utils.book_append_sheet(workbook, catSheet, 'Category Expenditure');
  return workbook;
}

export async function exportStatementToExcel(
  statement: AccountStatement,
  fileName?: string,
  adapter?: NativeShareAdapter,
  userName?: string,
  companyInfo?: CompanyInfo
): Promise<ExportResult> {
  const targetName = fileName || getStatementExportFileName(statement, 'xlsx');
  const workbook = buildStatementWorkbook(statement, userName, companyInfo);
  const bytes = workbookToUint8Array(workbook);
  const acctLabel = statement.accountType === 'official' ? 'Official' : 'Personal';

  return exportBinaryOrTextFile(
    {
      fileName: targetName,
      mimeType: MIME_XLSX,
      bytes,
      shareTitle: `Expense Tracker – ${acctLabel} Statement (.xlsx)`,
      shareText: `${acctLabel} statement (${statement.startDate || 'All'} to ${statement.endDate || 'Present'})`,
    },
    adapter
  );
}

export async function exportStatementToCSV(
  statement: AccountStatement,
  fileName?: string,
  adapter?: NativeShareAdapter
): Promise<ExportResult> {
  const targetName = fileName || getStatementExportFileName(statement, 'csv');
  const csvContent = buildStatementCSVContent(statement);
  const acctLabel = statement.accountType === 'official' ? 'Office' : 'Personal';

  return exportBinaryOrTextFile(
    {
      fileName: targetName,
      mimeType: MIME_CSV,
      utf8Text: csvContent,
      shareTitle: `Expense Tracker – ${acctLabel} Statement (.csv)`,
      shareText: `${acctLabel} statement CSV ledger`,
    },
    adapter
  );
}

export function buildGroupedWorkbook(
  payload: GroupedExportPayload,
  sheetTitle: string
): XLSX.WorkBook {
  const rows = buildGroupedExportRows(payload);
  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = payload.columns.map((col) => ({ wch: col.width || 18 }));

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetTitle.slice(0, 31));
  return workbook;
}

export function buildGroupedCSVContent(payload: GroupedExportPayload): string {
  const headers = payload.columns.map((c) => c.header);
  const matrix: (string | number)[][] = payload.rows.map((row) =>
    payload.columns.map((col) => row[col.key] ?? '')
  );

  if (payload.totalRow) {
    matrix.push(payload.columns.map((col) => payload.totalRow?.[col.key] ?? ''));
  }

  return buildCSVContent(headers, matrix);
}

export async function exportGroupedReportToExcel(
  payload: GroupedExportPayload,
  fileName: string,
  sheetTitle: string,
  adapter?: NativeShareAdapter
): Promise<ExportResult> {
  const workbook = buildGroupedWorkbook(payload, sheetTitle);
  const bytes = workbookToUint8Array(workbook);
  return exportBinaryOrTextFile(
    {
      fileName,
      mimeType: MIME_XLSX,
      bytes,
      shareTitle: `Expense Tracker – ${payload.title}`,
      shareText: `${payload.title} (${payload.dateRangeText})`,
    },
    adapter
  );
}

export async function exportGroupedReportToCSV(
  payload: GroupedExportPayload,
  fileName: string,
  adapter?: NativeShareAdapter
): Promise<ExportResult> {
  const csvContent = buildGroupedCSVContent(payload);
  return exportBinaryOrTextFile(
    {
      fileName,
      mimeType: MIME_CSV,
      utf8Text: csvContent,
      shareTitle: `Expense Tracker – ${payload.title}`,
      shareText: `${payload.title} CSV (${payload.dateRangeText})`,
    },
    adapter
  );
}

export async function triggerPrintStatement(
  statement: AccountStatement,
  fileName?: string,
  adapter?: NativeShareAdapter,
  options?: PdfReportOptions
): Promise<ExportResult> {
  const targetName = fileName || getStatementExportFileName(statement, 'pdf');
  const bytes = buildStatementPdfBytes(statement, new Date(), options);
  const acctLabel = statement.accountType === 'official' ? 'Office' : 'Personal';

  return exportBinaryOrTextFile(
    {
      fileName: targetName,
      mimeType: MIME_PDF,
      bytes,
      shareTitle: `Expense Tracker – ${acctLabel} Statement (PDF)`,
      shareText: `${acctLabel} PDF Statement (${statement.startDate || 'All'} to ${statement.endDate || 'Present'})`,
      shareDialogTitle: `Save, Print, or Share ${acctLabel} Statement PDF`,
    },
    adapter
  );
}

export async function triggerPrintReport(
  title: string,
  dateRangeText: string,
  expenses: Expense[],
  fileName?: string,
  adapter?: NativeShareAdapter,
  options?: PdfReportOptions
): Promise<ExportResult> {
  const defaultName = `${title.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.pdf`;
  const targetName = fileName || defaultName;
  const bytes = buildRegisterPdfBytes(title, dateRangeText, expenses, new Date(), options);

  return exportBinaryOrTextFile(
    {
      fileName: targetName,
      mimeType: MIME_PDF,
      bytes,
      shareTitle: `Expense Tracker – ${title} (PDF)`,
      shareText: `${title} (${dateRangeText})`,
      shareDialogTitle: `Save, Print, or Share ${title} PDF`,
    },
    adapter
  );
}

export async function triggerPrintGroupedReport(
  payload: GroupedExportPayload,
  fileName?: string,
  adapter?: NativeShareAdapter,
  userName?: string
): Promise<ExportResult> {
  const defaultName = `${payload.title.replace(/\s+/g, '_')}_${payload.dateRangeText.replace(/\s+/g, '_')}.pdf`;
  const targetName = fileName || defaultName;
  const bytes = buildGroupedReportPdfBytes(payload, new Date(), userName ?? payload.userName);

  return exportBinaryOrTextFile(
    {
      fileName: targetName,
      mimeType: MIME_PDF,
      bytes,
      shareTitle: `Expense Tracker – ${payload.title} (PDF)`,
      shareText: `${payload.title} (${payload.dateRangeText})`,
      shareDialogTitle: `Save, Print, or Share ${payload.title} PDF`,
    },
    adapter
  );
}
