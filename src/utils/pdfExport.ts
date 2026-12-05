import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AccountStatement,
  AdvanceReconciliationSummary,
  AppMode,
  CompanyInfo,
  DateWiseExpenditureSummary,
  Expense,
} from '../types/index.ts';
import {
  aggregateByCategory,
  calculateAdvanceReconciliation,
  calculateDateWiseSummary,
  formatDisplayDate,
} from './calculations.ts';

export interface PdfGroupedColumn {
  key: string;
  header: string;
  align?: 'left' | 'center' | 'right';
  isCurrency?: boolean;
}

export interface PdfGroupedPayload {
  title: string;
  dateRangeText: string;
  columns: PdfGroupedColumn[];
  rows: Record<string, string | number>[];
  totalRow?: Record<string, string | number>;
  summaryCards?: { label: string; value: string }[];
  userName?: string;
  appMode?: AppMode;
  companyInfo?: CompanyInfo;
  filterSummary?: string;
}

export interface PdfReportOptions {
  userName?: string;
  appMode?: AppMode;
  companyInfo?: CompanyInfo;
  filterSummary?: string;
  advanceReconciliation?: AdvanceReconciliationSummary;
  dateWiseSummary?: DateWiseExpenditureSummary;
}

/**
 * Built-in jsPDF standard fonts (Helvetica) do not encode U+20B9 (₹).
 * Format Indian Rupee values cleanly using ASCII "Rs." with exact Indian comma grouping.
 */
export function formatPdfINR(amount: number | null | undefined, showPrefix: boolean = true): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return showPrefix ? 'Rs. 0.00' : '0.00';
  }
  const isNegative = amount < 0;
  const absAmount = Math.abs(amount);
  const fixed = absAmount.toFixed(2);
  const [integerPart, decimalPart] = fixed.split('.');

  let grouped = '';
  if (integerPart.length <= 3) {
    grouped = integerPart;
  } else {
    const lastThree = integerPart.slice(-3);
    const remaining = integerPart.slice(0, -3);
    const withCommas = remaining.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    grouped = `${withCommas},${lastThree}`;
  }

  const formatted = `${grouped}.${decimalPart}`;
  const sign = isNegative ? '-' : '';
  return showPrefix ? `${sign}Rs. ${formatted}` : `${sign}${formatted}`;
}

export function sanitizePdfText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/₹/g, 'Rs. ')
    .replace(/[–—]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/•/g, '|')
    .replace(/[^\x20-\x7E\n\r\t]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function getLastAutoTableY(doc: jsPDF, fallbackY: number): number {
  const lastTable = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
  return typeof lastTable?.finalY === 'number' ? lastTable.finalY : fallbackY;
}

function applyPageHeadersAndFooters(
  doc: jsPDF,
  config: {
    reportTitle: string;
    userName?: string;
    companyInfo?: CompanyInfo;
    metaLine: string;
    accentRgb: [number, number, number];
  }
): void {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const leftMargin = 12;
  const rightMargin = 12;
  const cleanUser = sanitizePdfText(config.userName || '');
  const cleanCompany = sanitizePdfText(config.companyInfo?.companyName || '');
  const rightPrimary = cleanCompany || (cleanUser ? `Prepared by: ${cleanUser}` : 'Offline Financial Report');
  const rightSecondary = cleanCompany && cleanUser ? `Prepared by: ${cleanUser}` : 'Expense Tracker';

  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);

    // Continuation header on pages 2..N (reserved within margin.top = 24mm)
    if (page > 1) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(sanitizePdfText(config.reportTitle), leftMargin, 10.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      doc.text(sanitizePdfText(config.metaLine), leftMargin, 15.5, {
        maxWidth: pageWidth - 95,
      });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(config.accentRgb[0], config.accentRgb[1], config.accentRgb[2]);
      doc.text(rightPrimary, pageWidth - rightMargin, 10.5, { align: 'right', maxWidth: 80 });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(rightSecondary, pageWidth - rightMargin, 15.5, { align: 'right', maxWidth: 80 });

      doc.setDrawColor(config.accentRgb[0], config.accentRgb[1], config.accentRgb[2]);
      doc.setLineWidth(0.5);
      doc.line(leftMargin, 18.5, pageWidth - rightMargin, 18.5);
    }

    // Bottom footer across all pages (reserved within margin.bottom = 16mm)
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.line(leftMargin, pageHeight - 11, pageWidth - rightMargin, pageHeight - 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    const footerParts = [sanitizePdfText(config.reportTitle)];
    if (cleanCompany) footerParts.push(cleanCompany);
    if (cleanUser) footerParts.push(cleanUser);
    doc.text(footerParts.join('  |  '), leftMargin, pageHeight - 6.5);
    doc.text(`Page ${page} of ${totalPages}`, pageWidth - rightMargin, pageHeight - 6.5, {
      align: 'right',
    });
  }
}

