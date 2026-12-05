import React, { useState, useMemo, useEffect } from 'react';
import {
  Expense,
  Category,
  AppMode,
  CompanyInfo,
} from '../types/index.ts';
import { formatINR, formatDisplayDate } from '../utils/calculations.ts';
import {
  exportExpensesToExcel,
  exportExpensesToCSV,
  triggerPrintReport,
  ExportResult,
} from '../utils/exportUtils.ts';
import {
  Search,
  Filter,
  ArrowUpDown,
  ArrowUpRight,
  ArrowDownLeft,
  FileSpreadsheet,
  FileText,
  Printer,
  Eye,
  Edit3,
  Trash2,
  RotateCcw,
  Receipt,
  AlertCircle,
  CheckCircle2,
  X,
} from 'lucide-react';

interface ExpenseRegisterProps {
  expenses: Expense[];
  categories: Category[];
  activeMode: AppMode;
  userName?: string;
  companyInfo?: CompanyInfo;
  onEditExpense: (expense: Expense) => void;
  onDeleteExpense: (id: string) => void;
  onViewDetails: (expense: Expense) => void;
  onNotify?: (message: string, type?: 'success' | 'info' | 'error') => void;
  initialTransactionTypeFilter?: string;
  initialCategoryFilter?: string;
}

interface DateGroup {
  date: string;
  items: Expense[];
  dayNet: number;
}

