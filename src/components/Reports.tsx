import React, { useState, useMemo, useEffect } from 'react';
import { AppMode, Category, CompanyInfo, Expense } from '../types/index.ts';
import {
  formatINR,
  formatDisplayDate,
  formatDisplayMonth,
  buildAccountStatement,
  applyReportFilters,
  calculateAdvanceReconciliation,
  calculateDateWiseSummary,
  isFinalExpenditureTransaction,
} from '../utils/calculations.ts';
import {
  exportGroupedReportToExcel,
  exportGroupedReportToCSV,
  triggerPrintGroupedReport,
  exportStatementToExcel,
  exportStatementToCSV,
  triggerPrintStatement,
  GroupedExportPayload,
  ExportResult,
} from '../utils/exportUtils.ts';
import {
  Calendar,
  FileSpreadsheet,
  FileText,
  Printer,
  User,
  Building2,
  Tag,
  TrendingUp,
  CheckCircle2,
  AlertCircle,
  Filter,
  RotateCcw,
  ShieldCheck,
  ArrowDownLeft,
  ArrowUpRight,
} from 'lucide-react';

export type ReportType = 'statement' | 'daily' | 'monthly' | 'category';

interface ReportsProps {
  expenses: Expense[];
  categories?: Category[];
  activeMode: AppMode;
  userName?: string;
  companyInfo?: CompanyInfo;
  onNotify?: (message: string, type?: 'success' | 'info' | 'error') => void;
}

function formatCompactAxis(value: number): string {
  if (value <= 0) return '₹0';
  if (value >= 10000000) return `₹${(value / 10000000).toFixed(1)}Cr`;
  if (value >= 100000) return `₹${(value / 100000).toFixed(1)}L`;
  if (value >= 1000) return `₹${(value / 1000).toFixed(0)}k`;
  return `₹${Math.round(value)}`;
}