function drawDocumentHeader(
  doc: jsPDF,
  title: string,
  metaLine: string,
  accentRgb: [number, number, number],
  userName?: string,
  companyInfo?: CompanyInfo
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const leftMargin = 12;
  const rightMargin = 12;
  const cleanUser = sanitizePdfText(userName || '');
  const cleanCompany = sanitizePdfText(companyInfo?.companyName || '');
  const companyMetaParts: string[] = [];
  if (companyInfo?.gstin) companyMetaParts.push(`GSTIN: ${sanitizePdfText(companyInfo.gstin)}`);
  if (companyInfo?.contactNumber) companyMetaParts.push(sanitizePdfText(companyInfo.contactNumber));
  if (companyInfo?.email) companyMetaParts.push(sanitizePdfText(companyInfo.email));
  if (companyInfo?.address) companyMetaParts.push(sanitizePdfText(companyInfo.address));

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(15, 23, 42);
  doc.text(sanitizePdfText(title), leftMargin, 14, { maxWidth: pageWidth - 102 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(sanitizePdfText(metaLine), leftMargin, 19.5, { maxWidth: pageWidth - 102 });

  const rightTitle = cleanCompany || (cleanUser ? `User: ${cleanUser}` : 'Expense Tracker');
  const rightSub = cleanCompany
    ? [cleanUser ? `Prepared by: ${cleanUser}` : '', ...companyMetaParts].filter(Boolean).join(' | ') ||
      'Expense Tracker'
    : cleanUser
      ? 'Expense Tracker | Offline Ledger'
      : 'Local Offline Database';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(accentRgb[0], accentRgb[1], accentRgb[2]);
  doc.text(rightTitle, pageWidth - rightMargin, 14, {
    align: 'right',
    maxWidth: 88,
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(rightSub, pageWidth - rightMargin, 19.5, {
    align: 'right',
    maxWidth: 92,
  });

  doc.setDrawColor(accentRgb[0], accentRgb[1], accentRgb[2]);
  doc.setLineWidth(0.7);
  doc.line(leftMargin, 23.5, pageWidth - rightMargin, 23.5);

  return 27.5;
}

function drawSummaryCards(
  doc: jsPDF,
  startY: number,
  cards: { label: string; value: string; valueColor?: [number, number, number] }[]
): number {
  const leftMargin = 12;
  const pageWidth = doc.internal.pageSize.getWidth();
  const printableWidth = pageWidth - leftMargin * 2;
  const gap = 3.5;
  const cardWidth = (printableWidth - gap * (cards.length - 1)) / cards.length;
  const cardHeight = 15.5;

  cards.forEach((card, idx) => {
    const x = leftMargin + idx * (cardWidth + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, startY, cardWidth, cardHeight, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(100, 116, 139);
    doc.text(sanitizePdfText(card.label.toUpperCase()), x + 2.8, startY + 5, {
      maxWidth: cardWidth - 5.6,
    });

    const color = card.valueColor || [15, 23, 42];
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.8);
    doc.setTextColor(color[0], color[1], color[2]);
    doc.text(sanitizePdfText(card.value), x + 2.8, startY + 11.8, {
      maxWidth: cardWidth - 5.6,
    });
  });

  return startY + cardHeight + 5.5;
}

function drawSectionHeading(doc: jsPDF, y: number, heading: string): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  let currentY = y;
  if (currentY > pageHeight - 34) {
    doc.addPage();
    currentY = 25;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(15, 23, 42);
  doc.text(sanitizePdfText(heading), 12, currentY);
  return currentY + 2.2;
}

function drawAdvanceReconciliationSection(
  doc: jsPDF,
  cursorY: number,
  advanceSummary: AdvanceReconciliationSummary
): number {
  let y = drawSectionHeading(doc, cursorY, 'Advance Tracking & Reconciliation Summary');

  autoTable(doc, {
    startY: y,
    margin: { top: 24, right: 12, bottom: 16, left: 12 },
    tableWidth: 273,
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    theme: 'grid',
    head: [[
      'Opening Unadjusted Advance',
      'Advances Received (+)',
      'Expenses Incurred (-)',
      'Advances Settled (-)',
      'Refunds Returned (-)',
      'Closing Unadjusted Advance',
    ]],
    body: [[
      formatPdfINR(advanceSummary.openingUnadjustedAdvance),
      formatPdfINR(advanceSummary.advancesReceived),
      formatPdfINR(advanceSummary.expensesIncurred),
      formatPdfINR(advanceSummary.advancesSettled),
      formatPdfINR(advanceSummary.refundsReturned),
      formatPdfINR(advanceSummary.closingUnadjustedAdvance),
    ]],
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.2,
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      halign: 'right',
      fontStyle: 'bold',
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.4,
      halign: 'right',
    },
  });

  y = getLastAutoTableY(doc, y) + 4.5;

  if (advanceSummary.employeeAdvancesGiven > 0 || advanceSummary.refundsRecovered > 0) {
    autoTable(doc, {
      startY: y,
      margin: { top: 24, right: 12, bottom: 16, left: 12 },
      tableWidth: 273,
      rowPageBreak: 'avoid',
      theme: 'grid',
      head: [['Employee Advances Paid Out', 'Refunds Recovered from Staff', 'Other Receipts / Income (Non-Advance)']],
      body: [[
        formatPdfINR(advanceSummary.employeeAdvancesGiven),
        formatPdfINR(advanceSummary.refundsRecovered),
        formatPdfINR(advanceSummary.otherIncomeReceipts),
      ]],
      styles: {
        font: 'helvetica',
        fontSize: 7.8,
        cellPadding: 2,
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
        halign: 'right',
        textColor: [30, 41, 59],
      },
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        halign: 'right',
      },
    });
    y = getLastAutoTableY(doc, y) + 4.5;
  }

  return y;
}

function drawDateWiseSummarySection(
  doc: jsPDF,
  cursorY: number,
  dateWise: DateWiseExpenditureSummary
): number {
  let y = drawSectionHeading(doc, cursorY, 'Date-wise Expenditure Summary');
  const highestText = dateWise.highestSpendingDay
    ? `${formatDisplayDate(dateWise.highestSpendingDay.date)} (${formatPdfINR(dateWise.highestSpendingDay.totalSpent)})`
    : 'N/A';

  autoTable(doc, {
    startY: y,
    margin: { top: 24, right: 12, bottom: 16, left: 12 },
    tableWidth: 273,
    rowPageBreak: 'avoid',
    theme: 'grid',
    head: [[
      'Total Period Expenditure',
      'Total Spending Days',
      'Average Daily Expenditure',
      'Highest Spending Day',
    ]],
    body: [[
      formatPdfINR(dateWise.totalSpent),
      String(dateWise.spendingDaysCount),
      formatPdfINR(dateWise.averageDailyExpenditure),
      sanitizePdfText(highestText),
    ]],
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.1,
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      fontStyle: 'bold',
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
  });

  y = getLastAutoTableY(doc, y) + 5;
  return y;
}

export function buildStatementPdfDocument(
  statement: AccountStatement,
  generatedAt: Date = new Date(),
  options?: PdfReportOptions
): jsPDF {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const isOfficial = statement.accountType === 'official';
  const accountName = isOfficial
    ? sanitizePdfText(options?.companyInfo?.companyName || '') || 'Official / Business'
    : 'Personal';
  const reportTitle = isOfficial
    ? 'Expense Tracker - Official Company Advance & Expense Statement'
    : 'Expense Tracker - Personal Income & Expense Statement';

  const startLabel = statement.startDate ? formatDisplayDate(statement.startDate) : 'Beginning';
  const endLabel = statement.endDate ? formatDisplayDate(statement.endDate) : 'Present';
  const generatedStr = generatedAt.toLocaleString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const metaLine = `Mode: ${isOfficial ? 'Official / Business' : 'Personal'} (${accountName})  |  Period: ${startLabel} to ${endLabel}  |  Generated: ${generatedStr}`;
  const accentRgb: [number, number, number] = isOfficial ? [217, 119, 6] : [2, 132, 199];

  let cursorY = drawDocumentHeader(
    doc,
    reportTitle,
    metaLine,
    accentRgb,
    options?.userName,
    isOfficial ? options?.companyInfo : undefined
  );

  const openingLabel = isOfficial ? 'Opening Company Advance' : 'Opening Balance';
  const receivedLabel = isOfficial ? 'Company Advances & Receipts' : 'Total Receipts';
  const spentLabel = isOfficial ? 'Official Expenses' : 'Total Expenses';
  const closingLabel = isOfficial ? 'Closing Unsettled Advance' : 'Closing Balance';

  cursorY = drawSummaryCards(doc, cursorY, [
    { label: openingLabel, value: formatPdfINR(statement.openingBalance) },
    { label: receivedLabel, value: formatPdfINR(statement.totalReceived), valueColor: [4, 120, 87] },
    { label: spentLabel, value: formatPdfINR(statement.totalSpent), valueColor: [190, 18, 60] },
    {
      label: closingLabel,
      value: formatPdfINR(statement.closingBalance),
      valueColor: statement.closingBalance < 0 ? [190, 18, 60] : [15, 23, 42],
    },
  ]);

  const periodTxs = statement.entries.map((e) => e.transaction);
  const advanceSummary =
    options?.advanceReconciliation ||
    calculateAdvanceReconciliation(periodTxs, statement.accountType, '', '');
  const hasAdvances =
    isOfficial ||
    advanceSummary.advancesReceived > 0 ||
    advanceSummary.employeeAdvancesGiven > 0 ||
    advanceSummary.advancesSettled > 0 ||
    advanceSummary.totalRefunds > 0;

  if (hasAdvances) {
    cursorY = drawAdvanceReconciliationSection(doc, cursorY, advanceSummary);
  }

  const dateWiseSummary = options?.dateWiseSummary || calculateDateWiseSummary(periodTxs);
  cursorY = drawDateWiseSummarySection(doc, cursorY, dateWiseSummary);

  // Receipts Summary Table
  cursorY = drawSectionHeading(doc, cursorY, 'Receipts Summary');
  const receiptsBody =
    statement.receiptsByCategory.length === 0
      ? [['No receipts recorded in selected period', '0', '0.00']]
      : statement.receiptsByCategory.map((r) => [
          sanitizePdfText(r.category),
          String(r.count),
          formatPdfINR(r.total, false),
        ]);

  autoTable(doc, {
    startY: cursorY,
    margin: { top: 24, right: 12, bottom: 16, left: 12 },
    tableWidth: 273,
    showHead: 'everyPage',
    showFoot: 'lastPage',
    rowPageBreak: 'avoid',
    theme: 'grid',
    head: [['Receipt Category', 'Entries', 'Amount Received (Rs.)']],
    body: receiptsBody,
    foot: [['Total Receipts', String(statement.receiptsByCategory.reduce((s, r) => s + r.count, 0)), formatPdfINR(statement.totalReceived)]],
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2,
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      textColor: [30, 41, 59],
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [236, 253, 245],
      textColor: [6, 95, 70],
      fontStyle: 'bold',
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 163, halign: 'left' },
      1: { cellWidth: 40, halign: 'center' },
      2: { cellWidth: 70, halign: 'right', textColor: [4, 120, 87], fontStyle: 'bold' },
    },
  });

  cursorY = getLastAutoTableY(doc, cursorY) + 5;

  // Category-wise Expense Summary Table
  cursorY = drawSectionHeading(doc, cursorY, 'Category-wise Expense Summary');
  const totalCategorySpend = statement.expensesByCategory.reduce((s, c) => s + c.total, 0);
  const expenseCatBody =
    statement.expensesByCategory.length === 0
      ? [['No expenses recorded in selected period', '0', '0.0%', '0.00']]
      : statement.expensesByCategory.map((c) => [
          sanitizePdfText(c.category),
          String(c.count),
          `${c.percentage.toFixed(1)}%`,
          formatPdfINR(c.total, false),
        ]);

  autoTable(doc, {
    startY: cursorY,
    margin: { top: 24, right: 12, bottom: 16, left: 12 },
    tableWidth: 273,
    showHead: 'everyPage',
    showFoot: 'lastPage',
    rowPageBreak: 'avoid',
    theme: 'grid',
    head: [['Expense Category', 'Entries', 'Share (%)', 'Amount Spent (Rs.)']],
    body: expenseCatBody,
    foot: [[
      'Total Expenses',
      String(statement.expensesByCategory.reduce((s, c) => s + c.count, 0)),
      statement.expensesByCategory.length > 0 ? '100.0%' : '0.0%',
      formatPdfINR(totalCategorySpend),
    ]],
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2,
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      textColor: [30, 41, 59],
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [255, 241, 242],
      textColor: [159, 18, 57],
      fontStyle: 'bold',
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 133, halign: 'left' },
      1: { cellWidth: 35, halign: 'center' },
      2: { cellWidth: 35, halign: 'right' },
      3: { cellWidth: 70, halign: 'right', textColor: [190, 18, 60], fontStyle: 'bold' },
    },
  });

  cursorY = getLastAutoTableY(doc, cursorY) + 5;

  // Chronological Ledger with Running Balance (273mm total column width)
  cursorY = drawSectionHeading(doc, cursorY, 'Chronological Ledger with Running Balance');

  const ledgerBody: any[] = [
    [
      {
        content: sanitizePdfText(statement.startDate ? formatDisplayDate(statement.startDate) : '-'),
        styles: { fillColor: [241, 245, 249], fontStyle: 'bold' },
      },
      {
        content: isOfficial ? 'Opening Company Advance Balance (Brought Forward)' : 'Opening Balance (Brought Forward)',
        colSpan: 3,
        styles: { fillColor: [241, 245, 249], fontStyle: 'bold', textColor: [15, 23, 42] },
      },
      { content: '-', styles: { fillColor: [241, 245, 249], halign: 'right' } },
      { content: '-', styles: { fillColor: [241, 245, 249], halign: 'right' } },
      {
        content: formatPdfINR(statement.openingBalance, false),
        styles: {
          fillColor: [241, 245, 249],
          halign: 'right',
          fontStyle: 'bold',
          textColor: statement.openingBalance < 0 ? [190, 18, 60] : [15, 23, 42],
        },
      },
    ],
  ];

  if (statement.entries.length === 0) {
    ledgerBody.push([
      {
        content: `No ${isOfficial ? 'office' : 'personal'} transactions recorded in this statement period.`,
        colSpan: 7,
        styles: { halign: 'center', textColor: [100, 116, 139], fontStyle: 'italic' },
      },
    ]);
  } else {
    for (const entry of statement.entries) {
      const tx = entry.transaction;
      const isReceived = tx.transactionType === 'received';
      ledgerBody.push([
        sanitizePdfText(formatDisplayDate(tx.date)),
        {
          content: isReceived ? 'Received' : 'Spent',
          styles: {
            fontStyle: 'bold',
            textColor: isReceived ? [4, 120, 87] : [190, 18, 60],
          },
        },
        sanitizePdfText(tx.category),
        sanitizePdfText(tx.description),
        {
          content: entry.received > 0 ? formatPdfINR(entry.received, false) : '-',
          styles: {
            halign: 'right',
            fontStyle: entry.received > 0 ? 'bold' : 'normal',
            textColor: entry.received > 0 ? [4, 120, 87] : [100, 116, 139],
          },
        },
        {
          content: entry.spent > 0 ? formatPdfINR(entry.spent, false) : '-',
          styles: {
            halign: 'right',
            fontStyle: entry.spent > 0 ? 'bold' : 'normal',
            textColor: entry.spent > 0 ? [190, 18, 60] : [100, 116, 139],
          },
        },
        {
          content: formatPdfINR(entry.runningBalance, false),
          styles: {
            halign: 'right',
            fontStyle: 'bold',
            textColor: entry.runningBalance < 0 ? [190, 18, 60] : [15, 23, 42],
          },
        },
      ]);
    }
  }

  ledgerBody.push([
    {
      content: sanitizePdfText(statement.endDate ? formatDisplayDate(statement.endDate) : '-'),
      styles: { fillColor: [226, 232, 240], fontStyle: 'bold', textColor: [15, 23, 42] },
    },
    {
      content: `${closingLabel} (${statement.entries.length} entries)`,
      colSpan: 3,
      styles: { fillColor: [226, 232, 240], fontStyle: 'bold', textColor: [15, 23, 42] },
    },
    {
      content: formatPdfINR(statement.totalReceived),
      styles: { fillColor: [226, 232, 240], halign: 'right', fontStyle: 'bold', textColor: [4, 120, 87] },
    },
    {
      content: formatPdfINR(statement.totalSpent),
      styles: { fillColor: [226, 232, 240], halign: 'right', fontStyle: 'bold', textColor: [190, 18, 60] },
    },
    {
      content: formatPdfINR(statement.closingBalance),
      styles: {
        fillColor: [226, 232, 240],
        halign: 'right',
        fontStyle: 'bold',
        textColor: statement.closingBalance < 0 ? [190, 18, 60] : [15, 23, 42],
      },
    },
  ]);

  // Sum of widths: 22+19+48+97+27+27+33 = 273mm
  autoTable(doc, {
    startY: cursorY,
    margin: { top: 24, right: 12, bottom: 16, left: 12 },
    tableWidth: 273,
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    theme: 'grid',
    head: [[
      'Date',
      'Type',
      'Category',
      'Description',
      'Received (Rs.)',
      'Spent (Rs.)',
      'Running Balance (Rs.)',
    ]],
    body: ledgerBody,
    styles: {
      font: 'helvetica',
      fontSize: 7.4,
      cellPadding: 1.8,
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      textColor: [30, 41, 59],
      overflow: 'linebreak',
      valign: 'middle',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.4,
    },
    alternateRowStyles: {
      fillColor: [250, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 22, halign: 'left' },
      1: { cellWidth: 19, halign: 'left' },
      2: { cellWidth: 48, halign: 'left' },
      3: { cellWidth: 97, halign: 'left' },
      4: { cellWidth: 27, halign: 'right' },
      5: { cellWidth: 27, halign: 'right' },
      6: { cellWidth: 33, halign: 'right' },
    },
  });

  applyPageHeadersAndFooters(doc, {
    reportTitle,
    userName: options?.userName,
    companyInfo: isOfficial ? options?.companyInfo : undefined,
    metaLine,
    accentRgb,
  });
  return doc;
}

