import React, { useState, useMemo } from 'react';
import {
  Expense,
  AppMode,
  DateFilterType,
  DateRange,
  AppSettings,
} from '../types/index.ts';
import {
  formatINR,
  formatDisplayDate,
  getDateRangeForFilter,
  filterExpensesByDateRange,
  calculateAccountSummary,
  aggregateByCategory,
  aggregateMonthlyTrend,
} from '../utils/calculations.ts';
import {
  Calendar,
  Building2,
  User,
  ArrowUpRight,
  ArrowDownLeft,
  Wallet,
  TrendingUp,
  TrendingDown,
  Minus,
  ChevronRight,
} from 'lucide-react';

interface DashboardProps {
  expenses: Expense[];
  settings: AppSettings;
  activeMode: AppMode;
  onNavigateToRegister: (filter?: {
    transactionType?: string;
    category?: string;
  }) => void;
  onNavigateToMoneySpent: () => void;
  onNavigateToMoneyReceived: () => void;
  onSelectExpense: (expense: Expense) => void;
}

function formatCompactAxis(value: number): string {
  if (value <= 0) return '₹0';
  if (value >= 10000000) return `₹${(value / 10000000).toFixed(1)}Cr`;
  if (value >= 100000) return `₹${(value / 100000).toFixed(1)}L`;
  if (value >= 1000) return `₹${(value / 1000).toFixed(0)}k`;
  return `₹${Math.round(value)}`;
}

