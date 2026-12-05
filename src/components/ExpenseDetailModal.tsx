import React from 'react';
import { Expense } from '../types/index.ts';
import {
  formatINR,
  formatDisplayDate,
  resolveAdvanceClassification,
  formatAdvanceClassificationLabel,
} from '../utils/calculations.ts';
import {
  X,
  User,
  Building2,
  Edit3,
  ArrowDownLeft,
  ArrowUpRight,
} from 'lucide-react';

interface ExpenseDetailModalProps {
  expense: Expense | null;
  onClose: () => void;
  onEdit: (expense: Expense) => void;
}

export const ExpenseDetailModal: React.FC<ExpenseDetailModalProps> = ({
  expense,
  onClose,
  onEdit,
}) => {
  if (!expense) return null;

  const isReceived = expense.transactionType === 'received';
  const isPersonal = expense.type === 'personal';

  return (
    <div
      data-testid="transaction-detail-modal"
      className="fixed inset-0 z-50 bg-slate-950/45 dark:bg-black/70 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="glass-panel-elevated rounded-[28px] max-w-lg w-full overflow-hidden">
        {/* Modal Header */}
        <div className="p-5 border-b border-slate-200/60 dark:border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-2xl flex items-center justify-center text-white flex-shrink-0 shadow-sm ${
                isPersonal
                  ? 'bg-gradient-to-br from-[#0A66E5] to-[#2563EB]'
                  : 'bg-gradient-to-br from-[#0F766E] to-[#115E59]'
              }`}
            >
              {isPersonal ? <User className="w-5 h-5" /> : <Building2 className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                <span
                  className={
                    isReceived
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }
                >
                  {isReceived ? 'Money Received' : 'Money Spent'}
                </span>
                <span className="text-slate-300 dark:text-slate-600">·</span>
                <span
                  className={
                    isPersonal
                      ? 'text-[#0A66E5] dark:text-[#60A5FA]'
                      : 'text-[#0F766E] dark:text-[#2DD4BF]'
                  }
                >
                  {isPersonal ? 'Personal' : 'Official'}
                </span>
                <span className="text-slate-300 dark:text-slate-600">·</span>
                <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                  {formatDisplayDate(expense.date)}
                </span>
              </div>
              <h3 className="font-bold text-slate-900 dark:text-white text-base leading-snug mt-0.5 truncate">
                {expense.category}
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close transaction details"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Translucent Amount Highlight Band */}
        <div
          className={`p-5 flex items-center justify-between gap-4 border-b border-slate-200/60 dark:border-white/10 ${
            isReceived
              ? 'bg-emerald-500/[0.09] dark:bg-emerald-500/[0.12]'
              : 'bg-rose-500/[0.09] dark:bg-rose-500/[0.12]'
          }`}
        >
          <div className="flex items-center gap-3.5">
            <div
              className={`w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 ${
                isReceived
                  ? 'bg-emerald-500/18 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-500/18 text-rose-700 dark:text-rose-300'
              }`}
            >
              {isReceived ? (
                <ArrowDownLeft className="w-5 h-5" />
              ) : (
                <ArrowUpRight className="w-5 h-5" />
              )}
            </div>
            <div>
              <span className="text-[11px] text-slate-600 dark:text-slate-300 uppercase tracking-wider font-semibold">
                {isReceived ? 'Amount Received' : 'Amount Spent'}
              </span>
              <div
                className={`text-2xl sm:text-3xl font-extrabold tracking-tight mt-0.5 tabular-nums ${
                  isReceived ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {isReceived ? '+' : '-'}{formatINR(expense.amount)}
              </div>
            </div>
          </div>
          <div className="text-right">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block font-semibold">Mode</span>
            <span
              className={`text-xs font-bold mt-1 inline-block ${
                isPersonal ? 'text-[#0A66E5] dark:text-[#60A5FA]' : 'text-[#0F766E] dark:text-[#2DD4BF]'
              }`}
            >
              {isPersonal ? 'Personal' : 'Official'}
            </span>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-5 space-y-4 max-h-[60vh] overflow-y-auto text-xs">
          <div>
            <span className="text-slate-500 dark:text-slate-400 font-semibold block mb-1">
              Description / Purpose
            </span>
            <p className="text-slate-900 dark:text-slate-100 font-semibold text-sm glass-subcard p-3.5 rounded-2xl">
              {expense.description}
            </p>
          </div>

          {expense.advanceClassification && !isPersonal && (
            <div>
              <span className="text-slate-500 dark:text-slate-400 font-semibold block mb-1">
                Accounting Classification
              </span>
              <p className="text-slate-900 dark:text-slate-100 font-semibold glass-subcard p-3 rounded-2xl">
                {formatAdvanceClassificationLabel(resolveAdvanceClassification(expense))}
              </p>
            </div>
          )}

          <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200/60 dark:border-white/10 tabular-nums">
            <span>Record ID: {expense.id}</span>
            <span>Updated: {formatDisplayDate(expense.updatedAt?.slice(0, 10))}</span>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-4 bg-white/40 dark:bg-white/[0.03] border-t border-slate-200/60 dark:border-white/10 flex justify-between items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 glass-subcard hover:bg-white/80 dark:hover:bg-white/10 rounded-xl cursor-pointer"
          >
            Close
          </button>

          <button
            type="button"
            onClick={() => {
              onEdit(expense);
              onClose();
            }}
            className={`min-h-[40px] px-4 py-2 text-xs font-bold text-white rounded-xl flex items-center gap-1.5 cursor-pointer ${
              isPersonal
                ? 'bg-gradient-to-br from-[#0A66E5] to-[#2563EB]'
                : 'bg-gradient-to-br from-[#0F766E] to-[#115E59]'
            }`}
          >
            <Edit3 className="w-3.5 h-3.5" />
            Edit Transaction
          </button>
        </div>
      </div>
    </div>
  );
};