export function buildStatementPdfBytes(
  statement: AccountStatement,
  generatedAt: Date = new Date(),
  options?: PdfReportOptions
): Uint8Array {
  const doc = buildStatementPdfDocument(statement, generatedAt, options);
  return new Uint8Array(doc.output('arraybuffer'));
}

export function buildGroupedReportPdfDocument(
  payload: PdfGroupedPayload,
  generatedAt: Date = new Date(),
  userName?: string
): jsPDF {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const reportTitle = `Expense Tracker - ${payload.title}`;
  const effectiveUser = userName ?? payload.userName;
  const generatedStr = generatedAt.toLocaleString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  const filterPart = payload.filterSummary ? `  |  Filters: ${payload.filterSummary}` : '';
  const metaLine = `Report Period: ${payload.dateRangeText}${filterPart}  |  Generated: ${generatedStr}`;
  const isOfficial = payload.appMode === 'official';
  const accentRgb: [number, number, number] = isOfficial ? [217, 119, 6] : [2, 132, 199];

  let cursorY = drawDocumentHeader(
    doc,
    reportTitle,
    metaLine,
    accentRgb,
    effectiveUser,
    isOfficial ? payload.companyInfo : undefined
  );

  if (payload.summaryCards && payload.summaryCards.length > 0) {
    cursorY = drawSummaryCards(
      doc,
      cursorY,
      payload.summaryCards.map((c) => ({
        label: c.label,
        value: sanitizePdfText(c.value),
      }))
    );
  }

  const head = [payload.columns.map((col) => sanitizePdfText(col.header.replace(/\(INR\)/gi, '(Rs.)')))];
  const formatCell = (col: PdfGroupedColumn, raw: string | number | undefined): string => {
    if (raw === undefined || raw === null || raw === '') return '';
    if (col.isCurrency && typeof raw === 'number') {
      return formatPdfINR(raw, false);
    }
    return sanitizePdfText(raw);
  };

  const body: any[] =
    payload.rows.length === 0
      ? [[{ content: 'No records found for this report period.', colSpan: payload.columns.length, styles: { halign: 'center', fontStyle: 'italic' } }]]
      : payload.rows.map((row) =>
          payload.columns.map((col) => ({
            content: formatCell(col, row[col.key]),
            styles: { halign: col.align || 'left' },
          }))
        );

  if (payload.totalRow) {
    body.push(
      payload.columns.map((col) => ({
        content: formatCell(col, payload.totalRow?.[col.key]),
        styles: {
          halign: col.align || 'left',
          fillColor: [226, 232, 240],
          textColor: [15, 23, 42],
          fontStyle: 'bold',
        },
      }))
    );
  }

  const columnStyles: Record<number, { halign?: 'left' | 'center' | 'right' }> = {};
  payload.columns.forEach((col, i) => {
    columnStyles[i] = { halign: col.align || 'left' };
  });

  autoTable(doc, {
    startY: cursorY,
    margin: { top: 24, right: 12, bottom: 16, left: 12 },
    tableWidth: 273,
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    theme: 'grid',
    head,
    body,
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      cellPadding: 2.2,
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      textColor: [30, 41, 59],
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [250, 250, 252],
    },
    columnStyles,
  });

  applyPageHeadersAndFooters(doc, {
    reportTitle,
    userName: effectiveUser,
    companyInfo: isOfficial ? payload.companyInfo : undefined,
    metaLine,
    accentRgb,
  });
  return doc;
}

