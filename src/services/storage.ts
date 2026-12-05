import {
  Expense,
  Category,
  AppSettings,
  AppMode,
  CompanyInfo,
  TransactionType,
  ThemePreference,
  AdvanceClassification,
} from '../types/index.ts';
import { INITIAL_CATEGORIES } from './seedData.ts';
import {
  computeBackupDataHash,
  validateBackupPayload,
} from '../utils/backupValidation.ts';

export function normalizeThemePreference(raw: unknown): ThemePreference {
  return raw === 'dark' ? 'dark' : 'light';
}

export function normalizeUserName(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function normalizeAppMode(raw: unknown): AppMode | undefined {
  if (raw === 'personal' || raw === 'official') return raw;
  return undefined;
}

export function getEffectiveAppMode(settings: Pick<AppSettings, 'appMode'>): AppMode {
  return settings.appMode === 'personal' ? 'personal' : 'official';
}

export function normalizeFinancialYearStartMonth(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (Number.isInteger(n) && n >= 1 && n <= 12) return n;
  return 4;
}

function normalizeOptionalString(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function normalizeCompanyInfo(raw: unknown): CompanyInfo | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const candidate = raw as Record<string, unknown>;
  const companyName = normalizeOptionalString(candidate.companyName);
  const address = normalizeOptionalString(candidate.address);
  const contactNumber = normalizeOptionalString(candidate.contactNumber);
  const email = normalizeOptionalString(candidate.email);
  const gstin = normalizeOptionalString(candidate.gstin);

  if (!companyName && !address && !contactNumber && !email && !gstin) {
    return undefined;
  }

  return {
    companyName: companyName || '',
    ...(address ? { address } : {}),
    ...(contactNumber ? { contactNumber } : {}),
    ...(email ? { email } : {}),
    ...(gstin ? { gstin } : {}),
  };
}

export const STORAGE_KEYS = {
  EXPENSES: 'expense_manager_expenses_v1',
  CATEGORIES: 'expense_manager_categories_v1',
  PAYMENT_MODES: 'expense_manager_payment_modes_v1',
  LEGACY_PROJECTS: 'expense_manager_projects_v1',
  SETTINGS: 'expense_manager_settings_v1',
  PRE_RESTORE_SAFETY_BACKUP: 'expense_manager_safety_snapshot_v1',
  INITIALIZED: 'expense_manager_initialized_v1',
  MIGRATED_V2: 'expense_manager_migrated_v2',
  DEMO_CLEANED_V3: 'expense_manager_demo_cleaned_v3',
  MIGRATED_V4: 'expense_manager_migrated_v4',
  MIGRATED_V5: 'expense_manager_migrated_v5',
};

const LEGACY_SEEDED_DEMO_RECORDS: Record<string, string> = {
  'exp-101': 'Flight ticket for client site audit in Pune',
  'exp-102': 'Hotel stay during site audit (2 nights)',
  'exp-103': 'Monthly grocery shopping at supermarket',
  'exp-104': 'Electrical conduit pipes and fittings for tower B',
  'exp-105': 'Vehicle petrol refill',
  'exp-106': 'Dinner meeting with client project managers',
  'exp-107': 'High-speed fiber broadband bill & mobile recharge',
  'exp-108': 'Overtime wages for weekend surveying team',
  'exp-109': 'Home loan monthly EMI deduction',
  'exp-110': 'Urgent architectural drawings dispatch via courier',
  'exp-111': 'Clothing and office attire purchase',
  'exp-112': 'Safety equipment, helmets and reflective jackets',
};

export function isLegacySeededDemoExpense(raw: any): boolean {
  if (!raw || typeof raw.id !== 'string' || typeof raw.description !== 'string') {
    return false;
  }
  return LEGACY_SEEDED_DEMO_RECORDS[raw.id] === raw.description;
}

export const DEFAULT_SETTINGS: AppSettings = {
  appName: 'Expense Tracker',
  currency: 'INR',
  currencySymbol: '₹',
  financialYearStartMonth: 4, // April
  theme: 'light',
};

// Check if Electron native IPC API is exposed on window
declare global {
  interface Window {
    electronAPI?: {
      isElectron: boolean;
      getDatabasePath: () => Promise<string>;
      getExpenses?: () => Promise<Expense[]>;
      saveExpense?: (expense: Expense) => Promise<Expense>;
      deleteExpense?: (id: string) => Promise<boolean>;
      exportBackup?: () => Promise<string>;
      restoreBackup?: (data: string) => Promise<boolean>;
      saveBackupFileDialog?: (content: string) => Promise<{ canceled: boolean; filePath?: string }>;
      openBackupFileDialog?: () => Promise<{ canceled: boolean; content?: string; filePath?: string }>;
      onMenuExportBackup?: (callback: () => void) => void;
      onMenuRestoreBackup?: (callback: () => void) => void;
    };
  }
}

/**
 * Normalize an expense / transaction record safely.
 * Preserves existing v1/v2/v3 expenses as transactionType: 'spent' without inventing receipts.
 */
const VALID_ADVANCE_CLASSIFICATIONS: AdvanceClassification[] = [
  'company_advance_received',
  'employee_advance',
  'actual_expense',
  'advance_settlement',
  'advance_refund',
];

export function normalizeAdvanceClassification(raw: unknown): AdvanceClassification | undefined {
  if (typeof raw !== 'string') return undefined;
  return VALID_ADVANCE_CLASSIFICATIONS.includes(raw as AdvanceClassification)
    ? (raw as AdvanceClassification)
    : undefined;
}

export function normalizeExpenseRecord(raw: any): Expense {
  const now = new Date().toISOString();
  const numericAmount = typeof raw?.amount === 'number' ? raw.amount : Number(raw?.amount) || 0;
  const type = raw?.type === 'official' ? 'official' : 'personal';
  const transactionType: TransactionType = raw?.transactionType === 'received' ? 'received' : 'spent';
  const legacyPaymentMode =
    typeof raw?.paymentMode === 'string' && raw.paymentMode.trim()
      ? raw.paymentMode.trim()
      : undefined;
  const advanceClassification = normalizeAdvanceClassification(raw?.advanceClassification);
  const advancePartyName =
    typeof raw?.advancePartyName === 'string' && raw.advancePartyName.trim()
      ? raw.advancePartyName.trim()
      : undefined;

  const fallbackCategory =
    transactionType === 'received'
      ? type === 'official'
        ? 'Company Advance'
        : 'Other Receipts'
      : type === 'official'
        ? 'Other Office Expenses'
        : 'Personal Miscellaneous';

  return {
    id: typeof raw?.id === 'string' && raw.id ? raw.id : `exp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    date: typeof raw?.date === 'string' && raw.date ? raw.date : now.slice(0, 10),
    transactionType,
    type,
    category: typeof raw?.category === 'string' && raw.category ? raw.category : fallbackCategory,
    description: typeof raw?.description === 'string' ? raw.description : '',
    amount: isFinite(numericAmount) ? numericAmount : 0,
    ...(legacyPaymentMode ? { paymentMode: legacyPaymentMode } : {}),
    remarks: typeof raw?.remarks === 'string' && raw.remarks.trim() ? raw.remarks.trim() : undefined,
    ...(advanceClassification ? { advanceClassification } : {}),
    ...(advancePartyName ? { advancePartyName } : {}),
    createdAt: typeof raw?.createdAt === 'string' && raw.createdAt ? raw.createdAt : now,
    updatedAt: typeof raw?.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : now,
  };
}

export function normalizeCategoryRecord(raw: any): Category {
  const type: 'personal' | 'official' | 'both' =
    raw?.type === 'official' ? 'official' : raw?.type === 'both' ? 'both' : 'personal';
  const transactionType: TransactionType = raw?.transactionType === 'received' ? 'received' : 'spent';
  return {
    id: typeof raw?.id === 'string' && raw.id ? raw.id : `cat_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    name: typeof raw?.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Uncategorized',
    type,
    transactionType,
    isDefault: Boolean(raw?.isDefault),
  };
}

function mergeWithReceivedDefaultCategories(existing: Category[]): Category[] {
  return auditAndFixDefaultCategories(existing);
}

/**
 * Audit and correct any incorrect default category mappings (e.g., Salary mapped as spent/official,
 * Company Advance mapped as personal/spent, or official defaults marked personal) WITHOUT deleting
 * any existing user-defined categories or modifying any historical transaction records.
 */
export function auditAndFixDefaultCategories(existing: Category[]): Category[] {
  const normalized = existing.map(normalizeCategoryRecord);
  const canonicalById = new Map(INITIAL_CATEGORIES.map((c) => [c.id, c]));

  const fixed: Category[] = [];
  for (const cat of normalized) {
    const canonicalBySameId = canonicalById.get(cat.id);
    if (canonicalBySameId) {
      fixed.push({
        ...cat,
        type: canonicalBySameId.type,
        transactionType: canonicalBySameId.transactionType,
        isDefault: true,
      });
      continue;
    }

    // Also fix canonical receipt/account defaults if stored under a legacy/custom id with isDefault or ambiguous name
    const lowerName = cat.name.toLowerCase();
    if (lowerName === 'salary' && cat.isDefault) {
      fixed.push({ ...cat, type: 'personal', transactionType: 'received', isDefault: true });
      continue;
    }
    if (lowerName === 'other receipts' && cat.isDefault) {
      fixed.push({ ...cat, type: 'personal', transactionType: 'received', isDefault: true });
      continue;
    }
    if (lowerName === 'company advance' && cat.isDefault) {
      fixed.push({ ...cat, type: 'official', transactionType: 'received', isDefault: true });
      continue;
    }
    if ((lowerName === 'other official receipts' || lowerName === 'other office receipts') && cat.isDefault) {
      fixed.push({ ...cat, name: 'Other Office Receipts', type: 'official', transactionType: 'received', isDefault: true });
      continue;
    }
    if (lowerName === 'other official expenses' && cat.isDefault) {
      fixed.push({ ...cat, name: 'Other Office Expenses', type: 'official', transactionType: 'spent', isDefault: true });
      continue;
    }

    if (cat.isDefault) {
      const matchingDefaults = INITIAL_CATEGORIES.filter(
        (d) => d.name.toLowerCase() === lowerName
      );
      if (matchingDefaults.length === 1) {
        fixed.push({
          ...cat,
          type: matchingDefaults[0].type,
          transactionType: matchingDefaults[0].transactionType,
          isDefault: true,
        });
        continue;
      }
    }

    // Preserve all user-defined categories as-is
    fixed.push(cat);
  }

  // Ensure every default category exists in its proper account + transactionType bucket
  for (const defCat of INITIAL_CATEGORIES) {
    const exists = fixed.some(
      (c) =>
        c.name.toLowerCase() === defCat.name.toLowerCase() &&
        c.type === defCat.type &&
        c.transactionType === defCat.transactionType
    );
    if (!exists) {
      fixed.push({ ...defCat });
    }
  }

  return fixed;
}

class StorageService {
  public async initDatabase(): Promise<void> {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;

    const isInitialized = localStorage.getItem(STORAGE_KEYS.INITIALIZED);
    if (!isInitialized) {
      this.seedInitialData();
      localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    }

    this.migrateLegacyData();
  }

  private seedInitialData(): void {
    if (!localStorage.getItem(STORAGE_KEYS.CATEGORIES)) {
      localStorage.setItem(STORAGE_KEYS.CATEGORIES, JSON.stringify(INITIAL_CATEGORIES));
    }
    if (!localStorage.getItem(STORAGE_KEYS.SETTINGS)) {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(DEFAULT_SETTINGS));
    }
    // Fresh installation starts with an empty transaction register; never overwrite existing user data
    if (!localStorage.getItem(STORAGE_KEYS.EXPENSES)) {
      localStorage.setItem(STORAGE_KEYS.EXPENSES, JSON.stringify([]));
    }
  }

  /**
   * Safely migrate existing localStorage data without deleting any real user transactions
   * and without inventing any historical Salary or Company Advance receipts.
   */
  public migrateLegacyData(): void {
    if (typeof localStorage === 'undefined') return;

    if (localStorage.getItem(STORAGE_KEYS.MIGRATED_V2) !== 'true') {
      try {
        const rawExpenses = localStorage.getItem(STORAGE_KEYS.EXPENSES);
        if (rawExpenses) {
          const parsed = JSON.parse(rawExpenses);
          if (Array.isArray(parsed)) {
            const normalized = parsed.map(normalizeExpenseRecord);
            localStorage.setItem(STORAGE_KEYS.EXPENSES, JSON.stringify(normalized));
          }
        }
      } catch (e) {
        console.error('Migration of existing expenses encountered a parse error:', e);
      }

      try {
        const rawSettings = localStorage.getItem(STORAGE_KEYS.SETTINGS);
        if (rawSettings) {
          const parsedSettings = JSON.parse(rawSettings);
          const migratedSettings: AppSettings = {
            appName:
              parsedSettings?.appName && parsedSettings.appName !== 'Expense Manager'
                ? parsedSettings.appName
                : DEFAULT_SETTINGS.appName,
            currency: parsedSettings?.currency || DEFAULT_SETTINGS.currency,
            currencySymbol: parsedSettings?.currencySymbol || DEFAULT_SETTINGS.currencySymbol,
            financialYearStartMonth: normalizeFinancialYearStartMonth(
              parsedSettings?.financialYearStartMonth
            ),
            theme: normalizeThemePreference(parsedSettings?.theme),
            userName: normalizeUserName(parsedSettings?.userName),
            appMode: normalizeAppMode(parsedSettings?.appMode),
            companyInfo: normalizeCompanyInfo(parsedSettings?.companyInfo),
          };
          localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(migratedSettings));
        }
      } catch {
        localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(DEFAULT_SETTINGS));
      }

      localStorage.removeItem(STORAGE_KEYS.LEGACY_PROJECTS);
      localStorage.setItem(STORAGE_KEYS.MIGRATED_V2, 'true');
    }

    // One-time removal of the 12 previously auto-seeded demo expenses without touching real user records
    if (localStorage.getItem(STORAGE_KEYS.DEMO_CLEANED_V3) !== 'true') {
      try {
        const rawExpenses = localStorage.getItem(STORAGE_KEYS.EXPENSES);
        if (rawExpenses) {
          const parsed = JSON.parse(rawExpenses);
          if (Array.isArray(parsed)) {
            const cleaned = parsed.filter((item) => !isLegacySeededDemoExpense(item));
            localStorage.setItem(STORAGE_KEYS.EXPENSES, JSON.stringify(cleaned));
          }
        }
      } catch (e) {
        console.error('Cleanup of seeded demo expenses failed:', e);
      }
      localStorage.setItem(STORAGE_KEYS.DEMO_CLEANED_V3, 'true');
    }

    // v4 Migration: Add transactionType ('spent' for all existing expenses; add received categories)
    if (localStorage.getItem(STORAGE_KEYS.MIGRATED_V4) !== 'true') {
      try {
        const rawExpenses = localStorage.getItem(STORAGE_KEYS.EXPENSES);
        if (rawExpenses) {
          const parsed = JSON.parse(rawExpenses);
          if (Array.isArray(parsed)) {
            const normalized = parsed.map(normalizeExpenseRecord);
            localStorage.setItem(STORAGE_KEYS.EXPENSES, JSON.stringify(normalized));
          }
        }
      } catch (e) {
        console.error('v4 migration of transactions failed:', e);
      }

      try {
        const rawCats = localStorage.getItem(STORAGE_KEYS.CATEGORIES);
        const parsedCats = rawCats ? JSON.parse(rawCats) : INITIAL_CATEGORIES;
        const mergedCats = Array.isArray(parsedCats)
          ? mergeWithReceivedDefaultCategories(parsedCats)
          : INITIAL_CATEGORIES;
        localStorage.setItem(STORAGE_KEYS.CATEGORIES, JSON.stringify(mergedCats));
      } catch {
        localStorage.setItem(STORAGE_KEYS.CATEGORIES, JSON.stringify(INITIAL_CATEGORIES));
      }

      localStorage.setItem(STORAGE_KEYS.MIGRATED_V4, 'true');
    }

    // v5 Migration: Audit default category mappings cleanly without removing user categories or transactions
    if (localStorage.getItem(STORAGE_KEYS.MIGRATED_V5) !== 'true') {
      try {
        const rawCats = localStorage.getItem(STORAGE_KEYS.CATEGORIES);
        const parsedCats = rawCats ? JSON.parse(rawCats) : INITIAL_CATEGORIES;
        const auditedCats = Array.isArray(parsedCats)
          ? auditAndFixDefaultCategories(parsedCats)
          : INITIAL_CATEGORIES;
        localStorage.setItem(STORAGE_KEYS.CATEGORIES, JSON.stringify(auditedCats));
      } catch {
        localStorage.setItem(STORAGE_KEYS.CATEGORIES, JSON.stringify(INITIAL_CATEGORIES));
      }
      localStorage.setItem(STORAGE_KEYS.MIGRATED_V5, 'true');
    }
  }

  // Transactions (Money Received & Money Spent) CRUD
  public getExpenses(): Expense[] {
    if (typeof localStorage === 'undefined') return [];
    try {
      const data = localStorage.getItem(STORAGE_KEYS.EXPENSES);
      if (!data) return [];
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed.map(normalizeExpenseRecord) : [];
    } catch (e) {
      console.error('Failed to parse transactions from storage:', e);
      return [];
    }
  }

  public saveExpense(expenseData: Omit<Expense, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Expense {
    const expenses = this.getExpenses();
    const now = new Date().toISOString();
    const txType: TransactionType = expenseData.transactionType === 'received' ? 'received' : 'spent';

    const normalizedClassification = normalizeAdvanceClassification(expenseData.advanceClassification);
    const normalizedPaymentMode =
      typeof expenseData.paymentMode === 'string' && expenseData.paymentMode.trim()
        ? expenseData.paymentMode.trim()
        : undefined;
    const normalizedParty =
      typeof expenseData.advancePartyName === 'string' && expenseData.advancePartyName.trim()
        ? expenseData.advancePartyName.trim()
        : undefined;

    if (expenseData.id) {
      const index = expenses.findIndex(e => e.id === expenseData.id);
      if (index !== -1) {
        const existing = expenses[index];
        const preservedPaymentMode = normalizedPaymentMode ?? existing.paymentMode;
        const preservedParty = normalizedParty ?? existing.advancePartyName;
        const preservedRemarks =
          expenseData.remarks !== undefined ? expenseData.remarks : existing.remarks;
        const updated: Expense = {
          id: existing.id,
          date: expenseData.date,
          transactionType: txType,
          type: expenseData.type,
          category: expenseData.category,
          description: expenseData.description,
          amount: expenseData.amount,
          ...(preservedRemarks ? { remarks: preservedRemarks } : {}),
          ...(normalizedClassification ? { advanceClassification: normalizedClassification } : {}),
          ...(preservedPaymentMode ? { paymentMode: preservedPaymentMode } : {}),
          ...(preservedParty ? { advancePartyName: preservedParty } : {}),
          createdAt: existing.createdAt,
          updatedAt: now,
        };
        expenses[index] = updated;
        localStorage.setItem(STORAGE_KEYS.EXPENSES, JSON.stringify(expenses));
        return updated;
      }
    }

    const newExpense: Expense = {
      id: expenseData.id || `exp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      date: expenseData.date,
      transactionType: txType,
      type: expenseData.type,
      category: expenseData.category,
      description: expenseData.description,
      amount: expenseData.amount,
      ...(expenseData.remarks ? { remarks: expenseData.remarks } : {}),
      ...(normalizedClassification ? { advanceClassification: normalizedClassification } : {}),
      ...(normalizedPaymentMode ? { paymentMode: normalizedPaymentMode } : {}),
      ...(normalizedParty ? { advancePartyName: normalizedParty } : {}),
      createdAt: now,
      updatedAt: now,
    };

    expenses.unshift(newExpense);
    localStorage.setItem(STORAGE_KEYS.EXPENSES, JSON.stringify(expenses));
    return newExpense;
  }

  public deleteExpense(id: string): boolean {
    const expenses = this.getExpenses();
    const filtered = expenses.filter(e => e.id !== id);
    if (filtered.length !== expenses.length) {
      localStorage.setItem(STORAGE_KEYS.EXPENSES, JSON.stringify(filtered));
      return true;
    }
    return false;
  }

  public getExpenseById(id: string): Expense | undefined {
    return this.getExpenses().find(e => e.id === id);
  }

  // Categories CRUD
  public getCategories(): Category[] {
    if (typeof localStorage === 'undefined') return INITIAL_CATEGORIES;
    try {
      const data = localStorage.getItem(STORAGE_KEYS.CATEGORIES);
      if (!data) return INITIAL_CATEGORIES;
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed.map(normalizeCategoryRecord) : INITIAL_CATEGORIES;
    } catch {
      return INITIAL_CATEGORIES;
    }
  }

  public addCategory(
    name: string,
    type: 'personal' | 'official' | 'both',
    transactionType: TransactionType = 'spent'
  ): Category {
    const categories = this.getCategories();
    const newCat: Category = {
      id: `cat_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
      name: name.trim(),
      type,
      transactionType,
      isDefault: false,
    };
    categories.push(newCat);
    localStorage.setItem(STORAGE_KEYS.CATEGORIES, JSON.stringify(categories));
    return newCat;
  }

  public updateCategory(id: string, name: string): boolean {
    const categories = this.getCategories();
    const cat = categories.find(c => c.id === id);
    if (cat) {
      cat.name = name.trim();
      localStorage.setItem(STORAGE_KEYS.CATEGORIES, JSON.stringify(categories));
      return true;
    }
    return false;
  }

  public deleteCategory(id: string): boolean {
    const categories = this.getCategories();
    const filtered = categories.filter(c => c.id !== id);
    if (filtered.length !== categories.length) {
      localStorage.setItem(STORAGE_KEYS.CATEGORIES, JSON.stringify(filtered));
      return true;
    }
    return false;
  }



  // Settings
  public getSettings(): AppSettings {
    if (typeof localStorage === 'undefined') return DEFAULT_SETTINGS;
    try {
      const data = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      if (!data) return DEFAULT_SETTINGS;
      const parsed = JSON.parse(data);
      return {
        appName:
          parsed?.appName && parsed.appName !== 'Expense Manager'
            ? parsed.appName
            : DEFAULT_SETTINGS.appName,
        currency: parsed?.currency || DEFAULT_SETTINGS.currency,
        currencySymbol: parsed?.currencySymbol || DEFAULT_SETTINGS.currencySymbol,
        financialYearStartMonth: normalizeFinancialYearStartMonth(
          parsed?.financialYearStartMonth
        ),
        theme: normalizeThemePreference(parsed?.theme),
        userName: normalizeUserName(parsed?.userName),
        appMode: normalizeAppMode(parsed?.appMode),
        companyInfo: normalizeCompanyInfo(parsed?.companyInfo),
      };
    } catch {
      return DEFAULT_SETTINGS;
    }
  }

  public saveSettings(settings: Partial<AppSettings>): AppSettings {
    const current = this.getSettings();
    const updated: AppSettings = {
      ...current,
      ...settings,
      financialYearStartMonth:
        settings.financialYearStartMonth !== undefined
          ? normalizeFinancialYearStartMonth(settings.financialYearStartMonth)
          : current.financialYearStartMonth,
      theme:
        settings.theme !== undefined
          ? normalizeThemePreference(settings.theme)
          : current.theme,
      userName:
        settings.userName !== undefined
          ? normalizeUserName(settings.userName)
          : current.userName,
      appMode:
        settings.appMode !== undefined
          ? normalizeAppMode(settings.appMode)
          : current.appMode,
      companyInfo:
        settings.companyInfo !== undefined
          ? normalizeCompanyInfo(settings.companyInfo)
          : current.companyInfo,
    };
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(updated));
    return updated;
  }

  /**
   * Switch application operating mode safely without deleting, altering, or mixing
   * historical Personal and Official transactions stored in localStorage.
   */
  public switchAppMode(nextMode: AppMode, companyInfo?: CompanyInfo): AppSettings {
    const current = this.getSettings();
    const normalizedCompany =
      companyInfo !== undefined ? normalizeCompanyInfo(companyInfo) : current.companyInfo;
    return this.saveSettings({
      appMode: nextMode,
      ...(normalizedCompany !== undefined ? { companyInfo: normalizedCompany } : {}),
    });
  }

  public createPreRestoreSafetySnapshot(): string {
    const dump = this.createBackupDump();
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEYS.PRE_RESTORE_SAFETY_BACKUP, dump);
    }
    return dump;
  }

  // Full Database Backup & Restore
  public createBackupDump(): string {
    const expenses = this.getExpenses();
    const categories = this.getCategories();
    const settings = this.getSettings();
    const dataHash = computeBackupDataHash({ expenses, categories, settings });
    const backup = {
      version: '4.0',
      appName: 'Expense Tracker',
      appId: 'com.expensemanager.app',
      exportedAt: new Date().toISOString(),
      sha256: dataHash,
      expenses,
      categories,
      settings,
    };
    return JSON.stringify(backup, null, 2);
  }

  public restoreBackup(jsonContent: string): { success: boolean; message: string; count?: number } {
    try {
      const validation = validateBackupPayload(jsonContent);
      if (!validation.valid || !validation.payload) {
        return { success: false, message: validation.error || 'Invalid backup file format.' };
      }
      const data = validation.payload;

      // Capture pre-restore safety snapshot so interrupted restores never leave device corrupted
      const prevExpenses = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEYS.EXPENSES) : null;
      const prevCategories = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEYS.CATEGORIES) : null;
      const prevSettings = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEYS.SETTINGS) : null;

      try {
        // Safely normalize restored transactions preserving original IDs and Personal/Official accounts
        const normalizedExpenses = data.expenses.map(normalizeExpenseRecord);
        localStorage.setItem(STORAGE_KEYS.EXPENSES, JSON.stringify(normalizedExpenses));

        if (Array.isArray(data.categories) && data.categories.length > 0) {
          const restoredCategories = auditAndFixDefaultCategories(data.categories);
          localStorage.setItem(STORAGE_KEYS.CATEGORIES, JSON.stringify(restoredCategories));
        } else {
          localStorage.setItem(STORAGE_KEYS.CATEGORIES, JSON.stringify(INITIAL_CATEGORIES));
        }

        if (data.settings && typeof data.settings === 'object') {
          let existingUserName: string | undefined;
          let existingAppMode: AppMode | undefined;
          let existingCompanyInfo: CompanyInfo | undefined;
          try {
            const parsedPrev = prevSettings ? JSON.parse(prevSettings) : null;
            existingUserName = normalizeUserName(parsedPrev?.userName);
            existingAppMode = normalizeAppMode(parsedPrev?.appMode);
            existingCompanyInfo = normalizeCompanyInfo(parsedPrev?.companyInfo);
          } catch {
            existingUserName = undefined;
            existingAppMode = undefined;
            existingCompanyInfo = undefined;
          }
          const backupUserName = normalizeUserName(data.settings.userName);
          const backupAppMode = normalizeAppMode(data.settings.appMode);
          const backupCompanyInfo = normalizeCompanyInfo(data.settings.companyInfo);
          const cleanSettings: AppSettings = {
            appName:
              data.settings.appName && data.settings.appName !== 'Expense Manager'
                ? data.settings.appName
                : DEFAULT_SETTINGS.appName,
            currency: data.settings.currency || DEFAULT_SETTINGS.currency,
            currencySymbol: data.settings.currencySymbol || DEFAULT_SETTINGS.currencySymbol,
            financialYearStartMonth: normalizeFinancialYearStartMonth(
              data.settings.financialYearStartMonth
            ),
            theme: normalizeThemePreference(data.settings.theme),
            // Preserve existing user profile on this device; adopt backup profile only when none exists locally
            userName: existingUserName ?? backupUserName,
            appMode: existingAppMode ?? backupAppMode,
            companyInfo: existingCompanyInfo ?? backupCompanyInfo,
          };
          localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(cleanSettings));
        }

        localStorage.removeItem(STORAGE_KEYS.LEGACY_PROJECTS);
        localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
        localStorage.setItem(STORAGE_KEYS.MIGRATED_V2, 'true');
        localStorage.setItem(STORAGE_KEYS.DEMO_CLEANED_V3, 'true');
        localStorage.setItem(STORAGE_KEYS.MIGRATED_V4, 'true');
        localStorage.setItem(STORAGE_KEYS.MIGRATED_V5, 'true');

        return {
          success: true,
          message: `Successfully restored ${normalizedExpenses.length} transaction record${normalizedExpenses.length === 1 ? '' : 's'}.`,
          count: normalizedExpenses.length,
        };
      } catch (innerErr: any) {
        if (prevExpenses !== null) localStorage.setItem(STORAGE_KEYS.EXPENSES, prevExpenses);
        if (prevCategories !== null) localStorage.setItem(STORAGE_KEYS.CATEGORIES, prevCategories);
        if (prevSettings !== null) localStorage.setItem(STORAGE_KEYS.SETTINGS, prevSettings);
        throw innerErr;
      }
    } catch (e: any) {
      return { success: false, message: `Failed to restore database: ${e.message || 'Corrupted file'}` };
    }
  }

  public commitExcelImport(
    payload: {
      validNewTransactions: Expense[];
      duplicateCount: number;
      invalidCount: number;
      categoriesToMerge?: Category[];
    },
    options?: {
      simulateWriteError?: boolean;
    }
  ): {
    success: boolean;
    importedCount: number;
    skippedDuplicatesCount: number;
    rejectedInvalidCount: number;
    categoriesAddedCount: number;
    rolledBack?: boolean;
    message: string;
  } {
    if (typeof localStorage === 'undefined') {
      return {
        success: false,
        importedCount: 0,
        skippedDuplicatesCount: payload.duplicateCount,
        rejectedInvalidCount: payload.invalidCount,
        categoriesAddedCount: 0,
        message: 'Local storage is not available on this device.',
      };
    }

    // Automatic pre-import snapshot for guaranteed rollback on any failure
    const snapshot = {
      expenses: localStorage.getItem(STORAGE_KEYS.EXPENSES),
      categories: localStorage.getItem(STORAGE_KEYS.CATEGORIES),
      settings: localStorage.getItem(STORAGE_KEYS.SETTINGS),
      initialized: localStorage.getItem(STORAGE_KEYS.INITIALIZED),
    };

    const restoreSnapshot = () => {
      try {
        if (snapshot.expenses !== null) localStorage.setItem(STORAGE_KEYS.EXPENSES, snapshot.expenses);
        else localStorage.removeItem(STORAGE_KEYS.EXPENSES);

        if (snapshot.categories !== null) localStorage.setItem(STORAGE_KEYS.CATEGORIES, snapshot.categories);
        else localStorage.removeItem(STORAGE_KEYS.CATEGORIES);

        if (snapshot.settings !== null) localStorage.setItem(STORAGE_KEYS.SETTINGS, snapshot.settings);
        else localStorage.removeItem(STORAGE_KEYS.SETTINGS);

        if (snapshot.initialized !== null) localStorage.setItem(STORAGE_KEYS.INITIALIZED, snapshot.initialized);
        else localStorage.removeItem(STORAGE_KEYS.INITIALIZED);
      } catch (rollbackErr) {
        console.error('Snapshot rollback failed:', rollbackErr);
      }
    };

    try {
      const existingExpenses = this.getExpenses();
      const existingIds = new Set(existingExpenses.map((e) => e.id.trim()));
      const seenBatchIds = new Set<string>();

      const toInsert: Expense[] = [];
      let lateDuplicates = 0;

      for (const tx of payload.validNewTransactions) {
        const cleanId = typeof tx.id === 'string' ? tx.id.trim() : '';
        if (!cleanId || existingIds.has(cleanId) || seenBatchIds.has(cleanId)) {
          lateDuplicates++;
          continue;
        }
        seenBatchIds.add(cleanId);
        toInsert.push(normalizeExpenseRecord({ ...tx, id: cleanId }));
      }

      // Preserve all existing records untouched, merge new valid records
      const mergedExpenses = [...existingExpenses, ...toInsert];

      // Merge any custom categories from Categories sheet or imported transactions
      const existingCategories = this.getCategories();
      const mergedCategories = [...existingCategories];
      let categoriesAddedCount = 0;

      const ensureCategoryExists = (
        name: string,
        type: 'personal' | 'official' | 'both',
        transactionType: TransactionType,
        idHint?: string,
        isDefaultHint?: boolean
      ) => {
        const cleanName = name.trim();
        if (!cleanName) return;
        const alreadyPresent = mergedCategories.some(
          (c) =>
            c.name.toLowerCase() === cleanName.toLowerCase() &&
            c.transactionType === transactionType &&
            (c.type === type || c.type === 'both' || type === 'both')
        );
        if (!alreadyPresent) {
          mergedCategories.push({
            id:
              idHint && !mergedCategories.some((c) => c.id === idHint)
                ? idHint
                : `cat_imp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            name: cleanName,
            type,
            transactionType,
            isDefault: Boolean(isDefaultHint),
          });
          categoriesAddedCount++;
        }
      };

      for (const cat of payload.categoriesToMerge || []) {
        ensureCategoryExists(cat.name, cat.type, cat.transactionType, cat.id, cat.isDefault);
      }
      for (const tx of toInsert) {
        ensureCategoryExists(tx.category, tx.type, tx.transactionType);
      }

      if (options?.simulateWriteError) {
        throw new Error('Simulated interrupted import failure during storage commit.');
      }

      const serializedExpenses = JSON.stringify(mergedExpenses);
      const serializedCategories = JSON.stringify(mergedCategories);

      localStorage.setItem(STORAGE_KEYS.EXPENSES, serializedExpenses);
      localStorage.setItem(STORAGE_KEYS.CATEGORIES, serializedCategories);
      localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');

      // Verify persistence integrity before returning success
      const verifiedExpenses = JSON.parse(localStorage.getItem(STORAGE_KEYS.EXPENSES) || 'null');
      const verifiedCategories = JSON.parse(localStorage.getItem(STORAGE_KEYS.CATEGORIES) || 'null');
      if (!Array.isArray(verifiedExpenses) || verifiedExpenses.length !== mergedExpenses.length || !Array.isArray(verifiedCategories)) {
        throw new Error('Storage verification failed after Excel import.');
      }

      const skippedDuplicatesCount = payload.duplicateCount + lateDuplicates;
      const rejectedInvalidCount = payload.invalidCount;

      return {
        success: true,
        importedCount: toInsert.length,
        skippedDuplicatesCount,
        rejectedInvalidCount,
        categoriesAddedCount,
        message: `Imported ${toInsert.length} new transaction${toInsert.length === 1 ? '' : 's'}. Skipped ${skippedDuplicatesCount} duplicate${skippedDuplicatesCount === 1 ? '' : 's'}, rejected ${rejectedInvalidCount} invalid row${rejectedInvalidCount === 1 ? '' : 's'}.`,
      };
    } catch (e: any) {
      restoreSnapshot();
      return {
        success: false,
        importedCount: 0,
        skippedDuplicatesCount: payload.duplicateCount,
        rejectedInvalidCount: payload.invalidCount,
        categoriesAddedCount: 0,
        rolledBack: true,
        message: `Excel import failed and was safely rolled back without modifying existing data: ${e?.message || 'Unexpected error'}`,
      };
    }
  }

  public resetToDefaults(): void {
    localStorage.clear();
    this.seedInitialData();
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    localStorage.setItem(STORAGE_KEYS.MIGRATED_V2, 'true');
    localStorage.setItem(STORAGE_KEYS.DEMO_CLEANED_V3, 'true');
    localStorage.setItem(STORAGE_KEYS.MIGRATED_V4, 'true');
    localStorage.setItem(STORAGE_KEYS.MIGRATED_V5, 'true');
  }
}

export const storage = new StorageService();
