import React, { useState, useEffect, useRef } from 'react';
import {
  AccountType,
  AppMode,
  Expense,
  TransactionType,
  Category,
  AdvanceClassification,
} from '../types/index.ts';
import {
  formatINR,
  formatDisplayDate,
  getTodayIsoDate,
} from '../utils/calculations.ts';
import {
  EntryFormDraft,
  EntryFormValidationErrors,
  getCategoriesForAccountAndType,
  resolveDefaultCategoryName,
  createInitialEntryDraft,
  hasEntryFormUserInput,
  validateEntryFormDraft,
  buildContinuousNextDraft,
  buildClearedDraft,
} from '../utils/entryFormHelpers.ts';
import {
  PlusCircle,
  Save,
  CheckCircle2,
  RotateCcw,
  ArrowDownLeft,
  ArrowUpRight,
  AlertTriangle,
  LogOut,
  X,
  Calendar,
} from 'lucide-react';

interface ExpenseFormProps {
  activeMode: AppMode;
  fixedTransactionType: TransactionType;
  entityTitle?: string;
  categories: Category[];
  initialExpense?: Expense | null;
  onSave: (expenseData: Omit<Expense, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => void;
  onCancelEdit?: () => void;
  onExitToDashboard: () => void;
  onQuickAddCategory?: (name: string, type: 'personal' | 'official', transactionType: TransactionType) => void;
}

export const ExpenseForm: React.FC<ExpenseFormProps> = ({
  activeMode,
  fixedTransactionType,
  entityTitle,
  categories,
  initialExpense,
  onSave,
  onCancelEdit,
  onExitToDashboard,
  onQuickAddCategory,
}) => {
  const isEditMode = Boolean(initialExpense);
  const resolvedAccount: AccountType = initialExpense
    ? initialExpense.type === 'personal'
      ? 'personal'
      : 'official'
    : activeMode;
  const resolvedTransactionType: TransactionType = initialExpense
    ? initialExpense.transactionType === 'received'
      ? 'received'
      : 'spent'
    : fixedTransactionType;

  const [draft, setDraft] = useState<EntryFormDraft>(() =>
    createInitialEntryDraft(
      resolvedAccount,
      categories,
      initialExpense,
      getTodayIsoDate(),
      resolvedTransactionType
    )
  );

  const [isAddingNewCategory, setIsAddingNewCategory] = useState(false);
  const [newCatName, setNewCatName] = useState('');

  const [errors, setErrors] = useState<EntryFormValidationErrors>({});
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<'clear' | 'exit' | null>(null);

  const amountInputRef = useRef<HTMLInputElement | null>(null);

  const focusAmountField = () => {
    requestAnimationFrame(() => {
      amountInputRef.current?.focus();
    });
  };

  // Reset form cleanly when switching module, activeMode, or editing target
  useEffect(() => {
    if (initialExpense) {
      const editAcct: AccountType = initialExpense.type === 'personal' ? 'personal' : 'official';
      setDraft(createInitialEntryDraft(editAcct, categories, initialExpense));
      setErrors({});
      setSavedNotice(null);
      setIsAddingNewCategory(false);
      setConfirmDialog(null);
    } else {
      setDraft(
        createInitialEntryDraft(
          activeMode,
          categories,
          null,
          getTodayIsoDate(),
          fixedTransactionType
        )
      );
      setErrors({});
      setSavedNotice(null);
      setIsAddingNewCategory(false);
      setConfirmDialog(null);
      focusAmountField();
    }
  }, [initialExpense, activeMode, fixedTransactionType]);

  // Keep category synced if categories array updates (e.g. quick add)
  useEffect(() => {
    if (initialExpense) return;
    const validCats = getCategoriesForAccountAndType(
      categories,
      draft.accountType,
      draft.transactionType
    );
    if (validCats.length > 0 && !validCats.some((c) => c.name === draft.category)) {
      setDraft((prev) => ({
        ...prev,
        category: resolveDefaultCategoryName(categories, prev.accountType, prev.transactionType),
      }));
    }
  }, [categories]);

  const resolveClassificationForSave = (
    currentDraft: EntryFormDraft
  ): AdvanceClassification | undefined => {
    if (initialExpense?.advanceClassification) {
      return initialExpense.advanceClassification;
    }
    const lowerCat = currentDraft.category.trim().toLowerCase();
    if (currentDraft.transactionType === 'received') {
      if (currentDraft.accountType === 'official' && lowerCat.includes('company advance')) {
        return 'company_advance_received';
      }
      return undefined;
    }
    if (currentDraft.accountType === 'official') {
      if (lowerCat.includes('employee advance')) return 'employee_advance';
      if (lowerCat.includes('advance settlement')) return 'advance_settlement';
      if (lowerCat.includes('advance refund')) return 'advance_refund';
    }
    return 'actual_expense';
  };

  const buildPayload = (
    numericAmount: number
  ): Omit<Expense, 'id' | 'createdAt' | 'updatedAt'> & { id?: string } => {
    const classification = resolveClassificationForSave(draft);
    return {
      ...(initialExpense?.id ? { id: initialExpense.id } : {}),
      date: draft.date,
      transactionType: resolvedTransactionType,
      type: draft.accountType,
      category: draft.category.trim(),
      description: draft.description.trim(),
      amount: numericAmount,
      ...(classification ? { advanceClassification: classification } : {}),
    };
  };

  const handleSaveAndNew = () => {
    const validation = validateEntryFormDraft(draft);
    if (!validation.isValid) {
      setErrors(validation.errors);
      return;
    }

    onSave(buildPayload(validation.numericAmount));
    const nextDraft = buildContinuousNextDraft(draft, categories, getTodayIsoDate());
    setDraft(nextDraft);
    setErrors({});
    setSavedNotice(
      resolvedTransactionType === 'spent'
        ? 'Expense saved. Ready for next entry.'
        : 'Income receipt saved. Ready for next entry.'
    );
    focusAmountField();
  };

  const handleSaveAndExit = () => {
    const hasUnsavedInput = hasEntryFormUserInput(draft, initialExpense);

    if (!isEditMode && !hasUnsavedInput) {
      onExitToDashboard();
      return;
    }

    if (isEditMode && !hasUnsavedInput) {
      onCancelEdit?.();
      onExitToDashboard();
      return;
    }

    const validation = validateEntryFormDraft(draft);
    if (!validation.isValid) {
      setErrors(validation.errors);
      setConfirmDialog('exit');
      return;
    }

    onSave(buildPayload(validation.numericAmount));
    onExitToDashboard();
  };

  const executeClearForm = () => {
    if (isEditMode && initialExpense) {
      const editAcct: AccountType = initialExpense.type === 'personal' ? 'personal' : 'official';
      setDraft(createInitialEntryDraft(editAcct, categories, initialExpense));
    } else {
      setDraft(buildClearedDraft(activeMode, categories, resolvedTransactionType, getTodayIsoDate()));
    }
    setErrors({});
    setSavedNotice(null);
    setConfirmDialog(null);
    focusAmountField();
  };

  const handleClearClick = () => {
    if (hasEntryFormUserInput(draft, initialExpense)) {
      setConfirmDialog('clear');
      return;
    }
    executeClearForm();
  };

  const handleSaveQuickCategory = () => {
    const clean = newCatName.trim();
    if (!clean || !onQuickAddCategory) return;
    onQuickAddCategory(clean, draft.accountType, resolvedTransactionType);
    setDraft((prev) => ({ ...prev, category: clean }));
    setNewCatName('');
    setIsAddingNewCategory(false);
    if (errors.category) {
      setErrors((prev) => ({ ...prev, category: undefined }));
    }
  };

  const isPersonal = draft.accountType === 'personal';
  const isReceived = resolvedTransactionType === 'received';
  const relevantCategories = getCategoriesForAccountAndType(
    categories,
    draft.accountType,
    resolvedTransactionType
  );
  const numericAmountPreview = parseFloat(draft.amountStr) || 0;

  const modeSubtitle = [
    entityTitle?.trim() || null,
    isPersonal ? 'Personal Finance' : 'Official / Business',
    isReceived ? 'Income Categories' : 'Expense Categories',
  ]
    .filter(Boolean)
    .join(' · ');

  const primaryActionColor = isReceived
    ? 'bg-gradient-to-br from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 shadow-[0_8px_22px_-6px_rgba(5,150,105,0.48),inset_0_1px_0_rgba(255,255,255,0.3)]'
    : 'bg-gradient-to-br from-rose-600 to-rose-700 hover:from-rose-500 hover:to-rose-600 shadow-[0_8px_22px_-6px_rgba(225,29,72,0.48),inset_0_1px_0_rgba(255,255,255,0.3)]';

  const focusRing = isReceived
    ? 'focus:ring-emerald-600 focus:border-emerald-600'
    : isPersonal
      ? 'focus:ring-[#0A66E5] focus:border-[#0A66E5]'
      : 'focus:ring-[#0F766E] focus:border-[#0F766E]';

  return (
    <div className="max-w-2xl mx-auto space-y-4" data-testid="transaction-entry-form">
      {/* Main Unified Frosted Entry Sheet */}
      <div className="glass-panel-elevated rounded-[28px] overflow-hidden">
        {/* Session Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200/60 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className={`w-11 h-11 rounded-[15px] flex items-center justify-center text-white flex-shrink-0 ${
                isReceived
                  ? 'bg-gradient-to-br from-emerald-500 to-emerald-700 shadow-[0_8px_18px_-6px_rgba(5,150,105,0.48),inset_0_1px_0_rgba(255,255,255,0.35)]'
                  : 'bg-gradient-to-br from-rose-500 to-rose-700 shadow-[0_8px_18px_-6px_rgba(225,29,72,0.48),inset_0_1px_0_rgba(255,255,255,0.35)]'
              }`}
            >
              {isReceived ? (
                <ArrowDownLeft className="w-5 h-5" />
              ) : (
                <ArrowUpRight className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                data-testid="entry-form-heading"
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight truncate"
              >
                {isEditMode
                  ? isReceived
                    ? 'Edit Money Received'
                    : 'Edit Money Spent'
                  : isReceived
                    ? 'Money Received'
                    : 'Money Spent'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                {modeSubtitle}
              </p>
            </div>
          </div>

          {savedNotice && (
            <div
              data-testid="entry-saved-banner"
              role="status"
              className="flex items-center gap-1.5 bg-emerald-500/12 dark:bg-emerald-500/18 text-emerald-800 dark:text-emerald-300 px-3.5 py-1.5 rounded-xl border border-emerald-500/25 text-xs font-semibold"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
              <span>{savedNotice}</span>
            </div>
          )}
        </div>

        {/* Prominent Amount Entry Stage */}
        <div
          className={`px-5 sm:px-6 py-5 border-b border-slate-200/60 dark:border-white/10 ${
            isReceived
              ? 'bg-emerald-500/[0.06] dark:bg-emerald-500/[0.08]'
              : 'bg-rose-500/[0.05] dark:bg-rose-500/[0.07]'
          }`}
        >
          <div className="flex justify-between items-center mb-2">
            <label
              htmlFor="entry-amount-input"
              className="text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Amount (INR) <span className="text-rose-500">*</span>
            </label>
            <span
              className={`text-xs font-bold tabular-nums ${
                isReceived
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatINR(numericAmountPreview)}
            </span>
          </div>

          <div className="relative">
            <span
              className={`absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-extrabold ${
                isReceived
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              ₹
            </span>
            <input
              ref={amountInputRef}
              id="entry-amount-input"
              data-testid="amount-input"
              type="number"
              inputMode="decimal"
              enterKeyHint="next"
              step="0.01"
              min="0"
              placeholder="0.00"
              value={draft.amountStr}
              onChange={(e) => {
                setDraft((prev) => ({ ...prev, amountStr: e.target.value }));
                if (errors.amount) setErrors((prev) => ({ ...prev, amount: undefined }));
              }}
              className={`w-full min-h-[58px] glass-input rounded-2xl pl-11 pr-4 py-3 text-2xl sm:text-3xl font-extrabold text-slate-950 dark:text-white tabular-nums placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 ${focusRing} ${
                errors.amount ? 'border-rose-500 bg-rose-50/50 dark:bg-rose-950/35' : ''
              }`}
            />
          </div>
          {errors.amount && (
            <p
              data-testid="entry-amount-error"
              className="text-[11px] font-medium text-rose-600 dark:text-rose-400 mt-1.5"
            >
              {errors.amount}
            </p>
          )}
        </div>

        {/* Grouped Transaction Details */}
        <div className="p-5 sm:p-6 space-y-5">
          {/* Date & Category Row */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
            <div className="sm:col-span-5">
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="entry-date-input"
                  className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
                >
                  <Calendar className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                  <span>
                    Date <span className="text-rose-500">*</span>
                  </span>
                </label>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                  {formatDisplayDate(draft.date)}
                </span>
              </div>
              <input
                id="entry-date-input"
                data-testid="entry-date-input"
                type="date"
                value={draft.date}
                onChange={(e) => {
                  setDraft((prev) => ({ ...prev, date: e.target.value }));
                  if (errors.date) setErrors((prev) => ({ ...prev, date: undefined }));
                }}
                className={`w-full min-h-[46px] glass-input rounded-xl px-3.5 py-2 text-xs sm:text-sm text-slate-900 dark:text-white font-medium tabular-nums focus:outline-none focus:ring-2 ${focusRing} ${
                  errors.date ? 'border-rose-500' : ''
                }`}
              />
              {errors.date && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.date}</p>
              )}
            </div>

            <div className="sm:col-span-7">
              <div className="flex justify-between items-center mb-1.5">
                <label
                  htmlFor="entry-category-select"
                  className="text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  {isReceived ? 'Income Category' : 'Expense Category'}{' '}
                  <span className="text-rose-500">*</span>
                </label>
                {onQuickAddCategory && (
                  <button
                    type="button"
                    onClick={() => setIsAddingNewCategory(!isAddingNewCategory)}
                    className={`text-[11px] hover:underline font-semibold cursor-pointer ${
                      isPersonal
                        ? 'text-[#0A66E5] dark:text-[#60A5FA]'
                        : 'text-[#0F766E] dark:text-[#2DD4BF]'
                    }`}
                  >
                    {isAddingNewCategory ? 'Cancel' : '+ New Category'}
                  </button>
                )}
              </div>

              {isAddingNewCategory ? (
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="text"
                    enterKeyHint="done"
                    placeholder="New category name"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    className={`flex-1 min-h-[46px] glass-input rounded-xl px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 ${focusRing}`}
                  />
                  <button
                    type="button"
                    onClick={handleSaveQuickCategory}
                    className={`min-h-[46px] px-4 ${primaryActionColor} text-white rounded-xl text-xs font-bold cursor-pointer`}
                  >
                    Add
                  </button>
                </div>
              ) : (
                <select
                  id="entry-category-select"
                  data-testid="entry-category-select"
                  value={draft.category}
                  onChange={(e) => {
                    setDraft((prev) => ({ ...prev, category: e.target.value }));
                    if (errors.category) setErrors((prev) => ({ ...prev, category: undefined }));
                  }}
                  className={`w-full min-h-[46px] glass-input rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white font-medium focus:outline-none focus:ring-2 cursor-pointer ${focusRing} ${
                    errors.category ? 'border-rose-500' : ''
                  }`}
                >
                  {relevantCategories.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                  {draft.category && !relevantCategories.some((c) => c.name === draft.category) && (
                    <option value={draft.category}>{draft.category}</option>
                  )}
                </select>
              )}
              {errors.category && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">
                  {errors.category}
                </p>
              )}
            </div>
          </div>

          {/* Description */}
          <div>
            <label
              htmlFor="entry-description-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
            >
              Description / Purpose <span className="text-rose-500">*</span>
            </label>
            <input
              id="entry-description-input"
              data-testid="description-input"
              type="text"
              inputMode="text"
              enterKeyHint="done"
              autoCapitalize="sentences"
              autoComplete="off"
              placeholder={
                isReceived
                  ? isPersonal
                    ? 'e.g. Monthly salary credit, dividend, refund...'
                    : 'e.g. Company advance transfer, client receipt...'
                  : isPersonal
                    ? 'e.g. Groceries, utility bill, medical expense...'
                    : 'e.g. Site material purchase, travel expense...'
              }
              value={draft.description}
              onChange={(e) => {
                setDraft((prev) => ({ ...prev, description: e.target.value }));
                if (errors.description) setErrors((prev) => ({ ...prev, description: undefined }));
              }}
              className={`w-full min-h-[46px] glass-input rounded-xl px-3.5 py-2 text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 ${focusRing} ${
                errors.description ? 'border-rose-500' : ''
              }`}
            />
            {errors.description && (
              <p
                data-testid="entry-description-error"
                className="text-[11px] text-rose-600 dark:text-rose-400 mt-1"
              >
                {errors.description}
              </p>
            )}
          </div>
        </div>

        {/* Action Footer */}
        <div className="px-5 sm:px-6 py-4 bg-white/45 dark:bg-white/[0.03] border-t border-slate-200/60 dark:border-white/10 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <button
            type="button"
            data-testid="entry-clear-btn"
            onClick={handleClearClick}
            className="min-h-[44px] px-4 py-2 rounded-xl glass-subcard hover:bg-white/80 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isEditMode ? 'Reset Changes' : 'Clear'}</span>
          </button>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            {isEditMode ? (
              <>
                <button
                  type="button"
                  data-testid="entry-cancel-edit-btn"
                  onClick={() => {
                    if (hasEntryFormUserInput(draft, initialExpense)) {
                      setConfirmDialog('exit');
                    } else {
                      onCancelEdit?.();
                      onExitToDashboard();
                    }
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl glass-subcard hover:bg-white/80 dark:hover:bg-white/10 text-slate-800 dark:text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <X className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  <span>Cancel</span>
                </button>
                <button
                  type="button"
                  data-testid="entry-save-exit-btn"
                  onClick={handleSaveAndExit}
                  className={`min-h-[44px] px-5 py-2 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all active:scale-[0.985] cursor-pointer ${primaryActionColor}`}
                >
                  <Save className="w-4 h-4" />
                  <span>Save &amp; Exit</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  data-testid="entry-save-exit-btn"
                  onClick={handleSaveAndExit}
                  className="min-h-[44px] px-4 py-2 rounded-xl glass-subcard hover:bg-white/80 dark:hover:bg-white/10 text-slate-800 dark:text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  <span>Save &amp; Exit</span>
                </button>

                <button
                  type="button"
                  data-testid="entry-save-new-btn"
                  onClick={handleSaveAndNew}
                  className={`min-h-[44px] px-5 py-2 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all active:scale-[0.985] cursor-pointer ${primaryActionColor}`}
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Save &amp; New</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Confirmation Dialog for Clear / Unsaved Exit */}
      {confirmDialog && (
        <div
          data-testid="entry-confirm-dialog"
          className="fixed inset-0 z-50 bg-slate-950/45 dark:bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="glass-panel-elevated rounded-[24px] max-w-sm w-full p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center flex-shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-sm">
                    {confirmDialog === 'clear' ? 'Clear Form Data?' : 'Unsaved Transaction Information'}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                    {confirmDialog === 'clear'
                      ? 'This will clear the entered values on this form without saving.'
                      : 'You have unsaved or incomplete information entered. Discard changes and return to the Dashboard?'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                aria-label="Close confirmation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                data-testid="confirm-dialog-keep-btn"
                onClick={() => setConfirmDialog(null)}
                className="min-h-[44px] px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 glass-subcard hover:bg-white/80 dark:hover:bg-white/10 rounded-xl cursor-pointer"
              >
                {confirmDialog === 'clear' ? 'Keep Editing' : 'Continue Editing'}
              </button>
              <button
                type="button"
                data-testid="confirm-dialog-discard-btn"
                onClick={() => {
                  if (confirmDialog === 'clear') {
                    executeClearForm();
                  } else {
                    setConfirmDialog(null);
                    onCancelEdit?.();
                    onExitToDashboard();
                  }
                }}
                className="min-h-[44px] px-4 py-1.5 text-xs font-bold text-white bg-gradient-to-br from-rose-600 to-rose-700 hover:from-rose-500 hover:to-rose-600 rounded-xl cursor-pointer"
              >
                {confirmDialog === 'clear' ? 'Yes, Clear' : 'Discard & Exit'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
