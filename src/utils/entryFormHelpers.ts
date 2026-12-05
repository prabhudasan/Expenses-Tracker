import { AccountType, Category, Expense, TransactionType } from '../types/index.ts';
import { getTodayIsoDate } from './calculations.ts';

export interface EntryFormDraft {
  accountType: AccountType;
  transactionType: TransactionType;
  date: string;
  category: string;
  amountStr: string;
  description: string;
}

export interface EntryFormValidationErrors {
  transactionType?: string;
  date?: string;
  category?: string;
  amount?: string;
  description?: string;
}

export function getCategoriesForAccountAndType(
  categories: Category[],
  accountType: AccountType,
  transactionType: TransactionType
): Category[] {
  return categories.filter(
    (c) => (c.type === accountType || c.type === 'both') && c.transactionType === transactionType
  );
}

export function resolveDefaultCategoryName(
  categories: Category[],
  accountType: AccountType,
  transactionType: TransactionType
): string {
  const matched = getCategoriesForAccountAndType(categories, accountType, transactionType);
  if (matched.length > 0) {
    return matched[0].name;
  }
  if (transactionType === 'received') {
    return accountType === 'official' ? 'Company Advance' : 'Salary';
  }
  return accountType === 'official' ? 'Site Expenses' : 'Food';
}

export function createInitialEntryDraft(
  accountType: AccountType,
  categories: Category[],
  initialExpense?: Expense | null,
  todayStr: string = getTodayIsoDate(),
  defaultTransactionType: TransactionType = 'spent'
): EntryFormDraft {
  if (initialExpense) {
    return {
      accountType: initialExpense.type === 'personal' ? 'personal' : 'official',
      transactionType: initialExpense.transactionType === 'received' ? 'received' : 'spent',
      date: initialExpense.date || todayStr,
      category: initialExpense.category || '',
      amountStr: initialExpense.amount ? String(initialExpense.amount) : '',
      description: initialExpense.description || '',
    };
  }

  return {
    accountType,
    transactionType: defaultTransactionType,
    date: todayStr,
    category: resolveDefaultCategoryName(categories, accountType, defaultTransactionType),
    amountStr: '',
    description: '',
  };
}

/**
 * Checks whether the user has typed transaction data (new session)
 * or modified any field relative to the edited record (edit session).
 */
export function hasEntryFormUserInput(
  draft: EntryFormDraft,
  initialExpense?: Expense | null
): boolean {
  if (initialExpense) {
    return (
      draft.transactionType !== (initialExpense.transactionType === 'received' ? 'received' : 'spent') ||
      draft.date !== (initialExpense.date || '') ||
      draft.category !== (initialExpense.category || '') ||
      draft.amountStr.trim() !== (initialExpense.amount ? String(initialExpense.amount) : '') ||
      draft.description.trim() !== (initialExpense.description || '').trim()
    );
  }

  return (
    draft.amountStr.trim().length > 0 ||
    draft.description.trim().length > 0
  );
}

export function validateEntryFormDraft(draft: EntryFormDraft): {
  isValid: boolean;
  errors: EntryFormValidationErrors;
  numericAmount: number;
} {
  const errors: EntryFormValidationErrors = {};
  const numericAmount = parseFloat(draft.amountStr);

  if (!draft.transactionType) {
    errors.transactionType = 'Transaction Type is required.';
  }
  if (!draft.date || !/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) {
    errors.date = 'Valid date is required.';
  }
  if (!draft.category.trim()) {
    errors.category = 'Category is required.';
  }
  if (!draft.amountStr.trim() || !Number.isFinite(numericAmount) || numericAmount <= 0) {
    errors.amount = 'Enter a valid amount greater than ₹0.';
  }
  if (!draft.description.trim()) {
    errors.description = 'Description / Purpose is required.';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    numericAmount: Number.isFinite(numericAmount) ? Math.round(numericAmount * 100) / 100 : 0,
  };
}

/**
 * Prepares the next draft state for continuous entry (Save & New):
 * retains fixed accountType, last-used transactionType, selected date, and category;
 * clears amount and description.
 */
export function buildContinuousNextDraft(
  prevDraft: EntryFormDraft,
  categories: Category[],
  todayStr: string = getTodayIsoDate()
): EntryFormDraft {
  const validCategories = getCategoriesForAccountAndType(
    categories,
    prevDraft.accountType,
    prevDraft.transactionType
  );
  const retainedCategory = validCategories.some((c) => c.name === prevDraft.category)
    ? prevDraft.category
    : resolveDefaultCategoryName(categories, prevDraft.accountType, prevDraft.transactionType);

  const retainedDate =
    prevDraft.date && /^\d{4}-\d{2}-\d{2}$/.test(prevDraft.date)
      ? prevDraft.date
      : todayStr;

  return {
    accountType: prevDraft.accountType,
    transactionType: prevDraft.transactionType,
    date: retainedDate,
    category: retainedCategory,
    amountStr: '',
    description: '',
  };
}

/**
 * Prepares cleared draft state for Clear button:
 * retains fixed accountType and sets today's date with clean fields.
 */
export function buildClearedDraft(
  accountType: AccountType,
  categories: Category[],
  transactionType: TransactionType = 'spent',
  todayStr: string = getTodayIsoDate()
): EntryFormDraft {
  return {
    accountType,
    transactionType,
    date: todayStr,
    category: resolveDefaultCategoryName(categories, accountType, transactionType),
    amountStr: '',
    description: '',
  };
}