export const Dashboard: React.FC<DashboardProps> = ({
  expenses,
  settings,
  activeMode,
  onNavigateToRegister,
  onNavigateToMoneySpent,
  onNavigateToMoneyReceived,
  onSelectExpense,
}) => {
  const [filterType, setFilterType] = useState<DateFilterType>('this_month');
  const [hoveredMonthKey, setHoveredMonthKey] = useState<string | null>(null);

  const defaultCustomRange = useMemo(() => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const firstDay = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    return { startDate: firstDay, endDate: today };
  }, []);

  const [customRange, setCustomRange] = useState<DateRange>(defaultCustomRange);

  const activeDateRange = useMemo(() => {
    return getDateRangeForFilter(
      filterType,
      customRange,
      new Date(),
      settings.financialYearStartMonth
    );
  }, [filterType, customRange, settings.financialYearStartMonth]);

  const modeTransactions = useMemo(() => {
    return expenses.filter((e) => e.type === activeMode);
  }, [expenses, activeMode]);

  const filteredModeTxs = useMemo(() => {
    return filterExpensesByDateRange(
      modeTransactions,
      activeDateRange.startDate,
      activeDateRange.endDate
    );
  }, [modeTransactions, activeDateRange]);

  const summary = useMemo(() => {
    return calculateAccountSummary(expenses, activeMode, activeDateRange);
  }, [expenses, activeMode, activeDateRange]);

  const categoryBreakdown = useMemo(() => {
    return aggregateByCategory(filteredModeTxs);
  }, [filteredModeTxs]);

  const monthlyTrend = useMemo(() => {
    return aggregateMonthlyTrend(expenses, activeMode, 6);
  }, [expenses, activeMode]);

  const maxMonthlyVal = useMemo(() => {
    return Math.max(
      ...monthlyTrend.map((m) => Math.max(m.received, m.spent)),
      1000
    );
  }, [monthlyTrend]);

  const recentTransactions = useMemo(() => {
    return [...modeTransactions]
      .sort((a, b) => {
        const dateCmp = b.date.localeCompare(a.date);
        if (dateCmp !== 0) return dateCmp;
        return (b.createdAt || '').localeCompare(a.createdAt || '');
      })
      .slice(0, 6);
  }, [modeTransactions]);

  const filterOptions: { type: DateFilterType; label: string }[] = [
    { type: 'today', label: 'Today' },
    { type: 'this_week', label: 'This Week' },
    { type: 'this_month', label: 'This Month' },
    { type: 'prev_month', label: 'Previous Month' },
    { type: 'financial_year', label: 'Financial Year' },
    { type: 'custom', label: 'Custom Range' },
  ];

  const isPersonal = activeMode === 'personal';
  const modeNoun = isPersonal ? 'personal' : 'official';
  const receivedLabel = isPersonal ? 'Total Income' : 'Company Receipts';
  const spentLabel = isPersonal ? 'Total Expenses' : 'Company Expenses';
  const balanceLabel = isPersonal ? 'Current Balance' : 'Company Financial Balance';

  const companyName = settings.companyInfo?.companyName?.trim();
  const userName = settings.userName?.trim();
  const totalFlow = summary.totalReceived + summary.totalSpent;
  const receivedShare = totalFlow > 0 ? (summary.totalReceived / totalFlow) * 100 : 0;
  const spentShare = totalFlow > 0 ? (summary.totalSpent / totalFlow) * 100 : 0;
  const netPeriodChange = summary.totalReceived - summary.totalSpent;
  const netDeltaPct =
    summary.openingBalance > 0
      ? (netPeriodChange / summary.openingBalance) * 100
      : summary.totalReceived > 0
        ? (netPeriodChange / summary.totalReceived) * 100
        : null;

  const focusedMonth = useMemo(() => {
    if (hoveredMonthKey) {
      return monthlyTrend.find((m) => m.monthKey === hoveredMonthKey) || null;
    }
    return monthlyTrend[monthlyTrend.length - 1] || null;
  }, [monthlyTrend, hoveredMonthKey]);

  const accentGradient = isPersonal
    ? 'bg-gradient-to-br from-[#0A66E5] to-[#2563EB] shadow-[0_8px_20px_-6px_rgba(10,102,229,0.45),inset_0_1px_0_rgba(255,255,255,0.35)]'
    : 'bg-gradient-to-br from-[#0F766E] to-[#115E59] shadow-[0_8px_20px_-6px_rgba(15,118,110,0.45),inset_0_1px_0_rgba(255,255,255,0.28)]';

  const accentSolid = isPersonal ? 'bg-[#0A66E5]' : 'bg-[#0F766E]';
  const accentText = isPersonal
    ? 'text-[#0A66E5] dark:text-[#60A5FA]'
    : 'text-[#0F766E] dark:text-[#2DD4BF]';

  // SVG Chart Geometry
  const svgW = 600;
  const svgH = 216;
  const padLeft = 48;
  const padRight = 14;
  const padTop = 18;
  const padBottom = 32;
  const plotW = svgW - padLeft - padRight;
  const plotH = svgH - padTop - padBottom;
  const groupCount = Math.max(monthlyTrend.length, 1);
  const groupW = plotW / groupCount;
  const barW = Math.min(20, Math.max(10, groupW * 0.24));
  const barGap = 5;

  return (
    <div className="space-y-4 sm:space-y-5" data-testid="dashboard-view">
      {/* Workspace Header & Period Selector Strip */}
      <div className="glass-panel px-4 sm:px-6 py-4 rounded-[24px] flex flex-col gap-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0 sm:flex-1">
            <div
              className={`w-11 h-11 rounded-[15px] ${accentGradient} text-white flex items-center justify-center flex-shrink-0`}
            >
              {isPersonal ? <User className="w-5 h-5" /> : <Building2 className="w-5 h-5" />}
            </div>
            <div className="min-w-0 flex-1">
              <h3
                data-testid="dashboard-workspace-heading"
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight truncate"
                title={
                  isPersonal
                    ? userName
                      ? `${userName} — Personal Finance`
                      : 'Personal Finance'
                    : userName || companyName || 'Official / Business Finance'
                }
              >
                {isPersonal
                  ? userName
                    ? `${userName} — Personal Finance`
                    : 'Personal Finance'
                  : userName || companyName || 'Official / Business Finance'}
              </h3>
              {!isPersonal && (
                <p
                  data-testid="dashboard-workspace-company"
                  title={companyName || 'Official Mode'}
                  className="text-xs sm:text-[13px] font-medium text-slate-500 dark:text-slate-400 truncate leading-snug"
                >
                  {companyName || 'Official Mode'}
                </p>
              )}
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums mt-0.5">
                {[
                  !isPersonal && settings.companyInfo?.gstin
                    ? `GSTIN: ${settings.companyInfo.gstin}`
                    : null,
                  `${formatDisplayDate(activeDateRange.startDate)} – ${formatDisplayDate(activeDateRange.endDate)}`,
                  `${filteredModeTxs.length} record${filteredModeTxs.length === 1 ? '' : 's'}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label
              htmlFor="dashboard-period-select"
              className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5"
            >
              <Calendar className={`w-3.5 h-3.5 ${accentText}`} />
              <span>Period</span>
            </label>
            <select
              id="dashboard-period-select"
              data-testid="dashboard-period-select"
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as DateFilterType)}
              className="min-h-[40px] glass-input rounded-xl px-3.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 cursor-pointer max-w-full"
            >
              {filterOptions.map((opt) => (
                <option key={opt.type} value={opt.type}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filterType === 'custom' && (
          <div className="pt-3 border-t border-slate-200/60 dark:border-white/10 flex flex-wrap items-center gap-2.5 text-xs">
            <label htmlFor="dashboard-custom-start" className="text-slate-600 dark:text-slate-300 font-semibold">
              From
            </label>
            <input
              id="dashboard-custom-start"
              data-testid="dashboard-custom-start"
              type="date"
              value={customRange.startDate}
              onChange={(e) => setCustomRange({ ...customRange, startDate: e.target.value })}
              className="min-h-[38px] glass-input rounded-xl px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100"
            />
            <label htmlFor="dashboard-custom-end" className="text-slate-600 dark:text-slate-300 font-semibold ml-1">
              To
            </label>
            <input
              id="dashboard-custom-end"
              data-testid="dashboard-custom-end"
              type="date"
              value={customRange.endDate}
              onChange={(e) => setCustomRange({ ...customRange, endDate: e.target.value })}
              className="min-h-[38px] glass-input rounded-xl px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100"
            />
          </div>
        )}
      </div>

      {/* Dashboard Centerpiece: Hero Balance + Paired Income & Expense Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
        {/* Hero Balance Card (7 cols) */}
        <section className="lg:col-span-7 glass-hero rounded-[26px] p-5 sm:p-6 relative overflow-hidden flex flex-col justify-between gap-5">
          <div
            className={`pointer-events-none absolute -top-16 -right-14 w-56 h-56 rounded-full blur-3xl ${
              summary.closingBalance < 0
                ? 'bg-rose-400/20 dark:bg-rose-500/18'
                : isPersonal
                  ? 'bg-sky-400/22 dark:bg-blue-500/22'
                  : 'bg-teal-500/20 dark:bg-teal-400/18'
            }`}
          />

          <div className="relative flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2 min-w-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <span
                  className={`w-7 h-7 rounded-xl border flex items-center justify-center ${
                    isPersonal
                      ? 'bg-sky-500/12 border-sky-500/20 text-[#0A66E5] dark:text-[#60A5FA]'
                      : 'bg-teal-600/12 border-teal-600/25 text-[#0F766E] dark:text-[#2DD4BF]'
                  }`}
                >
                  <Wallet className="w-3.5 h-3.5" />
                </span>
                <span>{balanceLabel}</span>
              </div>

              <div
                data-testid="kpi-closing-balance"
                className={`text-3xl sm:text-[38px] font-extrabold tracking-tight leading-none tabular-nums ${
                  summary.closingBalance < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-950 dark:text-white'
                }`}
              >
                {formatINR(summary.closingBalance)}
              </div>

              {/* Positive / Negative Financial Change Indicator (Icon + Explicit Text) */}
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold pt-0.5 tabular-nums">
                {netPeriodChange > 0 ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                    <TrendingUp className="w-3.5 h-3.5" />
                    <span>
                      +{formatINR(netPeriodChange)} net inflow
                      {netDeltaPct !== null ? ` (${netDeltaPct >= 0 ? '+' : ''}${netDeltaPct.toFixed(1)}%)` : ''}
                    </span>
                  </span>
                ) : netPeriodChange < 0 ? (
                  <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
                    <TrendingDown className="w-3.5 h-3.5" />
                    <span>
                      -{formatINR(Math.abs(netPeriodChange))} net outflow
                      {netDeltaPct !== null ? ` (${netDeltaPct.toFixed(1)}%)` : ''}
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                    <Minus className="w-3.5 h-3.5" />
                    <span>Balanced period flow ({formatINR(0)})</span>
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigateToRegister()}
              className={`${accentText} hover:underline text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap`}
            >
              <span>Open Register</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Integrated Cashflow Ratio & Opening-to-Closing Breakdown */}
          <div className="relative space-y-4 pt-4 border-t border-slate-200/65 dark:border-white/10">
            {totalFlow > 0 && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-[11px] font-semibold tabular-nums">
                  <span className="text-emerald-700 dark:text-emerald-400">
                    Inflow {receivedShare.toFixed(1)}%
                  </span>
                  <span className="text-rose-600 dark:text-rose-400">
                    Outflow {spentShare.toFixed(1)}%
                  </span>
                </div>
                <div className="h-2.5 w-full glass-segment-track rounded-full overflow-hidden flex gap-0.5 p-[2px]">
                  <div
                    style={{ width: `${receivedShare}%` }}
                    className="bg-gradient-to-r from-emerald-600 to-emerald-400 h-full rounded-full transition-all duration-300"
                  />
                  <div
                    style={{ width: `${spentShare}%` }}
                    className="bg-gradient-to-r from-rose-500 to-rose-400 h-full rounded-full transition-all duration-300"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-3 text-xs tabular-nums">
              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Opening Balance
                </div>
                <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatINR(summary.openingBalance)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Period Received
                </div>
                <div className="font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                  +{formatINR(summary.totalReceived)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Period Spent
                </div>
                <div className="font-bold text-rose-600 dark:text-rose-400 mt-0.5">
                  -{formatINR(summary.totalSpent)}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Paired Summary Cards (5 cols) */}
        <div className="lg:col-span-5 flex flex-col gap-4 justify-between">
          {/* Income / Company Receipts */}
          <div className="flex-1 glass-panel rounded-[24px] p-5 relative overflow-hidden flex flex-col justify-between transition-transform duration-150 hover:-translate-y-0.5">
            <div className="pointer-events-none absolute -top-10 -right-10 w-28 h-28 rounded-full bg-emerald-400/15 dark:bg-emerald-500/12 blur-2xl" />
            <div className="flex items-center justify-between gap-3 relative">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/12 dark:bg-emerald-400/15 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <ArrowDownLeft className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">
                    {receivedLabel}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {summary.receivedCount} receipt{summary.receivedCount === 1 ? '' : 's'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onNavigateToMoneyReceived}
                className="min-h-[34px] px-3 py-1 rounded-xl glass-subcard hover:bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
              >
                + Add
              </button>
            </div>

            <div className="mt-3 flex items-baseline justify-between gap-2 relative">
              <div
                data-testid="kpi-total-received"
                className="text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 tracking-tight tabular-nums"
              >
                {formatINR(summary.totalReceived)}
              </div>
              {totalFlow > 0 && (
                <span className="text-[11px] font-semibold text-emerald-700/80 dark:text-emerald-400/85 tabular-nums">
                  {receivedShare.toFixed(0)}% of flow
                </span>
              )}
            </div>
          </div>

          {/* Expenses */}
          <div className="flex-1 glass-panel rounded-[24px] p-5 relative overflow-hidden flex flex-col justify-between transition-transform duration-150 hover:-translate-y-0.5">
            <div className="pointer-events-none absolute -top-10 -right-10 w-28 h-28 rounded-full bg-rose-400/15 dark:bg-rose-500/12 blur-2xl" />
            <div className="flex items-center justify-between gap-3 relative">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-500/12 dark:bg-rose-400/15 border border-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                  <ArrowUpRight className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">
                    {spentLabel}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {summary.spentCount} expense{summary.spentCount === 1 ? '' : 's'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onNavigateToMoneySpent}
                className="min-h-[34px] px-3 py-1 rounded-xl glass-subcard hover:bg-rose-500/12 text-rose-600 dark:text-rose-400 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
              >
                + Add
              </button>
            </div>

            <div className="mt-3 flex items-baseline justify-between gap-2 relative">
              <div
                data-testid="kpi-total-spent"
                className="text-2xl font-extrabold text-rose-600 dark:text-rose-400 tracking-tight tabular-nums"
              >
                {formatINR(summary.totalSpent)}
              </div>
              {totalFlow > 0 && (
                <span className="text-[11px] font-semibold text-rose-600/80 dark:text-rose-400/85 tabular-nums">
                  {spentShare.toFixed(0)}% of flow
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Monthly Cashflow Chart & Top Spending Categories */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* SVG Monthly Cashflow Chart (7 cols) */}
        <div className="lg:col-span-7 glass-panel p-5 rounded-[24px] flex flex-col justify-between gap-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-sm tracking-tight">
                {isPersonal ? 'Monthly Income & Expenses' : 'Monthly Receipts & Expenses'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                6-month financial summary in {settings.currency} ({settings.currencySymbol})
              </p>
            </div>

            {focusedMonth && (
              <div className="text-right text-[11px] tabular-nums">
                <div className="font-bold text-slate-800 dark:text-slate-100">{focusedMonth.label}</div>
                <div className="flex items-center gap-2.5 text-slate-600 dark:text-slate-300">
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                    +{formatINR(focusedMonth.received, false)}
                  </span>
                  <span className="text-slate-300 dark:text-slate-600">/</span>
                  <span className="text-rose-600 dark:text-rose-400 font-semibold">
                    -{formatINR(focusedMonth.spent, false)}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="w-full overflow-hidden">
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="w-full h-auto max-h-[230px] select-none"
              role="img"
              aria-label="6-month received versus spent financial comparison chart"
            >
              <defs>
                <linearGradient id="dashBarReceived" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#34D399" />
                  <stop offset="100%" stopColor="#059669" />
                </linearGradient>
                <linearGradient id="dashBarSpent" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FB7185" />
                  <stop offset="100%" stopColor="#E11D48" />
                </linearGradient>
              </defs>

              {/* Horizontal Gridlines & Axis Ticks */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = padTop + plotH - ratio * plotH;
                const val = maxMonthlyVal * ratio;
                return (
                  <g key={ratio}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={svgW - padRight}
                      y2={y}
                      stroke="currentColor"
                      className="text-slate-300/60 dark:text-white/10"
                      strokeWidth="1"
                      strokeDasharray={ratio === 0 ? undefined : '3 4'}
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      className="fill-slate-500 dark:fill-slate-400 text-[10px] font-medium tabular-nums"
                    >
                      {formatCompactAxis(val)}
                    </text>
                  </g>
                );
              })}

              {/* Grouped Month Bars */}
              {monthlyTrend.map((m, idx) => {
                const centerX = padLeft + idx * groupW + groupW / 2;
                const recH = maxMonthlyVal > 0 ? Math.max((m.received / maxMonthlyVal) * plotH, m.received > 0 ? 4 : 0) : 0;
                const spentH = maxMonthlyVal > 0 ? Math.max((m.spent / maxMonthlyVal) * plotH, m.spent > 0 ? 4 : 0) : 0;
                const recX = centerX - barGap / 2 - barW;
                const spentX = centerX + barGap / 2;
                const isFocused = focusedMonth?.monthKey === m.monthKey;

                return (
                  <g
                    key={m.monthKey}
                    onMouseEnter={() => setHoveredMonthKey(m.monthKey)}
                    onMouseLeave={() => setHoveredMonthKey(null)}
                    className="cursor-pointer"
                  >
                    {isFocused && (
                      <rect
                        x={centerX - groupW * 0.42}
                        y={padTop - 4}
                        width={groupW * 0.84}
                        height={plotH + 8}
                        rx="10"
                        className="fill-slate-900/[0.04] dark:fill-white/[0.05]"
                      />
                    )}
                    <rect
                      x={recX}
                      y={padTop + plotH - recH}
                      width={barW}
                      height={recH}
                      rx="5"
                      fill="url(#dashBarReceived)"
                      opacity={hoveredMonthKey && !isFocused ? 0.6 : 1}
                    />
                    <rect
                      x={spentX}
                      y={padTop + plotH - spentH}
                      width={barW}
                      height={spentH}
                      rx="5"
                      fill="url(#dashBarSpent)"
                      opacity={hoveredMonthKey && !isFocused ? 0.6 : 1}
                    />
                    <text
                      x={centerX}
                      y={svgH - 8}
                      textAnchor="middle"
                      className={`text-[11px] font-semibold ${
                        isFocused
                          ? 'fill-slate-900 dark:fill-white'
                          : 'fill-slate-500 dark:fill-slate-400'
                      }`}
                    >
                      {m.label.split(' ')[0]}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/60 dark:border-white/10 text-[11px] text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-4 font-medium">
              <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
                Received
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" />
                Spent
              </span>
            </div>
            <span>{isPersonal ? 'Personal Mode' : 'Official Mode'}</span>
          </div>
        </div>

        {/* Category-wise Spending Breakdown (5 cols) */}
        <div className="lg:col-span-5 glass-panel p-5 rounded-[24px] flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-sm tracking-tight">
                  Top Expense Categories
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Spending share for selected period
                </p>
              </div>
              <span className="text-xs text-slate-600 dark:text-slate-300 font-semibold tabular-nums">
                {categoryBreakdown.length} total
              </span>
            </div>

            {categoryBreakdown.length === 0 ? (
              <div className="py-10 text-center text-slate-500 dark:text-slate-400 text-xs">
                No {modeNoun} expenditure records for this range.
              </div>
            ) : (
              <div className="divide-y divide-slate-200/55 dark:divide-white/8">
                {categoryBreakdown.slice(0, 5).map((item) => (
                  <button
                    key={item.category}
                    type="button"
                    onClick={() =>
                      onNavigateToRegister({
                        transactionType: 'spent',
                        category: item.category,
                      })
                    }
                    className="w-full text-left py-2.5 first:pt-1 last:pb-1 space-y-1.5 hover:bg-white/45 dark:hover:bg-white/[0.04] px-2 -mx-2 rounded-xl transition-colors cursor-pointer"
                  >
                    <div className="flex justify-between items-center text-xs gap-2">
                      <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {item.category}
                        <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400 ml-1.5">
                          · {item.count}
                        </span>
                      </span>
                      <span className="font-bold text-slate-950 dark:text-white tabular-nums flex-shrink-0">
                        {formatINR(item.total)}{' '}
                        <span className="text-slate-500 dark:text-slate-400 font-medium text-[11px]">
                          ({item.percentage.toFixed(0)}%)
                        </span>
                      </span>
                    </div>
                    <div className="w-full glass-segment-track rounded-full h-1.5 overflow-hidden">
                      <div
                        style={{ width: `${item.percentage}%` }}
                        className={`${accentSolid} h-full rounded-full transition-all duration-300`}
                      />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {categoryBreakdown.length > 0 && (
            <div className="pt-3 mt-2 border-t border-slate-200/60 dark:border-white/10 flex justify-end">
              <button
                type="button"
                onClick={() => onNavigateToRegister({ transactionType: 'spent' })}
                className={`${accentText} hover:underline text-xs font-semibold inline-flex items-center gap-1 cursor-pointer`}
              >
                <span>Filter by category in Register</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Recent Transactions */}
      <div className="glass-panel rounded-[24px] overflow-hidden">
        <div className="p-4 sm:px-6 border-b border-slate-200/60 dark:border-white/10 flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h3 className="font-bold text-slate-900 dark:text-white text-sm tracking-tight">
              Recent Transactions
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Latest activity in {isPersonal ? 'Personal' : 'Official'} workspace
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="dashboard-money-spent-btn"
              onClick={onNavigateToMoneySpent}
              className="min-h-[40px] px-3.5 py-1.5 bg-gradient-to-br from-rose-600 to-rose-700 hover:from-rose-500 hover:to-rose-600 text-white rounded-xl text-xs font-semibold shadow-[0_6px_14px_-4px_rgba(225,29,72,0.4),inset_0_1px_0_rgba(255,255,255,0.28)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>Money Spent</span>
            </button>
            <button
              type="button"
              data-testid="dashboard-money-received-btn"
              onClick={onNavigateToMoneyReceived}
              className="min-h-[40px] px-3.5 py-1.5 bg-gradient-to-br from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 text-white rounded-xl text-xs font-semibold shadow-[0_6px_14px_-4px_rgba(5,150,105,0.4),inset_0_1px_0_rgba(255,255,255,0.28)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span>Money Received</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateToRegister()}
              className="min-h-[40px] px-3.5 py-1.5 glass-subcard hover:bg-white/80 dark:hover:bg-white/10 text-slate-800 dark:text-slate-100 rounded-xl text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <span>View All</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Mobile Compact Touch Rows */}
        <div className="md:hidden divide-y divide-slate-200/60 dark:divide-white/8" data-testid="dashboard-recent-mobile-cards">
          {recentTransactions.length === 0 ? (
            <div className="py-10 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
              No {modeNoun} transactions found. Use Money Spent or Money Received to begin.
            </div>
          ) : (
            recentTransactions.map((tx) => {
              const isReceived = tx.transactionType === 'received';
              return (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => onSelectExpense(tx)}
                  className="w-full min-h-[60px] text-left px-4 py-3.5 hover:bg-white/50 dark:hover:bg-white/5 transition-colors cursor-pointer flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${
                        isReceived
                          ? 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-400'
                          : 'bg-rose-500/14 text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {isReceived ? (
                        <ArrowDownLeft className="w-4 h-4" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {tx.description}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums mt-0.5">
                        {formatDisplayDate(tx.date)} · {tx.category}
                      </p>
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <span
                      className={`text-sm font-bold tabular-nums ${
                        isReceived ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {isReceived ? '+' : '-'}{formatINR(tx.amount)}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
            <thead className="glass-table-head text-[11px] font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200/70 dark:border-white/10">
              <tr>
                <th className="py-3 px-6">Date</th>
                <th className="py-3 px-3">Type</th>
                <th className="py-3 px-3">Category</th>
                <th className="py-3 px-4">Description</th>
                <th className="py-3 px-6 text-right">Amount (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/55 dark:divide-white/8">
              {recentTransactions.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500 dark:text-slate-400">
                    No {modeNoun} transactions found. Use Money Spent or Money Received to begin.
                  </td>
                </tr>
              ) : (
                recentTransactions.map((tx) => {
                  const isReceived = tx.transactionType === 'received';
                  return (
                    <tr
                      key={tx.id}
                      onClick={() => onSelectExpense(tx)}
                      className="hover:bg-white/55 dark:hover:bg-white/[0.04] cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-6 font-semibold text-slate-900 dark:text-white whitespace-nowrap tabular-nums">
                        {formatDisplayDate(tx.date)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold text-[11px] ${
                            isReceived
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {isReceived ? (
                            <ArrowDownLeft className="w-3.5 h-3.5" />
                          ) : (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          )}
                          <span>{isReceived ? 'Received' : 'Spent'}</span>
                        </span>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap font-medium text-slate-800 dark:text-slate-200">
                        {tx.category}
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300 max-w-md truncate" title={tx.description}>
                        {tx.description}
                      </td>
                      <td
                        className={`py-3 px-6 text-right font-bold whitespace-nowrap tabular-nums ${
                          isReceived ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {isReceived ? '+' : '-'}{formatINR(tx.amount)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