export const ExpenseRegister: React.FC<ExpenseRegisterProps> = ({
  expenses,
  categories,
  activeMode,
  userName,
  companyInfo,
  onEditExpense,
  onDeleteExpense,
  onViewDetails,
  onNotify,
  initialTransactionTypeFilter,
  initialCategoryFilter,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState<string>(initialTransactionTypeFilter || 'all');
  const [categoryFilter, setCategoryFilter] = useState<string>(initialCategoryFilter || 'all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  useEffect(() => {
    setTxTypeFilter(initialTransactionTypeFilter || 'all');
    setCategoryFilter(initialCategoryFilter || 'all');
  }, [initialTransactionTypeFilter, initialCategoryFilter]);

  // Reset category filter if active mode switches
  useEffect(() => {
    setCategoryFilter(initialCategoryFilter || 'all');
  }, [activeMode]);

  const [sortBy, setSortBy] = useState<'date' | 'amount'>('date');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [exportingType, setExportingType] = useState<'excel' | 'csv' | 'pdf' | null>(null);
  const [exportFeedback, setExportFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  const modeExpenses = useMemo(() => {
    return expenses.filter((e) => e.type === activeMode);
  }, [expenses, activeMode]);

  const filterCategories = useMemo(() => {
    const names = new Set(
      categories
        .filter((c) => c.type === activeMode || c.type === 'both')
        .map((c) => c.name)
    );
    modeExpenses.forEach((e) => {
      if (e.category) names.add(e.category);
    });
    return Array.from(names);
  }, [categories, modeExpenses, activeMode]);

  const filteredExpenses = useMemo(() => {
    return modeExpenses.filter((exp) => {
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase();
        const matchesDesc = exp.description.toLowerCase().includes(query);
        const matchesCategory = exp.category.toLowerCase().includes(query);
        if (!matchesDesc && !matchesCategory) {
          return false;
        }
      }

      if (txTypeFilter !== 'all' && exp.transactionType !== txTypeFilter) {
        return false;
      }

      if (categoryFilter !== 'all' && exp.category !== categoryFilter) {
        return false;
      }

      if (startDate && exp.date < startDate) return false;
      if (endDate && exp.date > endDate) return false;

      return true;
    });
  }, [modeExpenses, searchTerm, txTypeFilter, categoryFilter, startDate, endDate]);

  const sortedExpenses = useMemo(() => {
    return [...filteredExpenses].sort((a, b) => {
      if (sortBy === 'date') {
        const cmp = a.date.localeCompare(b.date);
        if (cmp !== 0) return sortOrder === 'asc' ? cmp : -cmp;
        const cCmp = (a.createdAt || '').localeCompare(b.createdAt || '');
        return sortOrder === 'asc' ? cCmp : -cCmp;
      }
      const cmp = a.amount - b.amount;
      return sortOrder === 'asc' ? cmp : -cmp;
    });
  }, [filteredExpenses, sortBy, sortOrder]);

  const dateGroups = useMemo<DateGroup[]>(() => {
    if (sortBy !== 'date') return [];
    const groups: DateGroup[] = [];
    for (const exp of sortedExpenses) {
      const amt = Number(exp.amount) || 0;
      const delta = exp.transactionType === 'received' ? amt : -amt;
      const last = groups[groups.length - 1];
      if (last && last.date === exp.date) {
        last.items.push(exp);
        last.dayNet += delta;
      } else {
        groups.push({ date: exp.date, items: [exp], dayNet: delta });
      }
    }
    return groups;
  }, [sortedExpenses, sortBy]);

  const totals = useMemo(() => {
    let totalReceived = 0;
    let totalSpent = 0;

    for (const exp of sortedExpenses) {
      const amt = Number(exp.amount) || 0;
      if (exp.transactionType === 'received') {
        totalReceived += amt;
      } else {
        totalSpent += amt;
      }
    }

    return {
      totalReceived,
      totalSpent,
      netBalance: totalReceived - totalSpent,
      count: sortedExpenses.length,
    };
  }, [sortedExpenses]);

  const handleResetFilters = () => {
    setSearchTerm('');
    setTxTypeFilter('all');
    setCategoryFilter('all');
    setStartDate('');
    setEndDate('');
    setSortBy('date');
    setSortOrder('desc');
  };

  const toggleSort = (field: 'date' | 'amount') => {
    if (sortBy === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(field);
      setSortOrder('desc');
    }
  };

  const handleConfirmDelete = () => {
    if (deleteTargetId) {
      onDeleteExpense(deleteTargetId);
      setDeleteTargetId(null);
    }
  };

  const runRegisterExport = async (
    kind: 'excel' | 'csv' | 'pdf',
    action: () => Promise<ExportResult>
  ) => {
    if (exportingType !== null) return;
    setExportingType(kind);
    setExportFeedback(null);
    try {
      const res = await action();
      const level: 'success' | 'error' | 'info' = !res.success
        ? 'error'
        : res.canceled
          ? 'info'
          : 'success';
      setExportFeedback({ type: level, message: res.message });
      onNotify?.(res.message, level);
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : 'Export failed unexpectedly.';
      setExportFeedback({ type: 'error', message: msg });
      onNotify?.(msg, 'error');
    } finally {
      setExportingType(null);
    }
  };

  const isPersonal = activeMode === 'personal';
  const modeLabel = isPersonal ? 'Personal' : 'Official';
  const accentBtn = isPersonal
    ? 'bg-gradient-to-br from-[#0A66E5] to-[#2563EB] shadow-[0_8px_18px_-6px_rgba(10,102,229,0.45),inset_0_1px_0_rgba(255,255,255,0.3)] hover:brightness-105'
    : 'bg-gradient-to-br from-[#0F766E] to-[#115E59] shadow-[0_8px_18px_-6px_rgba(15,118,110,0.45),inset_0_1px_0_rgba(255,255,255,0.28)] hover:brightness-105';
  const accentText = isPersonal
    ? 'text-[#0A66E5] dark:text-[#60A5FA]'
    : 'text-[#0F766E] dark:text-[#2DD4BF]';

  const exportFilePrefix = isPersonal ? 'Personal_Register' : 'Official_Register';

  const renderDesktopRow = (exp: Expense) => {
    const isReceived = exp.transactionType === 'received';
    return (
      <tr
        key={exp.id}
        className="hover:bg-white/60 dark:hover:bg-white/[0.045] transition-colors group"
      >
        <td className="py-2 px-3 font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap tabular-nums">
          {formatDisplayDate(exp.date)}
        </td>
        <td className="py-2 px-2.5 whitespace-nowrap">
          <span
            className={`inline-flex items-center gap-1.5 text-[11px] font-bold ${
              isReceived
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            <span
              className={`w-[18px] h-[18px] rounded-full inline-flex items-center justify-center flex-shrink-0 ${
                isReceived ? 'bg-emerald-500/14' : 'bg-rose-500/14'
              }`}
            >
              {isReceived ? (
                <ArrowDownLeft className="w-3 h-3" />
              ) : (
                <ArrowUpRight className="w-3 h-3" />
              )}
            </span>
            <span>{isReceived ? 'Money Received' : 'Money Spent'}</span>
          </span>
        </td>
        <td className="py-2 px-2.5 font-medium text-slate-700 dark:text-slate-300">
          <div className="truncate" title={exp.category}>
            {exp.category}
          </div>
        </td>
        <td className="py-2 px-3 text-slate-900 dark:text-slate-100 font-medium">
          <div className="truncate" title={exp.description}>
            {exp.description}
          </div>
        </td>
        <td
          className={`py-2 px-2.5 text-right font-bold whitespace-nowrap tabular-nums ${
            isReceived
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-rose-600 dark:text-rose-400'
          }`}
        >
          {isReceived ? '+' : '-'}{formatINR(exp.amount)}
        </td>
        <td className="py-2 px-2 text-center whitespace-nowrap">
          <div className="flex items-center justify-center gap-1 opacity-85 group-hover:opacity-100 transition-opacity">
            <button
              type="button"
              onClick={() => onViewDetails(exp)}
              className={`h-[30px] w-[30px] inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 transition-colors cursor-pointer ${
                isPersonal
                  ? 'hover:text-[#0A66E5] dark:hover:text-[#60A5FA] hover:bg-sky-500/12'
                  : 'hover:text-[#0F766E] dark:hover:text-[#2DD4BF] hover:bg-teal-500/12'
              }`}
              title="View Full Details"
              aria-label={`View ${exp.description}`}
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onEditExpense(exp)}
              className={`h-[30px] w-[30px] inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 transition-colors cursor-pointer ${
                isPersonal
                  ? 'hover:text-[#D97706] dark:hover:text-[#FBBF24] hover:bg-amber-500/12'
                  : 'hover:text-[#0F766E] dark:hover:text-[#2DD4BF] hover:bg-teal-500/12'
              }`}
              title="Edit Transaction"
              aria-label={`Edit ${exp.description}`}
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setDeleteTargetId(exp.id)}
              className="h-[30px] w-[30px] inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/12 transition-colors cursor-pointer"
              title="Delete Transaction"
              aria-label={`Delete ${exp.description}`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </td>
      </tr>
    );
  };

  const renderMobileRow = (exp: Expense) => {
    const isReceived = exp.transactionType === 'received';
    return (
      <div
        key={exp.id}
        className="px-4 py-3.5 space-y-2.5 hover:bg-white/45 dark:hover:bg-white/[0.04] transition-colors"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div
              className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${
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

            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {exp.description}
              </div>
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                {exp.category} · {isReceived ? 'Received' : 'Spent'}
                {sortBy !== 'date' ? ` · ${formatDisplayDate(exp.date)}` : ''}
              </div>
            </div>
          </div>

          <div className="text-right flex-shrink-0">
            <div
              className={`text-sm font-extrabold tabular-nums ${
                isReceived
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {isReceived ? '+' : '-'}{formatINR(exp.amount)}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1.5 border-t border-slate-200/45 dark:border-white/8">
          <button
            type="button"
            onClick={() => onViewDetails(exp)}
            className={`min-h-[38px] px-3 py-1 rounded-xl text-[11px] font-semibold text-slate-700 dark:text-slate-200 glass-subcard flex items-center gap-1 cursor-pointer ${
              isPersonal
                ? 'hover:text-[#0A66E5] dark:hover:text-[#60A5FA]'
                : 'hover:text-[#0F766E] dark:hover:text-[#2DD4BF]'
            }`}
          >
            <Eye className="w-3.5 h-3.5" /> View
          </button>
          <button
            type="button"
            onClick={() => onEditExpense(exp)}
            className={`min-h-[38px] px-3 py-1 rounded-xl text-[11px] font-semibold border flex items-center gap-1 cursor-pointer ${
              isPersonal
                ? 'text-amber-700 dark:text-amber-300 bg-amber-500/12 border-amber-400/25'
                : 'text-[#0F766E] dark:text-[#2DD4BF] bg-teal-500/12 border-teal-500/25'
            }`}
          >
            <Edit3 className="w-3.5 h-3.5" /> Edit
          </button>
          <button
            type="button"
            onClick={() => setDeleteTargetId(exp.id)}
            className="min-h-[38px] px-3 py-1 rounded-xl text-[11px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-500/12 border border-rose-400/25 flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 sm:space-y-5" data-testid="transaction-register-view">
      {/* Search, Export & Segmented Filter Toolbar */}
      <div className="glass-panel p-4 sm:p-5 rounded-[24px] space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              data-testid="register-search-input"
              placeholder={`Search ${modeLabel.toLowerCase()} description or category...`}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className={`w-full min-h-[42px] glass-input rounded-xl pl-10 pr-9 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 ${
                isPersonal ? 'focus:ring-[#0A66E5]/60' : 'focus:ring-[#0F766E]/60'
              }`}
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Export Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="register-export-excel-btn"
              disabled={exportingType !== null}
              onClick={() =>
                runRegisterExport('excel', () =>
                  exportExpensesToExcel(
                    sortedExpenses,
                    `${exportFilePrefix}_${new Date().toISOString().slice(0, 10)}.xlsx`,
                    'Transactions',
                    undefined,
                    activeMode
                  )
                )
              }
              className="min-h-[40px] flex items-center gap-1.5 px-3.5 py-1.5 bg-gradient-to-br from-emerald-600 to-emerald-700 hover:brightness-105 disabled:opacity-60 text-white rounded-xl text-xs font-semibold shadow-[0_8px_18px_-6px_rgba(5,150,105,0.42),inset_0_1px_0_rgba(255,255,255,0.28)] transition-all cursor-pointer active:scale-[0.985]"
              title="Export current filtered view to Excel spreadsheet (.xlsx)"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>{exportingType === 'excel' ? 'Generating...' : 'Export Excel'}</span>
            </button>

            <button
              type="button"
              data-testid="register-export-csv-btn"
              disabled={exportingType !== null}
              onClick={() =>
                runRegisterExport('csv', () =>
                  exportExpensesToCSV(
                    sortedExpenses,
                    `${exportFilePrefix}_${new Date().toISOString().slice(0, 10)}.csv`,
                    undefined,
                    activeMode
                  )
                )
              }
              className="min-h-[40px] flex items-center gap-1.5 px-3.5 py-1.5 glass-subcard hover:bg-white/80 dark:hover:bg-white/10 disabled:opacity-60 text-slate-800 dark:text-slate-100 rounded-xl text-xs font-semibold transition-all cursor-pointer active:scale-[0.985]"
              title="Export current filtered view to CSV format"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{exportingType === 'csv' ? 'Generating...' : 'Export CSV'}</span>
            </button>

            <button
              type="button"
              data-testid="register-export-pdf-btn"
              disabled={exportingType !== null}
              onClick={() =>
                runRegisterExport('pdf', () =>
                  triggerPrintReport(
                    `${modeLabel} Transaction Register`,
                    `${startDate ? formatDisplayDate(startDate) : 'All'} to ${endDate ? formatDisplayDate(endDate) : 'Present'}`,
                    sortedExpenses,
                    undefined,
                    undefined,
                    {
                      userName,
                      appMode: activeMode,
                      companyInfo,
                      filterSummary: `Mode: ${modeLabel} | Tx: ${txTypeFilter} | Category: ${categoryFilter}`,
                    }
                  )
                )
              }
              className={`min-h-[40px] flex items-center gap-1.5 px-3.5 py-1.5 ${accentBtn} disabled:opacity-60 text-white rounded-xl text-xs font-semibold transition-all cursor-pointer active:scale-[0.985]`}
              title="Generate and share/save register PDF"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{exportingType === 'pdf' ? 'Generating PDF...' : 'Print / PDF'}</span>
            </button>
          </div>
        </div>

        {exportFeedback && (
          <div
            role="status"
            data-testid="register-export-feedback"
            className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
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

        {/* Filter Controls */}
        <div className="pt-3.5 border-t border-slate-200/60 dark:border-white/10 flex flex-wrap items-center gap-2.5 text-xs">
          <span className="text-slate-600 dark:text-slate-300 font-semibold flex items-center gap-1.5 mr-0.5">
            <Filter className={`w-3.5 h-3.5 ${accentText}`} />
            <span>Filters</span>
          </span>

          {/* Apple-style Segmented Transaction Type Control */}
          <div
            className="inline-flex items-center p-1 rounded-xl glass-segment-track gap-0.5"
            role="group"
            aria-label="Transaction Type Filter"
          >
            {[
              { value: 'all', label: 'All' },
              { value: 'received', label: 'Received' },
              { value: 'spent', label: 'Spent' },
            ].map((opt) => {
              const active = txTypeFilter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTxTypeFilter(opt.value)}
                  className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-white/15 text-slate-950 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Category Filter"
            className="min-h-[40px] glass-input rounded-xl px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 font-medium cursor-pointer"
          >
            <option value="all">Category: All</option>
            {filterCategories.map((catName) => (
              <option key={catName} value={catName}>
                {catName}
              </option>
            ))}
          </select>

          <div className="flex flex-wrap items-center gap-1.5 glass-input px-3 py-1.5 rounded-xl min-h-[40px]">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">From</span>
            <input
              type="date"
              aria-label="Start Date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="bg-transparent border-none text-[11px] font-medium text-slate-800 dark:text-slate-100 p-0 focus:ring-0"
            />
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 ml-1">To</span>
            <input
              type="date"
              aria-label="End Date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="bg-transparent border-none text-[11px] font-medium text-slate-800 dark:text-slate-100 p-0 focus:ring-0"
            />
          </div>

          <button
            type="button"
            onClick={handleResetFilters}
            className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 font-medium flex items-center gap-1 transition-colors ml-auto cursor-pointer"
            title="Reset all filters"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Main Date-Grouped Register Container */}
      <div className="glass-panel rounded-[24px] overflow-hidden flex flex-col">
        {/* Mobile Date-Grouped Touch Cards */}
        <div className="md:hidden" data-testid="register-mobile-cards">
          {sortedExpenses.length === 0 ? (
            <div className="py-12 px-4 text-center text-slate-400 dark:text-slate-500 text-xs">
              <Receipt className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              <p className="font-medium text-slate-600 dark:text-slate-300">
                No {modeLabel.toLowerCase()} transactions found matching these filters.
              </p>
              <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                {modeExpenses.length === 0
                  ? 'Add your first receipt or expense to populate the register.'
                  : 'Try adjusting your filters or search term.'}
              </p>
            </div>
          ) : sortBy === 'date' ? (
            dateGroups.map((group) => (
              <div key={group.date}>
                <div className="px-4 py-2 glass-table-head border-y border-slate-200/60 dark:border-white/10 flex items-center justify-between text-[11px] font-bold tabular-nums">
                  <span className="text-slate-800 dark:text-slate-100">
                    {formatDisplayDate(group.date)} · {group.items.length}{' '}
                    {group.items.length === 1 ? 'entry' : 'entries'}
                  </span>
                  <span
                    className={
                      group.dayNet >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }
                  >
                    {group.dayNet >= 0 ? '+' : '-'}{formatINR(Math.abs(group.dayNet))}
                  </span>
                </div>
                <div className="divide-y divide-slate-200/55 dark:divide-white/8">
                  {group.items.map(renderMobileRow)}
                </div>
              </div>
            ))
          ) : (
            <div className="divide-y divide-slate-200/55 dark:divide-white/8">
              {sortedExpenses.map(renderMobileRow)}
            </div>
          )}
        </div>

        {/* Desktop Date-Grouped Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full table-fixed min-w-[680px] lg:min-w-0 text-left text-xs text-slate-700 dark:text-slate-300 border-collapse">
            <colgroup>
              <col className="w-[96px] xl:w-[108px]" />
              <col className="w-[126px] xl:w-[144px]" />
              <col className="w-[134px] xl:w-[170px]" />
              <col />
              <col className="w-[114px] xl:w-[130px]" />
              <col className="w-[110px] xl:w-[116px]" />
            </colgroup>
            <thead className="glass-table-head text-[11px] font-semibold text-slate-700 dark:text-slate-300 border-b border-slate-200/70 dark:border-white/10 sticky top-0 z-10">
              <tr>
                <th
                  onClick={() => toggleSort('date')}
                  className="py-2.5 px-3 cursor-pointer hover:bg-white/60 dark:hover:bg-white/10 transition-colors whitespace-nowrap"
                >
                  <div className="flex items-center gap-1">
                    <span>Date</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                  </div>
                </th>
                <th className="py-2.5 px-2.5 whitespace-nowrap">Transaction Type</th>
                <th className="py-2.5 px-2.5 whitespace-nowrap">Category</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Description</th>
                <th
                  onClick={() => toggleSort('amount')}
                  className="py-2.5 px-2.5 text-right cursor-pointer hover:bg-white/60 dark:hover:bg-white/10 transition-colors whitespace-nowrap"
                >
                  <div className="flex items-center justify-end gap-1">
                    <span>Amount (₹)</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                  </div>
                </th>
                <th className="py-2.5 px-2 text-center whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/55 dark:divide-white/8">
              {sortedExpenses.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400 dark:text-slate-500">
                    <Receipt className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                    <p className="font-medium text-slate-600 dark:text-slate-300">
                      No {modeLabel.toLowerCase()} transactions found matching these criteria.
                    </p>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                      {modeExpenses.length === 0
                        ? 'Add your first receipt or expense to populate the register.'
                        : 'Try adjusting your filters or search term.'}
                    </p>
                  </td>
                </tr>
              ) : sortBy === 'date' ? (
                dateGroups.map((group) => (
                  <React.Fragment key={group.date}>
                    <tr className="bg-slate-100/60 dark:bg-white/[0.03] border-y border-slate-200/60 dark:border-white/8">
                      <td colSpan={5} className="py-1.5 pl-3 pr-2.5 text-[11px] font-bold tabular-nums">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-slate-700 dark:text-slate-200">
                            {formatDisplayDate(group.date)} · {group.items.length}{' '}
                            {group.items.length === 1 ? 'transaction' : 'transactions'}
                          </span>
                          <span
                            className={`whitespace-nowrap ${
                              group.dayNet >= 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            Day Net: {group.dayNet >= 0 ? '+' : '-'}{formatINR(Math.abs(group.dayNet))}
                          </span>
                        </div>
                      </td>
                      <td />
                    </tr>
                    {group.items.map(renderDesktopRow)}
                  </React.Fragment>
                ))
              ) : (
                sortedExpenses.map(renderDesktopRow)
              )}
            </tbody>
          </table>
        </div>

        {/* Harmonized Dual-Theme Summary Footer Bar */}
        <div
          data-testid="register-summary-bar"
          className="px-5 py-3.5 glass-summary-bar flex flex-wrap items-center justify-between gap-4 text-xs font-medium"
        >
          <div className="flex flex-wrap items-center gap-4 tabular-nums">
            <span className="text-slate-600 dark:text-slate-300">
              Filtered: <strong className="text-slate-950 dark:text-white font-bold">{totals.count}</strong> of{' '}
              {modeExpenses.length}
            </span>
            <span className="text-slate-600 dark:text-slate-300">
              Total Received:{' '}
              <strong className="text-emerald-700 dark:text-emerald-400 font-bold">
                {formatINR(totals.totalReceived)}
              </strong>
            </span>
            <span className="text-slate-600 dark:text-slate-300">
              Total Spent:{' '}
              <strong className="text-rose-600 dark:text-rose-400 font-bold">
                {formatINR(totals.totalSpent)}
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-2 tabular-nums">
            <span className="text-slate-600 dark:text-slate-300 text-[11px] font-bold">
              {modeLabel} Net Balance:
            </span>
            <span
              className={`text-base font-extrabold tracking-tight ${
                totals.netBalance < 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {formatINR(totals.netBalance)}
            </span>
          </div>
        </div>
      </div>

      {/* Delete Confirmation Dialog */}
      {deleteTargetId && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 dark:bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-panel-elevated rounded-[26px] max-w-sm w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-400/30 flex items-center justify-center flex-shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-sm">
                  Delete Transaction Record?
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  Are you sure you want to permanently delete this record from local storage? This action cannot be undone.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTargetId(null)}
                className="min-h-[42px] px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 glass-subcard hover:bg-white/80 dark:hover:bg-white/10 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="min-h-[42px] px-4 py-1.5 text-xs font-semibold text-white bg-gradient-to-br from-rose-600 to-rose-700 hover:brightness-105 rounded-xl shadow-[0_8px_18px_-6px_rgba(225,29,72,0.45),inset_0_1px_0_rgba(255,255,255,0.28)] cursor-pointer"
              >
                Delete Record
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
