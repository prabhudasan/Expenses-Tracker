import { Category, PaymentMode } from '../types/index.ts';

export const DEFAULT_PERSONAL_SPENT_CATEGORIES = [
  'Food',
  'Accommodation',
  'Travel',
  'Fuel',
  'Shopping',
  'Medical',
  'Mobile & Internet',
  'EMI / Loan',
  'Entertainment',
  'Household',
  'Personal Miscellaneous',
];

export const DEFAULT_OFFICIAL_SPENT_CATEGORIES = [
  'Site Expenses',
  'Travel & Conveyance',
  'Fuel',
  'Accommodation',
  'Food',
  'Material Purchase',
  'Consumables',
  'Labour / Manpower',
  'Office Expenses',
  'Courier & Transportation',
  'Client Meetings',
  'Other Office Expenses',
];

export const DEFAULT_PERSONAL_RECEIVED_CATEGORIES = [
  'Salary',
  'Other Receipts',
];

export const DEFAULT_OFFICIAL_RECEIVED_CATEGORIES = [
  'Company Advance',
  'Other Office Receipts',
];

export const INITIAL_CATEGORIES: Category[] = [
  ...DEFAULT_PERSONAL_SPENT_CATEGORIES.map((name, i) => ({
    id: `cat-ps-${i + 1}`,
    name,
    type: 'personal' as const,
    transactionType: 'spent' as const,
    isDefault: true,
  })),
  ...DEFAULT_OFFICIAL_SPENT_CATEGORIES.map((name, i) => ({
    id: `cat-os-${i + 1}`,
    name,
    type: 'official' as const,
    transactionType: 'spent' as const,
    isDefault: true,
  })),
  ...DEFAULT_PERSONAL_RECEIVED_CATEGORIES.map((name, i) => ({
    id: `cat-pr-${i + 1}`,
    name,
    type: 'personal' as const,
    transactionType: 'received' as const,
    isDefault: true,
  })),
  ...DEFAULT_OFFICIAL_RECEIVED_CATEGORIES.map((name, i) => ({
    id: `cat-or-${i + 1}`,
    name,
    type: 'official' as const,
    transactionType: 'received' as const,
    isDefault: true,
  })),
];

export const INITIAL_PAYMENT_MODES: PaymentMode[] = [
  { id: 'pm-1', name: 'UPI', isDefault: true },
  { id: 'pm-2', name: 'Cash', isDefault: true },
];