export const Reports: React.FC<ReportsProps> = ({
  expenses,
  categories = [],
  activeMode,
  userName,
  companyInfo,
  onNotify,
}) => {
  const [selectedReport, setSelectedReport] = useState<ReportType>('statement');
  const [txTypeFilter, setTxTypeFilter] = useState<'all' | 'received' | 'spent'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const [exportingType, setExportingType] = useState<'excel' | 'csv' | 'pdf' | null>(null);
  const [exportFeedback, setExportFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const defaultStart = `${now.getFullYear()}-01-01`;
  const defaultEnd = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

  const [startDate, setStartDate] = useState<string>(defaultStart);
  const [endDate, setEndDate] = useState<string>(defaultEnd);

  useEffect(() => {
    setCategoryFilter('all');
  }, [activeMode]);

  const isPersonal = activeMode === 'personal';
  const modeLabel = isPersonal ? 'Personal' : 'Official';

  const modeExpenses = useMemo(() => {
    return expenses.filter((e) => e.type === activeMode);
  }, [expenses, activeMode]);

  const availableCategories = useMemo(() => {
    const names = new Set<string>(
      categories
        .filter((c) => c.type === activeMode || c.type === 'both')
        .map((c) => c.name)
    );
    modeExpenses.forEach((e) => {
      if (e.category) names.add(e.category);
    });
    return Array.from(names);
  }, [categories, modeExpenses, activeMode]);

  const handleResetFilters = () => {
    setStartDate(defaultStart);
    setEndDate(defaultEnd);
    setTxTypeFilter('all');
    setCategoryFilter('all');
  };

  const attributeFilteredTransactions = useMemo(() => {
    return applyReportFilters(modeExpenses, {
      accountType: activeMode,
      transactionType: txTypeFilter,
      category: categoryFilter,
    });
  }, [modeExpenses, activeMode, txTypeFilter, categoryFilter]);

  const scopedTransactions = useMemo(() => {
    return applyReportFilters(modeExpenses, {
      accountType: activeMode,
      startDate,
      endDate,
      transactionType: txTypeFilter,
      category: categoryFilter,
    });
  }, [modeExpenses, activeMode, startDate, endDate, txTypeFilter, categoryFilter]);

  const scopedSpentOnly = useMemo(() => {
    return scopedTransactions.filter(isFinalExpenditureTransaction);
  }, [scopedTransactions]);

  const activeStatement = useMemo(
    () => buildAccountStatement(attributeFilteredTransactions, activeMode, startDate, endDate),
    [attributeFilteredTransactions, activeMode, startDate, endDate]
  );

  const advanceReconciliation = useMemo(
    () =>
      calculateAdvanceReconciliation(
        attributeFilteredTransactions,
        activeMode,
        startDate,
        endDate
      ),
    [attributeFilteredTransactions, activeMode, startDate, endDate]
  );

  const statementPeriodTxs = useMemo(
    () => activeStatement.entries.map((e) => e.transaction),
    [activeStatement]
  );

  const statementDateWiseSummary = useMemo(
    () => calculateDateWiseSummary(statementPeriodTxs),
    [statementPeriodTxs]
  );

  const analyticalDateWiseSummary = useMemo(
    () => calculateDateWiseSummary(scopedTransactions),
    [scopedTransactions]
  );

  const reportList: {
    id: ReportType;
    title: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      id: 'statement',
      title: isPersonal ? 'Personal Statement' : 'Official Statement',
      desc: isPersonal
        ? 'Income, expenses & running balance'
        : 'Company receipts, expenses & ledger',
      icon: isPersonal ? User : Building2,
    },
    { id: 'daily', title: 'Daily Expenses', desc: 'Day-by-day spent breakdown', icon: Calendar },
    { id: 'monthly', title: 'Monthly Expenses', desc: 'Monthly spending totals', icon: TrendingUp },
    { id: 'category', title: 'Category-wise Expenses', desc: 'Spent grouped by category', icon: Tag },
  ];

  const dailyRows = useMemo(() => {
    const map = new Map<string, { date: string; total: number; count: number }>();
    for (const e of scopedSpentOnly) {
      const amt = Number(e.amount) || 0;
      const cur = map.get(e.date) || { date: e.date, total: 0, count: 0 };
      cur.total += amt;
      cur.count += 1;
      map.set(e.date, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [scopedSpentOnly]);

  const monthlyRows = useMemo(() => {
    const map = new Map<string, { month: string; total: number; count: number }>();
    for (const e of scopedSpentOnly) {
      const amt = Number(e.amount) || 0;
      const monthKey = e.date.substring(0, 7);
      const cur = map.get(monthKey) || { month: monthKey, total: 0, count: 0 };
      cur.total += amt;
      cur.count += 1;
      map.set(monthKey, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.month.localeCompare(a.month));
  }, [scopedSpentOnly]);

  const categoryRows = useMemo(() => {
    const map = new Map<string, { category: string; total: number; count: number }>();
    let grandTotal = 0;
    for (const e of scopedSpentOnly) {
      const amt = Number(e.amount) || 0;
      const cur = map.get(e.category) || { category: e.category, total: 0, count: 0 };
      cur.total += amt;
      cur.count += 1;
      map.set(e.category, cur);
      grandTotal += amt;
    }
    return Array.from(map.values())
      .map((item) => ({
        ...item,
        percentage: grandTotal > 0 ? (item.total / grandTotal) * 100 : 0,
      }))
      .sort((a, b) => b.total - a.total);
  }, [scopedSpentOnly]);

  const activeReportObj = reportList.find((r) => r.id === selectedReport)!;
  const isStatementReport = selectedReport === 'statement';

  const { activeCount, headerMetricLabel, headerMetricValue } = useMemo(() => {
    if (isStatementReport) {
      return {
        activeCount: activeStatement.entries.length,
        headerMetricLabel: isPersonal ? 'Closing Balance' : 'Closing Net Balance',
        headerMetricValue: activeStatement.closingBalance,
      };
    }
    return {
      activeCount: scopedSpentOnly.length,
      headerMetricLabel: 'Total Expenditure',
      headerMetricValue: scopedSpentOnly.reduce((sum, e) => sum + (Number(e.amount) || 0), 0),
    };
  }, [isStatementReport, isPersonal, activeStatement, scopedSpentOnly]);

  const activeFilterSummary = useMemo(() => {
    const parts = [`Mode: ${modeLabel}`];
    if (txTypeFilter !== 'all') {
      parts.push(`Type: ${txTypeFilter === 'received' ? 'Money Received' : 'Money Spent'}`);
    }
    if (categoryFilter !== 'all') {
      parts.push(`Category: ${categoryFilter}`);
    }
    return parts.join(' | ');
  }, [modeLabel, txTypeFilter, categoryFilter]);

  const buildGroupedPayload = (): GroupedExportPayload | null => {
    const dateRangeText = `${startDate ? formatDisplayDate(startDate) : 'All'} to ${endDate ? formatDisplayDate(endDate) : 'Present'}`;

    if (selectedReport === 'daily') {
      const sumTotal = dailyRows.reduce((s, r) => s + r.total, 0);
      const sumCount = dailyRows.reduce((s, r) => s + r.count, 0);

      return {
        title: `${modeLabel} ${activeReportObj.title}`,
        dateRangeText,
        userName,
        appMode: activeMode,
        companyInfo,
        filterSummary: activeFilterSummary,
        summaryCards: [
          { label: 'Spending Days', value: String(dailyRows.length) },
          { label: 'Avg Daily Spend', value: formatINR(analyticalDateWiseSummary.averageDailyExpenditure) },
          {
            label: 'Highest Day',
            value: analyticalDateWiseSummary.highestSpendingDay
              ? `${formatDisplayDate(analyticalDateWiseSummary.highestSpendingDay.date)} (${formatINR(analyticalDateWiseSummary.highestSpendingDay.totalSpent)})`
              : 'N/A',
          },
          { label: 'Total Spent', value: formatINR(sumTotal) },
        ],
        columns: [
          { key: 'date', header: 'Date', width: 16 },
          { key: 'count', header: 'Transactions', align: 'center', width: 16 },
          { key: 'total', header: 'Daily Total (INR)', align: 'right', width: 22, isCurrency: true },
        ],
        rows: dailyRows.map((r) => ({
          date: formatDisplayDate(r.date),
          count: r.count,
          total: Number(r.total.toFixed(2)),
        })),
        totalRow: {
          date: 'TOTAL',
          count: sumCount,
          total: Number(sumTotal.toFixed(2)),
        },
      };
    }

    if (selectedReport === 'monthly') {
      const sumTotal = monthlyRows.reduce((s, r) => s + r.total, 0);
      const sumCount = monthlyRows.reduce((s, r) => s + r.count, 0);

      return {
        title: `${modeLabel} ${activeReportObj.title}`,
        dateRangeText,
        userName,
        appMode: activeMode,
        companyInfo,
        filterSummary: activeFilterSummary,
        summaryCards: [
          { label: 'Months Covered', value: String(monthlyRows.length) },
          { label: 'Expense Records', value: String(sumCount) },
          { label: 'Total Spent', value: formatINR(sumTotal) },
        ],
        columns: [
          { key: 'month', header: 'Month', width: 18 },
          { key: 'count', header: 'Records', align: 'center', width: 14 },
          { key: 'total', header: 'Monthly Spent (INR)', align: 'right', width: 24, isCurrency: true },
        ],
        rows: monthlyRows.map((r) => ({
          month: formatDisplayMonth(r.month),
          count: r.count,
          total: Number(r.total.toFixed(2)),
        })),
        totalRow: {
          month: 'TOTAL',
          count: sumCount,
          total: Number(sumTotal.toFixed(2)),
        },
      };
    }

    if (selectedReport === 'category') {
      const sumCount = categoryRows.reduce((s, r) => s + r.count, 0);
      const sumTotal = categoryRows.reduce((s, r) => s + r.total, 0);

      return {
        title: `${modeLabel} ${activeReportObj.title}`,
        dateRangeText,
        userName,
        appMode: activeMode,
        companyInfo,
        filterSummary: activeFilterSummary,
        summaryCards: [
          { label: 'Categories', value: String(categoryRows.length) },
          { label: 'Expense Entries', value: String(sumCount) },
          { label: 'Total Expenditure', value: formatINR(sumTotal) },
        ],
        columns: [
          { key: 'category', header: 'Category', width: 32 },
          { key: 'count', header: 'Entries', align: 'center', width: 14 },
          { key: 'percentage', header: 'Share (%)', align: 'right', width: 14 },
          { key: 'total', header: 'Total Expenditure (INR)', align: 'right', width: 24, isCurrency: true },
        ],
        rows: categoryRows.map((r) => ({
          category: r.category,
          count: r.count,
          percentage: Number(r.percentage.toFixed(1)),
          total: Number(r.total.toFixed(2)),
        })),
        totalRow: {
          category: 'TOTAL',
          count: sumCount,
          percentage: categoryRows.length > 0 ? 100 : 0,
          total: Number(sumTotal.toFixed(2)),
        },
      };
    }

    return null;
  };

  const reportExportResult = (result: ExportResult) => {
    const level: 'success' | 'error' | 'info' = !result.success
      ? 'error'
      : result.canceled
        ? 'info'
        : 'success';
    setExportFeedback({ type: level, message: result.message });
    onNotify?.(result.message, level);
  };

  const runExportAction = async (
    kind: 'excel' | 'csv' | 'pdf',
    action: () => Promise<ExportResult | null>
  ) => {
    if (exportingType !== null) return;
    setExportingType(kind);
    setExportFeedback(null);
    try {
      const result = await action();
      if (result) {
        reportExportResult(result);
      } else {
        const msg = 'Unable to prepare export payload for the selected report.';
        setExportFeedback({ type: 'error', message: msg });
        onNotify?.(msg, 'error');
      }
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : 'Export failed unexpectedly.';
      setExportFeedback({ type: 'error', message: msg });
      onNotify?.(msg, 'error');
    } finally {
      setExportingType(null);
    }
  };

  const handleExportExcel = () =>
    runExportAction('excel', async () => {
      if (isStatementReport) {
        return exportStatementToExcel(activeStatement, undefined, undefined, userName, companyInfo);
      }
      const fileName = `${modeLabel}_${activeReportObj.title.replace(/\s+/g, '_')}_${startDate || 'All'}_to_${endDate || 'Present'}.xlsx`;
      const grouped = buildGroupedPayload();
      return grouped ? exportGroupedReportToExcel(grouped, fileName, activeReportObj.title) : null;
    });

  const handleExportCSV = () =>
    runExportAction('csv', async () => {
      if (isStatementReport) {
        return exportStatementToCSV(activeStatement);
      }
      const fileName = `${modeLabel}_${activeReportObj.title.replace(/\s+/g, '_')}_${startDate || 'All'}_to_${endDate || 'Present'}.csv`;
      const grouped = buildGroupedPayload();
      return grouped ? exportGroupedReportToCSV(grouped, fileName) : null;
    });

  const handlePrintPDF = () =>
    runExportAction('pdf', async () => {
      if (isStatementReport) {
        return triggerPrintStatement(activeStatement, undefined, undefined, {
          userName,
          appMode: activeMode,
          companyInfo,
          filterSummary: activeFilterSummary,
          advanceReconciliation: isPersonal ? undefined : advanceReconciliation,
          dateWiseSummary: statementDateWiseSummary,
        });
      }
      const grouped = buildGroupedPayload();
      return grouped ? triggerPrintGroupedReport(grouped, undefined, undefined, userName) : null;
    });

  const accentBtn = isPersonal
    ? 'bg-gradient-to-br from-[#0A66E5] to-[#2563EB] shadow-[0_8px_18px_-6px_rgba(10,102,229,0.45),inset_0_1px_0_rgba(255,255,255,0.3)] hover:brightness-105'
    : 'bg-gradient-to-br from-[#0F766E] to-[#115E59] shadow-[0_8px_18px_-6px_rgba(15,118,110,0.45),inset_0_1px_0_rgba(255,255,255,0.28)] hover:brightness-105';
  const accentText = isPersonal
    ? 'text-[#0A66E5] dark:text-[#60A5FA]'
    : 'text-[#0F766E] dark:text-[#2DD4BF]';
  const accentSolid = isPersonal ? 'bg-[#0A66E5]' : 'bg-[#0F766E]';

  const companyName = companyInfo?.companyName?.trim();

  // Chart datasets for Daily & Monthly analytical views (chronological order)
  const dailyChartSeries = useMemo(() => [...dailyRows].slice(0, 12).reverse(), [dailyRows]);
  const dailyMax = useMemo(
    () => Math.max(...dailyChartSeries.map((r) => r.total), 1000),
    [dailyChartSeries]
  );

  const monthlyChartSeries = useMemo(() => [...monthlyRows].slice(0, 12).reverse(), [monthlyRows]);
  const monthlyMax = useMemo(
    () => Math.max(...monthlyChartSeries.map((r) => r.total), 1000),
    [monthlyChartSeries]
  );

  const stmtTotalFlow = activeStatement.totalReceived + activeStatement.totalSpent;

  return (
    <div className="space-y-4 sm:space-y-5" data-testid="reports-view">
      {/* Refined Report Selector Grid */}
      <div className="glass-panel p-4 sm:p-5 rounded-[24px]">
        <h3 className="font-bold text-slate-900 dark:text-white text-sm mb-3 tracking-tight">
          {modeLabel} Statements &amp; Analytical Reports
        </h3>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {reportList.map((rep) => {
            const Icon = rep.icon;
            const isSelected = selectedReport === rep.id;
            return (
              <button
                key={rep.id}
                type="button"
                data-testid={`report-tab-${rep.id}`}
                onClick={() => setSelectedReport(rep.id)}
                className={`p-3.5 rounded-[18px] text-left transition-all cursor-pointer active:scale-[0.985] ${
                  isSelected
                    ? isPersonal
                      ? 'glass-nav-active-personal text-slate-950 dark:text-white'
                      : 'glass-nav-active-official text-slate-950 dark:text-white'
                    : 'glass-subcard text-slate-700 dark:text-slate-200 hover:bg-white/75 dark:hover:bg-white/10'
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <Icon
                    className={`w-4 h-4 flex-shrink-0 ${
                      isSelected ? accentText : 'text-slate-400 dark:text-slate-500'
                    }`}
                  />
                  <span className="font-bold text-xs truncate">{rep.title}</span>
                </div>
                <p className="text-[11px] truncate text-slate-500 dark:text-slate-400">{rep.desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Period Controls, Filters & Export Actions */}
      <div className="glass-panel p-4 sm:p-5 rounded-[24px] space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto glass-input px-3 py-2 sm:py-1.5 rounded-xl text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap">
                <Calendar className={`w-3.5 h-3.5 ${accentText}`} />
                <span>Period</span>
              </span>
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <input
                  type="date"
                  aria-label="Start Date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="bg-transparent border-none text-xs font-medium text-slate-800 dark:text-slate-100 p-0 focus:ring-0 max-w-full"
                />
                <span className="text-slate-400 dark:text-slate-500">to</span>
                <input
                  type="date"
                  aria-label="End Date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="bg-transparent border-none text-xs font-medium text-slate-800 dark:text-slate-100 p-0 focus:ring-0 max-w-full"
                />
              </div>
            </div>

            <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              Entries: <strong className="text-slate-900 dark:text-white">{activeCount}</strong>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="reports-export-excel-btn"
              disabled={exportingType !== null}
              onClick={handleExportExcel}
              className="min-h-[40px] flex items-center gap-1.5 px-3.5 py-1.5 bg-gradient-to-br from-emerald-600 to-emerald-700 hover:brightness-105 disabled:opacity-60 text-white rounded-xl text-xs font-semibold shadow-[0_8px_18px_-6px_rgba(5,150,105,0.42),inset_0_1px_0_rgba(255,255,255,0.28)] transition-all cursor-pointer active:scale-[0.985]"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>{exportingType === 'excel' ? 'Generating...' : 'Excel (.xlsx)'}</span>
            </button>

            <button
              type="button"
              data-testid="reports-export-csv-btn"
              disabled={exportingType !== null}
              onClick={handleExportCSV}
              className="min-h-[40px] flex items-center gap-1.5 px-3.5 py-1.5 glass-subcard hover:bg-white/80 dark:hover:bg-white/10 disabled:opacity-60 text-slate-800 dark:text-slate-100 rounded-xl text-xs font-semibold transition-all cursor-pointer active:scale-[0.985]"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{exportingType === 'csv' ? 'Generating...' : 'CSV'}</span>
            </button>

            <button
              type="button"
              data-testid="reports-export-pdf-btn"
              disabled={exportingType !== null}
              onClick={handlePrintPDF}
              className={`min-h-[40px] flex items-center gap-1.5 px-3.5 py-1.5 ${accentBtn} disabled:opacity-60 text-white rounded-xl text-xs font-semibold transition-all cursor-pointer active:scale-[0.985]`}
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{exportingType === 'pdf' ? 'Generating PDF...' : 'Print / PDF'}</span>
            </button>
          </div>
        </div>

        <div className="pt-3.5 border-t border-slate-200/60 dark:border-white/10 flex flex-wrap items-center gap-2.5 text-xs">
          <span className="text-slate-600 dark:text-slate-300 font-semibold flex items-center gap-1.5 mr-1">
            <Filter className={`w-3.5 h-3.5 ${accentText}`} />
            <span>Filters</span>
          </span>

          <select
            aria-label="Report Transaction Type Filter"
            data-testid="reports-tx-type-filter"
            value={txTypeFilter}
            onChange={(e) => setTxTypeFilter(e.target.value as 'all' | 'received' | 'spent')}
            className="min-h-[38px] glass-input rounded-xl px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 font-medium cursor-pointer"
          >
            <option value="all">Type: All Transactions</option>
            <option value="spent">Type: Money Spent</option>
            <option value="received">Type: Money Received</option>
          </select>

          <select
            aria-label="Report Category Filter"
            data-testid="reports-category-filter"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="min-h-[38px] glass-input rounded-xl px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 font-medium cursor-pointer"
          >
            <option value="all">Category: All</option>
            {availableCategories.map((catName) => (
              <option key={catName} value={catName}>
                {catName}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleResetFilters}
            className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 font-medium flex items-center gap-1 transition-colors ml-auto cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Filters</span>
          </button>
        </div>
      </div>

      {exportFeedback && (
        <div
          role="status"
          data-testid="reports-export-feedback"
          className={`px-4 py-2.5 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            exportFeedback.type === 'error'
              ? 'bg-rose-500/12 border-rose-400/35 text-rose-800 dark:text-rose-200'
              : exportFeedback.type === 'info'
                ? 'glass-subcard text-slate-700 dark:text-slate-200'
                : 'bg-emerald-500/12 border-emerald-400/35 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {exportFeedback.type === 'error' ? (
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            )}
            <span className="break-words">{exportFeedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setExportFeedback(null)}
            className="text-[11px] opacity-75 hover:opacity-100 cursor-pointer flex-shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Report Header Summary Banner */}
      <div className="glass-hero p-5 rounded-[24px] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <span
            className={`p-2.5 rounded-[14px] border flex-shrink-0 ${
              isPersonal
                ? 'bg-sky-500/14 border-sky-400/25 text-[#0A66E5] dark:text-[#60A5FA]'
                : 'bg-teal-600/12 border-teal-500/25 text-[#0F766E] dark:text-[#2DD4BF]'
            }`}
          >
            <activeReportObj.icon className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h2
              data-testid="report-header-title"
              className="text-base font-bold text-slate-900 dark:text-white truncate tracking-tight"
            >
              {isStatementReport
                ? isPersonal
                  ? 'Personal Income & Expense Statement'
                  : 'Official Company Advance & Expense Statement'
                : `${modeLabel} ${activeReportObj.title}`}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums truncate">
              {[
                !isPersonal && companyName ? companyName : null,
                userName?.trim() ? `User: ${userName.trim()}` : null,
                `${startDate ? formatDisplayDate(startDate) : 'Beginning'} – ${endDate ? formatDisplayDate(endDate) : 'Present'}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            {!isPersonal && (companyInfo?.gstin || companyInfo?.contactNumber) && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {[
                  companyInfo?.gstin ? `GSTIN: ${companyInfo.gstin}` : null,
                  companyInfo?.contactNumber ? `Tel: ${companyInfo.contactNumber}` : null,
                  companyInfo?.email ? companyInfo.email : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
          </div>
        </div>

        <div className="text-right">
          <span className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {headerMetricLabel}
          </span>
          <span
            className={`text-2xl font-extrabold tabular-nums tracking-tight ${
              headerMetricValue < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-950 dark:text-white'
            }`}
          >
            {formatINR(headerMetricValue)}
          </span>
        </div>
      </div>

      {/* Statement Report View */}
      {isStatementReport && (
        <div className="space-y-5">
          {/* 4-Column Financial Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="glass-panel p-4 rounded-[22px]">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {isPersonal ? 'Opening Balance' : 'Opening Company Advance'}
              </div>
              <div className="text-lg font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">
                {formatINR(activeStatement.openingBalance)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                Carried forward before {startDate ? formatDisplayDate(startDate) : 'start'}
              </div>
            </div>

            <div className="glass-panel p-4 rounded-[22px] relative overflow-hidden">
              <div className="pointer-events-none absolute -top-10 -right-10 w-24 h-24 rounded-full bg-emerald-400/15 blur-2xl" />
              <div className="relative text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {isPersonal ? 'Salary & Other Receipts' : 'Company Advances & Receipts'}
              </div>
              <div className="relative text-lg font-extrabold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                {formatINR(activeStatement.totalReceived)}
              </div>
              <div className="relative text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Total Received in period
              </div>
            </div>

            <div className="glass-panel p-4 rounded-[22px] relative overflow-hidden">
              <div className="pointer-events-none absolute -top-10 -right-10 w-24 h-24 rounded-full bg-rose-400/15 blur-2xl" />
              <div className="relative text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {isPersonal ? 'Personal Expenses' : 'Official Expenses'}
              </div>
              <div className="relative text-lg font-extrabold text-rose-600 dark:text-rose-400 mt-1 tabular-nums">
                {formatINR(activeStatement.totalSpent)}
              </div>
              <div className="relative text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Total Spent in period
              </div>
            </div>

            <div className="glass-panel p-4 rounded-[22px] relative overflow-hidden">
              <div
                className={`pointer-events-none absolute -top-10 -right-10 w-24 h-24 rounded-full blur-2xl ${
                  isPersonal ? 'bg-sky-400/15' : 'bg-teal-500/16'
                }`}
              />
              <div className="relative text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {isPersonal ? 'Closing Balance' : 'Closing Net Balance'}
              </div>
              <div
                className={`relative text-lg font-extrabold mt-1 tabular-nums ${
                  activeStatement.closingBalance < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-900 dark:text-white'
                }`}
              >
                {formatINR(activeStatement.closingBalance)}
              </div>
              <div className="relative text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Opening + Received − Spent
              </div>
            </div>
          </div>

          {/* Statement Cashflow Visual Ratio Strip */}
          {stmtTotalFlow > 0 && (
            <div className="glass-panel p-4 sm:p-5 rounded-[24px] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-900 dark:text-white">
                  Period Cashflow Composition
                </span>
                <div className="flex items-center gap-4 tabular-nums font-semibold">
                  <span className="text-emerald-700 dark:text-emerald-400">
                    Received: {((activeStatement.totalReceived / stmtTotalFlow) * 100).toFixed(1)}%
                  </span>
                  <span className="text-rose-600 dark:text-rose-400">
                    Spent: {((activeStatement.totalSpent / stmtTotalFlow) * 100).toFixed(1)}%
                  </span>
                </div>
              </div>
              <div className="h-3 w-full glass-segment-track rounded-full overflow-hidden flex gap-0.5 p-[2px]">
                <div
                  style={{ width: `${(activeStatement.totalReceived / stmtTotalFlow) * 100}%` }}
                  className="bg-gradient-to-r from-emerald-600 to-emerald-400 h-full rounded-full transition-all duration-300"
                />
                <div
                  style={{ width: `${(activeStatement.totalSpent / stmtTotalFlow) * 100}%` }}
                  className="bg-gradient-to-r from-rose-500 to-rose-400 h-full rounded-full transition-all duration-300"
                />
              </div>
            </div>
          )}

          {/* Official Advance Reconciliation Summary */}
          {!isPersonal && (
            <div
              data-testid="advance-reconciliation-panel"
              className="glass-panel rounded-[24px] overflow-hidden"
            >
              <div className="px-5 py-3.5 bg-teal-600/10 border-b border-teal-500/22 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#0F766E] dark:text-[#2DD4BF]" />
                  <h4 className="text-xs font-bold text-teal-950 dark:text-teal-100">
                    Official Advance Reconciliation Summary
                  </h4>
                </div>
                <span className="text-[11px] font-medium text-teal-800 dark:text-teal-300">
                  Company advances separated from income; unsettled employee advances excluded from final expense
                </span>
              </div>

              <div className="p-4 sm:p-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="p-3 rounded-2xl glass-subcard">
                  <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    Opening Unadjusted
                  </div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                    {formatINR(advanceReconciliation.openingUnadjustedAdvance)}
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-400/25">
                  <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                    Advances Received
                  </div>
                  <div className="text-sm font-bold text-emerald-800 dark:text-emerald-300 mt-0.5 tabular-nums">
                    {formatINR(advanceReconciliation.advancesReceived)}
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-400/25">
                  <div className="text-[10px] font-semibold text-rose-700 dark:text-rose-400">
                    Expenses Incurred
                  </div>
                  <div className="text-sm font-bold text-rose-800 dark:text-rose-300 mt-0.5 tabular-nums">
                    {formatINR(advanceReconciliation.expensesIncurred)}
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-slate-500/10 border border-slate-400/25">
                  <div className="text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                    Advances Settled
                  </div>
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                    {formatINR(advanceReconciliation.advancesSettled)}
                  </div>
                </div>
                <div className="p-3 rounded-2xl glass-subcard">
                  <div className="text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                    Refunds
                  </div>
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                    {formatINR(advanceReconciliation.totalRefunds)}
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-teal-600/12 border border-teal-500/30">
                  <div className="text-[10px] font-semibold text-[#0F766E] dark:text-[#2DD4BF]">
                    Closing Unadjusted
                  </div>
                  <div
                    className={`text-sm font-extrabold mt-0.5 tabular-nums ${
                      advanceReconciliation.closingUnadjustedAdvance < 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-teal-950 dark:text-teal-100'
                    }`}
                  >
                    {formatINR(advanceReconciliation.closingUnadjustedAdvance)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Date-wise Expenditure Summary */}
          <div
            data-testid="datewise-expenditure-summary"
            className="glass-panel rounded-[24px] p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                Date-wise Expenditure Summary
              </h4>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {statementDateWiseSummary.spendingDaysCount} spending day
                {statementDateWiseSummary.spendingDaysCount === 1 ? '' : 's'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-2xl glass-subcard">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Spending Days
                </div>
                <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  {statementDateWiseSummary.spendingDaysCount}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl glass-subcard">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Average Daily Spend
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  {formatINR(statementDateWiseSummary.averageDailyExpenditure)}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-400/25">
                <div className="text-[11px] font-semibold text-rose-700 dark:text-rose-400">
                  Highest Spending Day
                </div>
                <div className="text-xs font-bold text-rose-900 dark:text-rose-200 mt-0.5 tabular-nums">
                  {statementDateWiseSummary.highestSpendingDay
                    ? formatDisplayDate(statementDateWiseSummary.highestSpendingDay.date)
                    : 'N/A'}
                </div>
                {statementDateWiseSummary.highestSpendingDay && (
                  <div className="text-[11px] font-semibold text-rose-700 dark:text-rose-400 tabular-nums">
                    {formatINR(statementDateWiseSummary.highestSpendingDay.totalSpent)}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Receipts & Category Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="glass-panel rounded-[24px] overflow-hidden">
              <div className="px-5 py-3.5 bg-emerald-500/10 border-b border-emerald-400/25 flex justify-between items-center">
                <h4 className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                  {isPersonal ? 'Salary & Personal Receipts' : 'Company Advances & Receipts'}
                </h4>
                <span className="text-xs font-bold text-emerald-800 dark:text-emerald-400 tabular-nums">
                  Total: {formatINR(activeStatement.totalReceived)}
                </span>
              </div>
              <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
                <thead className="glass-table-head text-[11px] font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200/70 dark:border-white/10">
                  <tr>
                    <th className="py-2.5 px-5">Receipt Category</th>
                    <th className="py-2.5 px-3 text-center">Entries</th>
                    <th className="py-2.5 px-5 text-right">Amount Received (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/55 dark:divide-white/8">
                  {activeStatement.receiptsByCategory.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-8 text-center text-slate-400 dark:text-slate-500">
                        No receipts recorded in this period.
                      </td>
                    </tr>
                  ) : (
                    activeStatement.receiptsByCategory.map((r) => (
                      <tr key={r.category} className="hover:bg-white/50 dark:hover:bg-white/[0.04]">
                        <td className="py-2.5 px-5 font-semibold text-slate-800 dark:text-slate-200">
                          {r.category}
                        </td>
                        <td className="py-2.5 px-3 text-center tabular-nums">{r.count}</td>
                        <td className="py-2.5 px-5 text-right font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                          {formatINR(r.total)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="glass-panel rounded-[24px] overflow-hidden">
              <div className="px-5 py-3.5 bg-rose-500/10 border-b border-rose-400/25 flex justify-between items-center">
                <h4 className="text-xs font-bold text-rose-900 dark:text-rose-200">
                  {isPersonal ? 'Personal Category Expenditure' : 'Official Category Expenditure'}
                </h4>
                <span className="text-xs font-bold text-rose-800 dark:text-rose-400 tabular-nums">
                  Total: {formatINR(activeStatement.totalSpent)}
                </span>
              </div>
              <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
                <thead className="glass-table-head text-[11px] font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200/70 dark:border-white/10">
                  <tr>
                    <th className="py-2.5 px-5">Expense Category</th>
                    <th className="py-2.5 px-3 text-center">Entries</th>
                    <th className="py-2.5 px-3 text-right">Share</th>
                    <th className="py-2.5 px-5 text-right">Amount Spent (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/55 dark:divide-white/8">
                  {activeStatement.expensesByCategory.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-400 dark:text-slate-500">
                        No expenses recorded in this period.
                      </td>
                    </tr>
                  ) : (
                    activeStatement.expensesByCategory.map((c) => (
                      <tr key={c.category} className="hover:bg-white/50 dark:hover:bg-white/[0.04]">
                        <td className="py-2.5 px-5 font-semibold text-slate-800 dark:text-slate-200">
                          {c.category}
                        </td>
                        <td className="py-2.5 px-3 text-center tabular-nums">{c.count}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{c.percentage.toFixed(1)}%</td>
                        <td className="py-2.5 px-5 text-right font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                          {formatINR(c.total)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Chronological Ledger with Running Balance */}
          <div className="glass-panel rounded-[24px] overflow-hidden">
            <div className="p-4 sm:px-6 border-b border-slate-200/60 dark:border-white/10 flex justify-between items-center">
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-sm tracking-tight">
                  Chronological Statement &amp; Running Balance
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {startDate ? formatDisplayDate(startDate) : 'Beginning'} to{' '}
                  {endDate ? formatDisplayDate(endDate) : 'Present'}
                </p>
              </div>
            </div>

            {/* Mobile Chronological Cards */}
            <div className="md:hidden divide-y divide-slate-200/55 dark:divide-white/8" data-testid="statement-mobile-cards">
              <div className="p-4 glass-table-head flex items-center justify-between text-xs">
                <div>
                  <span className="font-bold text-slate-800 dark:text-slate-200 block">
                    {isPersonal ? 'Opening Balance' : 'Opening Advance Balance'}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {startDate ? formatDisplayDate(startDate) : '-'}
                  </span>
                </div>
                <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                  {formatINR(activeStatement.openingBalance)}
                </span>
              </div>

              {activeStatement.entries.length === 0 ? (
                <div className="py-8 px-4 text-center text-xs text-slate-400 dark:text-slate-500">
                  No {modeLabel.toLowerCase()} transactions recorded within this date range.
                </div>
              ) : (
                activeStatement.entries.map((entry) => {
                  const tx = entry.transaction;
                  const isReceived = tx.transactionType === 'received';
                  return (
                    <div key={tx.id} className="p-4 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 mb-0.5 text-[11px]">
                            <span className="font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                              {formatDisplayDate(tx.date)}
                            </span>
                            <span className="text-slate-300 dark:text-slate-600">·</span>
                            <span
                              className={`font-bold ${
                                isReceived
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {isReceived ? 'Received' : 'Spent'}
                            </span>
                            <span className="text-slate-300 dark:text-slate-600">·</span>
                            <span className="font-semibold text-slate-600 dark:text-slate-300">
                              {tx.category}
                            </span>
                          </div>
                          <p className="text-xs font-medium text-slate-900 dark:text-slate-100 break-words">
                            {tx.description}
                          </p>
                        </div>
                        <div className="text-right flex-shrink-0 tabular-nums">
                          <div
                            className={`text-xs font-bold ${
                              isReceived
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {isReceived
                              ? `+${formatINR(entry.received)}`
                              : `-${formatINR(entry.spent)}`}
                          </div>
                          <div
                            className={`text-[11px] font-bold mt-0.5 ${
                              entry.runningBalance < 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            Bal: {formatINR(entry.runningBalance)}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}

              <div className="p-4 glass-summary-bar flex items-center justify-between text-xs font-bold tabular-nums">
                <div>
                  <span className="text-slate-900 dark:text-white">
                    {isPersonal ? 'Closing Balance' : 'Closing Net Balance'}
                  </span>
                  <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-300">
                    +{formatINR(activeStatement.totalReceived)} / -{formatINR(activeStatement.totalSpent)}
                  </span>
                </div>
                <span
                  className={`text-sm font-extrabold ${
                    activeStatement.closingBalance < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {formatINR(activeStatement.closingBalance)}
                </span>
              </div>
            </div>

            {/* Desktop Statement Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
                <thead className="glass-table-head text-[11px] font-semibold text-slate-700 dark:text-slate-300 border-b border-slate-200/70 dark:border-white/10">
                  <tr>
                    <th className="py-3 px-5">Date</th>
                    <th className="py-3 px-3">Transaction Type</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-4">Description</th>
                    <th className="py-3 px-4 text-right">Received (₹)</th>
                    <th className="py-3 px-4 text-right">Spent (₹)</th>
                    <th className="py-3 px-5 text-right">Running Balance (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/55 dark:divide-white/8">
                  <tr className="glass-table-head font-semibold text-slate-800 dark:text-slate-200">
                    <td className="py-2.5 px-5 whitespace-nowrap tabular-nums">
                      {startDate ? formatDisplayDate(startDate) : '-'}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap" colSpan={3}>
                      {isPersonal
                        ? 'Opening Balance (Brought Forward)'
                        : 'Opening Company Advance Balance (Brought Forward)'}
                    </td>
                    <td className="py-2.5 px-4 text-right">-</td>
                    <td className="py-2.5 px-4 text-right">-</td>
                    <td className="py-2.5 px-5 text-right font-bold text-slate-900 dark:text-white whitespace-nowrap tabular-nums">
                      {formatINR(activeStatement.openingBalance)}
                    </td>
                  </tr>

                  {activeStatement.entries.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400 dark:text-slate-500">
                        No {modeLabel.toLowerCase()} transactions recorded within this date range.
                      </td>
                    </tr>
                  ) : (
                    activeStatement.entries.map((entry) => {
                      const tx = entry.transaction;
                      const isReceived = tx.transactionType === 'received';
                      return (
                        <tr key={tx.id} className="hover:bg-white/50 dark:hover:bg-white/[0.04]">
                          <td className="py-2.5 px-5 font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap tabular-nums">
                            {formatDisplayDate(tx.date)}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                                isReceived
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {isReceived ? (
                                <ArrowDownLeft className="w-3 h-3" />
                              ) : (
                                <ArrowUpRight className="w-3 h-3" />
                              )}
                              <span>{isReceived ? 'Money Received' : 'Money Spent'}</span>
                            </span>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">{tx.category}</td>
                          <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                            {tx.description}
                          </td>
                          <td className="py-2.5 px-4 text-right font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap tabular-nums">
                            {entry.received > 0 ? formatINR(entry.received) : '—'}
                          </td>
                          <td className="py-2.5 px-4 text-right font-semibold text-rose-600 dark:text-rose-400 whitespace-nowrap tabular-nums">
                            {entry.spent > 0 ? formatINR(entry.spent) : '—'}
                          </td>
                          <td
                            className={`py-2.5 px-5 text-right font-bold whitespace-nowrap tabular-nums ${
                              entry.runningBalance < 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {formatINR(entry.runningBalance)}
                          </td>
                        </tr>
                      );
                    })
                  )}

                  <tr className="glass-summary-bar font-bold">
                    <td className="py-3.5 px-5 whitespace-nowrap tabular-nums text-slate-900 dark:text-white">
                      {endDate ? formatDisplayDate(endDate) : '-'}
                    </td>
                    <td className="py-3.5 px-3 text-slate-900 dark:text-white" colSpan={3}>
                      {isPersonal ? 'Closing Balance' : 'Closing Net Balance'} (
                      {activeStatement.entries.length} transactions)
                    </td>
                    <td className="py-3.5 px-4 text-right text-emerald-700 dark:text-emerald-400 whitespace-nowrap tabular-nums">
                      {formatINR(activeStatement.totalReceived)}
                    </td>
                    <td className="py-3.5 px-4 text-right text-rose-600 dark:text-rose-400 whitespace-nowrap tabular-nums">
                      {formatINR(activeStatement.totalSpent)}
                    </td>
                    <td
                      className={`py-3.5 px-5 text-right font-extrabold whitespace-nowrap tabular-nums ${
                        activeStatement.closingBalance < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {formatINR(activeStatement.closingBalance)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Analytical Expense Reports with Visual Financial Charts */}
      {!isStatementReport && (
        <div className="space-y-4 sm:space-y-5">
          {/* Chart Surface for Daily / Monthly / Category */}
          {selectedReport === 'daily' && dailyChartSeries.length > 0 && (
            <div className="glass-panel rounded-[24px] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    Daily Expenditure Trend
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Recent {dailyChartSeries.length} spending days · Avg {formatINR(analyticalDateWiseSummary.averageDailyExpenditure)}/day
                  </p>
                </div>
              </div>
              <svg
                viewBox="0 0 640 185"
                className="w-full h-auto max-h-[200px]"
                role="img"
                aria-label="Daily expenditure trend chart"
              >
                <defs>
                  <linearGradient id="reportDailyBar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={isPersonal ? '#60A5FA' : '#2DD4BF'} />
                    <stop offset="100%" stopColor={isPersonal ? '#0A66E5' : '#0F766E'} />
                  </linearGradient>
                </defs>
                {[0, 0.5, 1].map((r) => {
                  const y = 16 + (1 - r) * 132;
                  return (
                    <g key={r}>
                      <line
                        x1="50"
                        y1={y}
                        x2="626"
                        y2={y}
                        stroke="currentColor"
                        className="text-slate-300/60 dark:text-white/10"
                        strokeDasharray={r === 0 ? undefined : '3 4'}
                      />
                      <text
                        x="42"
                        y={y + 3.5}
                        textAnchor="end"
                        className="fill-slate-500 dark:fill-slate-400 text-[10px] tabular-nums"
                      >
                        {formatCompactAxis(dailyMax * r)}
                      </text>
                    </g>
                  );
                })}
                {dailyChartSeries.map((row, idx) => {
                  const step = (626 - 50) / dailyChartSeries.length;
                  const bw = Math.min(28, Math.max(10, step * 0.56));
                  const bh = Math.max((row.total / dailyMax) * 132, row.total > 0 ? 4 : 0);
                  const x = 50 + idx * step + (step - bw) / 2;
                  const y = 16 + 132 - bh;
                  return (
                    <g key={row.date}>
                      <rect x={x} y={y} width={bw} height={bh} rx="5" fill="url(#reportDailyBar)" />
                      <text
                        x={x + bw / 2}
                        y="170"
                        textAnchor="middle"
                        className="fill-slate-500 dark:fill-slate-400 text-[9.5px] font-semibold tabular-nums"
                      >
                        {row.date.slice(8, 10)}/{row.date.slice(5, 7)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}

          {selectedReport === 'monthly' && monthlyChartSeries.length > 0 && (
            <div className="glass-panel rounded-[24px] p-5 space-y-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  Monthly Expenditure Chart
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Chronological monthly spending across {monthlyChartSeries.length} month{monthlyChartSeries.length === 1 ? '' : 's'}
                </p>
              </div>
              <svg
                viewBox="0 0 640 185"
                className="w-full h-auto max-h-[200px]"
                role="img"
                aria-label="Monthly expenditure chart"
              >
                <defs>
                  <linearGradient id="reportMonthlyBar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#FB7185" />
                    <stop offset="100%" stopColor="#E11D48" />
                  </linearGradient>
                </defs>
                {[0, 0.5, 1].map((r) => {
                  const y = 16 + (1 - r) * 132;
                  return (
                    <g key={r}>
                      <line
                        x1="50"
                        y1={y}
                        x2="626"
                        y2={y}
                        stroke="currentColor"
                        className="text-slate-300/60 dark:text-white/10"
                        strokeDasharray={r === 0 ? undefined : '3 4'}
                      />
                      <text
                        x="42"
                        y={y + 3.5}
                        textAnchor="end"
                        className="fill-slate-500 dark:fill-slate-400 text-[10px] tabular-nums"
                      >
                        {formatCompactAxis(monthlyMax * r)}
                      </text>
                    </g>
                  );
                })}
                {monthlyChartSeries.map((row, idx) => {
                  const step = (626 - 50) / monthlyChartSeries.length;
                  const bw = Math.min(34, Math.max(12, step * 0.54));
                  const bh = Math.max((row.total / monthlyMax) * 132, row.total > 0 ? 4 : 0);
                  const x = 50 + idx * step + (step - bw) / 2;
                  const y = 16 + 132 - bh;
                  return (
                    <g key={row.month}>
                      <rect x={x} y={y} width={bw} height={bh} rx="6" fill="url(#reportMonthlyBar)" />
                      <text
                        x={x + bw / 2}
                        y="170"
                        textAnchor="middle"
                        className="fill-slate-500 dark:fill-slate-400 text-[10px] font-semibold"
                      >
                        {formatDisplayMonth(row.month).split(' ')[0]}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}

          {selectedReport === 'category' && categoryRows.length > 0 && (
            <div className="glass-panel rounded-[24px] p-5 space-y-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  Category Expenditure Distribution
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Relative share across top spending categories
                </p>
              </div>
              <div className="space-y-2.5">
                {categoryRows.slice(0, 6).map((row) => (
                  <div key={row.category} className="space-y-1 text-xs">
                    <div className="flex justify-between gap-2 tabular-nums">
                      <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {row.category}
                      </span>
                      <span className="font-bold text-slate-950 dark:text-white flex-shrink-0">
                        {formatINR(row.total)} · {row.percentage.toFixed(1)}%
                      </span>
                    </div>
                    <div className="h-2 w-full glass-segment-track rounded-full overflow-hidden">
                      <div
                        style={{ width: `${row.percentage}%` }}
                        className={`h-full rounded-full ${accentSolid} transition-all duration-300`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Detailed Grouped Report Table */}
          <div className="glass-panel rounded-[24px] overflow-hidden">
            {selectedReport === 'daily' && (
              <>
                <div className="md:hidden divide-y divide-slate-200/55 dark:divide-white/8">
                  {dailyRows.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
                      No {modeLabel.toLowerCase()} expense records found for this date range.
                    </div>
                  ) : (
                    dailyRows.map((row) => (
                      <div key={row.date} className="p-4 flex items-center justify-between text-xs tabular-nums">
                        <div>
                          <span className="font-bold text-slate-800 dark:text-slate-100 block">
                            {formatDisplayDate(row.date)}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {row.count} expense{row.count === 1 ? '' : 's'}
                          </span>
                        </div>
                        <span className="font-bold text-slate-900 dark:text-white">{formatINR(row.total)}</span>
                      </div>
                    ))
                  )}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
                    <thead className="glass-table-head text-[11px] font-semibold text-slate-700 dark:text-slate-300 border-b border-slate-200/70 dark:border-white/10">
                      <tr>
                        <th className="py-3 px-5">Date</th>
                        <th className="py-3 px-4 text-center">Expenses</th>
                        <th className="py-3 px-5 text-right">{modeLabel} Daily Spent Total (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/55 dark:divide-white/8">
                      {dailyRows.length === 0 ? (
                        <tr>
                          <td colSpan={3} className="py-8 text-center text-slate-400 dark:text-slate-500">
                            No {modeLabel.toLowerCase()} expense records found for this date range.
                          </td>
                        </tr>
                      ) : (
                        dailyRows.map((row) => (
                          <tr key={row.date} className="hover:bg-white/50 dark:hover:bg-white/[0.04] tabular-nums">
                            <td className="py-3 px-5 font-bold text-slate-800 dark:text-slate-200">
                              {formatDisplayDate(row.date)}
                            </td>
                            <td className="py-3 px-4 text-center">{row.count} items</td>
                            <td className="py-3 px-5 text-right font-bold text-slate-900 dark:text-white">
                              {formatINR(row.total)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {selectedReport === 'monthly' && (
              <>
                <div className="md:hidden divide-y divide-slate-200/55 dark:divide-white/8">
                  {monthlyRows.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
                      No {modeLabel.toLowerCase()} expense records found for this date range.
                    </div>
                  ) : (
                    monthlyRows.map((row) => (
                      <div key={row.month} className="p-4 flex items-center justify-between text-xs tabular-nums">
                        <div>
                          <span className="font-bold text-slate-800 dark:text-slate-100 block">
                            {formatDisplayMonth(row.month)}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {row.count} record{row.count === 1 ? '' : 's'}
                          </span>
                        </div>
                        <span className="font-bold text-slate-900 dark:text-white">{formatINR(row.total)}</span>
                      </div>
                    ))
                  )}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
                    <thead className="glass-table-head text-[11px] font-semibold text-slate-700 dark:text-slate-300 border-b border-slate-200/70 dark:border-white/10">
                      <tr>
                        <th className="py-3 px-5">Month</th>
                        <th className="py-3 px-4 text-center">Expense Records</th>
                        <th className="py-3 px-5 text-right">{modeLabel} Monthly Spent Total (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/55 dark:divide-white/8">
                      {monthlyRows.length === 0 ? (
                        <tr>
                          <td colSpan={3} className="py-8 text-center text-slate-400 dark:text-slate-500">
                            No {modeLabel.toLowerCase()} expense records found for this date range.
                          </td>
                        </tr>
                      ) : (
                        monthlyRows.map((row) => (
                          <tr key={row.month} className="hover:bg-white/50 dark:hover:bg-white/[0.04] tabular-nums">
                            <td className="py-3 px-5 font-bold text-slate-800 dark:text-slate-200">
                              {formatDisplayMonth(row.month)}
                            </td>
                            <td className="py-3 px-4 text-center">{row.count} records</td>
                            <td className="py-3 px-5 text-right font-bold text-slate-900 dark:text-white">
                              {formatINR(row.total)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {selectedReport === 'category' && (
              <>
                <div className="md:hidden divide-y divide-slate-200/55 dark:divide-white/8">
                  {categoryRows.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
                      No {modeLabel.toLowerCase()} expense records found for this date range.
                    </div>
                  ) : (
                    categoryRows.map((row) => (
                      <div key={row.category} className="p-4 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-800 dark:text-slate-100 truncate">
                            {row.category}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {row.count} items · {row.percentage.toFixed(1)}%
                          </div>
                        </div>
                        <span className="font-bold text-slate-900 dark:text-white flex-shrink-0 tabular-nums">
                          {formatINR(row.total)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
                    <thead className="glass-table-head text-[11px] font-semibold text-slate-700 dark:text-slate-300 border-b border-slate-200/70 dark:border-white/10">
                      <tr>
                        <th className="py-3 px-5">Category</th>
                        <th className="py-3 px-4 text-center">Entries</th>
                        <th className="py-3 px-4 text-right">Share (%)</th>
                        <th className="py-3 px-5 text-right">Total Expenditure (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/55 dark:divide-white/8">
                      {categoryRows.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-8 text-center text-slate-400 dark:text-slate-500">
                            No {modeLabel.toLowerCase()} expense records found for this date range.
                          </td>
                        </tr>
                      ) : (
                        categoryRows.map((row) => (
                          <tr key={row.category} className="hover:bg-white/50 dark:hover:bg-white/[0.04]">
                            <td className="py-3 px-5 font-bold text-slate-800 dark:text-slate-200">
                              {row.category}
                            </td>
                            <td className="py-3 px-4 text-center tabular-nums">{row.count} items</td>
                            <td className="py-3 px-4 text-right tabular-nums">
                              {row.percentage.toFixed(1)}%
                            </td>
                            <td className="py-3 px-5 text-right font-bold text-slate-900 dark:text-white tabular-nums">
                              {formatINR(row.total)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            <div className="px-5 py-3.5 glass-summary-bar flex justify-between items-center text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span>
                {modeLabel} {activeReportObj.title} Summary
              </span>
              <span className="text-sm font-extrabold text-slate-950 dark:text-white tabular-nums">
                {headerMetricLabel}: {formatINR(headerMetricValue)}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