export function buildGroupedReportPdfBytes(
  payload: PdfGroupedPayload,
  generatedAt: Date = new Date(),
  userName?: string
): Uint8Array {
  const doc = buildGroupedReportPdfDocument(payload, generatedAt, userName);
  return new Uint8Array(doc.output('arraybuffer'));
}

export function buildRegisterPdfDocument(
  title: string,
  dateRangeText: string,
  expenses: Expense[],
  generatedAt: Date = new Date(),
  options?: PdfReportOptions
): jsPDF {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const isSingleMode = options?.appMode === 'personal' || options?.appMode === 'official';
  const isOfficial = options?.appMode === 'official';
  const reportTitle = `Expense Tracker - ${title}`;
  const generatedStr = generatedAt.toLocaleString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

  let totalReceived = 0;
  let totalSpent = 0;
  let personalSpent = 0;
  let officialSpent = 0;

  for (const e of expenses) {
    const amt = Number(e.amount) || 0;
    if (e.transactionType === 'received') {
      totalReceived += amt;
    } else {
      totalSpent += amt;
      if (e.type === 'personal') personalSpent += amt;
      else officialSpent += amt;
    }
  }
  const netBalance = totalReceived - totalSpent;
  const filterPart = options?.filterSummary ? `  |  Filters: ${options.filterSummary}` : '';
  const metaLine = `Period: ${dateRangeText}  |  Records: ${expenses.length}${filterPart}  |  Generated: ${generatedStr}`;
  const accentRgb: [number, number, number] = isOfficial ? [217, 119, 6] : [2, 132, 199];

  let cursorY = drawDocumentHeader(
    doc,
    reportTitle,
    metaLine,
    accentRgb,
    options?.userName,
    isOfficial ? options?.companyInfo : undefined
  );

  const dateWiseSummary = options?.dateWiseSummary || calculateDateWiseSummary(expenses);
  const categoryBreakdown = aggregateByCategory(expenses);

  cursorY = drawSummaryCards(doc, cursorY, [
    { label: 'Total Received', value: formatPdfINR(totalReceived), valueColor: [4, 120, 87] },
    { label: 'Total Spent', value: formatPdfINR(totalSpent), valueColor: [190, 18, 60] },
    {
      label: 'Net Balance',
      value: formatPdfINR(netBalance),
      valueColor: netBalance < 0 ? [190, 18, 60] : [4, 120, 87],
    },
    { label: 'Spending Days', value: String(dateWiseSummary.spendingDaysCount) },
    { label: 'Avg Daily Spend', value: formatPdfINR(dateWiseSummary.averageDailyExpenditure) },
  ]);

  // Include Official Advance Reconciliation if Official records or advance items exist
  const officialTxs = expenses.filter((e) => e.type === 'official');
  if (officialTxs.length > 0 && options?.appMode !== 'personal') {
    const advSummary =
      options?.advanceReconciliation ||
      calculateAdvanceReconciliation(expenses, 'official', '', '');
    cursorY = drawAdvanceReconciliationSection(doc, cursorY, advSummary);
  }

  // Date-wise Expenditure Summary
  cursorY = drawDateWiseSummarySection(doc, cursorY, dateWiseSummary);

  // Category-wise Expense Summary
  cursorY = drawSectionHeading(doc, cursorY, 'Category-wise Expense Summary');
  const totalCatExpense = categoryBreakdown.reduce((s, c) => s + c.total, 0);
  autoTable(doc, {
    startY: cursorY,
    margin: { top: 24, right: 12, bottom: 16, left: 12 },
    tableWidth: 273,
    showHead: 'everyPage',
    showFoot: 'lastPage',
    rowPageBreak: 'avoid',
    theme: 'grid',
    head: [['Expense Category', 'Entries', 'Share (%)', 'Amount Spent (Rs.)']],
    body:
      categoryBreakdown.length === 0
        ? [['No final expense records in selection', '0', '0.0%', '0.00']]
        : categoryBreakdown.map((c) => [
            sanitizePdfText(c.category),
            String(c.count),
            `${c.percentage.toFixed(1)}%`,
            formatPdfINR(c.total, false),
          ]),
    foot: [[
      'Total Category Expenditure',
      String(categoryBreakdown.reduce((s, c) => s + c.count, 0)),
      categoryBreakdown.length > 0 ? '100.0%' : '0.0%',
      formatPdfINR(totalCatExpense),
    ]],
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2,
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      textColor: [30, 41, 59],
    },
    headStyles: {
      fillColor: [255, 241, 242],
      textColor: [159, 18, 57],
      fontStyle: 'bold',
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 133, halign: 'left' },
      1: { cellWidth: 35, halign: 'center' },
      2: { cellWidth: 35, halign: 'right' },
      3: { cellWidth: 70, halign: 'right', textColor: [190, 18, 60], fontStyle: 'bold' },
    },
  });
  cursorY = getLastAutoTableY(doc, cursorY) + 5;

  // Itemized Transaction Register Table
  cursorY = drawSectionHeading(doc, cursorY, 'Transaction Register');
  const colCount = isSingleMode ? 5 : 6;
  const body: any[] =
    expenses.length === 0
      ? [[{ content: 'No transactions matching the selected filters.', colSpan: colCount, styles: { halign: 'center', fontStyle: 'italic' } }]]
      : expenses.map((e) => {
          const isReceived = e.transactionType === 'received';
          const row = [
            sanitizePdfText(formatDisplayDate(e.date)),
            {
              content: isReceived ? 'Received' : 'Spent',
              styles: {
                fontStyle: 'bold',
                textColor: isReceived ? [4, 120, 87] : [190, 18, 60],
              },
            },
            ...(isSingleMode ? [] : [e.type === 'personal' ? 'Personal' : 'Official']),
            sanitizePdfText(e.category),
            sanitizePdfText(e.description),
            {
              content: `${isReceived ? '+' : '-'}${formatPdfINR(e.amount, false)}`,
              styles: {
                halign: 'right',
                fontStyle: 'bold',
                textColor: isReceived ? [4, 120, 87] : [190, 18, 60],
              },
            },
          ];
          return row;
        });

  const footerLabel = isSingleMode
    ? `Summary (${expenses.length} records)  |  Received: ${formatPdfINR(totalReceived)}  |  Spent: ${formatPdfINR(totalSpent)}`
    : `Summary (${expenses.length} records)  |  Received: ${formatPdfINR(totalReceived)}  |  Personal Spent: ${formatPdfINR(personalSpent)}  |  Official Spent: ${formatPdfINR(officialSpent)}`;

  body.push([
    {
      content: footerLabel,
      colSpan: isSingleMode ? 4 : 5,
      styles: { fillColor: [226, 232, 240], fontStyle: 'bold', textColor: [15, 23, 42] },
    },
    {
      content: formatPdfINR(netBalance),
      styles: {
        fillColor: [226, 232, 240],
        halign: 'right',
        fontStyle: 'bold',
        textColor: netBalance < 0 ? [190, 18, 60] : [4, 120, 87],
      },
    },
  ]);

  autoTable(doc, {
    startY: cursorY,
    margin: { top: 24, right: 12, bottom: 16, left: 12 },
    tableWidth: 273,
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    theme: 'grid',
    head: [
      isSingleMode
        ? ['Date', 'Type', 'Category', 'Description', 'Amount (Rs.)']
        : ['Date', 'Type', 'Account', 'Category', 'Description', 'Amount (Rs.)'],
    ],
    body,
    styles: {
      font: 'helvetica',
      fontSize: 7.8,
      cellPadding: 1.9,
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      textColor: [30, 41, 59],
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [250, 250, 252],
    },
    columnStyles: isSingleMode
      ? {
          0: { cellWidth: 26, halign: 'left' },
          1: { cellWidth: 24, halign: 'left' },
          2: { cellWidth: 54, halign: 'left' },
          3: { cellWidth: 129, halign: 'left' },
          4: { cellWidth: 40, halign: 'right' },
        }
      : {
          0: { cellWidth: 24, halign: 'left' },
          1: { cellWidth: 22, halign: 'left' },
          2: { cellWidth: 23, halign: 'left' },
          3: { cellWidth: 48, halign: 'left' },
          4: { cellWidth: 118, halign: 'left' },
          5: { cellWidth: 38, halign: 'right' },
        },
  });

  applyPageHeadersAndFooters(doc, {
    reportTitle,
    userName: options?.userName,
    companyInfo: isOfficial ? options?.companyInfo : undefined,
    metaLine,
    accentRgb,
  });
  return doc;
}

export function buildRegisterPdfBytes(
  title: string,
  dateRangeText: string,
  expenses: Expense[],
  generatedAt: Date = new Date(),
  options?: PdfReportOptions
): Uint8Array {
  const doc = buildRegisterPdfDocument(title, dateRangeText, expenses, generatedAt, options);
  return new Uint8Array(doc.output('arraybuffer'));
}
